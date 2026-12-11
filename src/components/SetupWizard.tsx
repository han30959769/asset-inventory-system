import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Rocket,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import gasCodeRaw from '../../gas/Code.gs?raw';
import { useApp } from '../context/AppContext';
import { pingGasEndpoint } from '../services/api';

interface SetupWizardProps {
  initialUrl?: string;
  canCancel?: boolean;
  onComplete: (gasUrl: string) => void;
  onCancel?: () => void;
}

type WizardStep = 1 | 2 | 3 | 4;

const STEP_META: { step: WizardStep; title: string; subtitle: string }[] = [
  { step: 1, title: '建立試算表', subtitle: 'Google Sheets' },
  { step: 2, title: '貼上後端程式', subtitle: 'Apps Script' },
  { step: 3, title: '初始化與部署', subtitle: 'Web App API' },
  { step: 4, title: '連線測試', subtitle: '完成啟動' },
];

async function openExternalUrl(url: string): Promise<void> {
  if (typeof window !== 'undefined' && window.desktopAPI?.openExternal) {
    await window.desktopAPI.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && window.desktopAPI?.copyText) {
    try {
      const ok = await window.desktopAPI.copyText(text);
      if (ok) return true;
    } catch {
      // fall through to browser clipboard fallback
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea execCommand fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadGasCode(code: string): void {
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = 'Code.gs';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  initialUrl = '',
  canCancel = false,
  onComplete,
  onCancel,
}) => {
  const { setGasUrl } = useApp();

  const [step, setStep] = useState<WizardStep>(1);
  const [driveFolderId, setDriveFolderId] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [showCodePreview, setShowCodePreview] = useState<boolean>(false);

  const [checkedInit, setCheckedInit] = useState<boolean>(false);
  const [checkedDeploy, setCheckedDeploy] = useState<boolean>(false);

  const [urlInput, setUrlInput] = useState<string>(initialUrl);
  const [testing, setTesting] = useState<boolean>(false);
  const [testSuccessMsg, setTestSuccessMsg] = useState<string>('');
  const [testErrorMsg, setTestErrorMsg] = useState<string>('');

  const effectiveGasCode = useMemo(() => {
    const cleanId = driveFolderId.trim().replace(/['"\\r\n]/g, '');
    if (!cleanId) return gasCodeRaw;
    return gasCodeRaw.replace(
      "const DRIVE_FOLDER_ID = '';",
      `const DRIVE_FOLDER_ID = '${cleanId}';`
    );
  }, [driveFolderId]);

  const urlWarning = useMemo(() => {
    const trimmed = urlInput.trim();
    if (!trimmed) return '';
    if (trimmed.includes('docs.google.com/spreadsheets')) {
      return '您貼上的似乎是 Google 試算表的網址，請改貼 Apps Script 部署後產生的「網頁應用程式網址」(https://script.google.com/macros/s/.../exec)。';
    }
    if (trimmed.endsWith('/dev')) {
      return '偵測到結尾為 /dev（測試版網址僅限本人瀏覽器登入狀態使用）。請改用正式部署產生的 /exec 結尾網址，才不會被 CORS 或權限阻擋。';
    }
    if (!trimmed.startsWith('https://script.google.com/')) {
      return '提醒：標準 GAS Web App 網址通常以 https://script.google.com/macros/s/.../exec 開頭。';
    }
    return '';
  }, [urlInput]);

  const handleCopyCode = async () => {
    const ok = await copyToClipboard(effectiveGasCode);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2600);
    } else {
      alert('無法自動複製，請展開下方程式碼預覽手動全選複製，或點「下載 Code.gs 檔案」。');
    }
  };

  const handleTestAndSave = async () => {
    const clean = urlInput.trim();
    if (!clean) {
      setTestErrorMsg('請先貼上 GAS Web App 網址');
      return;
    }
    setTesting(true);
    setTestErrorMsg('');
    setTestSuccessMsg('');
    try {
      const res = await pingGasEndpoint(clean);
      setGasUrl(clean);
      setTestSuccessMsg(res.message || 'GAS Asset Inventory API Ready');
    } catch (err) {
      setTestErrorMsg(
        err instanceof Error ? err.message : '連線失敗，請檢查網址與 GAS 部署權限設定'
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-3xl space-y-5">
        {/* 頂部標題與快速跳轉 */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500 text-slate-950 shadow-lg shrink-0">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                首次使用初始化設定精靈
              </h1>
              <p className="text-xs sm:text-sm text-slate-300">
                依照 4 個步驟建立您的專屬 Google Sheets 資料庫與 Apps Script 後端 API
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {step !== 4 && (
              <button
                type="button"
                onClick={() => setStep(4)}
                className="rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition"
              >
                已有 GAS 網址？直接跳至連線測試 →
              </button>
            )}
            {canCancel && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition"
              >
                返回登入畫面
              </button>
            )}
          </div>
        </div>

        {/* 步驟進度列 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STEP_META.map((item) => {
            const isActive = step === item.step;
            const isCompleted = step > item.step || (item.step === 4 && Boolean(testSuccessMsg));
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setStep(item.step)}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  isActive
                    ? 'border-sky-400 bg-white text-slate-900 shadow-lg'
                    : isCompleted
                    ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-100 hover:bg-emerald-900/50'
                    : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                    isActive
                      ? 'bg-sky-500 text-slate-950'
                      : isCompleted
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {isCompleted && !isActive ? <Check className="h-4 w-4" /> : item.step}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">{item.title}</div>
                  <div
                    className={`text-[11px] truncate ${
                      isActive ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 步驟主卡片 */}
        <div className="rounded-2xl bg-white p-5 sm:p-7 shadow-2xl space-y-5">
          {/* STEP 1: 建立 Google Sheets */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    步驟 1：建立免費的 Google 試算表資料庫
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    本系統直接將 Google Sheets 作為雲端資料庫，無需架設額外伺服器。所有財產清冊、盤點紀錄與帳號皆保存在您的 Google 雲端硬碟中。
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                <ol className="list-decimal list-inside space-y-2 text-sm text-slate-800 leading-relaxed">
                  <li>
                    點擊下方按鈕，於瀏覽器登入您的 Google 帳號並自動建立一張全新的試算表（也可以開啟您既有的空白試算表）。
                  </li>
                  <li>
                    建議點擊試算表左上角將檔案重新命名，例如：
                    <code className="mx-1 rounded bg-white px-2 py-0.5 font-bold text-emerald-900 border border-emerald-200">
                      單位財產盤點資料庫
                    </code>
                    。
                  </li>
                  <li>
                    工作表欄位稍後將由腳本<strong>一鍵自動產生</strong>，您不需要手動建立標題列。
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={() => openExternalUrl('https://sheets.new')}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow hover:bg-emerald-500 transition"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  開啟 Google Sheets 建立新試算表
                  <ExternalLink className="h-4 w-4 opacity-80" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: 建立 Apps Script 與貼上 Code.gs */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Code2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    步驟 2：開啟 Apps Script 並貼上後端程式碼
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    在剛才建立的試算表內綁定後端 API 程式，讓本系統能讀寫資料並自動處理多人同步鎖定。
                  </p>
                </div>
              </div>

              {/* 選填：Google Drive 照片資料夾 ID */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                  <FolderOpen className="h-4 w-4 text-amber-600" />
                  Google Drive 存證照片資料夾 ID（選填，留空則自動建立）
                </label>
                <input
                  type="text"
                  value={driveFolderId}
                  onChange={(e) => setDriveFolderId(e.target.value)}
                  placeholder="留空即可：首次上傳照片會自動於雲端硬碟建立「財產盤點系統_照片庫」"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500">
                  若您已有專屬資料夾，可貼上資料夾網址末段 ID，下方複製出的程式碼會自動帶入該設定。
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black shadow transition ${
                    copiedCode
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-4 w-4" />
                      已複製完整 Code.gs！（共 {effectiveGasCode.split('\n').length} 行）
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="h-4 w-4 text-sky-400" />
                      一鍵複製完整 Code.gs 程式碼
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => downloadGasCode(effectiveGasCode)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-xs font-black text-slate-800 hover:bg-slate-50 transition"
                >
                  <Download className="h-4 w-4 text-slate-600" />
                  下載 Code.gs 檔案
                </button>

                <button
                  type="button"
                  onClick={() => setShowCodePreview((v) => !v)}
                  className="text-xs font-bold text-sky-700 hover:underline ml-auto"
                >
                  {showCodePreview ? '隱藏程式碼預覽' : '檢視程式碼內容'}
                </button>
              </div>

              {showCodePreview && (
                <pre className="max-h-56 overflow-auto rounded-xl bg-slate-950 p-3.5 text-[11px] leading-relaxed text-slate-200 font-mono">
                  {effectiveGasCode}
                </pre>
              )}

              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-2 text-sm text-slate-800">
                <p className="font-black text-sky-950">接下來請在 Google 試算表中操作：</p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    點擊試算表上方選單：<strong>「擴充功能」→「Apps Script」</strong>，會開啟新分頁。
                  </li>
                  <li>
                    將編輯器內預設的{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 text-xs font-bold border border-sky-200">
                      function myFunction() {'{}'}
                    </code>{' '}
                    全部刪除清空。
                  </li>
                  <li>
                    貼上剛剛複製的完整程式碼，按{' '}
                    <kbd className="rounded bg-white px-1.5 py-0.5 text-xs font-bold border border-slate-300">
                      Ctrl + S
                    </kbd>{' '}
                    儲存專案（可將專案命名為「財產盤點後端」）。
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* STEP 3: 初始化工作表與部署 Web App */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <Rocket className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    步驟 3：初始化工作表並部署為 Web App
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    完成這兩項設定後，Google Sheets 就會建立所有欄位並開放 API 網址供系統連線。
                  </p>
                </div>
              </div>

              {/* 3-1 執行 setupSheets */}
              <div
                className={`rounded-xl border-2 p-4 space-y-2.5 transition ${
                  checkedInit
                    ? 'border-emerald-400 bg-emerald-50/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={checkedInit}
                    onChange={(e) => setCheckedInit(e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-black text-slate-900">
                    3-1. 執行 <code className="text-indigo-700">setupSheets</code> 初始化資料表與預設帳號
                  </span>
                </label>

                <ol className="list-decimal list-inside space-y-1.5 pl-7 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li>
                    在 Apps Script 編輯器上方工具列，確認選擇函式為{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 font-bold border border-slate-200">
                      setupSheets
                    </code>
                    ，點擊<strong>「執行」</strong>。
                  </li>
                  <li>
                    首次執行會跳出授權提示：點擊<strong>「審查權限」</strong>→ 選擇您的 Google 帳號 →
                    若看到未驗證警告請點左下角<strong>「進階」</strong>→ 點擊<strong>「前往...（不安全）」</strong>→ 點擊<strong>「允許」</strong>。
                  </li>
                  <li>
                    回到 Google 試算表確認已自動建立{' '}
                    <code className="font-bold">Assets</code>、
                    <code className="font-bold">Inventory_Logs</code>、
                    <code className="font-bold">Users</code>、
                    <code className="font-bold">Buildings</code>、
                    <code className="font-bold">Locations</code> 五張工作表，並已寫入預設帳號（管理員{' '}
                    <code className="font-bold text-slate-900">admin / 1234</code>、盤點員{' '}
                    <code className="font-bold text-slate-900">scanner / 0000</code>）。
                  </li>
                </ol>
              </div>

              {/* 3-2 部署 Web App */}
              <div
                className={`rounded-xl border-2 p-4 space-y-2.5 transition ${
                  checkedDeploy
                    ? 'border-emerald-400 bg-emerald-50/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={checkedDeploy}
                    onChange={(e) => setCheckedDeploy(e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-black text-slate-900">
                    3-2. 部署為「網頁應用程式 (Web App)」並取得 API 網址
                  </span>
                </label>

                <ol className="list-decimal list-inside space-y-1.5 pl-7 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li>
                    點擊 Apps Script 右上角藍色<strong>「部署」</strong>→<strong>「新增部署作業」</strong>。
                  </li>
                  <li>
                    左側齒輪類型選擇<strong>「網頁應用程式 (Web app)」</strong>。
                  </li>
                  <li>
                    <strong>執行身分：</strong>選擇<strong>「我 (Me)」</strong>。
                  </li>
                  <li>
                    <strong>誰可以存取：</strong>務必選擇
                    <span className="mx-1 rounded bg-amber-100 px-1.5 py-0.5 font-black text-amber-900">
                      所有人 (Anyone)
                    </span>
                    （僅決定可呼叫 API，系統本身仍有獨立帳號密碼驗證）。
                  </li>
                  <li>
                    點擊「部署」，完成後複製產生的<strong>網頁應用程式網址</strong>（結尾必須是{' '}
                    <code className="font-bold">/exec</code>）。
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* STEP 4: 貼上網址並測試連線 */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Link2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    步驟 4：貼上 Web App 網址並測試連線
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    貼上剛部署完成的 <code className="font-bold">/exec</code> 網址，驗證成功後設定會自動儲存在本機，下次開啟無須重複設定。
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-black text-slate-700">
                  Google Apps Script Web App 網址
                </label>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setTestSuccessMsg('');
                    setTestErrorMsg('');
                  }}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-3 text-sm font-mono text-slate-900 focus:border-sky-500 focus:outline-none"
                />

                {urlWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{urlWarning}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleTestAndSave}
                    disabled={testing || !urlInput.trim()}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-50 transition"
                  >
                    <Wifi className="h-4 w-4 text-sky-400" />
                    {testing ? '正在連線驗證...' : '測試連線並儲存設定'}
                  </button>
                </div>
              </div>

              {testSuccessMsg && (
                <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-900 font-black text-sm">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    連線成功！{testSuccessMsg}
                  </div>
                  <div className="rounded-lg bg-white/90 border border-emerald-200 p-3 text-xs text-slate-700 space-y-1">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-sky-600" />
                      預設系統登入帳號提醒（首次登入後可於「帳號管理」修改密碼）：
                    </p>
                    <p>
                      管理員帳號：<code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">admin</code>
                      {' '}密碼：<code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">1234</code>
                    </p>
                    <p>
                      盤點員帳號：<code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">scanner</code>
                      {' '}密碼：<code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">0000</code>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onComplete(urlInput.trim())}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-lg hover:bg-emerald-500 transition"
                  >
                    完成設定，前往登入
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </div>
              )}

              {testErrorMsg && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-4 space-y-2 text-xs text-red-900">
                  <p className="font-black text-sm">連線失敗：{testErrorMsg}</p>
                  <ul className="list-disc list-inside space-y-1 text-red-800">
                    <li>請確認 GAS 部署時的「誰可以存取」已選為<strong>「所有人 (Anyone)」</strong>。</li>
                    <li>請確認貼上的網址結尾為 <strong>/exec</strong>（非 /dev 測試網址）。</li>
                    <li>若修改過 Code.gs 程式碼，請點「部署」→「管理部署作業」→ 建立「新版本」後再重新複製網址。</li>
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 底部上/下一步導覽按鈕 */}
          <div className="flex items-center justify-between border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : s))}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              上一步
            </button>

            <span className="text-xs font-bold text-slate-400">
              步驟 {step} / 4
            </span>

            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s < 4 ? ((s + 1) as WizardStep) : s))}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-600 px-5 text-xs font-black text-white hover:bg-sky-500"
              >
                下一步
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="w-[88px]" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
