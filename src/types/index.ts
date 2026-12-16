export type UserRole = 'Admin' | 'Scanner';

export type InventoryStatus = '未盤點' | '正常' | '位置變更' | '異常' | '遺失' | string;

export const CORE_ASSET_HEADERS = [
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
] as const;

export interface LocationTarget {
  building: string;
  classroom: string;
}

export interface BuildingRecord {
  大樓代碼: string;
  大樓名稱: string;
  備註?: string;
}

export interface LocationRecord {
  地點代碼: string;
  大樓代碼: string;
  地點名稱: string;
  備註?: string;
}

export interface BuildingOption {
  key: string;
  code: string;
  name: string;
  label: string;
  isRegistered: boolean;
}

export interface RoomOption {
  key: string;
  code: string;
  name: string;
  label: string;
  buildingKey: string;
  isRegistered: boolean;
}

export interface ResolvedLocation {
  buildingKey: string;
  buildingCode: string;
  buildingName: string;
  buildingLabel: string;
  roomKey: string;
  roomCode: string;
  roomName: string;
  roomLabel: string;
  fullLabel: string;
}

export interface AuthUser {
  username: string;
  name: string;
  role: UserRole;
  group?: string;
}

export interface Asset {
  財產編號: string;
  財產名稱: string;
  存放大樓: string;
  存放教室: string;
  保管人: string;
  身分組: string;
  照片網址: string;
  盤點狀態: InventoryStatus;
  最後盤點時間: string;
  最後盤點人: string;
  備註: string;
  [dynamicField: string]: string;
}

export interface InventoryLog {
  紀錄ID: string;
  盤點時間: string;
  財產編號: string;
  財產名稱: string;
  原存放大樓: string;
  原存放教室: string;
  盤點時大樓: string;
  盤點時教室: string;
  原存放地點?: string;
  盤點時地點?: string;
  盤點狀態: string;
  異常說明: string;
  盤點人員: string;
  照片網址?: string;
}

export interface UserAccount {
  帳號: string;
  密碼?: string;
  姓名: string;
  角色: UserRole;
  身分組?: string;
  啟用狀態: '啟用' | '停用';
  建立時間?: string;
}

export interface ScanPayload {
  clientTaskId?: string;
  assetId: string;
  assetName?: string;
  scannedBuilding: string;
  scannedClassroom: string;
  status: InventoryStatus;
  note?: string;
  updateLocation?: boolean;
  isUnlisted?: boolean;
  photoUrl?: string;
  scannedAt: string;
}

export interface ScannedSessionItem {
  id: string;
  assetId: string;
  assetName: string;
  originalBuilding: string;
  originalClassroom: string;
  scannedBuilding: string;
  scannedClassroom: string;
  status: InventoryStatus;
  note: string;
  scannedAt: string;
  syncState: 'pending' | 'synced' | 'error';
}

export type NavTab =
  | 'dashboard'
  | 'scanner'
  | 'assets'
  | 'locations'
  | 'reports'
  | 'users'
  | 'connection';

export type ProxyMode = 'system' | 'direct' | 'fixed_servers';

export interface DesktopProxyConfig {
  mode: ProxyMode;
  proxyRules: string;
}

export interface LocalNetworkInterface {
  name: string;
  address: string;
  netmask: string;
}

export interface DesktopWebServerConfig {
  enabled: boolean;
  httpsPort: number;
  httpPort: number;
}

export interface DesktopWebServerStatus {
  enabled: boolean;
  running: boolean;
  httpsPort: number;
  httpPort: number;
  activeHttpsPort: number | null;
  activeHttpPort: number | null;
  httpsUrls: string[];
  httpUrls: string[];
  sharedGasUrl: string;
  error?: string;
}

export type OfflineOp =
  | {
      id: string;
      kind: 'scan';
      createdAt: string;
      summary: string;
      payload: ScanPayload;
    }
  | {
      id: string;
      kind: 'saveAsset';
      createdAt: string;
      summary: string;
      asset: Asset;
      originalAssetId?: string;
    }
  | {
      id: string;
      kind: 'deleteAsset';
      createdAt: string;
      summary: string;
      assetId: string;
    }
  | {
      id: string;
      kind: 'manageBuilding';
      createdAt: string;
      summary: string;
      params: {
        operation: 'upsert' | 'delete';
        building: BuildingRecord;
        originalCode?: string;
        syncReferences?: boolean;
      };
    }
  | {
      id: string;
      kind: 'manageLocation';
      createdAt: string;
      summary: string;
      params: {
        operation: 'upsert' | 'delete' | 'bulkImport';
        location?: LocationRecord;
        originalKey?: { 地點代碼?: string; 大樓代碼?: string; 地點名稱?: string };
        locations?: LocationRecord[];
      };
    }
  | {
      id: string;
      kind: 'uploadPhoto';
      createdAt: string;
      summary: string;
      tempDataUrl: string;
      params: {
        base64Data: string;
        dataUrl: string;
        mimeType: string;
        fileName: string;
        assetId?: string;
      };
    };

export interface OfflineSnapshot {
  headers: string[];
  assets: Asset[];
  restrictedAssetIds?: string[];
  logs: InventoryLog[];
  users: UserAccount[];
  buildingRecords: BuildingRecord[];
  locationRecords: LocationRecord[];
  lastSyncedAt: string;
  savedAt: string;
}
