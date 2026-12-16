import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Loader2,
  RefreshCw,
  Settings2,
  Smartphone,
  Sparkles,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isDesktopRuntime, pingGasEndpoint } from '../services/api';
import { SetupWizard } from './SetupWizard';

export const LoginPage: React.FC = () => {
  const { appMode, gasUrl, isGasUrlLocked, setGasUrl, login } = useApp();

  const [urlInput, setUrlInput] = useState<string>(gasUrl);
  const [username, setUsername] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [showConfig, setShowConfig] = useState<boolean>(!isGasUrlLocked && !gasUrl);
  const [showWizard, setShowWizard] = useState<boolean>(
    () => appMode === 'live' && !isGasUrlLocked && !gasUrl
  );

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [testingUrl, setTestingUrl] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [error, setError] = useState<string>('');
  const [showMobileGuide, setShowMobileGuide] = useState<boolean>(false);
  const [connStatus, setConnStatus] = useState<{
    state: 'unconfigured' | 'checking' | 'connected' | 'error';
    latencyMs?: number;
    msg?: string;
  }>(() => ({
    state: gasUrl ? 'checking' : 'unconfigured',
  }));

  const isWebBrowser = !isDesktopRuntime();
  const activeGasUrl = (isGasUrlLocked ? gasUrl : urlInput || gasUrl).trim();

  const checkGasConnection = useCallback(async (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean) {
      setConnStatus({ state: 'unconfigured', msg: '尚未設定 GAS 後端網址' });
      return;
    }
    setConnStatus({ state: 'checking' });
    try {
      const res = await pingGasEndpoint(clean, { bypassForceOffline: true });
      setConnStatus({
        state: 'connected',
        latencyMs: res.latencyMs,
        msg: res.message || 'GAS API Ready',
      });
    } catch (err) {
      setConnStatus({
        state: 'error',
        msg: err instanceof Error ? err.message : '無法連線至 GAS',
      });
    }
  }, []);

  useEffect(() => {
    if (appMode !== 'live' || showWizard) return;
    checkGasConnection(gasUrl);
  }, [appMode, gasUrl, showWizard, checkGasConnection]);

  const handleTestConnection = async () => {
    setTestingUrl(true);
    setTestResult(null);
    setConnStatus({ state: 'checking' });
    try {
      const res = await pingGasEndpoint(urlInput, { bypassForceOffline: true });
      setGasUrl(urlInput);
      setTestResult({ ok: true, msg: `連線成功：${res.message}（${res.latencyMs} ms）` });
      setConnStatus({
        state: 'connected',
        latencyMs: res.latencyMs,
        msg: res.message,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '連線失敗，請檢查網址與 GAS 部署權限';
      setTestResult({ ok: false, msg });
      setConnStatus({ state: 'error', msg });
    } finally {
      setTestingUrl(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const effectiveUrl = isGasUrlLocked ? gasUrl : urlInput.trim();
    if (!effectiveUrl) {
      setError('尚未設定 Google Apps Script API 網址，請先填入並測試連線');
      setShowConfig(true);
      return;
    }
    setSubmitting(true);
    try {
      await login({
        gasUrl: effectiveUrl,
        username: username.trim(),
        pin: pin.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗');
    } finally {
      setSubmitting(false);
    }
  };

  if (showWizard) {
    return (
      <SetupWizard
        initialUrl={urlInput || gasUrl}
        canCancel={Boolean(gasUrl)}
        onComplete={(savedUrl) => {
          setUrlInput(savedUrl);
          setTestResult({ ok: true, msg: '初始化設定完成，請使用帳號登入' });
          setShowConfig(false);
          setShowWizard(false);
        }}
        onCancel={() => setShowWizard(false)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* 系統標題卡 */}
        <div className="text-center text-white space-y-2">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500 text-slate-950 shadow-lg">
            <ClipboardList className="h-9 w-9" />
          </div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
            財產盤點系統
          </h1>
          <p className="text-sm text-slate-300">
            支援手機相機掃描、藍牙掃描槍與 Google Sheets 即時同步
          </p>
        </div>

        {/* 主登入卡片 */}
        <div className="rounded-2xl bg-white p-5 sm:p-7 shadow-2xl space-y-5">
          {/* 正式模式即時 GAS 連線狀態指示列 */}
          {appMode === 'live' && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                connStatus.state === 'connected'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : connStatus.state === 'error'
                  ? 'border-red-300 bg-red-50 text-red-900'
                  : connStatus.state === 'checking'
                  ? 'border-sky-200 bg-sky-50 text-sky-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {connStatus.state === 'connected' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : connStatus.state === 'error' ? (
                  <WifiOff className="h-4 w-4 shrink-0 text-red-600" />
                ) : connStatus.state === 'checking' ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div className="min-w-0">
                  <div className="font-black truncate">
                    {connStatus.state === 'connected'
                      ? `已連線至 GAS 後端${typeof connStatus.latencyMs === 'number' ? ` (${connStatus.latencyMs} ms)` : ''}`
                      : connStatus.state === 'error'
                      ? 'GAS 後端連線失敗'
                      : connStatus.state === 'checking'
                      ? '正在檢查 GAS 後端連線...'
                      : '尚未設定 GAS 後端網址'}
                  </div>
                  {connStatus.state === 'error' && connStatus.msg && (
                    <div className="text-[11px] font-semibold text-red-700 truncate">
                      {connStatus.msg}
                    </div>
                  )}
                </div>
              </div>

              {activeGasUrl && (
                <button
                  type="button"
                  disabled={connStatus.state === 'checking'}
                  onClick={() => checkGasConnection(activeGasUrl)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-current/20 bg-white/80 px-2.5 py-1 text-[11px] font-bold hover:bg-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${connStatus.state === 'checking' ? 'animate-spin' : ''}`}
                  />
                  重測
                </button>
              )}
            </div>
          )}

          {/* 由本機端決定運行模式（Web 端僅顯示唯讀狀態，不可切換） */}
          {appMode === 'test' && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-black text-sm text-amber-900">
                目前伺服器運行於「測試模式 (TEST)」
              </p>
              <p className="leading-relaxed">
                所有盤點與異動僅寫入本機測試環境，不會影響正式 Google Sheets。預設測試帳號：
                <code className="mx-1 rounded bg-amber-200/70 px-1 font-bold">admin / 1234</code> 或{' '}
                <code className="rounded bg-amber-200/70 px-1 font-bold">scanner / 0000</code>
                （欲切換回正式環境請由本機伺服器操作）。
              </p>
            </div>
          )}

          {/* 正式模式下且未透過 .env 鎖定 GAS 網址時，才顯示 API 連線設定面板 */}
          {appMode === 'live' && !isGasUrlLocked && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                className="flex w-full items-center justify-between text-left text-sm font-bold text-slate-800"
              >
                <span className="inline-flex items-center gap-2">
                  <Settings2 className="h-4 w-4 text-sky-600" />
                  Google Sheets 後端連線設定
                </span>
                <span className="text-xs font-semibold text-sky-700">
                  {urlInput ? '已設定' : '尚未設定'} · {showConfig ? '收合' : '展開'}
                </span>
              </button>

              {showConfig && (
                <div className="space-y-2.5 pt-1">
                  <label className="block text-xs font-semibold text-slate-600">
                    GAS Web App URL (https://script.google.com/macros/s/.../exec)
                  </label>
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/xxxxx/exec"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={testingUrl || !urlInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      {testingUrl ? '測試中...' : '儲存並測試連線'}
                    </button>
                    {testResult && (
                      <span
                        className={`text-xs font-bold ${
                          testResult.ok ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {testResult.msg}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowWizard(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-black text-sky-900 hover:bg-sky-100 transition"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                開啟初始化設定精靈（建立 Google Sheets / GAS）
              </button>
            </div>
          )}

          {/* 帳密表單 */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-800">
                <UserCheck className="h-4 w-4 text-slate-500" />
                使用者帳號
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="請輸入登入帳號"
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-3 text-base font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-800">
                <KeyRound className="h-4 w-4 text-slate-500" />
                密碼 / PIN 碼
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="請輸入密碼或 PIN 碼"
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-3 text-base font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-base font-black text-white shadow-lg hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 transition"
            >
              <CheckCircle2 className="h-5 w-5 text-sky-400" />
              {submitting ? '驗證登入中...' : '登入盤點系統'}
            </button>
          </form>
        </div>

        {isWebBrowser && (
          <div className="rounded-2xl border border-slate-700 bg-slate-800/80 p-3.5 text-slate-200 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowMobileGuide((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-black text-sky-300 hover:text-sky-200"
            >
              <span className="inline-flex items-center gap-2">
                <Smartphone className="h-4 w-4" />
                手機版使用 / 加入主畫面指引 (iOS & Android)
              </span>
              <span className="text-[11px] font-normal text-slate-400">
                {showMobileGuide ? '▲ 收合' : '▼ 展開'}
              </span>
            </button>

            {showMobileGuide && (
              <div className="space-y-1.5 border-t border-slate-700 pt-2.5 text-[11px] text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-white">iOS (iPhone / iPad)：</strong>
                  用 <strong>Safari</strong> 開啟此 HTTPS 網址 → 點擊底部分享圖示 → 選擇{' '}
                  <strong className="text-sky-300">「加入主畫面」</strong>，即可全螢幕啟動並使用相機掃碼（4G/5G 直連 GAS）。
                </p>
                <p>
                  <strong className="text-white">Android：</strong>
                  用 <strong>Chrome</strong> 開啟此網址 → 點擊右上角選單 → 選擇{' '}
                  <strong className="text-sky-300">「安裝應用程式 / 加到主畫面」</strong>即可當作 App 使用。
                </p>
              </div>
            )}
          </div>
        )}

        <p className="text-center text-xs text-slate-400">
          提醒：手機端使用「裝置相機掃描條碼」須透過 HTTPS 加密網址開啟
        </p>
      </div>
    </div>
  );
};
