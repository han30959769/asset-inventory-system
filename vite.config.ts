import os from 'node:os';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { localTestApiPlugin } from './scripts/local-test-server-plugin.mjs';

function getNetworkIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        ips.push(info.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

function resolveAppMode(viteMode: string, env: Record<string, string>): 'live' | 'test' {
  if (viteMode === 'test' || viteMode === 'test-http') return 'test';
  if (viteMode === 'live' || viteMode === 'live-http' || viteMode === 'desktop') return 'live';
  return (env.VITE_APP_MODE || '').trim().toLowerCase() === 'test' ? 'test' : 'live';
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const resolvedAppMode = resolveAppMode(mode, env);
  const isHttpOnly = mode === 'http' || mode.endsWith('-http');
  const isDesktopBuild = mode === 'desktop';
  const lanIps = getNetworkIpv4Addresses();

  return {
    plugins: [
      react(),
      localTestApiPlugin(resolvedAppMode),
      ...(!isHttpOnly && !isDesktopBuild
        ? [
            basicSsl({
              name: 'asset-inventory-lan',
              domains: ['localhost', '127.0.0.1', '*.local', '*.ts.net', ...lanIps],
            }),
          ]
        : []),
    ],
    base: './',
    define: {
      __APP_MODE__: JSON.stringify(resolvedAppMode),
      __IS_DESKTOP__: JSON.stringify(isDesktopBuild),
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts: true,
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      allowedHosts: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
