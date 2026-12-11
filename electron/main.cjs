const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, clipboard, ipcMain, session, shell } = require('electron');

const DEFAULT_WEB_CONFIG = {
  enabled: true,
  httpsPort: 5173,
  httpPort: 5174,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

let activeHttpsServer = null;
let activeHttpServer = null;
let webServerState = {
  enabled: DEFAULT_WEB_CONFIG.enabled,
  running: false,
  httpsPort: DEFAULT_WEB_CONFIG.httpsPort,
  httpPort: DEFAULT_WEB_CONFIG.httpPort,
  activeHttpsPort: null,
  activeHttpPort: null,
  error: '',
};

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getNetworkConfigPath() {
  return path.join(app.getPath('userData'), 'network-config.json');
}

function getWebCertCachePath() {
  return path.join(app.getPath('userData'), 'web-cert.json');
}

function sanitizeProxyConfig(raw) {
  const allowedModes = ['system', 'direct', 'fixed_servers'];
  const mode = allowedModes.includes(raw && raw.mode) ? raw.mode : 'system';
  const proxyRules = typeof (raw && raw.proxyRules) === 'string' ? raw.proxyRules.trim() : '';
  return {
    mode: mode === 'fixed_servers' && !proxyRules ? 'system' : mode,
    proxyRules,
  };
}

function clampPort(rawPort, fallback) {
  const n = Number(rawPort);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
  return n;
}

function sanitizeWebServerConfig(raw) {
  const enabled = raw && typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_WEB_CONFIG.enabled;
  const httpsPort = clampPort(raw && raw.httpsPort, DEFAULT_WEB_CONFIG.httpsPort);
  let httpPort = clampPort(raw && raw.httpPort, DEFAULT_WEB_CONFIG.httpPort);
  if (httpPort === httpsPort) {
    httpPort = httpsPort < 65535 ? httpsPort + 1 : httpsPort - 1;
  }
  return { enabled, httpsPort, httpPort };
}

function loadFullNetworkConfig() {
  try {
    const cfgPath = getNetworkConfigPath();
    if (!fs.existsSync(cfgPath)) {
      return {
        proxy: { mode: 'system', proxyRules: '' },
        webServer: { ...DEFAULT_WEB_CONFIG },
        sharedGasUrl: '',
      };
    }
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    // 向下相容舊版僅存於頂層的 proxy 設定
    const rawProxy = parsed && parsed.proxy ? parsed.proxy : parsed;
    return {
      proxy: sanitizeProxyConfig(rawProxy),
      webServer: sanitizeWebServerConfig(parsed && parsed.webServer),
      sharedGasUrl: typeof (parsed && parsed.sharedGasUrl) === 'string' ? parsed.sharedGasUrl.trim() : '',
    };
  } catch {
    return {
      proxy: { mode: 'system', proxyRules: '' },
      webServer: { ...DEFAULT_WEB_CONFIG },
      sharedGasUrl: '',
    };
  }
}

function saveFullNetworkConfig(partial) {
  const current = loadFullNetworkConfig();
  const next = {
    proxy: partial.proxy ? sanitizeProxyConfig(partial.proxy) : current.proxy,
    webServer: partial.webServer ? sanitizeWebServerConfig(partial.webServer) : current.webServer,
    sharedGasUrl:
      typeof partial.sharedGasUrl === 'string' ? partial.sharedGasUrl.trim() : current.sharedGasUrl,
  };
  const cfgPath = getNetworkConfigPath();
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

async function applyProxyConfig(cfg) {
  const clean = sanitizeProxyConfig(cfg);
  if (clean.mode === 'fixed_servers' && clean.proxyRules) {
    await session.defaultSession.setProxy({
      mode: 'fixed_servers',
      proxyRules: clean.proxyRules,
    });
  } else if (clean.mode === 'direct') {
    await session.defaultSession.setProxy({ mode: 'direct' });
  } else {
    await session.defaultSession.setProxy({ mode: 'system' });
  }
  if (typeof session.defaultSession.closeAllConnections === 'function') {
    await session.defaultSession.closeAllConnections();
  }
  return clean;
}

function listLocalIpv4Interfaces() {
  const interfaces = os.networkInterfaces();
  const result = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        result.push({
          name,
          address: info.address,
          netmask: info.netmask || '',
        });
      }
    }
  }
  return result;
}

