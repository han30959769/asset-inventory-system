import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  Laptop,
  Lock,
  MonitorSmartphone,
  Network,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isDesktopRuntime, pingGasEndpoint } from '../services/api';
import { OfflineQueueModal } from './OfflineQueueModal';
import { SetupWizard } from './SetupWizard';
import type {
  DesktopProxyConfig,
  DesktopWebServerStatus,
  LocalNetworkInterface,
  ProxyMode,
} from '../types';

export const ConnectionView: React.FC = () => {
  const {
    appMode,
    gasUrl,
    isGasUrlLocked,
    setGasUrl,
    isOnline,
    deviceOnline,
    forceOffline,
    setForceOffline,
    autoSyncEnabled,
    toggleAutoSync,
    syncIntervalSec,
    setSyncIntervalSec,
    requestTimeoutSec,
    setRequestTimeoutSec,
    lastSyncedAt,
    pendingSyncCount,
    refreshing,
    refreshData,
    retrySync,
  } = useApp();

  const isDesktop = isDesktopRuntime();
  const hasDesktopNetworkApi =
    typeof window !== 'undefined' &&
    Boolean(window.desktopAPI?.getNetworkInfo && window.desktopAPI?.setProxy);
  const hasDesktopWebServerApi =
    typeof window !== 'undefined' &&
    Boolean(window.desktopAPI?.getNetworkInfo && window.desktopAPI?.setWebServer);

  // 雲端 Ping 診斷狀態
  const [pinging, setPinging] = useState<boolean>(false);
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
    serverTime?: string;
  } | null>(null);

  // GAS 後端網址設定
  const [urlInput, setUrlInput] = useState<string>(gasUrl);
  const [applyingUrl, setApplyingUrl] = useState<boolean>(false);
  const [urlApplyResult, setUrlApplyResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showWizard, setShowWizard] = useState<boolean>(false);
  const [showOfflineModal, setShowOfflineModal] = useState<boolean>(false);
  const [syncingNow, setSyncingNow] = useState<boolean>(false);

  // 桌面版 Proxy 與本機網卡資訊
  const [interfaces, setInterfaces] = useState<LocalNetworkInterface[]>([]);
  const [proxyMode, setProxyMode] = useState<ProxyMode>('system');
  const [proxyRules, setProxyRules] = useState<string>('');
  const [loadingNetInfo, setLoadingNetInfo] = useState<boolean>(false);
  const [savingProxy, setSavingProxy] = useState<boolean>(false);
  const [proxyFeedback, setProxyFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Web 網頁端連線資料與內建 Web 伺服器設定
  const [webServer, setWebServer] = useState<DesktopWebServerStatus | null>(null);
  const [httpsPortInput, setHttpsPortInput] = useState<string>('5173');
  const [httpPortInput, setHttpPortInput] = useState<string>('5174');
  const [savingWebServer, setSavingWebServer] = useState<boolean>(false);
  const [webServerFeedback, setWebServerFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setUrlInput(gasUrl);
  }, [gasUrl]);

  const loadDesktopNetworkInfo = useCallback(async () => {
    if (!window.desktopAPI?.getNetworkInfo) return;
    setLoadingNetInfo(true);
    try {
      const info = await window.desktopAPI.getNetworkInfo();
      setInterfaces(Array.isArray(info.interfaces) ? info.interfaces : []);
      setProxyMode(info.proxyConfig?.mode || 'system');
      setProxyRules(info.proxyConfig?.proxyRules || '');
      if (info.webServer) {
        setWebServer(info.webServer);
        setHttpsPortInput(String(info.webServer.httpsPort));
        setHttpPortInput(String(info.webServer.httpPort));
      }
    } catch {
      // ignore IPC errors
    } finally {
      setLoadingNetInfo(false);
    }
  }, []);

  useEffect(() => {
    if (hasDesktopNetworkApi) {
      loadDesktopNetworkInfo();
    }
  }, [hasDesktopNetworkApi, loadDesktopNetworkInfo]);

  const urlWarning = useMemo(() => {
    const trimmed = urlInput.trim();
    if (!trimmed || isGasUrlLocked) return '';
    if (trimmed.includes('docs.google.com/spreadsheets')) {
      return '貼上的似乎是 Google 試算表網址，請改用 Apps Script 部署後的「網頁應用程式網址」(.../exec)。';
    }
    if (trimmed.endsWith('/dev')) {
      return '偵測到結尾為 /dev（僅限本人測試用）。正式環境請貼上正式部署產生的 /exec 網址。';
    }
    if (!trimmed.startsWith('https://script.google.com/')) {
      return '提醒：標準 GAS Web App 網址通常以 https://script.google.com/macros/s/.../exec 開頭。';
    }
    return '';
  }, [urlInput, isGasUrlLocked]);

  const handlePingDiagnostics = async () => {
    setPinging(true);
    setPingResult(null);
    try {
      const res = await pingGasEndpoint(gasUrl, { bypassForceOffline: true });
      setPingResult({
        ok: true,
        message: res.message,
        latencyMs: res.latencyMs,
        serverTime: res.serverTime,
      });
    } catch (err) {
      setPingResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Ping 測試失敗',
      });
    } finally {
      setPinging(false);
    }
  };

  const handleSyncNow = async () => {
    if (!isOnline) {
      alert(
        forceOffline
          ? '目前處於「手動強制離線作業模式」，請先關閉該開關再執行同步。'
          : '目前裝置無網路連線，無法立即同步。'
      );
      return;
    }
    setSyncingNow(true);
    try {
      if (pendingSyncCount > 0) {
        await retrySync();
      } else {
        await refreshData(false);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : '同步失敗');
    } finally {
      setSyncingNow(false);
    }
  };

  const handleApplyGasUrl = async () => {
    const clean = urlInput.trim();
    if (!clean) {
      setUrlApplyResult({ ok: false, msg: '請先輸入 GAS Web App 網址' });
      return;
    }
    setApplyingUrl(true);
    setUrlApplyResult(null);
    try {
      const res = await pingGasEndpoint(clean, { bypassForceOffline: true });
      setGasUrl(clean);
      setUrlApplyResult({
        ok: true,
        msg: `驗證成功（延遲 ${res.latencyMs} ms），已儲存並套用新的後端網址`,
      });
      if (!forceOffline && deviceOnline) {
        await refreshData(true).catch(() => {});
      }
    } catch (err) {
      setUrlApplyResult({
        ok: false,
        msg: err instanceof Error ? err.message : '連線測試失敗，未變更原網址',
      });
    } finally {
      setApplyingUrl(false);
    }
  };

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.desktopAPI?.setProxy) return;
    if (proxyMode === 'fixed_servers' && !proxyRules.trim()) {
      setProxyFeedback({ ok: false, msg: '選擇自訂 Proxy 時請輸入伺服器位址與連接埠' });
      return;
    }
    setSavingProxy(true);
    setProxyFeedback(null);
    try {
      const payload: DesktopProxyConfig = {
        mode: proxyMode,
        proxyRules: proxyRules.trim(),
      };
      const saved = await window.desktopAPI.setProxy(payload);
      setProxyMode(saved.mode);
      setProxyRules(saved.proxyRules);
      setProxyFeedback({ ok: true, msg: '已儲存並即時套用代理伺服器設定' });
    } catch (err) {
      setProxyFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Proxy 設定套用失敗',
      });
    } finally {
      setSavingProxy(false);
    }
  };

  const copyUrl = async (text: string, key: string) => {
    let copied = false;
    if (typeof window !== 'undefined' && window.desktopAPI?.copyText) {
      try {
        copied = await window.desktopAPI.copyText(text);
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const openUrl = async (url: string) => {
    if (typeof window !== 'undefined' && window.desktopAPI?.openExternal) {
      await window.desktopAPI.openExternal(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleToggleWebServer = async () => {
    if (!window.desktopAPI?.setWebServer || !webServer) return;
    const httpsPort = Number(httpsPortInput) || webServer.httpsPort;
    const httpPort = Number(httpPortInput) || webServer.httpPort;
    setSavingWebServer(true);
    setWebServerFeedback(null);
    try {
      const next = await window.desktopAPI.setWebServer({
        enabled: !webServer.enabled,
        httpsPort,
        httpPort,
      });
      setWebServer(next);
      setWebServerFeedback({
        ok: !next.error,
        msg: next.error
          ? next.error
          : next.enabled
          ? '已啟動內建 Web 網頁伺服器'
          : '已停用內建 Web 網頁伺服器',
      });
    } catch (err) {
      setWebServerFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : '變更 Web 伺服器狀態失敗',
      });
    } finally {
      setSavingWebServer(false);
    }
  };

  const handleSaveWebPorts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.desktopAPI?.setWebServer) return;
    const httpsPort = Number(httpsPortInput);
    const httpPort = Number(httpPortInput);
    if (
      !Number.isInteger(httpsPort) ||
      httpsPort < 1024 ||
      httpsPort > 65535 ||
      !Number.isInteger(httpPort) ||
      httpPort < 1024 ||
      httpPort > 65535
    ) {
      setWebServerFeedback({ ok: false, msg: '連接埠請輸入 1024 至 65535 之間的整數' });
      return;
    }
    if (httpsPort === httpPort) {
      setWebServerFeedback({ ok: false, msg: 'HTTPS 與 HTTP 連接埠不可相同' });
      return;
    }
    setSavingWebServer(true);
    setWebServerFeedback(null);
    try {
      const next = await window.desktopAPI.setWebServer({
        enabled: webServer ? webServer.enabled : true,
        httpsPort,
        httpPort,
      });
      setWebServer(next);
      setHttpsPortInput(String(next.httpsPort));
      setHttpPortInput(String(next.httpPort));
      setWebServerFeedback({
        ok: !next.error,
        msg: next.error || '已儲存連接埠並重啟內建 Web 服務',
      });
    } catch (err) {
      setWebServerFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : '套用 Web 連接埠失敗',
      });
    } finally {
      setSavingWebServer(false);
    }
  };

  const isWebHttpsProtocol = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const currentWebBaseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const currentWebHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const currentWebPort =
    typeof window !== 'undefined'
      ? window.location.port || (isWebHttpsProtocol ? '443' : '80')
      : '';
  const supportsBrowserOfflineCache =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'indexedDB' in window;
  const quickShareWebUrl =
    appMode === 'live' && gasUrl.startsWith('https://') && currentWebBaseUrl
      ? `${currentWebBaseUrl}?gas=${encodeURIComponent(gasUrl)}`
      : '';

  const connectionBadge = !deviceOnline
    ? {
        label: '裝置無網路連線',
        cls: 'bg-red-100 text-red-800 border-red-300',
        icon: <WifiOff className="h-4 w-4 text-red-600" />,
      }
    : forceOffline
    ? {
        label: '手動強制離線中',
        cls: 'bg-amber-100 text-amber-900 border-amber-300',
        icon: <WifiOff className="h-4 w-4 text-amber-700" />,
      }
    : {
        label: '線上連線正常',
        cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        icon: <Wifi className="h-4 w-4 text-emerald-700" />,
      };

  return (
    <div className="space-y-4">
      {/* 卡片 1：網路與雲端連線狀態診斷 */}
      <section className="rounded-2xl bg-white p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
              <Wifi className="h-5 w-5 text-sky-600" />
              連線與網路設定（系統管理員）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              管理雲端資料庫連線狀態、離線同步策略、Google Apps Script API 位址與桌面端代理伺服器。
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-black ${connectionBadge.cls}`}
          >
            {connectionBadge.icon}
            {connectionBadge.label}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Laptop className="h-3.5 w-3.5 text-sky-600" />
              執行環境
            </div>
            <div className="mt-1 text-sm font-black text-slate-900">
              {isDesktop ? 'Windows 桌面版 (.exe)' : 'Web 瀏覽器'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Server className="h-3.5 w-3.5 text-indigo-600" />
              資料模式
            </div>
            <div className="mt-1 text-sm font-black text-slate-900">
              {appMode === 'test' ? '測試模式 (TEST)' : '正式環境 (LIVE)'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Clock className="h-3.5 w-3.5 text-emerald-600" />
              最近雲端同步
            </div>
            <div className="mt-1 text-sm font-black text-slate-900">
              {lastSyncedAt || '尚未同步'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <HardDrive className="h-3.5 w-3.5 text-amber-600" />
              離線待補同步佇列
            </div>
            <div className="mt-1 text-sm font-black text-slate-900">
              {pendingSyncCount} 筆待同步
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handlePingDiagnostics}
            disabled={pinging || !gasUrl}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Activity className="h-4 w-4 text-sky-400" />
            {pinging ? 'Ping 測試中...' : 'Ping 測試雲端連線與延遲'}
          </button>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncingNow || refreshing}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-black text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 text-sky-600 ${syncingNow || refreshing ? 'animate-spin' : ''}`}
            />
            {syncingNow || refreshing ? '同步中...' : '立即同步雲端資料'}
          </button>

          <button
            type="button"
            onClick={() => setShowOfflineModal(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 px-4 text-xs font-black text-amber-900 hover:bg-amber-100"
          >
            <HardDrive className="h-4 w-4" />
            檢視離線待同步佇列 ({pendingSyncCount})
          </button>
        </div>

        {pingResult && (
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              pingResult.ok
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 font-black text-sm">
              {pingResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-red-600" />
              )}
              <span>{pingResult.ok ? `連線成功：${pingResult.message}` : `連線失敗：${pingResult.message}`}</span>
              {typeof pingResult.latencyMs === 'number' && (
                <span className="rounded-md bg-white px-2 py-0.5 text-xs font-mono text-emerald-800 border border-emerald-200">
                  延遲 {pingResult.latencyMs} ms
                </span>
              )}
              {pingResult.serverTime && (
                <span className="text-xs font-semibold text-emerald-800">
                  伺服器時間：{pingResult.serverTime}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 卡片 1.5：Web 網頁端連線資料 */}
      <section className="rounded-2xl bg-white p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <MonitorSmartphone className="h-5 w-5 text-sky-600" />
              Web 網頁端連線資料
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasDesktopWebServerApi
                ? '提供手機／平板／其他電腦瀏覽器透過同一區域網路連線使用網頁版系統（已自動共享 Google Sheets 設定）。'
                : '檢視目前網頁版連線網址、HTTPS 相機掃碼支援狀態與快速分享連結。'}
            </p>
          </div>

          {hasDesktopWebServerApi && webServer && (
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${
                  webServer.running
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-slate-100 text-slate-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    webServer.running ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                {webServer.running ? 'Web 服務運行中' : 'Web 服務已停用'}
              </span>
              <button
                type="button"
                onClick={loadDesktopNetworkInfo}
                disabled={loadingNetInfo}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingNetInfo ? 'animate-spin' : ''}`} />
                重新整理網址
              </button>
            </div>
          )}
        </div>

        {hasDesktopWebServerApi ? (
          <div className="space-y-4">
            {/* 桌面版內建 Web 伺服器開關與連接埠設定 */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div
                className={`lg:col-span-5 rounded-xl border-2 p-3.5 flex items-center justify-between gap-3 transition ${
                  webServer?.enabled
                    ? 'border-sky-300 bg-sky-50/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div>
                  <div className="text-sm font-black text-slate-900">啟用內建 Web 網頁伺服器</div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    關閉後僅本機桌面視窗可用，區網瀏覽器將無法連線。
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(webServer?.enabled)}
                  disabled={savingWebServer || !webServer}
                  onClick={handleToggleWebServer}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                    webServer?.enabled ? 'bg-sky-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                      webServer?.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <form
                onSubmit={handleSaveWebPorts}
                className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-black text-slate-700">
                      HTTPS 連接埠（支援手機／電腦相機掃碼）
                    </label>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={httpsPortInput}
                      onChange={(e) => {
                        setHttpsPortInput(e.target.value);
                        setWebServerFeedback(null);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-black text-slate-700">
                      HTTP 連接埠（一般瀏覽器／掃描槍免憑證提示）
                    </label>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={httpPortInput}
                      onChange={(e) => {
                        setHttpPortInput(e.target.value);
                        setWebServerFeedback(null);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={savingWebServer}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingWebServer ? '重啟服務中...' : '套用連接埠並重啟 Web 服務'}
                  </button>
                  {webServerFeedback && (
                    <span
                      className={`text-xs font-bold ${
                        webServerFeedback.ok ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {webServerFeedback.msg}
                    </span>
                  )}
                </div>
              </form>
            </div>

            {/* 自動共享 GAS 設定狀態 */}
            <div
              className={`rounded-xl border p-3 text-xs flex items-center gap-2 ${
                gasUrl
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${
                  gasUrl ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              <span className="font-semibold">
                {gasUrl
                  ? '已自動同步目前 Google Sheets 後端設定至 Web 端，其他裝置開啟下方網址即可直接輸入帳號密碼登入。'
                  : '尚未綁定 Google Sheets 後端網址，請先完成「Google Sheets / Apps Script 後端連線設定」後，Web 端即可自動帶入。'}
              </span>
            </div>

            {webServer?.error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
                Web 服務啟動提示：{webServer.error}
              </div>
            )}

            {webServer?.running && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {/* HTTPS 連線網址 */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-emerald-900">
                    <Lock className="h-4 w-4 text-emerald-600" />
                    HTTPS 安全連線網址（手機相機掃碼推薦 · 連接埠 {webServer.activeHttpsPort}）
                  </div>
                  <div className="space-y-2">
                    {webServer.httpsUrls.map((url) => {
                      const isLocal = url.includes('localhost');
                      const keyCopy = `https-${url}`;
                      const keyGas = `https-gas-${url}`;
                      const withGas =
                        gasUrl.startsWith('https://')
                          ? `${url}/?gas=${encodeURIComponent(gasUrl)}`
                          : '';
                      return (
                        <div
                          key={url}
                          className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${
                                  isLocal
                                    ? 'bg-slate-200 text-slate-700'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {isLocal ? '本機' : '區網 / 跨裝置'}
                              </span>
                              <span className="font-mono text-xs font-bold text-slate-900 truncate">
                                {url}
                              </span>
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyUrl(url, keyCopy)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                            >
                              {copiedKey === keyCopy ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  已複製
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  複製網址
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openUrl(url)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              開啟
                            </button>
                            {withGas && (
                              <button
                                type="button"
                                onClick={() => copyUrl(withGas, keyGas)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                              >
                                {copiedKey === keyGas ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-600" />
                                    已複製帶參數連結
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    複製帶參數連結 (?gas=)
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* HTTP 連線網址 */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                    <Globe className="h-4 w-4 text-sky-600" />
                    HTTP 一般連線網址（電腦瀏覽器／實體掃描槍 · 連接埠 {webServer.activeHttpPort}）
                  </div>
                  <div className="space-y-2">
                    {webServer.httpUrls.map((url) => {
                      const isLocal = url.includes('localhost');
                      const keyCopy = `http-${url}`;
                      return (
                        <div
                          key={url}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${
                                isLocal
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {isLocal ? '本機' : '區網'}
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-900 truncate">
                              {url}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyUrl(url, keyCopy)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                            >
                              {copiedKey === keyCopy ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  已複製
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  複製網址
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openUrl(url)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              開啟
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1 leading-relaxed">
              <p>
                1. 手機首次開啟自簽 <code className="font-bold">https://</code> 網址時若出現憑證警告，點擊瀏覽器「進階 → 繼續前往」即可正常啟用裝置相機掃描條碼。
              </p>
              <p>
                2. 請確認手機或其他電腦位於同一區域網路，且 Windows 防火牆已允許本程式接收區域網路連線。
              </p>
            </div>
          </div>
        ) : (
          /* Web 瀏覽器端顯示目前站台連線資料 */
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2">
                <div className="text-xs font-bold text-slate-500">目前 Web 網址</div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900 break-all">
                    {currentWebBaseUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyUrl(currentWebBaseUrl, 'web-base-url')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === 'web-base-url' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        已複製
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        複製網址
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-bold text-slate-500">連線協定與相機支援</div>
                <div className="mt-1 text-xs font-black text-slate-900">
                  {isWebHttpsProtocol
                    ? 'HTTPS 加密連線（支援相機掃碼）'
                    : 'HTTP 一般連線（僅 localhost 支援相機，跨裝置掃碼請改連 HTTPS）'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-bold text-slate-500">主機位址 / 連接埠</div>
                <div className="mt-1 font-mono text-sm font-black text-slate-900">
                  {currentWebHostname} : {currentWebPort}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                  離線快取：{supportsBrowserOfflineCache ? 'PWA + IndexedDB 已就緒' : '僅基本暫存'}
                </div>
              </div>
            </div>

            {quickShareWebUrl && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-sky-950">
                      免設定快速連線網址（自動帶入 Google Sheets 後端設定）
                    </div>
                    <p className="text-[11px] text-sky-800">
                      分享此連結給其他手機或電腦開啟，即可略過後端網址設定，直接輸入帳號密碼登入。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl(quickShareWebUrl, 'web-quick-share')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-black text-white hover:bg-sky-500"
                  >
                    {copiedKey === 'web-quick-share' ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        已複製免設定 Web 網址
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        複製免設定 Web 網址
                      </>
                    )}
                  </button>
                </div>
                <div className="rounded-lg border border-sky-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-700 break-all">
                  {quickShareWebUrl}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
              <div className="font-black text-slate-900">
                手機端安裝方式（iOS / Android 共用此網站，4G/5G 直連 GAS）
              </div>
              <p>
                <strong>iPhone / iPad：</strong>Safari 開啟上述網址 → 分享 → 「加入主畫面」。
                <strong className="ml-2">Android：</strong>Chrome 開啟上述網址 → 「安裝應用程式 / 加到主畫面」。
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 卡片 2：網路同步與離線作業策略 */}
      <section className="rounded-2xl bg-white p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
          <Cloud className="h-5 w-5 text-sky-600" />
          網路同步與離線作業策略
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* 手動強制離線作業開關 */}
          <div
            className={`rounded-xl border-2 p-4 flex items-center justify-between gap-3 transition ${
              forceOffline
                ? 'border-amber-400 bg-amber-50/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="space-y-1">
              <div className="text-sm font-black text-slate-900">手動強制離線作業模式</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                在地下室或 Wi-Fi 訊號微弱時可手動開啟，所有盤點與編輯會先安全暫存於本機；關閉後將自動補同步所有暫存異動。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={forceOffline}
              onClick={() => setForceOffline(!forceOffline)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                forceOffline ? 'bg-amber-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                  forceOffline ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* 背景自動即時同步開關 */}
          <div
            className={`rounded-xl border-2 p-4 flex items-center justify-between gap-3 transition ${
              autoSyncEnabled
                ? 'border-emerald-300 bg-emerald-50/60'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="space-y-1">
              <div className="text-sm font-black text-slate-900">背景自動即時同步</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                開啟後於視窗前景定時向雲端拉取最新清冊與盤點紀錄，確保多人協作即時一致；關閉則僅手動重新整理或送出異動時同步。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoSyncEnabled}
              onClick={toggleAutoSync}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                autoSyncEnabled ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                  autoSyncEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-black text-slate-700">
              背景自動同步間隔
            </label>
            <select
              value={syncIntervalSec}
              onChange={(e) => setSyncIntervalSec(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
            >
              <option value={5}>每 5 秒（高頻即時協作）</option>
              <option value={10}>每 10 秒（預設建議）</option>
              <option value={30}>每 30 秒（標準省流）</option>
              <option value={60}>每 60 秒（低頻背景同步）</option>
              <option value={300}>每 300 秒（5 分鐘）</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-black text-slate-700">
              API 網路請求逾時時間
            </label>
            <select
              value={requestTimeoutSec}
              onChange={(e) => setRequestTimeoutSec(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
            >
              <option value={10}>10 秒（快速切換離線暫存）</option>
              <option value={20}>20 秒（預設建議）</option>
              <option value={30}>30 秒（較慢網路環境）</option>
              <option value={60}>60 秒（大量資料或照片上傳）</option>
            </select>
          </div>
        </div>
      </section>

      {/* 卡片 3：Google Sheets / Apps Script 後端連線設定 */}
      <section className="rounded-2xl bg-white p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Globe className="h-5 w-5 text-sky-600" />
              Google Sheets / Apps Script 後端連線設定
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              檢視或變更目前綁定的 GAS Web App URL，或重新啟動初始化精靈建立新的試算表與腳本。
            </p>
          </div>

          {!isGasUrlLocked && (
            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 text-xs font-black text-sky-900 hover:bg-sky-100"
            >
              <Sparkles className="h-4 w-4 text-sky-600" />
              開啟 Google Sheets / GAS 初始化設定精靈
            </button>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="font-bold text-slate-500">目前使用中的後端 API 位址：</div>
          <div className="mt-1 break-all font-mono font-bold text-slate-900">
            {gasUrl || '(尚未設定)'}
          </div>
        </div>

        {isGasUrlLocked ? (
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-slate-500" />
            <span>
              {appMode === 'test'
                ? '目前處於本機測試模式 (TEST)，後端位址鎖定為測試環境，不可於介面修改。'
                : '此 Web 站台已透過伺服器環境變數鎖定後端 API 位址；若需變更請修改伺服器環境設定並重新建置，或使用桌面可攜版獨立設定。'}
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-black text-slate-700">
                變更 GAS Web App 網址 (https://script.google.com/macros/s/.../exec)
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setUrlApplyResult(null);
                }}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {urlWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>{urlWarning}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleApplyGasUrl}
                disabled={applyingUrl || !urlInput.trim()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Wifi className="h-4 w-4 text-sky-400" />
                {applyingUrl ? '驗證並套用中...' : '測試並套用連線網址'}
              </button>

              {urlApplyResult && (
                <span
                  className={`text-xs font-bold ${
                    urlApplyResult.ok ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {urlApplyResult.msg}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 卡片 4：代理伺服器 (Proxy) 與本機網路介面 */}
      <section className="rounded-2xl bg-white p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Network className="h-5 w-5 text-sky-600" />
              代理伺服器 (Proxy) 與本機網路介面
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              供內部企業／校園網路需要透過 HTTP/HTTPS Proxy 連外，或檢視本機目前網路卡 IP 位址使用。
            </p>
          </div>

          {hasDesktopNetworkApi && (
            <button
              type="button"
              onClick={loadDesktopNetworkInfo}
              disabled={loadingNetInfo}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingNetInfo ? 'animate-spin' : ''}`} />
              重新偵測網卡
            </button>
          )}
        </div>

        {!hasDesktopNetworkApi ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            目前於標準 Web 瀏覽器環境執行，代理伺服器 (Proxy) 與本機網路介面自動跟隨您的作業系統及瀏覽器網路設定。若需於本系統內獨立指定 Proxy 與檢視網卡資訊，請使用 Windows 桌面版 (.exe)。
          </div>
        ) : (
          <div className="space-y-4">
            {/* 本機 IPv4 網卡清單 */}
            <div className="space-y-2">
              <div className="text-xs font-black text-slate-700">偵測到的本機 IPv4 網路介面：</div>
              {interfaces.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  目前未偵測到作用中的外部 IPv4 網路介面
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {interfaces.map((iface) => (
                    <div
                      key={`${iface.name}-${iface.address}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-0.5"
                    >
                      <div className="font-black text-slate-900 truncate">{iface.name}</div>
                      <div className="font-mono font-bold text-sky-700">{iface.address}</div>
                      {iface.netmask && (
                        <div className="text-[11px] text-slate-500">子網路遮罩：{iface.netmask}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Proxy 設定表單 */}
            <form onSubmit={handleSaveProxy} className="space-y-3 border-t border-slate-200 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    Proxy 連線模式
                  </label>
                  <select
                    value={proxyMode}
                    onChange={(e) => {
                      setProxyMode(e.target.value as ProxyMode);
                      setProxyFeedback(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
                  >
                    <option value="system">跟隨系統預設 Proxy</option>
                    <option value="direct">直接連線 (不使用 Proxy)</option>
                    <option value="fixed_servers">自訂代理伺服器 Proxy</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    代理伺服器位址 (Proxy Rules)
                  </label>
                  <input
                    type="text"
                    disabled={proxyMode !== 'fixed_servers'}
                    value={proxyRules}
                    onChange={(e) => {
                      setProxyRules(e.target.value);
                      setProxyFeedback(null);
                    }}
                    placeholder="例如：http://proxy.example.com:3128"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={savingProxy}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingProxy ? '套用中...' : '儲存並套用 Proxy 設定'}
                </button>
                {proxyFeedback && (
                  <span
                    className={`text-xs font-bold ${
                      proxyFeedback.ok ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {proxyFeedback.msg}
                  </span>
                )}
              </div>
            </form>
          </div>
        )}
      </section>

      {showOfflineModal && (
        <OfflineQueueModal onClose={() => setShowOfflineModal(false)} />
      )}

      {showWizard && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900">
          <SetupWizard
            initialUrl={urlInput || gasUrl}
            canCancel={true}
            onComplete={(savedUrl) => {
              setUrlInput(savedUrl);
              setUrlApplyResult({ ok: true, msg: '設定精靈已完成並儲存新連線網址' });
              setShowWizard(false);
            }}
            onCancel={() => setShowWizard(false)}
          />
        </div>
      )}
    </div>
  );
};
