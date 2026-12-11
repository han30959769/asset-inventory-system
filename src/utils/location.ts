import type {
  Asset,
  BuildingRecord,
  InventoryLog,
  LocationRecord,
  LocationTarget,
  ResolvedLocation,
} from '../types';

export function splitLegacyLocation(raw?: string): LocationTarget {
  const clean = (raw || '').trim();
  if (!clean) return { building: '', classroom: '' };
  const parts = clean.split(/\s*[\/｜|]\s*/);
  if (parts.length >= 2) {
    return {
      building: parts[0].trim(),
      classroom: parts.slice(1).join(' / ').trim(),
    };
  }
  return { building: clean, classroom: '' };
}

export function getAssetBuilding(asset: Asset): string {
  const direct = (asset.存放大樓 || '').trim();
  if (direct) return direct;
  if (asset['存放地點']) {
    return splitLegacyLocation(asset['存放地點']).building;
  }
  return '';
}

export function getAssetClassroom(asset: Asset): string {
  const direct = (asset.存放教室 || '').trim();
  if (direct) return direct;
  if (asset['存放地點']) {
    return splitLegacyLocation(asset['存放地點']).classroom;
  }
  return '';
}

export function formatLocation(
  building?: string,
  classroom?: string,
  legacyLocation?: string
): string {
  const b = (building || '').trim();
  const c = (classroom || '').trim();
  if (b && c) return `${b} / ${c}`;
  if (b) return b;
  if (c) return c;
  return (legacyLocation || '').trim() || '-';
}

export function formatBuildingLabel(code?: string, name?: string): string {
  const c = (code || '').trim();
  const n = (name || '').trim();
  if (c && n && c.toUpperCase() !== n.toUpperCase()) {
    return `[${c}] ${n}`;
  }
  return n || c || '未指定大樓';
}

export function formatRoomLabel(code?: string, name?: string): string {
  const c = (code || '').trim();
  const n = (name || '').trim();
  if (c && n && c.toUpperCase() !== n.toUpperCase()) {
    return `${c} · ${n}`;
  }
  return c || n || '未指定教室';
}

export function getLogOriginalLocation(log: InventoryLog): LocationTarget {
  if (log.原存放大樓 !== undefined || log.原存放教室 !== undefined) {
    return {
      building: (log.原存放大樓 || '').trim(),
      classroom: (log.原存放教室 || '').trim(),
    };
  }
  return splitLegacyLocation(log.原存放地點);
}

export function getLogScannedLocation(log: InventoryLog): LocationTarget {
  if (log.盤點時大樓 !== undefined || log.盤點時教室 !== undefined) {
    return {
      building: (log.盤點時大樓 || '').trim(),
      classroom: (log.盤點時教室 || '').trim(),
    };
  }
  return splitLegacyLocation(log.盤點時地點);
}

/**
 * 檢查代碼字串是否以指定的大樓代碼作為前綴（例如 LE103 以 LE 開頭，且後續為數字、連字號或底線，避免誤匹配）
 */
export function matchBuildingCodePrefix(
  candidate: string,
  buildings: BuildingRecord[]
): BuildingRecord | undefined {
  const clean = candidate.trim().toUpperCase();
  if (!clean) return undefined;

  const sorted = [...buildings]
    .filter((b) => String(b.大樓代碼 || '').trim().length > 0)
    .sort((a, b) => b.大樓代碼.trim().length - a.大樓代碼.trim().length);

  for (const b of sorted) {
    const code = b.大樓代碼.trim().toUpperCase();
    if (clean === code) return b;
    if (clean.startsWith(code)) {
      const rest = clean.slice(code.length);
      if (/^[\d\-_\s]/.test(rest)) {
        return b;
      }
    }
  }
  return undefined;
}

/**
 * 將原始欄位值（可能是代碼 LE103、大樓代碼 LE、或大樓名稱 理工大樓）解析為標準化的「大樓 + 教室」
 */
