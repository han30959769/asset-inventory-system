import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Keyboard,
  Lock,
  PlusCircle,
  ScanBarcode,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CameraScanner } from './CameraScanner';
import { StatusBadge, normalizeStatus } from './StatusBadge';
import {
  isSoundEnabled,
  playDuplicateFeedback,
  playErrorFeedback,
  playSuccessFeedback,
  playWarningFeedback,
  setSoundEnabled,
} from '../utils/sound';
import { compressImageToBase64 } from '../utils/image';
import {
  formatLocation,
  parseLocationBarcode,
  resolveAssetLocation,
  resolveBuildingAndRoom,
} from '../utils/location';
import type { Asset, InventoryStatus, LocationTarget, ScannedSessionItem } from '../types';

type InputMode = 'camera' | 'hid';

interface MismatchModalState {
  asset: Asset;
  scannedBuildingKey: string;
  scannedBuildingLabel: string;
  scannedRoomKey: string;
  scannedRoomLabel: string;
}

interface UnlistedModalState {
  barcode: string;
  scannedBuildingKey: string;
  scannedRoomKey: string;
}

interface NormalConfirmModalState {
  asset: Asset;
  scannedBuildingKey: string;
  scannedBuildingLabel: string;
  scannedRoomKey: string;
  scannedRoomLabel: string;
}