// ==================== 純 Node.js X.509 v3 自簽 HTTPS 憑證產生器 ====================

function derLen(len) {
  if (len < 128) return Buffer.from([len]);
  const hex = len.toString(16);
  const bytes = Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex');
  return Buffer.concat([Buffer.from([0x80 | bytes.length]), bytes]);
}

function asnTag(t, buf) {
  return Buffer.concat([Buffer.from([t]), derLen(buf.length), buf]);
}

function asnSeq(...items) {
  return asnTag(0x30, Buffer.concat(items));
}

function asnSet(...items) {
  return asnTag(0x31, Buffer.concat(items));
}

function asnOid(bytes) {
  return asnTag(0x06, Buffer.from(bytes));
}

function asnUtf8(str) {
  return asnTag(0x0c, Buffer.from(str, 'utf8'));
}

function asnUtcTime(date) {
  const s = date.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z';
  return asnTag(0x17, Buffer.from(s, 'ascii'));
}

function asnIntBuf(buf) {
  let b = buf;
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0x00]), b]);
  return asnTag(0x02, b);
}

function ipv4ToBytes(ipStr) {
  const parts = String(ipStr || '').trim().split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return Buffer.from(nums);
}

function getOrCreateSelfSignedCert(ipv4List) {
  const sortedIps = Array.from(new Set(['127.0.0.1', ...ipv4List.filter(Boolean)])).sort();
  const certCachePath = getWebCertCachePath();

  try {
    if (fs.existsSync(certCachePath)) {
      const cached = JSON.parse(fs.readFileSync(certCachePath, 'utf8'));
      if (
        cached &&
        cached.key &&
        cached.cert &&
        Array.isArray(cached.ips) &&
        JSON.stringify(cached.ips) === JSON.stringify(sortedIps) &&
        Number(cached.expiresAt || 0) > Date.now() + 7 * 86400000
      ) {
        return { key: cached.key, cert: cached.cert };
      }
    }
  } catch {
    // regenerate cert if cache invalid
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const algSha256Rsa = asnSeq(
    asnOid([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]),
    Buffer.from([0x05, 0x00])
  );
  const subjectName = asnSeq(asnSet(asnSeq(asnOid([0x55, 0x04, 0x03]), asnUtf8('AssetInventorySystem'))));
  const now = new Date(Date.now() - 86400000);
  const end = new Date(Date.now() + 825 * 86400000);
  const validity = asnSeq(asnUtcTime(now), asnUtcTime(end));

  const sanItems = [asnTag(0x82, Buffer.from('localhost', 'ascii'))];
  for (const ip of sortedIps) {
    const ipBytes = ipv4ToBytes(ip);
    if (ipBytes) {
      sanItems.push(asnTag(0x87, ipBytes));
    }
  }
  const sanExt = asnSeq(asnOid([0x55, 0x1d, 0x11]), asnTag(0x04, asnSeq(...sanItems)));
  const exts = asnTag(0xa3, asnSeq(sanExt));

  const tbs = asnSeq(
    asnTag(0xa0, Buffer.from([0x02, 0x01, 0x02])),
    asnIntBuf(crypto.randomBytes(16)),
    algSha256Rsa,
    subjectName,
    validity,
    subjectName,
    spki,
    exts
  );

  const signature = crypto.sign('sha256', tbs, privateKey);
  const bitStr = asnTag(0x03, Buffer.concat([Buffer.from([0x00]), signature]));
  const certDer = asnSeq(tbs, algSha256Rsa, bitStr);
  const certPem =
    '-----BEGIN CERTIFICATE-----\n' +
    certDer.toString('base64').match(/.{1,64}/g).join('\n') +
    '\n-----END CERTIFICATE-----\n';
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  try {
    fs.mkdirSync(path.dirname(certCachePath), { recursive: true });
    fs.writeFileSync(
      certCachePath,
      JSON.stringify({
        ips: sortedIps,
        expiresAt: end.getTime(),
        key: keyPem,
        cert: certPem,
      }),
      'utf8'
    );
  } catch {
    // ignore cache write failure
  }

  return { key: keyPem, cert: certPem };
}

// ==================== 內建靜態 Web 伺服器 (HTTPS + HTTP) ====================

async function handleStaticWebRequest(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const distRoot = path.resolve(path.join(__dirname, '../dist'));
    const rawUrl = String(req.url || '/').split('?')[0];
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(rawUrl);
    } catch {
      decodedPath = '/';
    }

    const relPath = decodedPath.replace(/^\/+/, '');
    let targetPath = path.resolve(distRoot, relPath || 'index.html');
    if (targetPath !== distRoot && !targetPath.startsWith(distRoot + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let fileBuf;
    let ext = path.extname(targetPath).toLowerCase();

    try {
      const stat = await fs.promises.stat(targetPath);
      if (stat.isDirectory()) {
        targetPath = path.join(distRoot, 'index.html');
        ext = '.html';
      }
      fileBuf = await fs.promises.readFile(targetPath);
    } catch {
      // SPA fallback：找不到實體檔案且非靜態副檔名時回傳 index.html
      if (!ext || ext === '.html') {
        targetPath = path.join(distRoot, 'index.html');
        ext = '.html';
        fileBuf = await fs.promises.readFile(targetPath);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }

    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    if (ext === '.html') {
      const { sharedGasUrl } = loadFullNetworkConfig();
      if (sharedGasUrl) {
        const html = fileBuf.toString('utf8');
        const safeJson = JSON.stringify(sharedGasUrl).replace(/</g, '\\u003c');
        const injectScript = `<script>window.__HOST_GAS_URL__=${safeJson};</script></head>`;
        const patched = html.includes('</head>')
          ? html.replace('</head>', injectScript)
          : `${html}<script>window.__HOST_GAS_URL__=${safeJson};</script>`;
        fileBuf = Buffer.from(patched, 'utf8');
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(fileBuf);
    }
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}

function closeServerQuietly(srv) {
  return new Promise((resolve) => {
    if (!srv) {
      resolve();
      return;
    }
    try {
      if (typeof srv.closeAllConnections === 'function') {
        srv.closeAllConnections();
      }
      srv.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

function listenWithFallback(createServerFn, preferredPort, strictPorts) {
  const maxAttempts = strictPorts ? 1 : 5;
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const tryListen = (port) => {
      const server = createServerFn();
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && attempt + 1 < maxAttempts) {
          attempt += 1;
          const nextPort = port + 10;
          if (nextPort <= 65535) {
            tryListen(nextPort);
            return;
          }
        }
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve({ server, port: addr && typeof addr === 'object' ? addr.port : port });
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '0.0.0.0');
    };

    tryListen(preferredPort);
  });
}

async function stopWebServers() {
  const oldHttps = activeHttpsServer;
  const oldHttp = activeHttpServer;
  activeHttpsServer = null;
  activeHttpServer = null;
  await Promise.all([closeServerQuietly(oldHttps), closeServerQuietly(oldHttp)]);
}

async function startOrUpdateWebServers(webCfg, options = {}) {
  const strictPorts = Boolean(options.strictPorts);
  const cleanCfg = sanitizeWebServerConfig(webCfg);

  await stopWebServers();

  if (!cleanCfg.enabled) {
    webServerState = {
      enabled: false,
      running: false,
      httpsPort: cleanCfg.httpsPort,
      httpPort: cleanCfg.httpPort,
      activeHttpsPort: null,
      activeHttpPort: null,
      error: '',
    };
    return getWebServerStatus();
  }

  const ipv4List = listLocalIpv4Interfaces().map((i) => i.address);
  let activeHttpsPort = null;
  let activeHttpPort = null;
  const errors = [];

  try {
    const certPair = getOrCreateSelfSignedCert(ipv4List);
    const resHttps = await listenWithFallback(
      () => https.createServer(certPair, handleStaticWebRequest),
      cleanCfg.httpsPort,
      strictPorts
    );
    activeHttpsServer = resHttps.server;
    activeHttpsPort = resHttps.port;
  } catch (err) {
    const code = err && err.code ? ` (${err.code})` : '';
    errors.push(`HTTPS 連接埠 ${cleanCfg.httpsPort} 無法啟動${code}`);
  }

  try {
    const resHttp = await listenWithFallback(
      () => http.createServer(handleStaticWebRequest),
      cleanCfg.httpPort,
      strictPorts
    );
    activeHttpServer = resHttp.server;
    activeHttpPort = resHttp.port;
  } catch (err) {
    const code = err && err.code ? ` (${err.code})` : '';
    errors.push(`HTTP 連接埠 ${cleanCfg.httpPort} 無法啟動${code}`);
  }

  webServerState = {
    enabled: true,
    running: Boolean(activeHttpsPort || activeHttpPort),
    httpsPort: cleanCfg.httpsPort,
    httpPort: cleanCfg.httpPort,
    activeHttpsPort,
    activeHttpPort,
    error: errors.join('；'),
  };

  return getWebServerStatus();
}

function getWebServerStatus() {
  const { sharedGasUrl } = loadFullNetworkConfig();
  const hosts = ['localhost', ...Array.from(new Set(listLocalIpv4Interfaces().map((i) => i.address)))];
  const httpsUrls = webServerState.activeHttpsPort
    ? hosts.map((h) => `https://${h}:${webServerState.activeHttpsPort}`)
    : [];
  const httpUrls = webServerState.activeHttpPort
    ? hosts.map((h) => `http://${h}:${webServerState.activeHttpPort}`)
    : [];

  return {
    enabled: webServerState.enabled,
    running: webServerState.running,
    httpsPort: webServerState.httpsPort,
    httpPort: webServerState.httpPort,
    activeHttpsPort: webServerState.activeHttpsPort,
    activeHttpPort: webServerState.activeHttpPort,
    httpsUrls,
    httpUrls,
    sharedGasUrl,
    error: webServerState.error || undefined,
  };
}

// ==================== Electron 主視窗與 IPC ====================

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: '跨平台財產盤點系統',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'clipboard-read', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  const initialCfg = loadFullNetworkConfig();
  await applyProxyConfig(initialCfg.proxy).catch(() => {});
  await startOrUpdateWebServers(initialCfg.webServer, { strictPorts: false }).catch(() => {});

  ipcMain.handle('desktop:open-external', async (_event, url) => {
    if (isAllowedExternalUrl(url)) {
      await shell.openExternal(String(url));
    }
  });

  ipcMain.handle('desktop:copy-text', (_event, text) => {
    try {
      clipboard.writeText(String(text ?? ''));
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('desktop:get-network-info', () => {
    const cfg = loadFullNetworkConfig();
    return {
      interfaces: listLocalIpv4Interfaces(),
      proxyConfig: cfg.proxy,
      webServer: getWebServerStatus(),
    };
  });

  ipcMain.handle('desktop:set-proxy', async (_event, rawCfg) => {
    const next = saveFullNetworkConfig({ proxy: rawCfg });
    await applyProxyConfig(next.proxy);
    return next.proxy;
  });

  ipcMain.handle('desktop:set-web-server', async (_event, rawWebCfg) => {
    const httpsPortNum = Number(rawWebCfg && rawWebCfg.httpsPort);
    const httpPortNum = Number(rawWebCfg && rawWebCfg.httpPort);
    if (
      !Number.isInteger(httpsPortNum) ||
      httpsPortNum < 1024 ||
      httpsPortNum > 65535 ||
      !Number.isInteger(httpPortNum) ||
      httpPortNum < 1024 ||
      httpPortNum > 65535
    ) {
      throw new Error('連接埠必須為 1024 至 65535 之間的整數');
    }
    if (httpsPortNum === httpPortNum) {
      throw new Error('HTTPS 與 HTTP 連接埠不可相同');
    }
    const next = saveFullNetworkConfig({ webServer: rawWebCfg });
    return startOrUpdateWebServers(next.webServer, { strictPorts: true });
  });

  ipcMain.handle('desktop:set-shared-gas-url', (_event, rawGasUrl) => {
    saveFullNetworkConfig({ sharedGasUrl: String(rawGasUrl || '').trim() });
  });

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('will-quit', () => {
  stopWebServers().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
