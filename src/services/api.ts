import type {
  Asset,
  AuthUser,
  BuildingRecord,
  InventoryLog,
  LocationRecord,
  ScanPayload,
  UserAccount,
} from '../types';

const GAS_URL_KEY = 'asset_inventory_gas_url';
const FORCE_OFFLINE_KEY = 'asset_inventory_force_offline_v1';
const REQUEST_TIMEOUT_KEY = 'asset_inventory_req_timeout_sec_v1';
const SYNC_INTERVAL_KEY = 'asset_inventory_sync_interval_sec_v1';

export function getSavedForceOffline(): boolean {
  try {
    return localStorage.getItem(FORCE_OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveForceOffline(val: boolean): void {
  try {
    localStorage.setItem(FORCE_OFFLINE_KEY, val ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function getSavedRequestTimeoutSec(): number {
  try {
    const raw = Number(localStorage.getItem(REQUEST_TIMEOUT_KEY));
    if (!Number.isFinite(raw) || raw <= 0) return 20;
    return Math.min(120, Math.max(5, Math.round(raw)));
  } catch {
    return 20;
  }
}

export function saveRequestTimeoutSec(sec: number): void {
  const clamped = Math.min(120, Math.max(5, Math.round(Number(sec) || 20)));
  try {
    localStorage.setItem(REQUEST_TIMEOUT_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

export function getSavedSyncIntervalSec(): number {
  try {
    const raw = Number(localStorage.getItem(SYNC_INTERVAL_KEY));
    if (!Number.isFinite(raw) || raw <= 0) return 10;
    return Math.min(600, Math.max(5, Math.round(raw)));
  } catch {
    return 10;
  }
}

export function saveSyncIntervalSec(sec: number): void {
  const clamped = Math.min(600, Math.max(5, Math.round(Number(sec) || 10)));
  try {
    localStorage.setItem(SYNC_INTERVAL_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutSec: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = Math.max(5, timeoutSec) * 1000;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`網路連線逾時 (超過 ${timeoutSec} 秒)`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export type HostAppMode = 'live' | 'test';

export function getHostAppMode(): HostAppMode {
  return typeof __APP_MODE__ !== 'undefined' && __APP_MODE__ === 'test' ? 'test' : 'live';
}

function isDesktopAppWindow(): boolean {
  return typeof window !== 'undefined' && Boolean(window.desktopAPI?.isDesktop);
}

function isDesktopBundleBuild(): boolean {
  return (typeof __IS_DESKTOP__ !== 'undefined' && __IS_DESKTOP__) || isDesktopAppWindow();
}

export function isDesktopRuntime(): boolean {
  return isDesktopAppWindow();
}

export function isEnvGasUrlLocked(): boolean {
  if (isDesktopBundleBuild()) return false;
  if (getHostAppMode() === 'test') return true;
  const envUrl = import.meta.env.VITE_GAS_API_URL as string | undefined;
  return Boolean(envUrl && envUrl.trim());
}

export function initGasUrlFromQuery(): string {
  if (typeof window === 'undefined' || isEnvGasUrlLocked()) return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const gasParam = params.get('gas');
    if (gasParam && gasParam.trim()) {
      const clean = gasParam.trim();
      localStorage.setItem(GAS_URL_KEY, clean);
      params.delete('gas');
      const remaining = params.toString();
      const nextUrl =
        window.location.pathname +
        (remaining ? `?${remaining}` : '') +
        window.location.hash;
      window.history.replaceState({}, '', nextUrl);
      return clean;
    }
  } catch {
    // ignore malformed URL params
  }
  return '';
}

export function getSavedGasUrl(): string {
  if (isDesktopBundleBuild()) {
    const fromQuery = initGasUrlFromQuery();
    if (fromQuery) return fromQuery;
    const local = localStorage.getItem(GAS_URL_KEY)?.trim() || '';
    if (local) {
      if (isDesktopAppWindow()) {
        window.desktopAPI?.setSharedGasUrl?.(local).catch(() => {});
      }
      return local;
    }
    const hostShared =
      typeof window !== 'undefined' && window.__HOST_GAS_URL__ ? window.__HOST_GAS_URL__.trim() : '';
    if (hostShared) {
      localStorage.setItem(GAS_URL_KEY, hostShared);
      return hostShared;
    }
    return '';
  }
  if (getHostAppMode() === 'test') {
    const testGas = (import.meta.env.VITE_TEST_GAS_API_URL as string | undefined)?.trim() || '';
    return testGas || '/__test_api';
  }
  const envUrl = (import.meta.env.VITE_GAS_API_URL as string | undefined)?.trim() || '';
  if (envUrl) return envUrl;
  const fromQuery = initGasUrlFromQuery();
  if (fromQuery) return fromQuery;
  const local = localStorage.getItem(GAS_URL_KEY);
  return local ? local.trim() : '';
}

export function saveGasUrl(url: string) {
  if (isEnvGasUrlLocked()) return;
  const clean = url.trim();
  localStorage.setItem(GAS_URL_KEY, clean);
  if (isDesktopAppWindow()) {
    window.desktopAPI?.setSharedGasUrl?.(clean).catch(() => {});
  }
}

interface ApiCallOptions {
  gasUrl: string;
  token: string;
}

async function postToGas<T>(
  gasUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  if (!gasUrl) {
    throw new Error('尚未設定 Google Apps Script API 網址');
  }
  if (getSavedForceOffline()) {
    throw new TypeError('目前已開啟手動離線作業模式');
  }

  // 使用 text/plain 避開瀏覽器對 GAS Web App 的 CORS OPTIONS 預檢請求
  let response: Response;
  try {
    response = await fetchWithTimeout(
      gasUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        redirect: 'follow',
      },
      getSavedRequestTimeoutSec()
    );
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        '無法連線至 GAS 後端（請確認 GAS 部署權限為「所有人 (Anyone)」、網址為 /exec，或檢查網路連線）'
      );
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(`伺服器連線失敗 (HTTP ${response.status})`);
  }

  const text = await response.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('GAS 回傳非 JSON 格式，請確認 Web App 權限已設定為「所有人 (Anyone)」');
  }

  if (!json.ok) {
    throw new Error(String(json.error || '操作失敗'));
  }

  return json as T;
}

export async function pingGasEndpoint(
  gasUrl: string,
  options?: { bypassForceOffline?: boolean }
): Promise<{ ok: boolean; message: string; serverTime?: string; latencyMs: number }> {
  const cleanUrl = gasUrl.trim();
  if (!cleanUrl) {
    throw new Error('請輸入 Google Apps Script Web App 網址');
  }
  if (!options?.bypassForceOffline && getSavedForceOffline()) {
    throw new Error('目前已開啟手動離線作業模式');
  }
  const sep = cleanUrl.includes('?') ? '&' : '?';
  const t0 = performance.now();
  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${cleanUrl}${sep}action=ping`,
      {
        method: 'GET',
        redirect: 'follow',
      },
      getSavedRequestTimeoutSec()
    );
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        '無法連線至 GAS（請確認 GAS 部署「誰可以存取」為「所有人 (Anyone)」且網址結尾為 /exec）'
      );
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    ok: boolean;
    message?: string;
    serverTime?: string;
    error?: string;
  };
  if (!data.ok) {
    throw new Error(data.error || 'API 回應異常');
  }
  return {
    ok: true,
    message: data.message || '連線成功',
    serverTime: data.serverTime,
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}

export const api = {
  async login(
    gasUrl: string,
    username: string,
    pin: string
  ): Promise<{ user: AuthUser; token: string }> {
    return postToGas<{ ok: true; user: AuthUser; token: string }>(gasUrl, {
      action: 'login',
      username,
      pin,
    });
  },

  async bootstrap(opts: ApiCallOptions): Promise<{
    headers: string[];
    coreHeaders: string[];
    assets: Asset[];
    restrictedAssetIds?: string[];
    logs: InventoryLog[];
    buildings?: BuildingRecord[];
    locations?: LocationRecord[];
    users?: UserAccount[];
    serverTime: string;
  }> {
    return postToGas(opts.gasUrl, {
      action: 'bootstrap',
      token: opts.token,
    });
  },

  async batchScanAssets(
    opts: ApiCallOptions,
    scans: ScanPayload[]
  ): Promise<{
    processedCount: number;
    results: Array<{ assetId: string; ok: boolean; logId?: string; error?: string }>;
  }> {
    return postToGas(opts.gasUrl, {
      action: 'batchScanAssets',
      token: opts.token,
      scans,
    });
  },

  async saveAsset(
    opts: ApiCallOptions,
    asset: Asset,
    originalAssetId?: string
  ): Promise<{ assetId: string }> {
    return postToGas(opts.gasUrl, {
      action: 'saveAsset',
      token: opts.token,
      asset,
      originalAssetId,
    });
  },

  async deleteAsset(opts: ApiCallOptions, assetId: string): Promise<{ deletedAssetId: string }> {
    return postToGas(opts.gasUrl, {
      action: 'deleteAsset',
      token: opts.token,
      assetId,
    });
  },

  async manageColumns(
    opts: ApiCallOptions,
    operation: 'add' | 'rename' | 'delete',
    columnName: string,
    newColumnName?: string
  ): Promise<{ headers: string[] }> {
    return postToGas(opts.gasUrl, {
      action: 'manageColumns',
      token: opts.token,
      operation,
      columnName,
      newColumnName,
    });
  },

  async resetInventoryCycle(opts: ApiCallOptions): Promise<{ message: string }> {
    return postToGas(opts.gasUrl, {
      action: 'resetInventoryCycle',
      token: opts.token,
    });
  },

  async manageUsers(
    opts: ApiCallOptions,
    operation: 'upsert' | 'delete',
    user: UserAccount
  ): Promise<{ username: string }> {
    return postToGas(opts.gasUrl, {
      action: 'manageUsers',
      token: opts.token,
      operation,
      user,
    });
  },

  async manageBuildings(
    opts: ApiCallOptions,
    params: {
      operation: 'upsert' | 'delete';
      building: BuildingRecord;
      originalCode?: string;
      syncReferences?: boolean;
    }
  ): Promise<{ ok: boolean }> {
    return postToGas(opts.gasUrl, {
      action: 'manageBuildings',
      token: opts.token,
      operation: params.operation,
      building: params.building,
      originalCode: params.originalCode,
      syncReferences: params.syncReferences,
    });
  },

  async manageLocations(
    opts: ApiCallOptions,
    params: {
      operation: 'upsert' | 'delete' | 'bulkImport';
      location?: LocationRecord;
      originalKey?: { 地點代碼?: string; 大樓代碼?: string; 地點名稱?: string };
      locations?: LocationRecord[];
    }
  ): Promise<{ ok: boolean; importedCount?: number }> {
    return postToGas(opts.gasUrl, {
      action: 'manageLocations',
      token: opts.token,
      operation: params.operation,
      location: params.location,
      originalKey: params.originalKey,
      locations: params.locations,
    });
  },

  async uploadPhoto(
    opts: ApiCallOptions,
    params: {
      base64Data: string;
      dataUrl: string;
      mimeType: string;
      fileName: string;
      assetId?: string;
    }
  ): Promise<{ photoUrl: string; viewUrl: string }> {
    return postToGas(opts.gasUrl, {
      action: 'uploadPhoto',
      token: opts.token,
      base64Data: params.base64Data,
      mimeType: params.mimeType,
      fileName: params.fileName,
      assetId: params.assetId || '',
    });
  },
};
