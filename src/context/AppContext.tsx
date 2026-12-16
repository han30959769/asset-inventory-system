import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  CORE_ASSET_HEADERS,
  type Asset,
  type AuthUser,
  type BuildingOption,
  type BuildingRecord,
  type InventoryLog,
  type LocationRecord,
  type NavTab,
  type OfflineOp,
  type OfflineSnapshot,
  type RoomOption,
  type ScanPayload,
  type UserAccount,
} from '../types';
import {
  api,
  getHostAppMode,
  getSavedForceOffline,
  getSavedGasUrl,
  getSavedRequestTimeoutSec,
  getSavedSyncIntervalSec,
  isEnvGasUrlLocked,
  saveForceOffline,
  saveGasUrl,
  saveRequestTimeoutSec,
  saveSyncIntervalSec,
  type HostAppMode,
} from '../services/api';
import {
  formatBuildingLabel,
  formatRoomLabel,
  getAssetBuilding,
  getAssetClassroom,
  resolveAssetLocation,
} from '../utils/location';
import { idbDelete, idbGet, idbSet } from '../utils/offlineStore';

const HOST_MODE = getHostAppMode();
const SESSION_KEY = `asset_inventory_session_v2_${HOST_MODE}`;
const VISIBLE_COLS_KEY = 'asset_inventory_visible_cols_v2';
const LEGACY_SYNC_QUEUE_KEY = `asset_inventory_sync_queue_v2_${HOST_MODE}`;
const AUTO_SYNC_KEY = 'asset_inventory_auto_sync_v1';
const SNAPSHOT_IDB_KEY = `snapshot_${HOST_MODE}`;
const QUEUE_IDB_KEY = `op_queue_${HOST_MODE}`;

interface SavedSession {
  user: AuthUser;
  token: string;
}

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

function isNetworkFailure(err: unknown): boolean {
  if (getSavedForceOffline()) return true;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('網路') ||
    msg.includes('伺服器連線失敗') ||
    msg.includes('timeout') ||
    msg.includes('aborted')
  );
}

function nowTimeStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function splitGroupList(raw?: string): string[] {
  return String(raw || '')
    .split(/[,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function canUserAccessAsset(user: AuthUser | null, asset: Asset): boolean {
  if (!user || user.role === 'Admin') return true;
  const userGroups = splitGroupList(user.group);
  if (userGroups.includes('全部') || userGroups.includes('*')) return true;
  const assetGroups = splitGroupList(asset.身分組);
  if (assetGroups.includes('全部') || assetGroups.includes('共用') || assetGroups.includes('*')) {
    return true;
  }
  if (userGroups.length === 0) return assetGroups.length === 0;
  return assetGroups.some((g) => userGroups.includes(g));
}

function makeOpId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface AppContextValue {
  appMode: HostAppMode;
  user: AuthUser | null;
  token: string;
  gasUrl: string;
  isGasUrlLocked: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  setGasUrl: (url: string) => void;
  login: (params: { gasUrl: string; username: string; pin: string }) => Promise<void>;
  logout: () => void;

  loading: boolean;
  refreshing: boolean;
  lastSyncedAt: string;
  isOnline: boolean;
  deviceOnline: boolean;
  forceOffline: boolean;
  setForceOffline: (val: boolean) => void;
  autoSyncEnabled: boolean;
  toggleAutoSync: () => void;
  syncIntervalSec: number;
  setSyncIntervalSec: (sec: number) => void;
  requestTimeoutSec: number;
  setRequestTimeoutSec: (sec: number) => void;
  syncStatus: SyncStatus;
  pendingSyncCount: number;
  offlineQueue: OfflineOp[];
  syncError: string;
  retrySync: () => Promise<void>;
  removeOfflineOp: (opId: string) => void;
  clearOfflineQueue: () => void;

  headers: string[];
  customHeaders: string[];
  visibleColumns: string[];
  toggleColumnVisibility: (col: string) => void;
  resetVisibleColumns: () => void;

  assets: Asset[];
  restrictedAssetIds: string[];
  logs: InventoryLog[];
  users: UserAccount[];
  buildingRecords: BuildingRecord[];
  locationRecords: LocationRecord[];
  buildingOptions: BuildingOption[];
  roomsByBuildingKey: Record<string, RoomOption[]>;
  getRoomOptionsForBuilding: (buildingKey: string) => RoomOption[];
  custodians: string[];
  groups: string[];

  refreshData: (silent?: boolean) => Promise<void>;
  submitScan: (scan: ScanPayload) => Promise<void>;
  saveAsset: (asset: Asset, originalAssetId?: string) => Promise<void>;
  patchAssetFields: (assetId: string, patch: Record<string, string>) => Promise<void>;
  deleteAsset: (assetId: string) => Promise<void>;
  manageColumn: (op: 'add' | 'rename' | 'delete', colName: string, newName?: string) => Promise<void>;
  resetInventoryCycle: () => Promise<void>;
  manageUser: (op: 'upsert' | 'delete', targetUser: UserAccount) => Promise<void>;
  manageBuilding: (params: {
    operation: 'upsert' | 'delete';
    building: BuildingRecord;
    originalCode?: string;
    syncReferences?: boolean;
  }) => Promise<void>;
  manageLocation: (params: {
    operation: 'upsert' | 'delete' | 'bulkImport';
    location?: LocationRecord;
    originalKey?: { 地點代碼?: string; 大樓代碼?: string; 地點名稱?: string };
    locations?: LocationRecord[];
  }) => Promise<number>;
  uploadPhoto: (params: {
    base64Data: string;
    dataUrl: string;
    mimeType: string;
    fileName: string;
    assetId?: string;
  }) => Promise<string>;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (parsed && parsed.user && parsed.token && !parsed.token.startsWith('demo-token:')) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialSession = useMemo(() => loadSavedSession(), []);
  const [user, setUser] = useState<AuthUser | null>(initialSession?.user || null);
  const [token, setToken] = useState<string>(initialSession?.token || '');
  const [gasUrl, setGasUrlState] = useState<string>(() => getSavedGasUrl());
  const isGasUrlLocked = useMemo(() => isEnvGasUrlLocked(), []);
  const [activeTab, setActiveTab] = useState<NavTab>('scanner');

  const [loading, setLoading] = useState<boolean>(Boolean(initialSession));
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [deviceOnline, setDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [forceOffline, setForceOfflineState] = useState<boolean>(() => getSavedForceOffline());
  const forceOfflineRef = useRef<boolean>(forceOffline);
  forceOfflineRef.current = forceOffline;
  const effectiveOnline = deviceOnline && !forceOffline;

  const [syncIntervalSec, setSyncIntervalSecState] = useState<number>(() =>
    getSavedSyncIntervalSec()
  );
  const [requestTimeoutSec, setRequestTimeoutSecState] = useState<number>(() =>
    getSavedRequestTimeoutSec()
  );
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_SYNC_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [headers, setHeaders] = useState<string[]>([...CORE_ASSET_HEADERS]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [restrictedAssetIds, setRestrictedAssetIds] = useState<string[]>([]);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [buildingRecords, setBuildingRecords] = useState<BuildingRecord[]>([]);
  const [locationRecords, setLocationRecords] = useState<LocationRecord[]>([]);
  const [snapshotHydrated, setSnapshotHydrated] = useState<boolean>(false);

  const [visibleColumns, setVisibleColumns] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(VISIBLE_COLS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [...CORE_ASSET_HEADERS];
  });

  const [offlineQueue, setOfflineQueue] = useState<OfflineOp[]>([]);
  const [queueSyncState, setQueueSyncState] = useState<'idle' | 'syncing' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string>('');
  const [inFlightWriteCount, setInFlightWriteCount] = useState<number>(0);

  const offlineQueueRef = useRef<OfflineOp[]>([]);
  offlineQueueRef.current = offlineQueue;
  const isFlushingRef = useRef(false);
  const inFlightWritesRef = useRef(0);
  const lastRefreshAtRef = useRef(0);
  const hasHydratedRef = useRef(false);

  // 監聽網路上線 / 離線狀態
  useEffect(() => {
    const handleOnline = () => setDeviceOnline(true);
    const handleOffline = () => setDeviceOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isEffectivelyOffline = useCallback(
    () => (typeof navigator !== 'undefined' && !navigator.onLine) || forceOfflineRef.current,
    []
  );

  const setForceOffline = useCallback((val: boolean) => {
    forceOfflineRef.current = val;
    saveForceOffline(val);
    setForceOfflineState(val);
  }, []);

  const setSyncIntervalSec = useCallback((sec: number) => {
    saveSyncIntervalSec(sec);
    setSyncIntervalSecState(getSavedSyncIntervalSec());
  }, []);

  const setRequestTimeoutSec = useCallback((sec: number) => {
    saveRequestTimeoutSec(sec);
    setRequestTimeoutSecState(getSavedRequestTimeoutSec());
  }, []);

  const toggleAutoSync = useCallback(() => {
    setAutoSyncEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(AUTO_SYNC_KEY, String(next));
      return next;
    });
  }, []);

  const setGasUrl = useCallback(
    (url: string) => {
      if (isGasUrlLocked) return;
      saveGasUrl(url);
      setGasUrlState(url.trim());
    },
    [isGasUrlLocked]
  );

  const persistQueue = useCallback((nextQueue: OfflineOp[]) => {
    offlineQueueRef.current = nextQueue;
    setOfflineQueue(nextQueue);
    idbSet(QUEUE_IDB_KEY, nextQueue).catch(() => {});
  }, []);

  const enqueueOp = useCallback(
    (op: OfflineOp) => {
      const current = offlineQueueRef.current;
      let next: OfflineOp[];

      // 若連續離線編輯同一筆財產，合併成單筆 saveAsset 避免重複請求
      if (op.kind === 'saveAsset') {
        const key = (op.originalAssetId || op.asset.財產編號).trim();
        const existingIdx = current.findIndex(
          (item) =>
            item.kind === 'saveAsset' &&
            (item.originalAssetId || item.asset.財產編號).trim() === key
        );
        if (existingIdx >= 0) {
          next = [...current];
          const prevOp = next[existingIdx] as Extract<OfflineOp, { kind: 'saveAsset' }>;
          next[existingIdx] = {
            ...op,
            originalAssetId: prevOp.originalAssetId || op.originalAssetId,
          };
          persistQueue(next);
          return;
        }
      }

      next = [...current, op];
      persistQueue(next);
    },
    [persistQueue]
  );

  const removeOfflineOp = useCallback(
    (opId: string) => {
      const next = offlineQueueRef.current.filter((o) => o.id !== opId);
      persistQueue(next);
      if (next.length === 0) {
        setQueueSyncState('idle');
        setSyncError('');
      }
    },
    [persistQueue]
  );

  const clearOfflineQueue = useCallback(() => {
    persistQueue([]);
    setQueueSyncState('idle');
    setSyncError('');
  }, [persistQueue]);

  // 啟動時先從 IndexedDB 秒速還原離線快照與待同步佇列（斷線重開網頁亦可立即作業）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedSnapshot, savedQueue] = await Promise.all([
        idbGet<OfflineSnapshot>(SNAPSHOT_IDB_KEY),
        idbGet<OfflineOp[]>(QUEUE_IDB_KEY),
      ]);

      if (cancelled) return;

      // 遷移舊版 localStorage 盤點佇列（若存在）
      let initialQueue: OfflineOp[] = Array.isArray(savedQueue) ? savedQueue : [];
      try {
        const legacyRaw = localStorage.getItem(LEGACY_SYNC_QUEUE_KEY);
        if (legacyRaw) {
          const legacyScans = JSON.parse(legacyRaw) as ScanPayload[];
          if (Array.isArray(legacyScans) && legacyScans.length > 0) {
            const migrated: OfflineOp[] = legacyScans.map((scan) => ({
              id: scan.clientTaskId || makeOpId(),
              kind: 'scan',
              createdAt: scan.scannedAt || nowTimeStr(),
              summary: `掃描盤點 [${scan.assetId}] (${scan.status})`,
              payload: scan,
            }));
            initialQueue = [...initialQueue, ...migrated];
          }
          localStorage.removeItem(LEGACY_SYNC_QUEUE_KEY);
        }
      } catch {
        // ignore
      }

      if (initialQueue.length > 0) {
        persistQueue(initialQueue);
      }

      if (savedSnapshot && Array.isArray(savedSnapshot.assets)) {
        setHeaders(
          savedSnapshot.headers?.length > 0 ? savedSnapshot.headers : [...CORE_ASSET_HEADERS]
        );
        setAssets(savedSnapshot.assets);
        setRestrictedAssetIds(
          Array.isArray(savedSnapshot.restrictedAssetIds) ? savedSnapshot.restrictedAssetIds : []
        );
        setLogs(Array.isArray(savedSnapshot.logs) ? savedSnapshot.logs : []);
        setUsers(Array.isArray(savedSnapshot.users) ? savedSnapshot.users : []);
        setBuildingRecords(
          Array.isArray(savedSnapshot.buildingRecords) ? savedSnapshot.buildingRecords : []
        );
        setLocationRecords(
          Array.isArray(savedSnapshot.locationRecords) ? savedSnapshot.locationRecords : []
        );
        if (savedSnapshot.lastSyncedAt) setLastSyncedAt(savedSnapshot.lastSyncedAt);
        setSnapshotHydrated(true);
        if (initialSession) {
          setLoading(false);
        }
      }
      hasHydratedRef.current = true;
    })();

    return () => {
      cancelled = true;
    };
  }, [initialSession, persistQueue]);

  // 每次本地資料變動即自動保存快照至 IndexedDB（防抖 350ms）
  useEffect(() => {
    if (!user || !hasHydratedRef.current) return;
    if (assets.length === 0 && buildingRecords.length === 0 && locationRecords.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      const snap: OfflineSnapshot = {
        headers,
        assets,
        logs,
        users,
        buildingRecords,
        locationRecords,
        lastSyncedAt,
        savedAt: nowTimeStr(),
      };
      idbSet(SNAPSHOT_IDB_KEY, snap).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [user, headers, assets, logs, users, buildingRecords, locationRecords, lastSyncedAt]);

  const refreshData = useCallback(
    async (silent = false) => {
      if (!user || !token || !gasUrl) return;
      if (isEffectivelyOffline()) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (
        silent &&
        (inFlightWritesRef.current > 0 ||
          isFlushingRef.current ||
          offlineQueueRef.current.length > 0)
      ) {
        return;
      }
      if (!silent) setRefreshing(true);
      try {
        const res = await api.bootstrap({ gasUrl, token });
        lastRefreshAtRef.current = Date.now();
        if (
          silent &&
          (inFlightWritesRef.current > 0 || offlineQueueRef.current.length > 0)
        ) {
          return;
        }
        const nextHeaders = res.headers.length > 0 ? res.headers : [...CORE_ASSET_HEADERS];
        const nextBuildings = Array.isArray(res.buildings) ? res.buildings : [];
        const nextLocations = Array.isArray(res.locations) ? res.locations : [];
        const syncTime = res.serverTime || new Date().toLocaleTimeString('zh-TW');
        const nextAssets =
          user.role === 'Admin'
            ? res.assets
            : res.assets.filter((a) => canUserAccessAsset(user, a));
        const allowedIds = new Set(nextAssets.map((a) => a.財產編號));
        const nextLogs =
          user.role === 'Admin'
            ? res.logs
            : res.logs.filter((l) => allowedIds.has(l.財產編號));

        const nextRestricted = Array.isArray(res.restrictedAssetIds) ? res.restrictedAssetIds : [];

        setHeaders(nextHeaders);
        setAssets(nextAssets);
        setRestrictedAssetIds(nextRestricted);
        setLogs(nextLogs);
        setBuildingRecords(nextBuildings);
        setLocationRecords(nextLocations);
        if (res.users) setUsers(res.users);
        setLastSyncedAt(syncTime);
        setSnapshotHydrated(true);

        idbSet<OfflineSnapshot>(SNAPSHOT_IDB_KEY, {
          headers: nextHeaders,
          assets: res.assets,
          restrictedAssetIds: nextRestricted,
          logs: res.logs,
          users: res.users || [],
          buildingRecords: nextBuildings,
          locationRecords: nextLocations,
          lastSyncedAt: syncTime,
          savedAt: nowTimeStr(),
        }).catch(() => {});

        setVisibleColumns((prev) => {
          const saved = localStorage.getItem(VISIBLE_COLS_KEY);
          if (!saved) return res.headers;
          const valid = prev.filter((c) => res.headers.includes(c));
          return valid.length > 0 ? valid : res.headers;
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('憑證') || msg.includes('過期')) {
          localStorage.removeItem(SESSION_KEY);
          setUser(null);
          setToken('');
          throw err;
        }
        // 若已有離線快取且僅因斷線失敗，保持靜默不中斷離線作業
        if (!silent && !isNetworkFailure(err)) {
          throw err;
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [gasUrl, token, user]
  );

  // 登入後載入最新資料（僅在無離線暫存佇列時直接拉取，否則先重放佇列）
  useEffect(() => {
    if (user && token && gasUrl) {
      if (effectiveOnline && offlineQueueRef.current.length === 0) {
        refreshData(snapshotHydrated).catch(() => {
          setLoading(false);
        });
      } else if (snapshotHydrated || !effectiveOnline) {
        setLoading(false);
      }
    } else {
      setLoading(false);
    }
  }, [user, token, gasUrl, effectiveOnline, snapshotHydrated, refreshData]);

  // 依序重放離線佇列至 Google Sheets / 測試伺服器
  const flushOfflineQueue = useCallback(async () => {
    if (!user || !token || !gasUrl || isFlushingRef.current) return;
    if (isEffectivelyOffline()) return;
    if (offlineQueueRef.current.length === 0) {
      setQueueSyncState('idle');
      setSyncError('');
      return;
    }

    isFlushingRef.current = true;
    setQueueSyncState('syncing');
    setSyncError('');

    const tempPhotoUrlMap = new Map<string, string>();
    const replaceTempUrl = (raw?: string) => {
      if (!raw) return raw;
      return tempPhotoUrlMap.get(raw) || raw;
    };

    try {
      while (offlineQueueRef.current.length > 0) {
        if (isEffectivelyOffline()) {
          throw new Error('網路已離線');
        }

        const queue = offlineQueueRef.current;
        const first = queue[0];

        // 連續多筆 scan 合併成單次 batchScanAssets 提高同步效率
        if (first.kind === 'scan') {
          const scanBatch: Extract<OfflineOp, { kind: 'scan' }>[] = [];
          for (const op of queue) {
            if (op.kind === 'scan') scanBatch.push(op);
            else break;
          }
          const payloads = scanBatch.map((op) => ({
            ...op.payload,
            photoUrl: replaceTempUrl(op.payload.photoUrl),
          }));
          const batchRes = await api.batchScanAssets({ gasUrl, token }, payloads);
          const failedList = Array.isArray(batchRes.results)
            ? batchRes.results.filter((r) => r && r.ok === false)
            : [];
          const failedIds = new Set(failedList.map((r) => r.assetId));
          const succeededOpIds = new Set(
            scanBatch.filter((s) => !failedIds.has(s.payload.assetId)).map((s) => s.id)
          );
          if (succeededOpIds.size > 0) {
            persistQueue(offlineQueueRef.current.filter((o) => !succeededOpIds.has(o.id)));
          }
          if (failedList.length > 0) {
            throw new Error(failedList[0].error || '部分盤點資料被後端拒絕寫入');
          }
          continue;
        }

        if (first.kind === 'uploadPhoto') {
          const res = await api.uploadPhoto({ gasUrl, token }, first.params);
          tempPhotoUrlMap.set(first.tempDataUrl, res.photoUrl);

          // 將後續佇列與畫面中的暫存 dataUrl 替換為雲端 Drive 網址
          const remaining = offlineQueueRef.current
            .filter((o) => o.id !== first.id)
            .map((o) => {
              if (o.kind === 'scan' && o.payload.photoUrl === first.tempDataUrl) {
                return { ...o, payload: { ...o.payload, photoUrl: res.photoUrl } };
              }
              if (o.kind === 'saveAsset' && o.asset.照片網址 === first.tempDataUrl) {
                return { ...o, asset: { ...o.asset, 照片網址: res.photoUrl } };
              }
              return o;
            });
          persistQueue(remaining);

          setAssets((prev) =>
            prev.map((a) =>
              a.照片網址 === first.tempDataUrl ? { ...a, 照片網址: res.photoUrl } : a
            )
          );
          setLogs((prev) =>
            prev.map((l) =>
              l.照片網址 === first.tempDataUrl ? { ...l, 照片網址: res.photoUrl } : l
            )
          );
          continue;
        }

        if (first.kind === 'saveAsset') {
          const assetToSave: Asset = {
            ...first.asset,
            照片網址: replaceTempUrl(first.asset.照片網址) || '',
          };
          await api.saveAsset({ gasUrl, token }, assetToSave, first.originalAssetId);
          persistQueue(offlineQueueRef.current.filter((o) => o.id !== first.id));
          continue;
        }

        if (first.kind === 'deleteAsset') {
          await api.deleteAsset({ gasUrl, token }, first.assetId);
          persistQueue(offlineQueueRef.current.filter((o) => o.id !== first.id));
          continue;
        }

        if (first.kind === 'manageBuilding') {
          await api.manageBuildings({ gasUrl, token }, first.params);
          persistQueue(offlineQueueRef.current.filter((o) => o.id !== first.id));
          continue;
        }

        if (first.kind === 'manageLocation') {
          await api.manageLocations({ gasUrl, token }, first.params);
          persistQueue(offlineQueueRef.current.filter((o) => o.id !== first.id));
          continue;
        }
      }

      setQueueSyncState('idle');
      setSyncError('');
      setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));

      // 全部補同步完成後，靜默拉取雲端最新完整資料
      const fresh = await api.bootstrap({ gasUrl, token }).catch(() => null);
      if (fresh && offlineQueueRef.current.length === 0) {
        setHeaders(fresh.headers.length > 0 ? fresh.headers : [...CORE_ASSET_HEADERS]);
        setAssets(fresh.assets);
        setLogs(fresh.logs);
        if (Array.isArray(fresh.buildings)) setBuildingRecords(fresh.buildings);
        if (Array.isArray(fresh.locations)) setLocationRecords(fresh.locations);
      }
    } catch (err) {
      if (isNetworkFailure(err)) {
        setQueueSyncState('idle');
        setSyncError('網路中斷，暫存資料保留於本機，恢復連線後將自動補同步');
      } else {
        setQueueSyncState('error');
        setSyncError(err instanceof Error ? err.message : '雲端補同步失敗');
      }
    } finally {
      isFlushingRef.current = false;
    }
  }, [gasUrl, token, user, persistQueue]);

  // 網路連線狀態為上線且佇列有資料時，自動觸發補同步
  useEffect(() => {
    if (
      effectiveOnline &&
      offlineQueue.length > 0 &&
      user &&
      token &&
      gasUrl &&
      !isFlushingRef.current &&
      queueSyncState !== 'error'
    ) {
      const timer = window.setTimeout(() => {
        flushOfflineQueue();
      }, 300);
      return () => window.clearTimeout(timer);
    }
  }, [effectiveOnline, offlineQueue.length, user, token, gasUrl, queueSyncState, flushOfflineQueue]);

  // 即時自動同步：依設定秒數於前景拉取最新資料，若尚有離線佇列則優先重試補同步
  useEffect(() => {
    if (!user || !token || !gasUrl || !autoSyncEnabled) return;

    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      if (isEffectivelyOffline()) return;
      if (offlineQueueRef.current.length > 0) {
        flushOfflineQueue();
        return;
      }
      if (isFlushingRef.current || inFlightWritesRef.current > 0) return;
      if (Date.now() - lastRefreshAtRef.current < 2500) return;
      refreshData(true).catch(() => {});
    };

    const intervalId = window.setInterval(tick, syncIntervalSec * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') tick();
    };
    const onOnline = () => {
      setDeviceOnline(true);
      setQueueSyncState('idle');
      tick();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [
    user,
    token,
    gasUrl,
    autoSyncEnabled,
    syncIntervalSec,
    isEffectivelyOffline,
    flushOfflineQueue,
    refreshData,
  ]);

  const login = useCallback(
    async (params: { gasUrl: string; username: string; pin: string }) => {
      const targetUrl = isGasUrlLocked ? gasUrl : params.gasUrl.trim();
      if (!isGasUrlLocked) {
        setGasUrl(targetUrl);
      }
      const res = await api.login(targetUrl, params.username, params.pin);
      const session: SavedSession = {
        user: res.user,
        token: res.token,
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      setToken(res.token);
      setUser(res.user);
      setLoading(true);
      setActiveTab('scanner');
    },
    [gasUrl, isGasUrlLocked, setGasUrl]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    idbDelete(SNAPSHOT_IDB_KEY).catch(() => {});
    setUser(null);
    setToken('');
    setAssets([]);
    setRestrictedAssetIds([]);
    setLogs([]);
    setUsers([]);
    setBuildingRecords([]);
    setLocationRecords([]);
    setSnapshotHydrated(false);
  }, []);

  const submitScan = useCallback(
    async (scan: ScanPayload) => {
      if (!user) throw new Error('尚未登入');
      const taskId = scan.clientTaskId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: ScanPayload = { ...scan, clientTaskId: taskId };

      const matchedAsset = assets.find((a) => a.財產編號 === payload.assetId);
      const origBuilding = matchedAsset ? getAssetBuilding(matchedAsset) : '(未列帳)';
      const origClassroom = matchedAsset ? getAssetClassroom(matchedAsset) : '';

      setAssets((prev) => {
        const idx = prev.findIndex((a) => a.財產編號 === payload.assetId);
        if (idx >= 0) {
          const next = [...prev];
          const target = { ...next[idx] };
          if (payload.updateLocation) {
            if (payload.scannedBuilding) target.存放大樓 = payload.scannedBuilding;
            if (payload.scannedClassroom) target.存放教室 = payload.scannedClassroom;
          }
          target.盤點狀態 = payload.status;
          target.最後盤點時間 = payload.scannedAt;
          target.最後盤點人 = user.username || user.name;
          if (payload.note) target.備註 = payload.note;
          if (payload.photoUrl) target.照片網址 = payload.photoUrl;
          next[idx] = target;
          return next;
        }
        if (payload.isUnlisted) {
          const newAsset: Asset = {
            財產編號: payload.assetId,
            財產名稱: payload.assetName || '未列帳項目',
            存放大樓: payload.scannedBuilding || '未指定大樓',
            存放教室: payload.scannedClassroom || '未指定教室',
            保管人: '',
            身分組:
              user.role !== 'Admin' && user.group && user.group !== '全部' && user.group !== '*'
                ? user.group
                : '',
            照片網址: payload.photoUrl || '',
            盤點狀態: payload.status || '異常',
            最後盤點時間: payload.scannedAt,
            最後盤點人: user.username || user.name,
            備註: `[未列帳異常項目] ${payload.note || ''}`,
          };
          return [...prev, newAsset];
        }
        return prev;
      });

      setLogs((prev) => [
        {
          紀錄ID: `LOCAL-${taskId}`,
          盤點時間: payload.scannedAt,
          財產編號: payload.assetId,
          財產名稱: matchedAsset?.財產名稱 || payload.assetName || '未列帳項目',
          原存放大樓: origBuilding,
          原存放教室: origClassroom,
          盤點時大樓: payload.scannedBuilding || origBuilding,
          盤點時教室: payload.scannedClassroom || origClassroom,
          盤點狀態: payload.status,
          異常說明: payload.note || '',
          盤點人員: user.username || user.name,
          照片網址: payload.photoUrl || '',
        },
        ...prev,
      ]);

      enqueueOp({
        id: taskId,
        kind: 'scan',
        createdAt: payload.scannedAt || nowTimeStr(),
        summary: `掃描盤點 [${payload.assetId}] ${matchedAsset?.財產名稱 || payload.assetName || ''} (${payload.status})`,
        payload,
      });
    },
    [user, assets, enqueueOp]
  );

  const retrySync = useCallback(async () => {
    setQueueSyncState('syncing');
    setSyncError('');
    await flushOfflineQueue();
  }, [flushOfflineQueue]);

  const saveAsset = useCallback(
    async (asset: Asset, originalAssetId?: string) => {
      const targetKey = (originalAssetId || asset.財產編號).trim();
      const snapshot = assets;

      // 樂觀更新前端清冊
      setAssets((prev) => {
        const idx = prev.findIndex((a) => a.財產編號 === targetKey);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...asset };
          return next;
        }
        return [asset, ...prev];
      });

      const op: OfflineOp = {
        id: makeOpId(),
        kind: 'saveAsset',
        createdAt: nowTimeStr(),
        summary: `${originalAssetId ? '編輯財產' : '新增財產'} [${asset.財產編號}] ${asset.財產名稱}`,
        asset,
        originalAssetId,
      };

      if (isEffectivelyOffline()) {
        enqueueOp(op);
        return;
      }

      inFlightWritesRef.current += 1;
      setInFlightWriteCount(inFlightWritesRef.current);
      try {
        await api.saveAsset({ gasUrl, token }, asset, originalAssetId);
        setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
        if (inFlightWritesRef.current === 1 && offlineQueueRef.current.length === 0) {
          await refreshData(true).catch(() => {});
        }
      } catch (err) {
        if (isNetworkFailure(err)) {
          enqueueOp(op);
          return;
        }
        setAssets(snapshot);
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        setInFlightWriteCount(inFlightWritesRef.current);
      }
    },
    [assets, gasUrl, token, enqueueOp, refreshData]
  );

  const patchAssetFields = useCallback(
    async (assetId: string, patch: Record<string, string>) => {
      const current = assets.find((a) => a.財產編號 === assetId);
      if (!current) throw new Error(`找不到財產編號：${assetId}`);
      const updated: Asset = { ...current, ...patch };
      await saveAsset(updated, assetId);
    },
    [assets, saveAsset]
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      const snapshot = assets;
      const target = assets.find((a) => a.財產編號 === assetId);
      setAssets((prev) => prev.filter((a) => a.財產編號 !== assetId));

      const op: OfflineOp = {
        id: makeOpId(),
        kind: 'deleteAsset',
        createdAt: nowTimeStr(),
        summary: `刪除財產 [${assetId}] ${target?.財產名稱 || ''}`,
        assetId,
      };

      if (isEffectivelyOffline()) {
        enqueueOp(op);
        return;
      }

      inFlightWritesRef.current += 1;
      setInFlightWriteCount(inFlightWritesRef.current);
      try {
        await api.deleteAsset({ gasUrl, token }, assetId);
        setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
      } catch (err) {
        if (isNetworkFailure(err)) {
          enqueueOp(op);
          return;
        }
        setAssets(snapshot);
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        setInFlightWriteCount(inFlightWritesRef.current);
      }
    },
    [assets, gasUrl, token, enqueueOp]
  );

  const manageColumn = useCallback(
    async (op: 'add' | 'rename' | 'delete', colName: string, newName?: string) => {
      if (isEffectivelyOffline()) {
        throw new Error('結構性的 Google Sheets 欄位增刪作業需於連線狀態下執行');
      }
      const res = await api.manageColumns({ gasUrl, token }, op, colName, newName);
      if (op === 'add' && res.headers.includes(colName)) {
        setVisibleColumns((prev) => {
          const next = Array.from(new Set([...prev, colName]));
          localStorage.setItem(VISIBLE_COLS_KEY, JSON.stringify(next));
          return next;
        });
      }
      await refreshData(true);
    },
    [gasUrl, token, refreshData, isEffectivelyOffline]
  );

  const resetInventoryCycle = useCallback(async () => {
    if (isEffectivelyOffline()) {
      throw new Error('重設全體盤點週期需於連線狀態下執行');
    }
    await api.resetInventoryCycle({ gasUrl, token });
    await refreshData(true);
  }, [gasUrl, token, refreshData, isEffectivelyOffline]);

  const manageUser = useCallback(
    async (op: 'upsert' | 'delete', targetUser: UserAccount) => {
      if (isEffectivelyOffline()) {
        throw new Error('帳號與權限異動需於連線狀態下執行');
      }
      await api.manageUsers({ gasUrl, token }, op, targetUser);
      await refreshData(true);
    },
    [gasUrl, token, refreshData, isEffectivelyOffline]
  );

  const manageBuilding = useCallback(
    async (params: {
      operation: 'upsert' | 'delete';
      building: BuildingRecord;
      originalCode?: string;
      syncReferences?: boolean;
    }) => {
      const snapB = buildingRecords;
      const snapL = locationRecords;
      const snapA = assets;

      const code = String(params.building.大樓代碼 || '').trim().toUpperCase();
      const origCode = String(params.originalCode || code).trim().toUpperCase();

      // 樂觀更新本地大樓與關聯參考
      if (params.operation === 'delete') {
        setBuildingRecords((prev) =>
          prev.filter((b) => String(b.大樓代碼 || '').trim().toUpperCase() !== origCode)
        );
      } else {
        const oldB = buildingRecords.find(
          (b) => String(b.大樓代碼 || '').trim().toUpperCase() === origCode
        );
        const oldName = String(oldB?.大樓名稱 || '').trim();
        setBuildingRecords((prev) => {
          const idx = prev.findIndex(
            (b) => String(b.大樓代碼 || '').trim().toUpperCase() === origCode
          );
          const rec: BuildingRecord = {
            大樓代碼: code,
            大樓名稱: params.building.大樓名稱.trim(),
            備註: params.building.備註?.trim() || '',
          };
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = rec;
            return next;
          }
          return [...prev, rec];
        });
        if (params.syncReferences !== false && oldB) {
          if (code !== origCode) {
            setLocationRecords((prev) =>
              prev.map((loc) =>
                String(loc.大樓代碼 || '').trim().toUpperCase() === origCode
                  ? { ...loc, 大樓代碼: code }
                  : loc
              )
            );
          }
          setAssets((prev) =>
            prev.map((a) => {
              const v = String(a.存放大樓 || '').trim();
              if (v.toUpperCase() === origCode && code !== origCode) {
                return { ...a, 存放大樓: code };
              }
              if (oldName && v === oldName && params.building.大樓名稱 !== oldName) {
                return { ...a, 存放大樓: params.building.大樓名稱 };
              }
              return a;
            })
          );
        }
      }

      const op: OfflineOp = {
        id: makeOpId(),
        kind: 'manageBuilding',
        createdAt: nowTimeStr(),
        summary:
          params.operation === 'delete'
            ? `刪除大樓 [${origCode}]`
            : `更新大樓 [${code}] ${params.building.大樓名稱}`,
        params,
      };

      if (isEffectivelyOffline()) {
        enqueueOp(op);
        return;
      }

      inFlightWritesRef.current += 1;
      setInFlightWriteCount(inFlightWritesRef.current);
      try {
        await api.manageBuildings({ gasUrl, token }, params);
        setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
      } catch (err) {
        if (isNetworkFailure(err)) {
          enqueueOp(op);
          return;
        }
        setBuildingRecords(snapB);
        setLocationRecords(snapL);
        setAssets(snapA);
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        setInFlightWriteCount(inFlightWritesRef.current);
      }
    },
    [buildingRecords, locationRecords, assets, gasUrl, token, enqueueOp]
  );

  const manageLocation = useCallback(
    async (params: {
      operation: 'upsert' | 'delete' | 'bulkImport';
      location?: LocationRecord;
      originalKey?: { 地點代碼?: string; 大樓代碼?: string; 地點名稱?: string };
      locations?: LocationRecord[];
    }) => {
      const snapL = locationRecords;
      let localImported = 0;

      if (params.operation === 'bulkImport' && Array.isArray(params.locations)) {
        setLocationRecords((prev) => {
          const next = [...prev];
          for (const it of params.locations || []) {
            const c = String(it.地點代碼 || '').trim().toUpperCase();
            const b = String(it.大樓代碼 || '').trim().toUpperCase();
            const n = String(it.地點名稱 || c).trim();
            const exists = next.some(
              (x) =>
                (c && String(x.地點代碼 || '').trim().toUpperCase() === c) ||
                (String(x.大樓代碼 || '').trim().toUpperCase() === b &&
                  String(x.地點名稱 || '').trim() === n)
            );
            if (!exists) {
              next.push({ 地點代碼: c, 大樓代碼: b, 地點名稱: n, 備註: it.備註 || '' });
              localImported++;
            }
          }
          return next;
        });
      } else if (params.operation === 'delete' && params.originalKey) {
        const oc = String(params.originalKey.地點代碼 || '').trim().toUpperCase();
        const ob = String(params.originalKey.大樓代碼 || '').trim().toUpperCase();
        const on = String(params.originalKey.地點名稱 || '').trim();
        setLocationRecords((prev) =>
          prev.filter((loc) => {
            const rc = String(loc.地點代碼 || '').trim().toUpperCase();
            const rb = String(loc.大樓代碼 || '').trim().toUpperCase();
            const rn = String(loc.地點名稱 || '').trim();
            if (oc) return rc !== oc;
            return !(rb === ob && rn === on);
          })
        );
      } else if (params.operation === 'upsert' && params.location) {
        const loc = params.location;
        const rc = String(loc.地點代碼 || '').trim().toUpperCase();
        const rb = String(loc.大樓代碼 || '').trim().toUpperCase();
        const rn = String(loc.地點名稱 || rc).trim();
        const oc = String(params.originalKey?.地點代碼 || '').trim().toUpperCase();
        const ob = String(params.originalKey?.大樓代碼 || '').trim().toUpperCase();
        const on = String(params.originalKey?.地點名稱 || '').trim();

        setLocationRecords((prev) => {
          const idx = prev.findIndex((x) => {
            const xc = String(x.地點代碼 || '').trim().toUpperCase();
            const xb = String(x.大樓代碼 || '').trim().toUpperCase();
            const xn = String(x.地點名稱 || '').trim();
            if (oc && xc === oc) return true;
            if (!oc && on && xb === ob && xn === on) return true;
            return false;
          });
          const rec: LocationRecord = {
            地點代碼: rc,
            大樓代碼: rb,
            地點名稱: rn,
            備註: loc.備註 || '',
          };
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = rec;
            return next;
          }
          return [...prev, rec];
        });
      }

      const op: OfflineOp = {
        id: makeOpId(),
        kind: 'manageLocation',
        createdAt: nowTimeStr(),
        summary:
          params.operation === 'bulkImport'
            ? `批次匯入 ${params.locations?.length || 0} 個地點`
            : params.operation === 'delete'
            ? `刪除地點 [${params.originalKey?.地點代碼 || params.originalKey?.地點名稱 || ''}]`
            : `儲存地點 [${params.location?.地點代碼 || ''}] ${params.location?.地點名稱 || ''}`,
        params,
      };

      if (isEffectivelyOffline()) {
        enqueueOp(op);
        return localImported;
      }

      inFlightWritesRef.current += 1;
      setInFlightWriteCount(inFlightWritesRef.current);
      try {
        const res = await api.manageLocations({ gasUrl, token }, params);
        setLastSyncedAt(new Date().toLocaleTimeString('zh-TW'));
        return res.importedCount ?? localImported;
      } catch (err) {
        if (isNetworkFailure(err)) {
          enqueueOp(op);
          return localImported;
        }
        setLocationRecords(snapL);
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        setInFlightWriteCount(inFlightWritesRef.current);
      }
    },
    [locationRecords, gasUrl, token, enqueueOp]
  );

  const uploadPhoto = useCallback(
    async (params: {
      base64Data: string;
      dataUrl: string;
      mimeType: string;
      fileName: string;
      assetId?: string;
    }) => {
      const enqueueOfflinePhoto = () => {
        if (params.assetId) {
          setAssets((prev) =>
            prev.map((a) =>
              a.財產編號 === params.assetId ? { ...a, 照片網址: params.dataUrl } : a
            )
          );
        }
        enqueueOp({
          id: makeOpId(),
          kind: 'uploadPhoto',
          createdAt: nowTimeStr(),
          summary: `離線照片上傳 ${params.assetId ? `[${params.assetId}]` : params.fileName}`,
          tempDataUrl: params.dataUrl,
          params,
        });
        return params.dataUrl;
      };

      if (isEffectivelyOffline()) {
        return enqueueOfflinePhoto();
      }

      try {
        const res = await api.uploadPhoto({ gasUrl, token }, params);
        if (params.assetId) {
          setAssets((prev) =>
            prev.map((a) => (a.財產編號 === params.assetId ? { ...a, 照片網址: res.photoUrl } : a))
          );
        }
        return res.photoUrl;
      } catch (err) {
        if (isNetworkFailure(err)) {
          return enqueueOfflinePhoto();
        }
        throw err;
      }
    },
    [gasUrl, token, enqueueOp]
  );

  const toggleColumnVisibility = useCallback(
    (col: string) => {
      if (col === '財產編號' || col === '財產名稱') return;
      setVisibleColumns((prev) => {
        const exists = prev.includes(col);
        const next = exists ? prev.filter((c) => c !== col) : [...prev, col];
        const ordered = headers.filter((h) => next.includes(h));
        localStorage.setItem(VISIBLE_COLS_KEY, JSON.stringify(ordered));
        return ordered;
      });
    },
    [headers]
  );

  const resetVisibleColumns = useCallback(() => {
    localStorage.setItem(VISIBLE_COLS_KEY, JSON.stringify(headers));
    setVisibleColumns(headers);
  }, [headers]);

  const customHeaders = useMemo(
    () => headers.filter((h) => !(CORE_ASSET_HEADERS as readonly string[]).includes(h)),
    [headers]
  );

  const { buildingOptions, roomsByBuildingKey } = useMemo(() => {
    const bMap = new Map<string, BuildingOption>();
    const rMapByB = new Map<string, Map<string, RoomOption>>();

    const ensureRoomMap = (bKey: string) => {
      if (!rMapByB.has(bKey)) rMapByB.set(bKey, new Map());
      return rMapByB.get(bKey)!;
    };

    for (const b of buildingRecords) {
      const code = String(b.大樓代碼 || '').trim().toUpperCase();
      const name = String(b.大樓名稱 || '').trim();
      const key = code || name;
      if (!key) continue;
      bMap.set(key, {
        key,
        code,
        name: name || code,
        label: formatBuildingLabel(code, name),
        isRegistered: true,
      });
      ensureRoomMap(key);
    }

    for (const loc of locationRecords) {
      const rCode = String(loc.地點代碼 || '').trim().toUpperCase();
      const rName = String(loc.地點名稱 || '').trim();
      const bCode = String(loc.大樓代碼 || '').trim().toUpperCase();
      const bKey = bCode || '未指定大樓';
      if (!bMap.has(bKey)) {
        bMap.set(bKey, {
          key: bKey,
          code: bCode,
          name: bKey,
          label: bKey,
          isRegistered: false,
        });
      }
      const rKey = rCode || rName;
      if (!rKey) continue;
      ensureRoomMap(bKey).set(rKey, {
        key: rKey,
        code: rCode,
        name: rName || rCode,
        label: formatRoomLabel(rCode, rName),
        buildingKey: bKey,
        isRegistered: true,
      });
    }

    for (const asset of assets) {
      const resolved = resolveAssetLocation(asset, buildingRecords, locationRecords);
      if (!bMap.has(resolved.buildingKey)) {
        bMap.set(resolved.buildingKey, {
          key: resolved.buildingKey,
          code: resolved.buildingCode,
          name: resolved.buildingName,
          label: resolved.buildingLabel,
          isRegistered: false,
        });
      }
      const roomMap = ensureRoomMap(resolved.buildingKey);
      if (!roomMap.has(resolved.roomKey)) {
        roomMap.set(resolved.roomKey, {
          key: resolved.roomKey,
          code: resolved.roomCode,
          name: resolved.roomName,
          label: resolved.roomLabel,
          buildingKey: resolved.buildingKey,
          isRegistered: false,
        });
      }
    }

    const sortedBuildings = Array.from(bMap.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'zh-Hant')
    );

    const roomsRecord: Record<string, RoomOption[]> = {};
    for (const [bKey, rMap] of rMapByB.entries()) {
      roomsRecord[bKey] = Array.from(rMap.values()).sort((a, b) =>
        a.label.localeCompare(b.label, 'zh-Hant')
      );
    }

    return { buildingOptions: sortedBuildings, roomsByBuildingKey: roomsRecord };
  }, [buildingRecords, locationRecords, assets]);

  const getRoomOptionsForBuilding = useCallback(
    (buildingKey: string): RoomOption[] => {
      const clean = buildingKey.trim();
      if (!clean || clean === 'ALL') {
        const allMap = new Map<string, RoomOption>();
        Object.values(roomsByBuildingKey).forEach((list) => {
          list.forEach((room) => {
            if (!allMap.has(room.key)) allMap.set(room.key, room);
          });
        });
        return Array.from(allMap.values()).sort((a, b) =>
          a.label.localeCompare(b.label, 'zh-Hant')
        );
      }
      return roomsByBuildingKey[clean] || [];
    },
    [roomsByBuildingKey]
  );

  const custodians = useMemo(() => {
    const set = new Set<string>();
    for (const a of assets) {
      const c = (a.保管人 || '').trim();
      if (c) set.add(c);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }, [assets]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const a of assets) {
      for (const g of splitGroupList(a.身分組)) {
        if (g !== '全部' && g !== '*') set.add(g);
      }
    }
    for (const u of users) {
      for (const g of splitGroupList(u.身分組)) {
        if (g !== '全部' && g !== '*') set.add(g);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }, [assets, users]);

  const pendingTotal = offlineQueue.length + inFlightWriteCount;
  const effectiveSyncStatus: SyncStatus = !effectiveOnline
    ? 'offline'
    : queueSyncState === 'error'
    ? 'error'
    : queueSyncState === 'syncing' || inFlightWriteCount > 0 || offlineQueue.length > 0
    ? 'syncing'
    : 'synced';

  const value: AppContextValue = {
    appMode: HOST_MODE,
    user,
    token,
    gasUrl,
    isGasUrlLocked,
    activeTab,
    setActiveTab,
    setGasUrl,
    login,
    logout,
    loading,
    refreshing,
    lastSyncedAt,
    isOnline: effectiveOnline,
    deviceOnline,
    forceOffline,
    setForceOffline,
    autoSyncEnabled,
    toggleAutoSync,
    syncIntervalSec,
    setSyncIntervalSec,
    requestTimeoutSec,
    setRequestTimeoutSec,
    syncStatus: effectiveSyncStatus,
    pendingSyncCount: pendingTotal,
    offlineQueue,
    syncError,
    retrySync,
    removeOfflineOp,
    clearOfflineQueue,
    headers,
    customHeaders,
    visibleColumns,
    toggleColumnVisibility,
    resetVisibleColumns,
    assets,
    restrictedAssetIds,
    logs,
    users,
    buildingRecords,
    locationRecords,
    buildingOptions,
    roomsByBuildingKey,
    getRoomOptionsForBuilding,
    custodians,
    groups,
    refreshData,
    submitScan,
    saveAsset,
    patchAssetFields,
    deleteAsset,
    manageColumn,
    resetInventoryCycle,
    manageUser,
    manageBuilding,
    manageLocation,
    uploadPhoto,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