export function resolveBuildingAndRoom(
  rawBuildingInput: string,
  rawRoomInput: string,
  buildings: BuildingRecord[],
  locations: LocationRecord[]
): ResolvedLocation {
  let rawB = (rawBuildingInput || '').trim();
  let rawR = (rawRoomInput || '').trim();

  // 1. 先嘗試用地點代碼精確比對 Locations（支援只填寫代碼如 LE103 的情況）
  const codeCandidate = (rawR || rawB).toUpperCase();
  const matchedLocByCode = codeCandidate
    ? locations.find((loc) => String(loc.地點代碼 || '').trim().toUpperCase() === codeCandidate)
    : undefined;

  if (!rawR && matchedLocByCode) {
    rawR = codeCandidate;
  }

  // 2. 尋找所屬大樓：先比對 rawB，再比對 Locations.大樓代碼，再以代碼前綴（例如 LE103 -> LE）自動歸類
  let matchedBuilding: BuildingRecord | undefined;

  if (rawB) {
    const upperB = rawB.toUpperCase();
    matchedBuilding = buildings.find(
      (b) =>
        String(b.大樓代碼 || '').trim().toUpperCase() === upperB ||
        String(b.大樓名稱 || '').trim() === rawB
    );
  }

  if (!matchedBuilding && matchedLocByCode?.大樓代碼) {
    const locBCode = matchedLocByCode.大樓代碼.trim().toUpperCase();
    matchedBuilding = buildings.find(
      (b) => String(b.大樓代碼 || '').trim().toUpperCase() === locBCode
    );
  }

  if (!matchedBuilding && rawR) {
    matchedBuilding = matchBuildingCodePrefix(rawR, buildings);
  }

  if (!matchedBuilding && rawB && !rawR) {
    const prefixMatch = matchBuildingCodePrefix(rawB, buildings);
    if (prefixMatch && rawB.toUpperCase() !== prefixMatch.大樓代碼.trim().toUpperCase()) {
      matchedBuilding = prefixMatch;
      rawR = rawB;
      rawB = prefixMatch.大樓代碼.trim();
    }
  }

  const buildingCode = matchedBuilding ? matchedBuilding.大樓代碼.trim().toUpperCase() : '';
  const buildingName = matchedBuilding ? matchedBuilding.大樓名稱.trim() : rawB;
  const buildingKey = buildingCode || buildingName || '未指定大樓';
  const buildingLabel = formatBuildingLabel(buildingCode, buildingName || buildingKey);

  // 3. 尋找所屬教室 / 地點明細
  let matchedLocation = matchedLocByCode;
  if (!matchedLocation && rawR) {
    const upperR = rawR.toUpperCase();
    matchedLocation = locations.find((loc) => {
      const locB = String(loc.大樓代碼 || '').trim().toUpperCase();
      if (buildingCode && locB && locB !== buildingCode) return false;
      return (
        String(loc.地點代碼 || '').trim().toUpperCase() === upperR ||
        String(loc.地點名稱 || '').trim() === rawR
      );
    });
  }

  const roomCode = matchedLocation
    ? String(matchedLocation.地點代碼 || '').trim().toUpperCase()
    : /^[A-Za-z]{1,6}[\d\-_A-Za-z0-9]*$/.test(rawR)
    ? rawR.toUpperCase()
    : '';
  const roomName = matchedLocation
    ? String(matchedLocation.地點名稱 || '').trim()
    : rawR;
  const roomKey = roomCode || roomName || '未指定教室';
  const roomLabel = formatRoomLabel(roomCode, roomName || roomKey);

  return {
    buildingKey,
    buildingCode,
    buildingName: buildingName || buildingKey,
    buildingLabel,
    roomKey,
    roomCode,
    roomName: roomName || roomKey,
    roomLabel,
    fullLabel: formatLocation(buildingLabel, roomLabel),
  };
}

export function resolveAssetLocation(
  asset: Asset,
  buildings: BuildingRecord[],
  locations: LocationRecord[]
): ResolvedLocation {
  return resolveBuildingAndRoom(
    getAssetBuilding(asset),
    getAssetClassroom(asset),
    buildings,
    locations
  );
}

/**
 * 解析地點條碼格式：支援 `LOC:大樓/教室` 與單一代碼 `LOC:LE103`
 */
export function parseLocationBarcode(
  raw: string,
  buildings: BuildingRecord[] = [],
  locations: LocationRecord[] = []
): LocationTarget | null {
  const code = raw.trim();
  if (!code.toUpperCase().startsWith('LOC:')) return null;
  const body = code.slice(4).trim();
  if (!body) return null;
  const parts = body.split(/\s*[\/｜|]\s*/);
  if (parts.length >= 2) {
    const resolved = resolveBuildingAndRoom(
      parts[0].trim(),
      parts.slice(1).join(' / ').trim(),
      buildings,
      locations
    );
    return { building: resolved.buildingKey, classroom: resolved.roomKey };
  }
  const resolved = resolveBuildingAndRoom('', body, buildings, locations);
  return {
    building: resolved.buildingKey === '未指定大樓' ? body : resolved.buildingKey,
    classroom: resolved.roomKey === '未指定教室' ? '' : resolved.roomKey,
  };
}