interface QuickUpdateModalState {
  asset: Asset;
}

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const ScannerView: React.FC<{ initialLocation?: LocationTarget }> = ({ initialLocation }) => {
  const {
    assets,
    restrictedAssetIds,
    buildingRecords,
    locationRecords,
    buildingOptions,
    getRoomOptionsForBuilding,
    submitScan,
    uploadPhoto,
    syncStatus,
    pendingSyncCount,
  } = useApp();

  // 兩層地點鎖定狀態（採用標準化 key：大樓代碼/名稱 -> 地點代碼/名稱）
  const [selectedBuildingKey, setSelectedBuildingKey] = useState<string>(
    () => initialLocation?.building || buildingOptions[0]?.key || ''
  );
  const [selectedRoomKey, setSelectedRoomKey] = useState<string>(() => {
    if (initialLocation?.classroom) return initialLocation.classroom;
    const firstB = initialLocation?.building || buildingOptions[0]?.key || '';
    return getRoomOptionsForBuilding(firstB)[0]?.key || '';
  });
  const [customBuildingInput, setCustomBuildingInput] = useState<string>('');
  const [customRoomInput, setCustomRoomInput] = useState<string>('');
  const [isAddingCustomLoc, setIsAddingCustomLoc] = useState<boolean>(false);
  const [locationLocked, setLocationLocked] = useState<boolean>(Boolean(initialLocation?.building));

  // 掃描器設定
  const [inputMode, setInputMode] = useState<InputMode>('camera');
  const [continuousFastScan, setContinuousFastScan] = useState<boolean>(true);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());

  // 外接掃描槍 HID 控制
  const [hidValue, setHidValue] = useState<string>('');
  const [autoFocusLock, setAutoFocusLock] = useState<boolean>(true);
  const [showVirtualKeyboard, setShowVirtualKeyboard] = useState<boolean>(false);
  const hidInputRef = useRef<HTMLInputElement | null>(null);

  // 本次工作階段已掃描清單（防止同次重複計算）
  const [sessionScans, setSessionScans] = useState<ScannedSessionItem[]>([]);
  const [showMissingDrawer, setShowMissingDrawer] = useState<boolean>(false);

  // 回饋橫幅
  const [banner, setBanner] = useState<{
    type: 'success' | 'duplicate' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // 互動對話框狀態
  const [mismatchModal, setMismatchModal] = useState<MismatchModalState | null>(null);
  const [unlistedModal, setUnlistedModal] = useState<UnlistedModalState | null>(null);
  const [normalConfirmModal, setNormalConfirmModal] = useState<NormalConfirmModalState | null>(null);
  const [quickUpdateModal, setQuickUpdateModal] = useState<QuickUpdateModalState | null>(null);

  // 對話框共用表單欄位
  const [modalNote, setModalNote] = useState<string>('');
  const [unlistedName, setUnlistedName] = useState<string>('');
  const [modalPhotoUrl, setModalPhotoUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [quickStatus, setQuickStatus] = useState<InventoryStatus>('異常');

  const anyModalOpen = Boolean(
    mismatchModal || unlistedModal || normalConfirmModal || quickUpdateModal
  );

  // 當前大樓與教室的顯示選項
  const restrictedAssetIdSet = useMemo(() => new Set(restrictedAssetIds), [restrictedAssetIds]);

  const activeBuildingOption = useMemo(() => {
    return (
      buildingOptions.find((b) => b.key === selectedBuildingKey) ||
      (selectedBuildingKey
        ? {
            key: selectedBuildingKey,
            code: '',
            name: selectedBuildingKey,
            label: selectedBuildingKey,
            isRegistered: false,
          }
        : undefined)
    );
  }, [buildingOptions, selectedBuildingKey]);

  const roomsInSelectedBuilding = useMemo(() => {
    const list = getRoomOptionsForBuilding(selectedBuildingKey);
    if (selectedRoomKey && !list.some((r) => r.key === selectedRoomKey)) {
      return [
        ...list,
        {
          key: selectedRoomKey,
          code: '',
          name: selectedRoomKey,
          label: selectedRoomKey,
          buildingKey: selectedBuildingKey,
          isRegistered: false,
        },
      ];
    }
    return list;
  }, [getRoomOptionsForBuilding, selectedBuildingKey, selectedRoomKey]);

  const activeRoomOption = useMemo(
    () => roomsInSelectedBuilding.find((r) => r.key === selectedRoomKey),
    [roomsInSelectedBuilding, selectedRoomKey]
  );

  // 預先統計目前大樓底下每間教室的盤點數量
  const roomStatsInBuilding = useMemo(() => {
    const map = new Map<string, { total: number; checked: number }>();
    for (const a of assets) {
      const resolved = resolveAssetLocation(a, buildingRecords, locationRecords);
      if (resolved.buildingKey !== selectedBuildingKey) continue;
      const entry = map.get(resolved.roomKey) || { total: 0, checked: 0 };
      entry.total++;
      if (normalizeStatus(a.盤點狀態) !== '未盤點') entry.checked++;
      map.set(resolved.roomKey, entry);
    }
    return map;
  }, [assets, buildingRecords, locationRecords, selectedBuildingKey]);

  // 若從總覽頁點擊「前往盤點」進入，自動切換並鎖定指定大樓與教室
  useEffect(() => {
    if (initialLocation?.building) {
      const resolved = resolveBuildingAndRoom(
        initialLocation.building,
        initialLocation.classroom,
        buildingRecords,
        locationRecords
      );
      setSelectedBuildingKey(resolved.buildingKey);
      setSelectedRoomKey(
        resolved.roomKey !== '未指定教室'
          ? resolved.roomKey
          : getRoomOptionsForBuilding(resolved.buildingKey)[0]?.key || ''
      );
      setLocationLocked(true);
    }
  }, [initialLocation, buildingRecords, locationRecords, getRoomOptionsForBuilding]);

  // 預設選定第一棟大樓與第一間教室
  useEffect(() => {
    if (!selectedBuildingKey && buildingOptions.length > 0) {
      const firstB = buildingOptions[0].key;
      setSelectedBuildingKey(firstB);
      setSelectedRoomKey(getRoomOptionsForBuilding(firstB)[0]?.key || '');
    }
  }, [buildingOptions, selectedBuildingKey, getRoomOptionsForBuilding]);

  const handleBuildingChange = (nextBuildingKey: string) => {
    setSelectedBuildingKey(nextBuildingKey);
    const rooms = getRoomOptionsForBuilding(nextBuildingKey);
    setSelectedRoomKey(rooms[0]?.key || '');
  };

  // HID 自動聚焦機制
  useEffect(() => {
    if (inputMode !== 'hid' || !autoFocusLock || anyModalOpen || isAddingCustomLoc) return;
    const focusTimer = window.setTimeout(() => {
      hidInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(focusTimer);
  }, [inputMode, autoFocusLock, anyModalOpen, isAddingCustomLoc, sessionScans.length]);

  const showTempBanner = useCallback(
    (type: 'success' | 'duplicate' | 'warning' | 'error', text: string) => {
      setBanner({ type, text });
    },
    []
  );

  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), 4500);
    return () => window.clearTimeout(t);
  }, [banner]);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
  };

  // 計算目前教室的應盤點財產與進度（透過代碼解析，確保 LE103 僅填教室代碼也會精準歸入）
  const roomAssets = useMemo(() => {
    if (!selectedBuildingKey) return [];
    return assets.filter((a) => {
      const resolved = resolveAssetLocation(a, buildingRecords, locationRecords);
      if (resolved.buildingKey !== selectedBuildingKey) return false;
      if (selectedRoomKey) return resolved.roomKey === selectedRoomKey;
      return true;
    });
  }, [assets, buildingRecords, locationRecords, selectedBuildingKey, selectedRoomKey]);

  const roomCheckedCount = useMemo(() => {
    return roomAssets.filter((a) => normalizeStatus(a.盤點狀態) !== '未盤點').length;
  }, [roomAssets]);

  const missingAssetsInRoom = useMemo(() => {
    return roomAssets.filter((a) => normalizeStatus(a.盤點狀態) === '未盤點');
  }, [roomAssets]);

  const progressPct =
    roomAssets.length > 0 ? Math.round((roomCheckedCount / roomAssets.length) * 100) : 0;

  const currentBuildingLabel = activeBuildingOption?.label || selectedBuildingKey;
  const currentRoomLabel = activeRoomOption?.label || selectedRoomKey;
  const currentLocationLabel = formatLocation(currentBuildingLabel, currentRoomLabel);

  const resetModalInputs = () => {
    setModalNote('');
    setUnlistedName('');
    setModalPhotoUrl('');
  };

  const recordScanResult = useCallback(
    async (params: {
      assetId: string;
      assetName: string;
      originalBuilding: string;
      originalClassroom: string;
      scannedBuilding: string;
      scannedClassroom: string;
      status: InventoryStatus;
      note?: string;
      updateLocation?: boolean;
      isUnlisted?: boolean;
      photoUrl?: string;
    }) => {
      const now = nowTimestamp();
      const clientTaskId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      setSessionScans((prev) => [
        {
          id: clientTaskId,
          assetId: params.assetId,
          assetName: params.assetName,
          originalBuilding: params.originalBuilding,
          originalClassroom: params.originalClassroom,
          scannedBuilding: params.scannedBuilding,
          scannedClassroom: params.scannedClassroom,
          status: params.status,
          note: params.note || '',
          scannedAt: now,
          syncState: 'synced',
        },
        ...prev,
      ]);

      await submitScan({
        clientTaskId,
        assetId: params.assetId,
        assetName: params.assetName,
        scannedBuilding: params.scannedBuilding,
        scannedClassroom: params.scannedClassroom,
        status: params.status,
        note: params.note,
        updateLocation: params.updateLocation,
        isUnlisted: params.isUnlisted,
        photoUrl: params.photoUrl,
        scannedAt: now,
      });
    },
    [submitScan]
  );

  // 核心掃描處理函式（相機與實體掃描槍共用）
  const processBarcode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      // 支援掃描地點條碼 LOC:大樓/教室 或 LOC:LE103
      const parsedLoc = parseLocationBarcode(code, buildingRecords, locationRecords);
      if (parsedLoc) {
        setSelectedBuildingKey(parsedLoc.building);
        setSelectedRoomKey(
          parsedLoc.classroom || getRoomOptionsForBuilding(parsedLoc.building)[0]?.key || ''
        );
        setLocationLocked(true);
        playSuccessFeedback();
        const r = resolveBuildingAndRoom(
          parsedLoc.building,
          parsedLoc.classroom,
          buildingRecords,
          locationRecords
        );
        showTempBanner('success', `已透過條碼鎖定盤點位置：「${r.fullLabel}」`);
        return;
      }

      const currB = selectedBuildingKey.trim();
      const currR = selectedRoomKey.trim();

      if (!currB || !currR) {
        playWarningFeedback();
        showTempBanner('warning', '請先於上方選擇「存放大樓」與「存放教室」並鎖定後再開始掃描！');
        return;
      }

      // 檢查本次工作階段是否已於此教室盤點過
      const alreadyScanned = sessionScans.find(
        (item) =>
          item.assetId === code &&
          item.scannedBuilding === currB &&
          item.scannedClassroom === currR
      );
      if (alreadyScanned) {
        playDuplicateFeedback();
        showTempBanner(
          'duplicate',
          `此財產本次已盤點過：[${code}] ${alreadyScanned.assetName}（狀態：${alreadyScanned.status}）`
        );
        return;
      }

      const found = assets.find((a) => a.財產編號 === code);

      // 情境 4A：條碼存在於總清冊，但屬於其他身分組
      if (!found && restrictedAssetIdSet.has(code)) {
        playErrorFeedback();
        showTempBanner('error', `無權限盤點其他身分組之器材: ${code}`);
        return;
      }

      // 情境 4B：查無此財產編號
      if (!found) {
        playErrorFeedback();
        resetModalInputs();
        setModalNote('於現場發現但清冊無紀錄');
        setUnlistedModal({
          barcode: code,
          scannedBuildingKey: currB,
          scannedRoomKey: currR,
        });
        return;
      }

      const origResolved = resolveAssetLocation(found, buildingRecords, locationRecords);

      // 情境 2：標準化後之大樓或教室與目前盤點位置不符
      if (origResolved.buildingKey !== currB || origResolved.roomKey !== currR) {
        playWarningFeedback();
        resetModalInputs();
        setMismatchModal({
          asset: found,
          scannedBuildingKey: currB,
          scannedBuildingLabel: currentBuildingLabel,
          scannedRoomKey: currR,
          scannedRoomLabel: currentRoomLabel,
        });
        return;
      }

      // 情境 1：位置相符 -> 連續快速掃描模式自動標記正常
      if (continuousFastScan) {
        playSuccessFeedback();
        showTempBanner('success', `盤點正常：[${found.財產編號}] ${found.財產名稱}`);
        await recordScanResult({
          assetId: found.財產編號,
          assetName: found.財產名稱,
          originalBuilding: origResolved.buildingKey,
          originalClassroom: origResolved.roomKey,
          scannedBuilding: currB,
          scannedClassroom: currR,
          status: '正常',
        });
      } else {
        playSuccessFeedback();
        resetModalInputs();
        setNormalConfirmModal({
          asset: found,
          scannedBuildingKey: currB,
          scannedBuildingLabel: currentBuildingLabel,
          scannedRoomKey: currR,
          scannedRoomLabel: currentRoomLabel,
        });
      }
    },
    [
      selectedBuildingKey,
      selectedRoomKey,
      currentBuildingLabel,
      currentRoomLabel,
      sessionScans,
      assets,
      buildingRecords,
      locationRecords,
      continuousFastScan,
      getRoomOptionsForBuilding,
      recordScanResult,
      showTempBanner,
    ]
  );

  const handleHidKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = hidValue.trim();
      setHidValue('');
      if (val) {
        processBarcode(val);
      }
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>, targetAssetId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageToBase64(file);
      const url = await uploadPhoto({
        ...compressed,
        assetId: targetAssetId,
      });
      setModalPhotoUrl(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : '照片上傳失敗');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleConfirmCustomLocation = () => {
    const rawB = customBuildingInput.trim() || selectedBuildingKey.trim();
    const rawR = customRoomInput.trim();
    if (!rawR) {
      alert('請輸入教室或地點代碼／名稱');
      return;
    }
    const resolved = resolveBuildingAndRoom(rawB, rawR, buildingRecords, locationRecords);
    setSelectedBuildingKey(resolved.buildingKey);
    setSelectedRoomKey(resolved.roomKey);
    setLocationLocked(true);
    setCustomBuildingInput('');
    setCustomRoomInput('');
    setIsAddingCustomLoc(false);
  };

  return (
    <div className="space-y-4">
      {/* 1. 頂部：兩層級位置鎖定器（大樓代碼/名稱 -> 地點代碼/名稱）與即時進度條 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-sky-600" />
            <h2 className="text-base font-black text-slate-900">目前盤點位置（大樓 / 教室）</h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                soundOn
                  ? 'border-sky-300 bg-sky-50 text-sky-800'
                  : 'border-slate-300 bg-slate-100 text-slate-500'
              }`}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              {soundOn ? '提示音開' : '靜音'}
            </button>

            <button
              type="button"
              onClick={() => setContinuousFastScan((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                continuousFastScan
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                  : 'border-slate-300 bg-slate-100 text-slate-600'
              }`}
            >
              <Zap className="h-4 w-4" />
              {continuousFastScan ? '連續快掃：開' : '逐筆確認'}
            </button>
          </div>
        </div>

        {/* 大樓 -> 教室 兩段連動下拉選單 */}
        {!isAddingCustomLoc ? (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-2.5">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-500">
                <Building2 className="h-3.5 w-3.5" />
                1. 選擇存放大樓（代碼 / 名稱）
              </label>
              <select
                disabled={locationLocked}
                value={selectedBuildingKey}
                onChange={(e) => handleBuildingChange(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-base font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-700"
              >
                {buildingOptions.length === 0 && <option value="">尚無大樓資料，請點右側新增</option>}
                {selectedBuildingKey &&
                  !buildingOptions.some((b) => b.key === selectedBuildingKey) && (
                    <option value={selectedBuildingKey}>{selectedBuildingKey}</option>
                  )}
                {buildingOptions.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-500">
                <DoorOpen className="h-3.5 w-3.5" />
                2. 選擇存放地點 / 教室（僅顯示該大樓所屬地點）
              </label>
              <select
                disabled={locationLocked || !selectedBuildingKey}
                value={selectedRoomKey}
                onChange={(e) => setSelectedRoomKey(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-base font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-700"
              >
                {roomsInSelectedBuilding.length === 0 && (
                  <option value="">請先選擇大樓或新增地點</option>
                )}
                {roomsInSelectedBuilding.map((room) => {
                  const st = roomStatsInBuilding.get(room.key);
                  return (
                    <option key={room.key} value={room.key}>
                      {room.label}
                      {st ? ` (${st.checked}/${st.total})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => setLocationLocked((v) => !v)}
                className={`flex min-h-[48px] flex-1 lg:flex-none items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-black transition ${
                  locationLocked
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {locationLocked ? (
                  <>
                    <Lock className="h-4 w-4" />
                    已鎖定（點此切換）
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4" />
                    鎖定此教室
                  </>
                )}
              </button>

              {!locationLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomBuildingInput(selectedBuildingKey);
                    setCustomRoomInput('');
                    setIsAddingCustomLoc(true);
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50"
                >
                  <PlusCircle className="h-4 w-4" />
                  新地點
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
            <div>
              <input
                type="text"
                list="scanner-building-list"
                value={customBuildingInput}
                onChange={(e) => setCustomBuildingInput(e.target.value)}
                placeholder="輸入大樓代碼/名稱（可留空直接輸入如 LE103）"
                className="w-full rounded-xl border-2 border-sky-500 px-3.5 py-2.5 text-base font-bold text-slate-900"
              />
              <datalist id="scanner-building-list">
                {buildingOptions.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label}
                  </option>
                ))}
              </datalist>
            </div>
            <input
              type="text"
              value={customRoomInput}
              onChange={(e) => setCustomRoomInput(e.target.value)}
              placeholder="輸入教室代碼或名稱（如：LE103）"
              className="w-full rounded-xl border-2 border-sky-500 px-3.5 py-2.5 text-base font-bold text-slate-900"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmCustomLocation}
                className="flex-1 sm:flex-none rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-black text-white"
              >
                套用並鎖定
              </button>
              <button
                type="button"
                onClick={() => setIsAddingCustomLoc(false)}
                className="rounded-xl bg-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 該教室進度條 + 遺漏財產清單展開 */}
        {selectedBuildingKey && selectedRoomKey && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between text-sm font-bold flex-wrap gap-1">
              <span className="text-slate-800">
                「{currentLocationLabel}」盤點進度：
                <span className="ml-1 text-sky-700 font-black">
                  已盤點 {roomCheckedCount} / 應盤 {roomAssets.length} 件 ({progressPct}%)
                </span>
              </span>
              <span className="text-xs font-bold text-slate-500">
                {syncStatus === 'syncing'
                  ? `背景同步中 (${pendingSyncCount})`
                  : syncStatus === 'error'
                  ? '同步暫存待重試'
                  : '雲端同步即時'}
              </span>
            </div>

            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full transition-all duration-300 ${
                  progressPct === 100 ? 'bg-emerald-500' : 'bg-sky-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                onClick={() => setShowMissingDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-black text-slate-700 hover:text-sky-700"
              >
                {showMissingDrawer ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
                {missingAssetsInRoom.length > 0
                  ? `展開該地點尚未盤點到的遺漏清單 (${missingAssetsInRoom.length} 件)`
                  : roomAssets.length > 0
                  ? '該地點應盤財產已全數盤點完成！'
                  : '此地點目前尚無登記應盤財產'}
              </button>
            </div>

            {showMissingDrawer && missingAssetsInRoom.length > 0 && (
              <div className="mt-2 max-h-60 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {missingAssetsInRoom.map((item) => (
                  <div
                    key={item.財產編號}
                    className="flex items-center justify-between gap-2 p-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-black text-slate-900 truncate">
                        [{item.財產編號}] {item.財產名稱}
                      </p>
                      <p className="text-xs text-slate-500">
                        保管人：{item.保管人 || '未指定'} {item.備註 ? `· ${item.備註}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          playSuccessFeedback();
                          const orig = resolveAssetLocation(item, buildingRecords, locationRecords);
                          recordScanResult({
                            assetId: item.財產編號,
                            assetName: item.財產名稱,
                            originalBuilding: orig.buildingKey,
                            originalClassroom: orig.roomKey,
                            scannedBuilding: selectedBuildingKey,
                            scannedClassroom: selectedRoomKey,
                            status: '正常',
                            note: '清單手動確認盤點',
                          });
                        }}
                        className="rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-black text-emerald-800 hover:bg-emerald-200"
                      >
                        手動盤入
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickStatus('遺失');
                          setModalNote('該地點盤點未尋獲');
                          setModalPhotoUrl('');
                          setQuickUpdateModal({ asset: item });
                        }}
                        className="rounded-lg bg-red-100 px-2.5 py-1.5 text-xs font-black text-red-700 hover:bg-red-200"
                      >
                        標記遺失
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 即時掃描回饋橫幅 */}
      {banner && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border-2 px-4 py-3 text-sm font-black shadow-sm ${
            banner.type === 'success'
              ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
              : banner.type === 'duplicate'
              ? 'border-amber-400 bg-amber-50 text-amber-900'
              : banner.type === 'warning'
              ? 'border-amber-500 bg-amber-100 text-amber-950'
              : 'border-red-400 bg-red-50 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* 2. 雙模態掃描區：相機掃描 vs 外接條碼槍 / 手動輸入 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
          <button
            type="button"
            onClick={() => setInputMode('camera')}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-sm font-black transition ${
              inputMode === 'camera'
                ? 'bg-slate-900 text-white shadow'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-5 w-5" />
            裝置相機掃描
          </button>

          <button
            type="button"
            onClick={() => setInputMode('hid')}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-sm font-black transition ${
              inputMode === 'hid'
                ? 'bg-slate-900 text-white shadow'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanBarcode className="h-5 w-5" />
            掃描槍 / 條碼輸入
          </button>
        </div>

        {inputMode === 'camera' ? (
          <CameraScanner onDetected={processBarcode} paused={anyModalOpen} />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-black text-slate-800">
                USB / 藍牙實體條碼掃描槍專用輸入框（掃入並送出 Enter 即盤點）
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAutoFocusLock((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    autoFocusLock
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : 'border-slate-300 bg-slate-100 text-slate-600'
                  }`}
                >
                  自動聚焦：{autoFocusLock ? '開啟' : '關閉'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowVirtualKeyboard((v) => !v);
                    setTimeout(() => hidInputRef.current?.focus(), 50);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    showVirtualKeyboard
                      ? 'border-sky-400 bg-sky-50 text-sky-800'
                      : 'border-slate-300 bg-slate-100 text-slate-700'
                  }`}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  手機虛擬鍵盤：{showVirtualKeyboard ? '顯示' : '隱藏 (HID專用)'}
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                ref={hidInputRef}
                type="text"
                inputMode={showVirtualKeyboard ? 'text' : 'none'}
                value={hidValue}
                onChange={(e) => setHidValue(e.target.value)}
                onKeyDown={handleHidKeyDown}
                onBlur={() => {
                  if (autoFocusLock && !anyModalOpen && !isAddingCustomLoc) {
                    setTimeout(() => hidInputRef.current?.focus(), 120);
                  }
                }}
                placeholder="游標已就緒，請直接使用掃描槍掃描條碼..."
                className="flex-1 rounded-xl border-2 border-slate-900 bg-slate-50 px-4 py-3.5 text-lg font-black text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/30"
              />
              <button
                type="button"
                onClick={() => {
                  const val = hidValue.trim();
                  setHidValue('');
                  if (val) processBarcode(val);
                }}
                className="min-h-[52px] rounded-xl bg-slate-900 px-5 text-base font-black text-white hover:bg-slate-800"
              >
                送出
              </button>
            </div>
            <p className="text-xs text-slate-500">
              提示：亦可掃描教室代碼條碼（如 <code className="rounded bg-slate-100 px-1 font-bold">LOC:LE103</code> 或{' '}
              <code className="rounded bg-slate-100 px-1 font-bold">LOC:大樓/教室</code>）自動鎖定大樓與教室。
            </p>
          </div>
        )}
      </section>

      {/* 3. 本次已掃描清單 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-slate-900">
            本次已掃描清單（{sessionScans.length} 筆）
          </h3>
          {sessionScans.length > 0 && (
            <button
              type="button"
              onClick={() => setSessionScans([])}
              className="text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              清空畫面清單
            </button>
          )}
        </div>

        {sessionScans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm font-semibold text-slate-500">
            尚未掃描任何財產條碼，請先選擇大樓與地點後開始掃描
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {sessionScans.map((item) => {
              const assetObj = assets.find((a) => a.財產編號 === item.assetId);
              const resolvedLoc = resolveBuildingAndRoom(
                item.scannedBuilding,
                item.scannedClassroom,
                buildingRecords,
                locationRecords
              );
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-black text-slate-900">
                        {item.assetId}
                      </span>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="truncate text-sm font-bold text-slate-800 mt-0.5">
                      {item.assetName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.scannedAt} · 位置：{resolvedLoc.fullLabel}
                      {item.note ? ` · ${item.note}` : ''}
                    </p>
                  </div>
                  {assetObj && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickStatus(item.status === '正常' ? '異常' : item.status);
                        setModalNote(item.note || '');
                        setModalPhotoUrl(assetObj.照片網址 || '');
                        setQuickUpdateModal({ asset: assetObj });
                      }}
                      className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      改標異常 / 拍照
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ==================== 對話框 1：存放位置不符確認視窗 ==================== */}
      {mismatchModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5">
              <AlertTriangle className="h-7 w-7 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <h3 className="text-lg font-black text-amber-950">存放大樓 / 地點不符！</h3>
                <p className="text-sm font-bold text-amber-900 mt-0.5">
                  [{mismatchModal.asset.財產編號}] {mismatchModal.asset.財產名稱}
                </p>
              </div>
            </div>

            {(() => {
              const origResolved = resolveAssetLocation(
                mismatchModal.asset,
                buildingRecords,
                locationRecords
              );
              const newLabel = formatLocation(
                mismatchModal.scannedBuildingLabel,
                mismatchModal.scannedRoomLabel
              );
              return (
                <>
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-100 p-3 text-sm">
                    <div>
                      <p className="text-xs font-bold text-slate-500">系統原登記位置</p>
                      <p className="font-black text-slate-900 mt-0.5">{origResolved.fullLabel}</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-sky-700">目前盤點位置</p>
                      <p className="font-black text-sky-900 mt-0.5">{newLabel}</p>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      異常 / 位置變更說明
                    </label>
                    <input
                      type="text"
                      value={modalNote}
                      onChange={(e) => setModalNote(e.target.value)}
                      placeholder="例如：因課程調度移置本教室"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100">
                      <Upload className="h-4 w-4" />
                      {uploadingPhoto ? '上傳中...' : '現場拍照 / 上傳存證'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => handlePhotoSelect(e, mismatchModal.asset.財產編號)}
                      />
                    </label>
                    {modalPhotoUrl && (
                      <span className="text-xs font-bold text-emerald-700">已附加照片</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={async () => {
                        const { asset, scannedBuildingKey, scannedRoomKey } = mismatchModal;
                        setMismatchModal(null);
                        playSuccessFeedback();
                        showTempBanner(
                          'warning',
                          `已標記「位置變更」並更新為 ${newLabel}：[${asset.財產編號}]`
                        );
                        await recordScanResult({
                          assetId: asset.財產編號,
                          assetName: asset.財產名稱,
                          originalBuilding: origResolved.buildingKey,
                          originalClassroom: origResolved.roomKey,
                          scannedBuilding: scannedBuildingKey,
                          scannedClassroom: scannedRoomKey,
                          status: '位置變更',
                          note:
                            modalNote ||
                            `原位置「${origResolved.fullLabel}」移至「${newLabel}」`,
                          updateLocation: true,
                          photoUrl: modalPhotoUrl,
                        });
                      }}
                      className="min-h-[50px] w-full rounded-xl bg-amber-400 px-4 py-3 text-base font-black text-slate-950 hover:bg-amber-300"
                    >
                      標記「位置變更」（自動更新為目前大樓/地點）
                    </button>

                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={async () => {
                        const { asset, scannedBuildingKey, scannedRoomKey } = mismatchModal;
                        setMismatchModal(null);
                        playErrorFeedback();
                        showTempBanner(
                          'error',
                          `已標記「異常」（保留原位置）：[${asset.財產編號}]`
                        );
                        await recordScanResult({
                          assetId: asset.財產編號,
                          assetName: asset.財產名稱,
                          originalBuilding: origResolved.buildingKey,
                          originalClassroom: origResolved.roomKey,
                          scannedBuilding: scannedBuildingKey,
                          scannedClassroom: scannedRoomKey,
                          status: '異常',
                          note:
                            modalNote ||
                            `應於「${origResolved.fullLabel}」，實盤於「${newLabel}」`,
                          updateLocation: false,
                          photoUrl: modalPhotoUrl,
                        });
                      }}
                      className="min-h-[50px] w-full rounded-xl bg-red-600 px-4 py-3 text-base font-black text-white hover:bg-red-500"
                    >
                      標記「異常」（保留原位置並紀錄異常）
                    </button>

                    <button
                      type="button"
                      onClick={() => setMismatchModal(null)}
                      className="min-h-[46px] w-full rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700"
                    >
                      取消返回
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ==================== 對話框 2：查無財產（未列帳異常項目） ==================== */}
      {unlistedModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3 rounded-xl border-2 border-red-400 bg-red-50 p-3.5">
              <AlertTriangle className="h-7 w-7 shrink-0 text-red-600 mt-0.5" />
              <div>
                <h3 className="text-lg font-black text-red-950">查無此財產編號</h3>
                <p className="font-mono text-base font-black text-red-800 mt-0.5">
                  條碼：{unlistedModal.barcode}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  現場物品名稱（快速暫記）
                </label>
                <input
                  type="text"
                  value={unlistedName}
                  onChange={(e) => setUnlistedName(e.target.value)}
                  placeholder="例如：未貼標籤之備用螢幕"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">異常說明（已預填預設說明，可直接修改或快選）</label>
                <input
                  type="text"
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="例如：於現場發現但清冊無紀錄"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[
                    '於現場發現但清冊無紀錄',
                    '新購器材尚未入帳',
                    '他處移入尚未異動',
                    '條碼疑似誤植或毀損',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setModalNote(preset)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        modalNote === preset
                          ? 'border-red-400 bg-red-50 text-red-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100">
                  <Upload className="h-4 w-4" />
                  {uploadingPhoto ? '上傳中...' : '拍照紀錄外觀'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handlePhotoSelect(e)}
                  />
                </label>
                {modalPhotoUrl && (
                  <span className="text-xs font-bold text-emerald-700">已附加照片</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={async () => {
                  const { barcode, scannedBuildingKey, scannedRoomKey } = unlistedModal;
                  setUnlistedModal(null);
                  showTempBanner('error', `已登記為「未列帳異常項目」：[${barcode}]`);
                  await recordScanResult({
                    assetId: barcode,
                    assetName: unlistedName.trim() || '未列帳異常項目',
                    originalBuilding: '(未列帳)',
                    originalClassroom: '',
                    scannedBuilding: scannedBuildingKey,
                    scannedClassroom: scannedRoomKey,
                    status: '異常',
                    note: modalNote.trim() || '於現場發現但清冊無紀錄',
                    isUnlisted: true,
                    photoUrl: modalPhotoUrl,
                  });
                }}
                className="min-h-[50px] w-full rounded-xl bg-red-600 px-4 py-3 text-base font-black text-white hover:bg-red-500"
              >
                快速登記為「未列帳異常項目」
              </button>
              <button
                type="button"
                onClick={() => setUnlistedModal(null)}
                className="min-h-[46px] w-full rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700"
              >
                忽略關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 對話框 3：逐筆確認模式 ==================== */}
      {normalConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5">
              <p className="text-xs font-bold text-emerald-700">逐筆確認盤點</p>
              <h3 className="text-lg font-black text-slate-900 mt-0.5">
                [{normalConfirmModal.asset.財產編號}] {normalConfirmModal.asset.財產名稱}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                位置：
                {formatLocation(
                  normalConfirmModal.scannedBuildingLabel,
                  normalConfirmModal.scannedRoomLabel
                )}{' '}
                · 保管人：{normalConfirmModal.asset.保管人 || '-'}
              </p>
            </div>

            <input
              type="text"
              value={modalNote}
              onChange={(e) => setModalNote(e.target.value)}
              placeholder="選填盤點備註..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const { asset, scannedBuildingKey, scannedRoomKey } = normalConfirmModal;
                  const orig = resolveAssetLocation(asset, buildingRecords, locationRecords);
                  setNormalConfirmModal(null);
                  showTempBanner('success', `盤點正常：[${asset.財產編號}] ${asset.財產名稱}`);
                  await recordScanResult({
                    assetId: asset.財產編號,
                    assetName: asset.財產名稱,
                    originalBuilding: orig.buildingKey,
                    originalClassroom: orig.roomKey,
                    scannedBuilding: scannedBuildingKey,
                    scannedClassroom: scannedRoomKey,
                    status: '正常',
                    note: modalNote,
                  });
                }}
                className="min-h-[50px] rounded-xl bg-emerald-600 px-4 py-3 text-base font-black text-white"
              >
                確認「正常」
              </button>
              <button
                type="button"
                onClick={async () => {
                  const { asset, scannedBuildingKey, scannedRoomKey } = normalConfirmModal;
                  const orig = resolveAssetLocation(asset, buildingRecords, locationRecords);
                  setNormalConfirmModal(null);
                  showTempBanner('error', `已標記「異常」：[${asset.財產編號}]`);
                  await recordScanResult({
                    assetId: asset.財產編號,
                    assetName: asset.財產名稱,
                    originalBuilding: orig.buildingKey,
                    originalClassroom: orig.roomKey,
                    scannedBuilding: scannedBuildingKey,
                    scannedClassroom: scannedRoomKey,
                    status: '異常',
                    note: modalNote || '設備狀態異常',
                  });
                }}
                className="min-h-[50px] rounded-xl bg-red-600 px-4 py-3 text-base font-black text-white"
              >
                標記「異常」
              </button>
            </div>
            <button
              type="button"
              onClick={() => setNormalConfirmModal(null)}
              className="w-full rounded-xl bg-slate-200 py-2.5 text-sm font-bold text-slate-700"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* ==================== 對話框 4：快速修改異常 / 遺失 / 補拍照 ==================== */}
      {quickUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-lg font-black text-slate-900">更新盤點狀態與存證照片</h3>
              <p className="text-sm font-bold text-slate-600 mt-0.5">
                [{quickUpdateModal.asset.財產編號}] {quickUpdateModal.asset.財產名稱}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['正常', '異常', '遺失'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setQuickStatus(st)}
                  className={`min-h-[46px] rounded-xl border-2 text-sm font-black ${
                    quickStatus === st
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={modalNote}
              onChange={(e) => setModalNote(e.target.value)}
              placeholder="輸入異常說明或備註..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
            />

            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                {uploadingPhoto ? '照片上傳中...' : '拍照 / 上傳照片'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handlePhotoSelect(e, quickUpdateModal.asset.財產編號)}
                />
              </label>
              {modalPhotoUrl && (
                <span className="text-xs font-bold text-emerald-700">已上傳照片</span>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={async () => {
                  const target = quickUpdateModal.asset;
                  const orig = resolveAssetLocation(target, buildingRecords, locationRecords);
                  setQuickUpdateModal(null);
                  await recordScanResult({
                    assetId: target.財產編號,
                    assetName: target.財產名稱,
                    originalBuilding: orig.buildingKey,
                    originalClassroom: orig.roomKey,
                    scannedBuilding: selectedBuildingKey || orig.buildingKey,
                    scannedClassroom: selectedRoomKey || orig.roomKey,
                    status: quickStatus,
                    note: modalNote,
                    photoUrl: modalPhotoUrl,
                  });
                  showTempBanner(
                    quickStatus === '正常' ? 'success' : 'error',
                    `已更新 [${target.財產編號}] 狀態為「${quickStatus}」`
                  );
                }}
                className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white"
              >
                儲存更新
              </button>
              <button
                type="button"
                onClick={() => setQuickUpdateModal(null)}
                className="rounded-xl bg-slate-200 px-5 text-sm font-bold text-slate-700"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
