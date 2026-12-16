import fs from 'node:fs';
import path from 'node:path';

const DB_FILENAME = '.local-test-db.json';

const CORE_ASSET_HEADERS = [
  '財產編號',
  '財產名稱',
  '存放大樓',
  '存放教室',
  '保管人',
  '身分組',
  '照片網址',
  '盤點狀態',
  '最後盤點時間',
  '最後盤點人',
  '備註',
];

function splitGroupList(raw) {
  return String(raw || '')
    .split(/[,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function canUserAccessAsset(session, assetObj) {
  if (!session || session.role === 'Admin') return true;
  const userGroups = splitGroupList(session.group);
  if (userGroups.includes('全部') || userGroups.includes('*')) return true;
  const assetGroups = splitGroupList(assetObj && assetObj['身分組']);
  if (assetGroups.includes('全部') || assetGroups.includes('共用') || assetGroups.includes('*')) {
    return true;
  }
  if (userGroups.length === 0) return assetGroups.length === 0;
  return assetGroups.some((g) => userGroups.includes(g));
}

function nowTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function buildSeedDb() {
  return {
    headers: [...CORE_ASSET_HEADERS, '設備序號', '採購年份'],
    assets: [
      {
        財產編號: 'A0001',
        財產名稱: 'Dell PowerEdge R750 伺服器',
        存放大樓: '資訊大樓',
        存放教室: '301核心機房',
        保管人: '王大明',
        照片網址: '',
        盤點狀態: '正常',
        最後盤點時間: '2026-12-10 09:15:20',
        最後盤點人: '盤點員小陳',
        備註: '第 1 機櫃 U12-U14',
        設備序號: 'SN-DL750-9910',
        採購年份: '2024',
      },
      {
        財產編號: 'A0002',
        財產名稱: 'Cisco Catalyst 9300 48埠交換器',
        存放大樓: '資訊大樓',
        存放教室: '301核心機房',
        保管人: '王大明',
        照片網址: '',
        盤點狀態: '正常',
        最後盤點時間: '2026-12-10 09:16:04',
        最後盤點人: '盤點員小陳',
        備註: '核心網路交換器',
        設備序號: 'FOC2418L0AB',
        採購年份: '2024',
      },
      {
        財產編號: 'A0003',
        財產名稱: 'APC Smart-UPS 3000VA 不斷電系統',
        存放大樓: '資訊大樓',
        存放教室: '302備援機房',
        保管人: '李志強',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '需確認電池健康度',
        設備序號: 'AS231100482',
        採購年份: '2023',
      },
      {
        財產編號: 'A0004',
        財產名稱: 'Synology RackStation RS2423+ NAS',
        存放大樓: '資訊大樓',
        存放教室: '302備援機房',
        保管人: '王大明',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '備份儲存節點',
        設備序號: '2430RVR00921',
        採購年份: '2024',
      },
      {
        財產編號: 'C1011',
        財產名稱: 'Epson EB-L630U 雷射投影機',
        存放大樓: '教學A棟',
        存放教室: '101一般教室',
        保管人: '林小美',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '懸吊式投影機',
        設備序號: 'EP-L630-5510',
        採購年份: '2023',
      },
      {
        財產編號: 'C1012',
        財產名稱: 'ViewSonic 75吋觸控智慧顯示器',
        存放大樓: '教學A棟',
        存放教室: '101一般教室',
        保管人: '林小美',
        照片網址: '',
        盤點狀態: '正常',
        最後盤點時間: '2026-12-10 10:02:10',
        最後盤點人: '盤點員小陳',
        備註: '講台旁壁掛',
        設備序號: 'VS-IFP7550-221',
        採購年份: '2024',
      },
      {
        財產編號: 'C1021',
        財產名稱: '教室數位講桌主機組',
        存放大樓: '教學A棟',
        存放教室: '102一般教室',
        保管人: '張家豪',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '含講桌中控面板',
        設備序號: 'POD-102-881',
        採購年份: '2024',
      },
      {
        財產編號: 'C2041',
        財產名稱: 'ASUS ExpertCenter D700 教師機',
        存放大樓: '教學A棟',
        存放教室: '204電腦教室',
        保管人: '王大明',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '廣播教學主控台',
        設備序號: 'AS-D700-310',
        採購年份: '2025',
      },
      {
        財產編號: 'C2042',
        財產名稱: 'TP-Link 24埠千兆交換器',
        存放大樓: '教學A棟',
        存放教室: '204電腦教室',
        保管人: '王大明',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '教室壁掛機櫃',
        設備序號: 'TP-SG1024-77',
        採購年份: '2024',
      },
      {
        財產編號: '00101',
        財產名稱: 'Sony FX30 數位電影攝影機',
        存放大樓: '教學B棟',
        存放教室: '105視聽器材室',
        保管人: '林小美',
        照片網址: '',
        盤點狀態: '正常',
        最後盤點時間: '2026-12-10 10:05:11',
        最後盤點人: '盤點員小陳',
        備註: '含電池2顆、提籠',
        設備序號: 'S01-3349120-F',
        採購年份: '2024',
      },
      {
        財產編號: '00102',
        財產名稱: 'Shure ULXD4D 雙通道無線麥克風接收機',
        存放大樓: '教學B棟',
        存放教室: '105視聽器材室',
        保管人: '林小美',
        照片網址: '',
        盤點狀態: '位置變更',
        最後盤點時間: '2026-12-10 10:12:40',
        最後盤點人: '盤點員小陳',
        備註: '已由201階梯教室移至105視聽器材室',
        設備序號: 'SH-ULXD-8821',
        採購年份: '2023',
      },
      {
        財產編號: '00104',
        財產名稱: 'Yamaha DM3 數位混音座',
        存放大樓: '教學B棟',
        存放教室: '201階梯教室',
        保管人: '張家豪',
        照片網址: '',
        盤點狀態: '異常',
        最後盤點時間: '2026-12-10 10:18:05',
        最後盤點人: '盤點員小陳',
        備註: '第 4 軌推桿接觸不良待送修',
        設備序號: 'YM-DM3-4421',
        採購年份: '2024',
      },
      {
        財產編號: '00105',
        財產名稱: 'Sennheiser MKH 416 指向性麥克風',
        存放大樓: '教學B棟',
        存放教室: '201階梯教室',
        保管人: '張家豪',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '附防風兔毛罩',
        設備序號: 'SEN-416-7731',
        採購年份: '2022',
      },
      {
        財產編號: 'B0201',
        財產名稱: 'MacBook Pro 14吋 M3 Pro',
        存放大樓: '行政大樓',
        存放教室: '202總務處',
        保管人: '陳佳穎',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '總務處公務筆電',
        設備序號: 'C02M3P9910',
        採購年份: '2025',
      },
      {
        財產編號: 'B0203',
        財產名稱: 'Zebra ZD421 熱感式條碼標籤機',
        存放大樓: '行政大樓',
        存放教室: '202總務處',
        保管人: '黃詩涵',
        照片網址: '',
        盤點狀態: '正常',
        最後盤點時間: '2026-12-10 11:02:33',
        最後盤點人: '系統管理員',
        備註: '財產標籤印製專用',
        設備序號: 'ZBR-421-0192',
        採購年份: '2025',
      },
      {
        財產編號: 'B0301',
        財產名稱: 'Dell UltraSharp 27 4K 螢幕',
        存放大樓: '行政大樓',
        存放教室: '301大會議室',
        保管人: '陳佳穎',
        照片網址: '',
        盤點狀態: '遺失',
        最後盤點時間: '2026-12-10 11:10:00',
        最後盤點人: '盤點員小陳',
        備註: '現場未尋獲，需確認是否移交其他辦公室',
        設備序號: 'DL-U2723QE-88',
        採購年份: '2024',
      },
      {
        財產編號: 'LE10301',
        財產名稱: '理工實驗室示波器 (僅填代碼 LE103 範例)',
        存放大樓: '',
        存放教室: 'LE103',
        保管人: '張志遠',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '示範原始資料僅填教室代碼 LE103，自動對應至 [LE] 理工大樓',
        設備序號: 'TEK-MSO-103A',
        採購年份: '2024',
      },
      {
        財產編號: 'LE10302',
        財產名稱: '數位電源供應器',
        存放大樓: 'LE',
        存放教室: 'LE103',
        保管人: '張志遠',
        照片網址: '',
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
        備註: '示範存放大樓填寫代碼 LE',
        設備序號: 'GW-PST-3202',
        採購年份: '2025',
      },
    ],
    buildings: [
      { 大樓代碼: 'CS', 大樓名稱: '資訊大樓', 備註: '核心機房與資訊中心' },
      { 大樓代碼: 'TA', 大樓名稱: '教學A棟', 備註: '一般教室與電腦教室' },
      { 大樓代碼: 'TB', 大樓名稱: '教學B棟', 備註: '視聽教室與器材中心' },
      { 大樓代碼: 'AD', 大樓名稱: '行政大樓', 備註: '總務處與會議室' },
      { 大樓代碼: 'LE', 大樓名稱: '理工大樓', 備註: '代碼前綴 LE 自動歸類於此棟' },
    ],
    locations: [
      { 地點代碼: 'CS301', 大樓代碼: 'CS', 地點名稱: '301核心機房', 備註: '' },
      { 地點代碼: 'CS302', 大樓代碼: 'CS', 地點名稱: '302備援機房', 備註: '' },
      { 地點代碼: 'TA101', 大樓代碼: 'TA', 地點名稱: '101一般教室', 備註: '' },
      { 地點代碼: 'TA102', 大樓代碼: 'TA', 地點名稱: '102一般教室', 備註: '' },
      { 地點代碼: 'TA204', 大樓代碼: 'TA', 地點名稱: '204電腦教室', 備註: '' },
      { 地點代碼: 'TB105', 大樓代碼: 'TB', 地點名稱: '105視聽器材室', 備註: '' },
      { 地點代碼: 'TB201', 大樓代碼: 'TB', 地點名稱: '201階梯教室', 備註: '' },
      { 地點代碼: 'AD202', 大樓代碼: 'AD', 地點名稱: '202總務處', 備註: '' },
      { 地點代碼: 'AD301', 大樓代碼: 'AD', 地點名稱: '301大會議室', 備註: '' },
      { 地點代碼: 'LE103', 大樓代碼: 'LE', 地點名稱: '103普通教室', 備註: '對應 LE103 代碼' },
    ],
    logs: [
      {
        紀錄ID: 'LOG-20261210-001',
        盤點時間: '2026-12-10 09:15:20',
        財產編號: 'A0001',
        財產名稱: 'Dell PowerEdge R750 伺服器',
        原存放大樓: '資訊大樓',
        原存放教室: '301核心機房',
        盤點時大樓: '資訊大樓',
        盤點時教室: '301核心機房',
        盤點狀態: '正常',
        異常說明: '',
        盤點人員: '盤點員小陳',
        照片網址: '',
      },
      {
        紀錄ID: 'LOG-20261210-002',
        盤點時間: '2026-12-10 10:12:40',
        財產編號: '00102',
        財產名稱: 'Shure ULXD4D 雙通道無線麥克風接收機',
        原存放大樓: '教學B棟',
        原存放教室: '201階梯教室',
        盤點時大樓: '教學B棟',
        盤點時教室: '105視聽器材室',
        盤點狀態: '位置變更',
        異常說明: '已由201階梯教室移至105視聽器材室',
        盤點人員: '盤點員小陳',
        照片網址: '',
      },
      {
        紀錄ID: 'LOG-20261210-003',
        盤點時間: '2026-12-10 10:18:05',
        財產編號: '00104',
        財產名稱: 'Yamaha DM3 數位混音座',
        原存放大樓: '教學B棟',
        原存放教室: '201階梯教室',
        盤點時大樓: '教學B棟',
        盤點時教室: '201階梯教室',
        盤點狀態: '異常',
        異常說明: '第 4 軌推桿接觸不良待送修',
        盤點人員: '盤點員小陳',
        照片網址: '',
      },
      {
        紀錄ID: 'LOG-20261210-004',
        盤點時間: '2026-12-10 11:10:00',
        財產編號: 'B0301',
        財產名稱: 'Dell UltraSharp 27 4K 螢幕',
        原存放大樓: '行政大樓',
        原存放教室: '301大會議室',
        盤點時大樓: '行政大樓',
        盤點時教室: '301大會議室',
        盤點狀態: '遺失',
        異常說明: '現場未尋獲，需確認是否移交其他辦公室',
        盤點人員: '盤點員小陳',
        照片網址: '',
      },
    ],
    users: [
      {
        帳號: 'admin',
        密碼: '1234',
        姓名: '系統管理員',
        角色: 'Admin',
        身分組: '全部',
        啟用狀態: '啟用',
        建立時間: '2026-12-01 09:00:00',
      },
      {
        帳號: 'scanner',
        密碼: '0000',
        姓名: '盤點員小陳',
        角色: 'Scanner',
        身分組: '全部',
        啟用狀態: '啟用',
        建立時間: '2026-12-01 09:05:00',
      },
    ],
  };
}

function getDbPath(projectRoot) {
  return path.join(projectRoot, DB_FILENAME);
}

function loadDb(projectRoot) {
  const dbPath = getDbPath(projectRoot);
  if (fs.existsSync(dbPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      if (parsed && Array.isArray(parsed.headers) && Array.isArray(parsed.assets)) {
        const seed = buildSeedDb();
        let patched = false;
        if (!Array.isArray(parsed.buildings)) {
          parsed.buildings = seed.buildings;
          patched = true;
        }
        if (!Array.isArray(parsed.locations)) {
          parsed.locations = seed.locations;
          patched = true;
        }
        if (!parsed.headers.includes('身分組')) {
          const custIdx = parsed.headers.indexOf('保管人');
          if (custIdx >= 0) parsed.headers.splice(custIdx + 1, 0, '身分組');
          else parsed.headers.push('身分組');
          patched = true;
        }
        if (patched) saveDb(projectRoot, parsed);
        return parsed;
      }
    } catch {
      // regenerate corrupted test DB
    }
  }
  const seed = buildSeedDb();
  saveDb(projectRoot, seed);
  return seed;
}

function saveDb(projectRoot, db) {
  fs.writeFileSync(getDbPath(projectRoot), JSON.stringify(db, null, 2), 'utf8');
}

export function resetLocalTestDb(projectRoot) {
  const dbPath = getDbPath(projectRoot);
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  return loadDb(projectRoot);
}

function makeTestToken(userObj) {
  const payload = Buffer.from(
    JSON.stringify({
      username: userObj.username,
      name: userObj.name,
      role: userObj.role,
      group: String(userObj.group || '').trim(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  return `local-test.${payload}`;
}

function parseTestToken(token, requiredRole) {
  if (!token || !token.startsWith('local-test.')) {
    throw new Error('測試模式憑證無效或已過期，請重新登入');
  }
  const encoded = token.slice('local-test.'.length);
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error('測試模式憑證已過期，請重新登入');
  }
  if (requiredRole === 'Admin' && payload.role !== 'Admin') {
    throw new Error('權限不足：此操作僅限管理員 (Admin) 執行');
  }
  return {
    username: payload.username,
    name: payload.name,
    role: payload.role,
  };
}

function handleApiAction(projectRoot, req) {
  const action = req.action;
  const db = loadDb(projectRoot);

  switch (action) {
    case 'ping':
      return {
        ok: true,
        message: 'Local Host Test API Ready',
        serverTime: nowTimestamp(),
      };

    case 'login': {
      const username = String(req.username || '').trim();
      const pin = String(req.pin || '').trim();
      const found = db.users.find(
        (u) => u.帳號.trim() === username && String(u.密碼 || '').trim() === pin
      );
      if (!found) {
        return { ok: false, error: '帳號或密碼 / PIN 碼錯誤（測試預設：admin / 1234 或 scanner / 0000）' };
      }
      if (found.啟用狀態 !== '啟用') {
        return { ok: false, error: '此帳號已停用' };
      }
      const userObj = {
        username: found.帳號,
        name: found.姓名,
        role: found.角色 === 'Admin' ? 'Admin' : 'Scanner',
        group: String(found.身分組 || '').trim(),
      };
      return { ok: true, user: userObj, token: makeTestToken(userObj) };
    }

    case 'bootstrap': {
      const session = parseTestToken(req.token);
      let visibleAssets = db.assets;
      let restrictedAssetIds = [];
      let visibleLogs = db.logs.slice(0, 1000);
      if (session.role !== 'Admin') {
        visibleAssets = [];
        const allowedIds = new Set();
        for (const a of db.assets) {
          if (canUserAccessAsset(session, a)) {
            visibleAssets.push(a);
            allowedIds.add(a.財產編號);
          } else if (a.財產編號) {
            restrictedAssetIds.push(a.財產編號);
          }
        }
        visibleLogs = visibleLogs.filter((l) => allowedIds.has(l.財產編號));
      }
      const res = {
        ok: true,
        user: session,
        headers: db.headers,
        coreHeaders: CORE_ASSET_HEADERS,
        assets: visibleAssets,
        restrictedAssetIds,
        logs: visibleLogs,
        buildings: db.buildings || [],
        locations: db.locations || [],
        serverTime: nowTimestamp(),
      };
      if (session.role === 'Admin') {
        res.users = db.users.map((u) => ({
          帳號: u.帳號,
          姓名: u.姓名,
          角色: u.角色,
          身分組: String(u.身分組 || '').trim(),
          啟用狀態: u.啟用狀態,
          建立時間: u.建立時間,
        }));
      }
      return res;
    }

    case 'scanAsset':
    case 'batchScanAssets': {
      const session = parseTestToken(req.token);
      const scans = action === 'scanAsset' ? [req.scan || req] : (req.scans || []);
      const results = [];

      for (const scan of scans) {
        const assetId = String(scan.assetId || '').trim();
        if (!assetId) continue;
        const scanTime = String(scan.scannedAt || nowTimestamp());
        const scannedBy = session.username || session.name;
        const scannedBuilding = String(scan.scannedBuilding || '').trim();
        const scannedClassroom = String(scan.scannedClassroom || '').trim();
        const status = String(scan.status || '正常').trim();
        const note = String(scan.note || '').trim();
        const photoUrl = String(scan.photoUrl || '').trim();
        const idx = db.assets.findIndex((a) => a.財產編號 === assetId);

        let assetName = String(scan.assetName || '未列帳項目').trim();
        let originalBuilding = '(未列帳)';
        let originalClassroom = '';

        if (idx >= 0) {
          if (session.role !== 'Admin' && !canUserAccessAsset(session, db.assets[idx])) {
            results.push({ assetId, ok: false, error: `無權限盤點其他身分組之器材: ${assetId}` });
            continue;
          }
          const target = { ...db.assets[idx] };
          assetName = target.財產名稱;
          originalBuilding = target.存放大樓 || '';
          originalClassroom = target.存放教室 || '';
          if (scan.updateLocation) {
            if (scannedBuilding) target.存放大樓 = scannedBuilding;
            if (scannedClassroom) target.存放教室 = scannedClassroom;
          }
          target.盤點狀態 = status;
          target.最後盤點時間 = scanTime;
          target.最後盤點人 = scannedBy;
          if (note) target.備註 = note;
          if (photoUrl) target.照片網址 = photoUrl;
          db.assets[idx] = target;
        } else if (scan.isUnlisted) {
          const newAsset = {
            財產編號: assetId,
            財產名稱: assetName,
            存放大樓: scannedBuilding || '未指定大樓',
            存放教室: scannedClassroom || '未指定教室',
            保管人: '',
            身分組:
              session.role !== 'Admin' && session.group && session.group !== '全部' && session.group !== '*'
                ? session.group
                : '',
            照片網址: photoUrl,
            盤點狀態: status || '異常',
            最後盤點時間: scanTime,
            最後盤點人: scannedBy,
            備註: `[未列帳異常項目] ${note || '盤點現場發現未列帳財產'}`,
          };
          for (const h of db.headers) {
            if (!(h in newAsset)) newAsset[h] = '';
          }
          db.assets.push(newAsset);
        } else {
          results.push({ assetId, ok: false, error: `找不到財產編號: ${assetId}` });
          continue;
        }

        const logId = `LOG-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
        db.logs.unshift({
          紀錄ID: logId,
          盤點時間: scanTime,
          財產編號: assetId,
          財產名稱: assetName,
          原存放大樓: originalBuilding,
          原存放教室: originalClassroom,
          盤點時大樓: scannedBuilding || originalBuilding,
          盤點時教室: scannedClassroom || originalClassroom,
          盤點狀態: status,
          異常說明: note,
          盤點人員: scannedBy,
          照片網址: photoUrl,
        });
        results.push({ assetId, ok: true, logId, status });
      }

      saveDb(projectRoot, db);
      return { ok: true, processedCount: results.length, results, serverTime: nowTimestamp() };
    }

    case 'saveAsset': {
      parseTestToken(req.token, 'Admin');
      const asset = req.asset;
      if (!asset) return { ok: false, error: '缺少財產資料' };
      const assetId = String(asset.財產編號 || '').trim();
      const originalId = String(req.originalAssetId || assetId).trim();
      if (!assetId) return { ok: false, error: '財產編號不可空白' };

      const idx = db.assets.findIndex((a) => a.財產編號 === originalId);
      const dupIdx = db.assets.findIndex((a) => a.財產編號 === assetId);
      if (dupIdx >= 0 && dupIdx !== idx) {
        return { ok: false, error: `財產編號「${assetId}」已存在` };
      }

      const sanitized = { ...asset, 財產編號: assetId };
      for (const h of db.headers) {
        if (sanitized[h] === undefined || sanitized[h] === null) sanitized[h] = '';
      }
      if (idx >= 0) db.assets[idx] = sanitized;
      else db.assets.push(sanitized);

      saveDb(projectRoot, db);
      return { ok: true, assetId, actionType: idx >= 0 ? 'updated' : 'created' };
    }

    case 'deleteAsset': {
      parseTestToken(req.token, 'Admin');
      const assetId = String(req.assetId || '').trim();
      const before = db.assets.length;
      db.assets = db.assets.filter((a) => a.財產編號 !== assetId);
      if (db.assets.length === before) {
        return { ok: false, error: `找不到財產編號：${assetId}` };
      }
      saveDb(projectRoot, db);
      return { ok: true, deletedAssetId: assetId };
    }

    case 'manageColumns': {
      parseTestToken(req.token, 'Admin');
      const op = String(req.operation || '').trim();
      const col = String(req.columnName || '').trim();
      const nextCol = String(req.newColumnName || '').trim();
      if (!col) return { ok: false, error: '欄位名稱不可空白' };

      if (op === 'add') {
        if (db.headers.includes(col)) return { ok: false, error: `欄位「${col}」已存在` };
        db.headers.push(col);
        db.assets = db.assets.map((a) => ({ ...a, [col]: '' }));
      } else {
        if (CORE_ASSET_HEADERS.includes(col)) {
          return { ok: false, error: `「${col}」為系統核心欄位，不可更名或刪除` };
        }
        const idx = db.headers.indexOf(col);
        if (idx === -1) return { ok: false, error: `找不到欄位「${col}」` };
        if (op === 'rename') {
          if (!nextCol) return { ok: false, error: '請輸入新欄位名稱' };
          if (db.headers.includes(nextCol)) return { ok: false, error: `欄位「${nextCol}」已存在` };
          db.headers[idx] = nextCol;
          db.assets = db.assets.map((a) => {
            const copy = { ...a, [nextCol]: a[col] || '' };
            delete copy[col];
            return copy;
          });
        } else if (op === 'delete') {
          db.headers.splice(idx, 1);
          db.assets = db.assets.map((a) => {
            const copy = { ...a };
            delete copy[col];
            return copy;
          });
        }
      }

      saveDb(projectRoot, db);
      return { ok: true, headers: db.headers };
    }

    case 'resetInventoryCycle': {
      const session = parseTestToken(req.token, 'Admin');
      db.assets = db.assets.map((a) => ({
        ...a,
        盤點狀態: '未盤點',
        最後盤點時間: '',
        最後盤點人: '',
      }));
      db.logs.unshift({
        紀錄ID: `RESET-${Date.now()}`,
        盤點時間: nowTimestamp(),
        財產編號: 'SYSTEM',
        財產名稱: '盤點週期重設',
        原存放大樓: '-',
        原存放教室: '-',
        盤點時大樓: '-',
        盤點時教室: '-',
        盤點狀態: '系統作業',
        異常說明: '管理員重設全體財產盤點狀態為「未盤點」',
        盤點人員: session.username || session.name,
        照片網址: '',
      });
      saveDb(projectRoot, db);
      return { ok: true, message: '已重設所有財產為「未盤點」狀態' };
    }

    case 'manageUsers': {
      parseTestToken(req.token, 'Admin');
      const op = String(req.operation || 'upsert');
      const u = req.user || {};
      const username = String(u.帳號 || '').trim();
      if (!username) return { ok: false, error: '帳號不可空白' };

      const activeAdmins = db.users.filter((x) => x.角色 === 'Admin' && x.啟用狀態 === '啟用').length;
      const idx = db.users.findIndex((x) => x.帳號 === username);

      if (op === 'delete') {
        if (idx === -1) return { ok: false, error: `找不到帳號：${username}` };
        const existing = db.users[idx];
        if (existing.角色 === 'Admin' && existing.啟用狀態 === '啟用' && activeAdmins <= 1) {
          return { ok: false, error: '不可刪除系統最後一位啟用中的管理員' };
        }
        db.users.splice(idx, 1);
        saveDb(projectRoot, db);
        return { ok: true, username };
      }

      const role = u.角色 === 'Admin' ? 'Admin' : 'Scanner';
      const groupVal = String(u.身分組 || '').trim();
      const activeStatus = u.啟用狀態 === '停用' ? '停用' : '啟用';
      const pin = String(u.密碼 || '').trim();

      if (idx === -1) {
        if (!pin) return { ok: false, error: '新增帳號時必須設定密碼 / PIN 碼' };
        db.users.push({
          帳號: username,
          密碼: pin,
          姓名: String(u.姓名 || username).trim(),
          角色: role,
          身分組: groupVal,
          啟用狀態: activeStatus,
          建立時間: nowTimestamp(),
        });
      } else {
        const prev = db.users[idx];
        if (
          prev.角色 === 'Admin' &&
          prev.啟用狀態 === '啟用' &&
          (role !== 'Admin' || activeStatus !== '啟用') &&
          activeAdmins <= 1
        ) {
          return { ok: false, error: '必須保留至少一位啟用中的管理員帳號' };
        }
        db.users[idx] = {
          ...prev,
          姓名: String(u.姓名 || prev.姓名).trim(),
          角色: role,
          身分組: groupVal,
          啟用狀態: activeStatus,
          密碼: pin || prev.密碼,
        };
      }

      saveDb(projectRoot, db);
      return { ok: true, username };
    }

    case 'manageBuildings': {
      parseTestToken(req.token, 'Admin');
      const op = String(req.operation || 'upsert').trim();
      const input = req.building || {};
      const code = String(input.大樓代碼 || '').trim().toUpperCase();
      const name = String(input.大樓名稱 || '').trim();
      const note = String(input.備註 || '').trim();
      const originalCode = String(req.originalCode || code).trim().toUpperCase();
      const syncReferences = req.syncReferences !== false;

      if (!Array.isArray(db.buildings)) db.buildings = [];
      const idx = db.buildings.findIndex((b) => String(b.大樓代碼 || '').trim().toUpperCase() === originalCode);
      const dupIdx = db.buildings.findIndex((b) => String(b.大樓代碼 || '').trim().toUpperCase() === code);

      if (op === 'delete') {
        if (idx === -1) return { ok: false, error: `找不到大樓代碼：${originalCode}` };
        db.buildings.splice(idx, 1);
        saveDb(projectRoot, db);
        return { ok: true, deletedCode: originalCode };
      }

      if (!code || !name) return { ok: false, error: '大樓代碼與大樓名稱皆不可空白' };
      if (dupIdx >= 0 && dupIdx !== idx) {
        return { ok: false, error: `大樓代碼「${code}」已存在` };
      }

      if (idx === -1) {
        db.buildings.push({ 大樓代碼: code, 大樓名稱: name, 備註: note });
      } else {
        const oldName = String(db.buildings[idx].大樓名稱 || '').trim();
        db.buildings[idx] = { 大樓代碼: code, 大樓名稱: name, 備註: note };

        if (syncReferences && (code !== originalCode || (oldName && name !== oldName))) {
          if (code !== originalCode && Array.isArray(db.locations)) {
            db.locations = db.locations.map((loc) =>
              String(loc.大樓代碼 || '').trim().toUpperCase() === originalCode
                ? { ...loc, 大樓代碼: code }
                : loc
            );
          }
          db.assets = db.assets.map((a) => {
            const val = String(a.存放大樓 || '').trim();
            if (val.toUpperCase() === originalCode && code !== originalCode) {
              return { ...a, 存放大樓: code };
            }
            if (oldName && val === oldName && name !== oldName) {
              return { ...a, 存放大樓: name };
            }
            return a;
          });
        }
      }

      saveDb(projectRoot, db);
      return { ok: true, code, name };
    }

    case 'manageLocations': {
      parseTestToken(req.token, 'Admin');
      const op = String(req.operation || 'upsert').trim();
      if (!Array.isArray(db.locations)) db.locations = [];

      if (op === 'bulkImport') {
        const items = Array.isArray(req.locations) ? req.locations : [];
        let importedCount = 0;
        for (const it of items) {
          const c = String(it.地點代碼 || '').trim().toUpperCase();
          const b = String(it.大樓代碼 || '').trim().toUpperCase();
          const n = String(it.地點名稱 || c).trim();
          const note = String(it.備註 || '').trim();
          if (!c && !n) continue;
          const exists = db.locations.some(
            (loc) =>
              (c && String(loc.地點代碼 || '').trim().toUpperCase() === c) ||
              (String(loc.大樓代碼 || '').trim().toUpperCase() === b &&
                String(loc.地點名稱 || '').trim() === n)
          );
          if (exists) continue;
          db.locations.push({ 地點代碼: c, 大樓代碼: b, 地點名稱: n, 備註: note });
          importedCount++;
        }
        saveDb(projectRoot, db);
        return { ok: true, importedCount };
      }

      const input = req.location || {};
      const origKey = req.originalKey || {};
      const code = String(input.地點代碼 || '').trim().toUpperCase();
      const buildingCode = String(input.大樓代碼 || '').trim().toUpperCase();
      const name = String(input.地點名稱 || code).trim();
      const note = String(input.備註 || '').trim();

      const origCode = String(origKey.地點代碼 || '').trim().toUpperCase();
      const origB = String(origKey.大樓代碼 || '').trim().toUpperCase();
      const origN = String(origKey.地點名稱 || '').trim();

      const idx = db.locations.findIndex((loc) => {
        const rc = String(loc.地點代碼 || '').trim().toUpperCase();
        const rb = String(loc.大樓代碼 || '').trim().toUpperCase();
        const rn = String(loc.地點名稱 || '').trim();
        if (origCode && rc === origCode) return true;
        if (!origCode && origN && rb === origB && rn === origN) return true;
        return false;
      });

      if (op === 'delete') {
        if (idx === -1) return { ok: false, error: '找不到指定的存放地點' };
        db.locations.splice(idx, 1);
        saveDb(projectRoot, db);
        return { ok: true };
      }

      if (!name && !code) return { ok: false, error: '地點代碼或地點名稱至少須填寫一項' };
      if (code) {
        const dupIdx = db.locations.findIndex(
          (loc, i) => i !== idx && String(loc.地點代碼 || '').trim().toUpperCase() === code
        );
        if (dupIdx >= 0) return { ok: false, error: `地點代碼「${code}」已存在` };
      }

      const record = { 地點代碼: code, 大樓代碼: buildingCode, 地點名稱: name, 備註: note };
      if (idx === -1) db.locations.push(record);
      else db.locations[idx] = record;

      saveDb(projectRoot, db);
      return { ok: true, code, buildingCode, name };
    }

    case 'uploadPhoto': {
      parseTestToken(req.token);
      const cleanBase64 = String(req.base64Data || '').trim();
      const mimeType = String(req.mimeType || 'image/jpeg').trim();
      const assetId = String(req.assetId || '').trim();
      const dataUrl = cleanBase64.startsWith('data:')
        ? cleanBase64
        : `data:${mimeType};base64,${cleanBase64}`;

      if (assetId) {
        const idx = db.assets.findIndex((a) => a.財產編號 === assetId);
        if (idx >= 0) {
          db.assets[idx] = { ...db.assets[idx], 照片網址: dataUrl };
          saveDb(projectRoot, db);
        }
      }
      return { ok: true, photoUrl: dataUrl, viewUrl: dataUrl };
    }

    default:
      return { ok: false, error: `Unknown action: ${action}` };
  }
}

function attachTestApiMiddleware(middlewares, projectRoot) {
  middlewares.use('/__test_api', (req, res, next) => {
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: true,
          message: 'Local Host Test API Ready',
          serverTime: nowTimestamp(),
        })
      );
      return;
    }

    if (req.method === 'POST') {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        try {
          const bodyStr = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(bodyStr || '{}');
          const result = handleApiAction(projectRoot, parsed);
          res.end(JSON.stringify(result));
        } catch (err) {
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          );
        }
      });
      return;
    }

    next();
  });
}

export function localTestApiPlugin(resolvedAppMode) {
  let projectRoot = process.cwd();

  return {
    name: 'asset-inventory-local-test-api',
    configResolved(config) {
      projectRoot = config.root || process.cwd();
      const banner =
        resolvedAppMode === 'test'
          ? '\n  [本機模式] 🟠 目前以「測試模式 (TEST)」啟動（共用本機測試資料庫 .local-test-db.json，不影響正式資料；Web 端不可切換）\n'
          : '\n  [本機模式] 🟢 目前以「正式模式 (LIVE)」啟動（連線正式 Google Sheets；Web 端不可切換）\n';
      console.log(banner);
    },
    configureServer(server) {
      if (resolvedAppMode === 'test') {
        attachTestApiMiddleware(server.middlewares, projectRoot);
      }
    },
    configurePreviewServer(server) {
      if (resolvedAppMode === 'test') {
        attachTestApiMiddleware(server.middlewares, projectRoot);
      }
    },
  };
}
