import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Barcode, Camera, CameraOff, Flashlight, FlashlightOff, QrCode, RefreshCw } from 'lucide-react';

export type ScanFormatMode = 'qr' | 'barcode';

interface CameraScannerProps {
  onDetected: (code: string) => void;
  paused?: boolean;
}

const QR_FORMATS = [Html5QrcodeSupportedFormats.QR_CODE];
const BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
];

export const CameraScanner: React.FC<CameraScannerProps> = ({ onDetected, paused = false }) => {
  const [formatMode, setFormatMode] = useState<ScanFormatMode>('barcode');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [starting, setStarting] = useState<boolean>(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // 防止同一條碼在鏡頭前連續毫秒級重複觸發
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // ignore stop race conditions
    } finally {
      if (isMountedRef.current) {
        setIsScanning(false);
        setTorchOn(false);
        setTorchSupported(false);
      }
    }
  }, []);

  const startScanner = useCallback(
    async (targetFormat: ScanFormatMode, targetFacing: 'environment' | 'user') => {
      setErrorMsg('');
      setStarting(true);

      await stopScanner();
      if (!isMountedRef.current) return;

      const containerEl = document.getElementById('asset-qr-reader');
      if (!containerEl) {
        setStarting(false);
        return;
      }

      try {
        const formatsToSupport = targetFormat === 'qr' ? QR_FORMATS : BARCODE_FORMATS;
        const html5Qr = new Html5Qrcode('asset-qr-reader', {
          formatsToSupport,
          verbose: false,
        });
        scannerRef.current = html5Qr;

        await html5Qr.start(
          { facingMode: targetFacing },
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              if (targetFormat === 'qr') {
                const edge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.68);
                const size = Math.max(180, Math.min(edge, 300));
                return { width: size, height: size };
              }
              const width = Math.max(220, Math.floor(viewfinderWidth * 0.88));
              const height = Math.max(88, Math.min(116, Math.floor(viewfinderHeight * 0.34)));
              return { width, height };
            },
            aspectRatio: targetFormat === 'qr' ? 1.0 : 1.5,
          },
          (decodedText) => {
            if (pausedRef.current) return;
            const code = decodedText.trim();
            if (!code) return;
            const now = Date.now();
            if (lastCodeRef.current.code === code && now - lastCodeRef.current.at < 1800) {
              return;
            }
            lastCodeRef.current = { code, at: now };
            onDetectedRef.current(code);
          },
          () => {
            // 單幀未辨識到條碼屬正常現象，靜默忽略
          }
        );

        if (!isMountedRef.current) {
          await html5Qr.stop().catch(() => {});
          return;
        }

        setIsScanning(true);

        // 偵測裝置是否支援手電筒補光
        try {
          const caps = html5Qr.getRunningTrackCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(caps && caps.torch));
        } catch {
          setTorchSupported(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Permission') || msg.includes('NotAllowedError')) {
          setErrorMsg('無法取得相機權限，請在瀏覽器網址列允許相機存取權限後重試。');
        } else if (msg.includes('NotFoundError') || msg.includes('no camera')) {
          setErrorMsg('找不到可用的相機裝置，請改用「實體掃描槍 / 手動輸入」模式。');
        } else {
          setErrorMsg(`相機啟動失敗：${msg}（手機請確認使用 HTTPS 連線）`);
        }
      } finally {
        if (isMountedRef.current) {
          setStarting(false);
        }
      }
    },
    [stopScanner]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopScanner();
    };
  }, [stopScanner]);

  const handleToggleFormat = async (nextFormat: ScanFormatMode) => {
    if (nextFormat === formatMode) return;
    setFormatMode(nextFormat);
    if (isScanning) {
      await startScanner(nextFormat, facingMode);
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isScanning) {
      await startScanner(formatMode, nextFacing);
    }
  };

  const handleToggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !isScanning || !torchSupported) return;
    const next = !torchOn;
    try {
      await instance.applyVideoConstraints({
        advanced: [{ torch: next }] as unknown as MediaTrackConstraintSet[],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* 掃描格式切換開關：限定辨識格式大幅提升對焦速度與準確率 */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200 p-1.5">
        <button
          type="button"
          onClick={() => handleToggleFormat('barcode')}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-black transition ${
            formatMode === 'barcode'
              ? 'bg-slate-900 text-amber-300 shadow'
              : 'text-slate-700 hover:bg-slate-300/60'
          }`}
        >
          <Barcode className="h-5 w-5 shrink-0" />
          <span>僅掃描一維條碼</span>
        </button>

        <button
          type="button"
          onClick={() => handleToggleFormat('qr')}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-black transition ${
            formatMode === 'qr'
              ? 'bg-slate-900 text-sky-300 shadow'
              : 'text-slate-700 hover:bg-slate-300/60'
          }`}
        >
          <QrCode className="h-5 w-5 shrink-0" />
          <span>僅掃描 QR Code</span>
        </button>
      </div>

      {/* 相機取景區（一維條碼模式僅保留中央掃描帶，裁切上下多餘畫面節省空間） */}
      <div
        className={`relative overflow-hidden rounded-2xl bg-slate-950 border-2 border-slate-800 ${
          formatMode === 'barcode'
            ? isScanning
              ? 'h-[128px] sm:h-[144px]'
              : 'min-h-[168px]'
            : 'min-h-[260px] sm:min-h-[320px]'
        }`}
      >
        <div
          id="asset-qr-reader"
          className={`w-full flex items-center justify-center ${
            formatMode === 'barcode'
              ? isScanning
                ? 'absolute inset-x-0 top-1/2 -translate-y-1/2'
                : 'min-h-[168px]'
              : 'min-h-[260px] sm:min-h-[320px]'
          }`}
        />

        {isScanning && formatMode === 'barcode' && (
          <div className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 h-[2px] bg-amber-400/80 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
        )}

        {!isScanning && (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 text-center text-white ${
              formatMode === 'barcode' ? 'gap-2 p-4' : 'gap-3 p-6'
            }`}
          >
            <div
              className={`flex items-center justify-center rounded-full bg-slate-800 text-sky-400 ${
                formatMode === 'barcode' ? 'h-11 w-11' : 'h-16 w-16'
              }`}
            >
              <Camera className={formatMode === 'barcode' ? 'h-6 w-6' : 'h-8 w-8'} />
            </div>
            <div>
              <p className="font-black text-sm sm:text-base">
                目前模式：{formatMode === 'qr' ? '僅掃描 QR Code' : '僅掃描一維條碼 (Code128 / 39 / EAN)'}
              </p>
              <p className="mt-0.5 text-xs text-slate-300">
                點擊下方按鈕啟動裝置相機進行連續掃描
              </p>
            </div>
            <button
              type="button"
              onClick={() => startScanner(formatMode, facingMode)}
              disabled={starting}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm sm:text-base font-black text-slate-950 shadow-lg hover:bg-sky-400 active:scale-[0.98] disabled:opacity-60"
            >
              <Camera className="h-5 w-5" />
              {starting ? '正在開啟相機...' : '啟動相機掃描'}
            </button>
          </div>
        )}

        {isScanning && paused && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center pointer-events-none">
            <span className="rounded-full bg-amber-500 px-4 py-1 text-xs font-black text-slate-950 shadow">
              等待確認對話框處理中（掃描暫停）
            </span>
          </div>
        )}
      </div>

      {/* 相機控制工具列：停止 / 切換前後鏡頭 / 手電筒補光 */}
      {isScanning && (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={stopScanner}
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-100"
          >
            <CameraOff className="h-4 w-4" />
            關閉相機
          </button>

          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={starting}
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            {facingMode === 'environment' ? '切換前鏡' : '切換後鏡'}
          </button>

          <button
            type="button"
            onClick={handleToggleTorch}
            disabled={!torchSupported}
            className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-bold transition ${
              !torchSupported
                ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                : torchOn
                ? 'border-amber-500 bg-amber-400 text-slate-950'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
            {torchSupported ? (torchOn ? '關閉補光' : '手電筒') : '無補光燈'}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-bold text-red-700">
          {errorMsg}
        </div>
      )}
    </div>
  );
};
