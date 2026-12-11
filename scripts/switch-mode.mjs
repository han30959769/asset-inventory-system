import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resetLocalTestDb } from './local-test-server-plugin.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const envPath = path.join(projectRoot, '.env');
const examplePath = path.join(projectRoot, '.env.example');

function readEnvLines() {
  if (fs.existsSync(envPath)) {
    return fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  }
  if (fs.existsSync(examplePath)) {
    return fs.readFileSync(examplePath, 'utf8').split(/\r?\n/);
  }
  return ['VITE_APP_MODE=live', 'VITE_GAS_API_URL=', 'VITE_TEST_GAS_API_URL='];
}

function getEnvValue(lines, key) {
  const prefix = `${key}=`;
  const line = lines.find((l) => l.trim().startsWith(prefix));
  return line ? line.trim().slice(prefix.length).trim() : '';
}

function setEnvMode(mode) {
  const lines = readEnvLines();
  let updated = false;
  const nextLines = lines.map((line) => {
    if (line.trim().startsWith('VITE_APP_MODE=')) {
      updated = true;
      return `VITE_APP_MODE=${mode}`;
    }
    return line;
  });
  if (!updated) {
    nextLines.unshift(`VITE_APP_MODE=${mode}`);
  }
  fs.writeFileSync(envPath, nextLines.join('\n'), 'utf8');
  return nextLines;
}

const cmd = (process.argv[2] || 'status').toLowerCase();

if (cmd === 'live' || cmd === 'test') {
  setEnvMode(cmd);
  console.log(
    cmd === 'live'
      ? '✅ 已將本機 .env 預設模式切換為「正式模式 (VITE_APP_MODE=live)」。\n   請執行 npm run dev（或 start-server.bat）啟動伺服器。'
      : '✅ 已將本機 .env 預設模式切換為「測試模式 (VITE_APP_MODE=test)」。\n   請執行 npm run dev（或 start-server.bat）啟動伺服器。'
  );
} else if (cmd === 'reset-test') {
  resetLocalTestDb(projectRoot);
  setEnvMode('test');
  console.log('♻️ 已重設本機測試資料庫 (.local-test-db.json)，並將 .env 切換為測試模式 (test)。');
} else if (cmd === 'status') {
  const lines = readEnvLines();
  const mode = getEnvValue(lines, 'VITE_APP_MODE') || 'live';
  const liveUrl = getEnvValue(lines, 'VITE_GAS_API_URL');
  const testUrl = getEnvValue(lines, 'VITE_TEST_GAS_API_URL');
  console.log('=== 本機端伺服器模式狀態 ===');
  console.log(`預設啟動模式 (VITE_APP_MODE): ${mode === 'test' ? '🟠 test (測試模式)' : '🟢 live (正式模式)'}`);
  console.log(`正式 GAS URL (VITE_GAS_API_URL): ${liveUrl || '(未設定，於首次登入頁輸入)'}`);
  console.log(`測試 GAS URL (VITE_TEST_GAS_API_URL): ${testUrl || '(未設定，自動使用本機共用測試資料庫 /__test_api)'}`);
} else {
  console.log('用法：node scripts/switch-mode.mjs [live | test | reset-test | status]');
  process.exit(1);
}
