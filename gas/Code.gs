/**
 * ============================================================================
 * 財產盤點系統 (Asset Inventory Management System)
 * Google Apps Script (GAS) 後端 Web App API
 * ============================================================================
 *
 * 【快速部署說明】
 * 1. 開啟目標 Google Sheets -> 擴充功能 -> Apps Script，貼上此全部程式碼。
 * 2. 若想指定獨立 Google Drive 照片資料夾，請將資料夾 ID 填入下方 DRIVE_FOLDER_ID；
 *    若留空 ''，系統會在首次上傳照片時自動於雲端硬碟建立「財產盤點系統_照片庫」資料夾。
 * 3. 在 Apps Script 編輯器上方選單選擇函式「setupSheets」並點選「執行」，
 *    即可自動建立 Assets、Inventory_Logs、Users 工作表與預設帳號。
 * 4. 點選右上角「部署」->「新增部署作業」-> 類型選「網頁應用程式」：
 *    - 執行身分：我 (Me)
 *    - 誰可以存取：所有人 (Anyone)
 * 5. 複製產生的 Web App URL (https://script.google.com/macros/s/.../exec) 貼入前端系統。
 */

// ==================== 全域設定 ====================

// 若此 GAS 綁定在該 Google Sheet 內，保持空字串 '' 即可；若為獨立專案請填入試算表 ID
const SPREADSHEET_ID = '';

// 指定儲存財產照片的 Google Drive 資料夾 ID（留空 '' 則自動建立「財產盤點系統_照片庫」）
const DRIVE_FOLDER_ID = '';

const SHEET_NAMES = {
  ASSETS: 'Assets',
  LOGS: 'Inventory_Logs',
  USERS: 'Users',
  BUILDINGS: 'Buildings',
  LOCATIONS: 'Locations',
};

// Assets 核心必要欄位（支援使用者於試算表右側自由新增自訂欄位，系統會自動讀取）
const CORE_ASSET_HEADERS = [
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
];

const LOG_HEADERS = [
  '紀錄ID',
  '盤點時間',
  '財產編號',
  '財產名稱',
  '原存放大樓',
  '原存放教室',
  '盤點時大樓',
  '盤點時教室',
  '盤點狀態',
  '異常說明',
  '盤點人員',
  '照片網址',
];

const USER_HEADERS = [
  '帳號',
  '密碼',
  '姓名',
  '角色',
  '身分組',
  '啟用狀態',
  '建立時間',
];

const BUILDING_HEADERS = [
  '大樓代碼',
  '大樓名稱',
  '備註',
];

const LOCATION_HEADERS = [
  '地點代碼',
  '大樓代碼',
  '地點名稱',
  '備註',
];

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 小時有效

// ==================== HTTP 入口點 ====================

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'ping';
  if (action === 'ping') {
    return jsonResponse({
      ok: true,
      message: 'GAS Asset Inventory API Ready',
      serverTime: formatTimestamp(new Date()),
    });
  }
  return jsonResponse({ ok: false, error: 'Unsupported GET action' });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Missing request body' });
    }
    const req = JSON.parse(e.postData.contents);
    const action = req.action;

    switch (action) {
      case 'ping':
        return jsonResponse({
          ok: true,
          message: 'GAS Asset Inventory API Ready',
          serverTime: formatTimestamp(new Date()),
        });

      case 'login':
        return handleLogin(req);

      case 'bootstrap':
        return handleBootstrap(req);

      case 'scanAsset':
        return withScriptLock(function () {
          return handleBatchScanAssets({
            token: req.token,
            scans: [req.scan || req],
          });
        });

      case 'batchScanAssets':
        return withScriptLock(function () {
          return handleBatchScanAssets(req);
        });

      case 'saveAsset':
        return withScriptLock(function () {
          return handleSaveAsset(req);
        });

      case 'deleteAsset':
        return withScriptLock(function () {
          return handleDeleteAsset(req);
        });

      case 'manageColumns':
        return withScriptLock(function () {
          return handleManageColumns(req);
        });

      case 'resetInventoryCycle':
        return withScriptLock(function () {
          return handleResetInventoryCycle(req);
        });

      case 'manageUsers':
        return withScriptLock(function () {
          return handleManageUsers(req);
        });

      case 'manageBuildings':
        return withScriptLock(function () {
          return handleManageBuildings(req);
        });

      case 'manageLocations':
        return withScriptLock(function () {
          return handleManageLocations(req);
        });

      case 'uploadPhoto':
        return withScriptLock(function () {
          return handleUploadPhoto(req);
        });

      default:
        return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

// ==================== 初始化工作表 setupSheets() ====================

/**
 * 在 Apps Script 編輯器手動執行此函式，完成所有工作表欄位初始化與預設帳號建立
 */
function setupSheets() {
  const ss = getSpreadsheet();
  ensureAuthSecret();

  // 1. Assets 工作表
  const assetsSheet = getOrCreateSheet(ss, SHEET_NAMES.ASSETS);
  if (assetsSheet.getLastRow() === 0) {
    const headers = CORE_ASSET_HEADERS.concat(['資產分類', '購入日期']);
    assetsSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    styleHeaderRow(assetsSheet, headers.length);
    // 設定財產編號整欄為純文字，防止條碼前導零被試算表吃掉
    assetsSheet.getRange('A:A').setNumberFormat('@');

    // 寫入預設範例資料（示範「存放大樓」、「存放教室」與「身分組」權限控管）
    const sampleAssets = [
      ['A0001', 'Dell PowerEdge R750 伺服器', '資訊大樓', '301核心機房', '王大明', '資訊組', '', '未盤點', '', '', '核心主機櫃 #1', '資訊設備', '2024-03-15'],
      ['A0002', 'Cisco Catalyst 9300 交換器', '資訊大樓', '301核心機房', '王大明', '資訊組', '', '未盤點', '', '', '核心網路區', '網路設備', '2024-04-02'],
      ['A0003', 'APC Smart-UPS 3000VA 不斷電系統', '資訊大樓', '302備援機房', '李志強', '資訊組', '', '未盤點', '', '', '定期檢查電池', '電力設備', '2023-11-20'],
      ['00104', 'Sony FX30 數位攝影機組', '教學B棟', '105視聽器材室', '林小美', '視聽組', '', '未盤點', '', '', '含 24-70mm 鏡頭', '視聽器材', '2024-06-10'],
      ['00105', 'Shure ULXD4D 無線麥克風雙通道組', '教學B棟', '201階梯教室', '林小美', '視聽組', '', '未盤點', '', '', '活動專用 A 箱', '視聽器材', '2024-06-12'],
      ['B0201', 'MacBook Pro 14 M3 Pro', '行政大樓', '202總務處', '陳佳穎', '行政組', '', '未盤點', '', '', '設計部工作機', '個人電腦', '2025-01-08'],
    ];
    assetsSheet.getRange(2, 1, sampleAssets.length, headers.length).setValues(sampleAssets);
  } else {
    assetsSheet.getRange('A:A').setNumberFormat('@');
    migrateLegacyAssetsLocationColumns(assetsSheet);
    ensureColumnExists(assetsSheet, '身分組');
  }

  // 2. Inventory_Logs 工作表
  const logsSheet = getOrCreateSheet(ss, SHEET_NAMES.LOGS);
  if (logsSheet.getLastRow() === 0) {
    logsSheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
    styleHeaderRow(logsSheet, LOG_HEADERS.length);
    logsSheet.getRange('A:A').setNumberFormat('@');
    logsSheet.getRange('C:C').setNumberFormat('@');
  } else {
    migrateLegacyLogsLocationColumns(logsSheet);
  }

  // 3. Users 工作表
  const usersSheet = getOrCreateSheet(ss, SHEET_NAMES.USERS);
  if (usersSheet.getLastRow() === 0) {
    usersSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
    styleHeaderRow(usersSheet, USER_HEADERS.length);
    usersSheet.getRange('A:B').setNumberFormat('@');
    const now = formatTimestamp(new Date());
    const defaultUsers = [
      ['admin', '1234', '系統管理員', 'Admin', '全部', '啟用', now],
      ['scanner', '0000', '盤點員小陳', 'Scanner', '全部', '啟用', now],
    ];
    usersSheet.getRange(2, 1, defaultUsers.length, USER_HEADERS.length).setValues(defaultUsers);
  } else {
    usersSheet.getRange('A:B').setNumberFormat('@');
    ensureColumnExists(usersSheet, '身分組');
  }

  // 4. Buildings 工作表（大樓代碼 / 大樓名稱）
  const buildingsSheet = getOrCreateSheet(ss, SHEET_NAMES.BUILDINGS);
  if (buildingsSheet.getLastRow() === 0) {
    buildingsSheet.getRange(1, 1, 1, BUILDING_HEADERS.length).setValues([BUILDING_HEADERS]);
    styleHeaderRow(buildingsSheet, BUILDING_HEADERS.length);
    buildingsSheet.getRange('A:A').setNumberFormat('@');
    const defaultBuildings = [
      ['CS', '資訊大樓', '核心機房與資訊中心'],
      ['TA', '教學A棟', '一般教室與電腦教室'],
      ['TB', '教學B棟', '視聽教室與器材中心'],
      ['AD', '行政大樓', '總務處與會議室'],
      ['LE', '理工大樓', '示範代碼前綴 LE 自動歸類'],
    ];
    buildingsSheet.getRange(2, 1, defaultBuildings.length, BUILDING_HEADERS.length).setValues(defaultBuildings);
  } else {
    buildingsSheet.getRange('A:A').setNumberFormat('@');
  }

  // 5. Locations 工作表（地點代碼 / 大樓代碼 / 地點名稱）
  const locationsSheet = getOrCreateSheet(ss, SHEET_NAMES.LOCATIONS);
  if (locationsSheet.getLastRow() === 0) {
    locationsSheet.getRange(1, 1, 1, LOCATION_HEADERS.length).setValues([LOCATION_HEADERS]);
    styleHeaderRow(locationsSheet, LOCATION_HEADERS.length);
    locationsSheet.getRange('A:B').setNumberFormat('@');
    const defaultLocations = [
      ['CS301', 'CS', '301核心機房', ''],
      ['CS302', 'CS', '302備援機房', ''],
      ['TB105', 'TB', '105視聽器材室', ''],
      ['TB201', 'TB', '201階梯教室', ''],
      ['AD202', 'AD', '202總務處', ''],
      ['LE103', 'LE', '103普通教室', '示範：單獨代碼 LE103 對應理工大樓'],
    ];
    locationsSheet.getRange(2, 1, defaultLocations.length, LOCATION_HEADERS.length).setValues(defaultLocations);
  } else {
    locationsSheet.getRange('A:B').setNumberFormat('@');
  }

  // 自動建立或驗證照片資料夾
  const folder = getOrCreatePhotoFolder();

  Logger.log('初始化完成！試算表：' + ss.getUrl());
  Logger.log('照片資料夾：' + folder.getName() + ' (ID: ' + folder.getId() + ')');
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    photoFolderId: folder.getId(),
    photoFolderName: folder.getName(),
  };
}

// ==================== 登入與權限驗證 ====================

function handleLogin(req) {
  const username = String(req.username || '').trim();
  const pin = String(req.pin || '').trim();
  if (!username || !pin) {
    return jsonResponse({ ok: false, error: '請輸入帳號與密碼 / PIN 碼' });
  }

  const ss = getSpreadsheet();
  const usersSheet = ss.getSheetByName(SHEET_NAMES.USERS);
  if (!usersSheet || usersSheet.getLastRow() < 2) {
    return jsonResponse({ ok: false, error: 'Users 工作表尚未初始化，請先於 Apps Script 執行 setupSheets()' });
  }

  const rows = usersSheet.getDataRange().getValues();
  const headers = rows[0].map(function (h) { return String(h).trim(); });
  const idxUser = headers.indexOf('帳號');
  const idxPin = headers.indexOf('密碼');
  const idxName = headers.indexOf('姓名');
  const idxRole = headers.indexOf('角色');
  const idxGroup = headers.indexOf('身分組');
  const idxActive = headers.indexOf('啟用狀態');

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rowUser = String(row[idxUser] === null || row[idxUser] === undefined ? '' : row[idxUser]).trim();
    const rowPin = String(row[idxPin] === null || row[idxPin] === undefined ? '' : row[idxPin]).trim();
    const active = String(row[idxActive] || '啟用').trim();

    if (rowUser === username && rowPin === pin) {
      if (active !== '啟用') {
        return jsonResponse({ ok: false, error: '此帳號已停用，請聯繫管理員' });
      }
      const userObj = {
        username: rowUser,
        name: String(row[idxName] || rowUser).trim(),
        role: String(row[idxRole] || 'Scanner').trim() === 'Admin' ? 'Admin' : 'Scanner',
        group: idxGroup >= 0 ? String(row[idxGroup] || '').trim() : '',
      };
      const token = createToken(userObj);
      return jsonResponse({ ok: true, user: userObj, token: token });
    }
  }

  return jsonResponse({ ok: false, error: '帳號或密碼 / PIN 碼錯誤' });
}

// ==================== 讀取系統資料 (Bootstrap) ====================

function handleBootstrap(req) {
  const session = requireAuth(req.token);
  const ss = getSpreadsheet();

  const assetsData = readSheetObjects(ss.getSheetByName(SHEET_NAMES.ASSETS));
  const logsData = readSheetObjects(ss.getSheetByName(SHEET_NAMES.LOGS));
  const buildingsData = readSheetObjects(ss.getSheetByName(SHEET_NAMES.BUILDINGS));
  const locationsData = readSheetObjects(ss.getSheetByName(SHEET_NAMES.LOCATIONS));

  const effectiveHeaders = assetsData.headers.slice();
  if (effectiveHeaders.indexOf('身分組') === -1) {
    effectiveHeaders.push('身分組');
  }

  let visibleAssets = assetsData.rows;
  let restrictedAssetIds = [];
  let logsSorted = logsData.rows.slice().reverse().slice(0, 1000);

  if (session.role !== 'Admin') {
    visibleAssets = [];
    const allowedIds = {};
    for (let i = 0; i < assetsData.rows.length; i++) {
      const a = assetsData.rows[i];
      const id = String(a['財產編號'] || '').trim();
      if (canUserAccessAsset(session, a)) {
        visibleAssets.push(a);
        if (id) allowedIds[id] = true;
      } else if (id) {
        restrictedAssetIds.push(id);
      }
    }
    logsSorted = logsSorted.filter(function (l) {
      const id = String(l['財產編號'] || '').trim();
      return Boolean(allowedIds[id]);
    });
  }

  const responseData = {
    ok: true,
    user: session,
    headers: effectiveHeaders,
    coreHeaders: CORE_ASSET_HEADERS,
    assets: visibleAssets,
    restrictedAssetIds: restrictedAssetIds,
    logs: logsSorted,
    buildings: buildingsData.rows,
    locations: locationsData.rows,
    serverTime: formatTimestamp(new Date()),
  };

  if (session.role === 'Admin') {
    const usersData = readSheetObjects(ss.getSheetByName(SHEET_NAMES.USERS));
    responseData.users = usersData.rows.map(function (u) {
      return {
        帳號: u['帳號'],
        姓名: u['姓名'],
        角色: u['角色'],
        身分組: String(u['身分組'] || '').trim(),
        啟用狀態: u['啟用狀態'],
        建立時間: u['建立時間'],
      };
    });
  }

  return jsonResponse(responseData);
}

// ==================== 批量與單筆盤點寫入 ====================

function handleBatchScanAssets(req) {
  const session = requireAuth(req.token);
  const scans = Array.isArray(req.scans) ? req.scans : [];
  if (scans.length === 0) {
    return jsonResponse({ ok: false, error: '沒有可處理的盤點資料' });
  }

  const ss = getSpreadsheet();
  const assetsSheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
  const logsSheet = ss.getSheetByName(SHEET_NAMES.LOGS);
  if (!assetsSheet || !logsSheet) {
    return jsonResponse({ ok: false, error: '找不到 Assets 或 Inventory_Logs 工作表' });
  }

  const assetsLastCol = assetsSheet.getLastColumn();
  const assetsLastRow = assetsSheet.getLastRow();
  const headers = assetsSheet.getRange(1, 1, 1, assetsLastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });

  const colMap = buildHeaderIndexMap(headers);
  const idxId = colMap['財產編號'];
  const idxName = colMap['財產名稱'];
  const idxBuilding = colMap['存放大樓'];
  const idxClassroom = colMap['存放教室'];
  const idxLegacyLoc = colMap['存放地點'];
  const idxGroup = colMap['身分組'];
  const idxPhoto = colMap['照片網址'];
  const idxStatus = colMap['盤點狀態'];
  const idxTime = colMap['最後盤點時間'];
  const idxBy = colMap['最後盤點人'];
  const idxNote = colMap['備註'];

  // 檢查 Inventory_Logs 目前標題格式（支援新 12 欄與舊 10 欄）
  const logsLastCol = logsSheet.getLastColumn();
  const logHeaders = logsLastCol > 0
    ? logsSheet.getRange(1, 1, 1, logsLastCol).getValues()[0].map(function (h) { return String(h).trim(); })
    : LOG_HEADERS;
  const usesSplitLogHeaders = logHeaders.indexOf('原存放大樓') !== -1;

  // 讀取現有財產編號索引 map: id -> rowIndex (1-based)
  const existingValues = assetsLastRow > 1
    ? assetsSheet.getRange(1, 1, assetsLastRow, assetsLastCol).getValues()
    : [headers];

  const rowIndexById = {};
  for (let r = 1; r < existingValues.length; r++) {
    const idVal = String(existingValues[r][idxId] === null || existingValues[r][idxId] === undefined ? '' : existingValues[r][idxId]).trim();
    if (idVal) {
      rowIndexById[idVal] = r + 1;
    }
  }

  const results = [];
  const logRowsToAppend = [];
  const newAssetRowsToAppend = [];
  const nowStr = formatTimestamp(new Date());

  for (let i = 0; i < scans.length; i++) {
    const item = scans[i];
    const assetId = String(item.assetId || '').trim();
    if (!assetId) continue;

    const scanTime = String(item.scannedAt || nowStr);
    const scannedBy = session.username || session.name;
    const scannedBuilding = String(item.scannedBuilding || '').trim();
    const scannedClassroom = String(item.scannedClassroom || '').trim();
    const scannedCombined = [scannedBuilding, scannedClassroom].filter(Boolean).join(' / ');
    const status = String(item.status || '正常').trim();
    const note = String(item.note || '').trim();
    const updateLocation = Boolean(item.updateLocation);
    const isUnlisted = Boolean(item.isUnlisted);
    const photoUrl = String(item.photoUrl || '').trim();
    const unlistedName = String(item.assetName || '未列帳項目').trim();

    let targetRowNum = rowIndexById[assetId];
    let assetName = unlistedName;
    let originalBuilding = '';
    let originalClassroom = '';

    if (targetRowNum) {
      // 更新既有財產
      const rowValues = existingValues[targetRowNum - 1].slice();
      if (session.role !== 'Admin') {
        const currentGroup = idxGroup >= 0 ? String(rowValues[idxGroup] || '').trim() : '';
        if (!canUserAccessAsset(session, { 身分組: currentGroup })) {
          results.push({ assetId: assetId, ok: false, error: '無權限盤點其他身分組之器材: ' + assetId });
          continue;
        }
      }
      assetName = String(rowValues[idxName] || '');
      if (idxBuilding >= 0 || idxClassroom >= 0) {
        originalBuilding = idxBuilding >= 0 ? String(rowValues[idxBuilding] || '') : '';
        originalClassroom = idxClassroom >= 0 ? String(rowValues[idxClassroom] || '') : '';
      } else if (idxLegacyLoc >= 0) {
        const legacyParts = splitLocationText(String(rowValues[idxLegacyLoc] || ''));
        originalBuilding = legacyParts.building;
        originalClassroom = legacyParts.classroom;
      }

      if (updateLocation) {
        if (idxBuilding >= 0 && scannedBuilding) rowValues[idxBuilding] = scannedBuilding;
        if (idxClassroom >= 0 && scannedClassroom) rowValues[idxClassroom] = scannedClassroom;
        if (idxBuilding < 0 && idxLegacyLoc >= 0 && scannedCombined) {
          rowValues[idxLegacyLoc] = scannedCombined;
        }
      }
      if (idxStatus >= 0) rowValues[idxStatus] = status;
      if (idxTime >= 0) rowValues[idxTime] = scanTime;
      if (idxBy >= 0) rowValues[idxBy] = scannedBy;
      if (note && idxNote >= 0) {
        rowValues[idxNote] = note;
      }
      if (photoUrl && idxPhoto >= 0) {
        rowValues[idxPhoto] = photoUrl;
      }

      // 寫回記憶中陣列與試算表列
      existingValues[targetRowNum - 1] = rowValues;
      assetsSheet.getRange(targetRowNum, 1, 1, assetsLastCol).setValues([rowValues]);
    } else if (isUnlisted) {
      // 未列帳異常項目：新增至 Assets 以便管理員追蹤
      const newRow = new Array(assetsLastCol).fill('');
      if (idxId >= 0) newRow[idxId] = assetId;
      if (idxName >= 0) newRow[idxName] = unlistedName;
      if (idxBuilding >= 0) newRow[idxBuilding] = scannedBuilding || '未指定大樓';
      if (idxClassroom >= 0) newRow[idxClassroom] = scannedClassroom || '未指定教室';
      if (idxBuilding < 0 && idxLegacyLoc >= 0) newRow[idxLegacyLoc] = scannedCombined || '未指定地點';
      if (idxGroup >= 0 && session.role !== 'Admin') {
        const g = String(session.group || '').trim();
        newRow[idxGroup] = g && g !== '全部' && g !== '*' ? g : '';
      }
      if (idxStatus >= 0) newRow[idxStatus] = status || '異常';
      if (idxTime >= 0) newRow[idxTime] = scanTime;
      if (idxBy >= 0) newRow[idxBy] = scannedBy;
      if (idxNote >= 0) newRow[idxNote] = '[未列帳異常項目] ' + (note || '盤點現場發現未列帳財產');
      if (photoUrl && idxPhoto >= 0) newRow[idxPhoto] = photoUrl;

      originalBuilding = '(未列帳)';
      originalClassroom = '';
      newAssetRowsToAppend.push(newRow);
      existingValues.push(newRow);
      rowIndexById[assetId] = existingValues.length;
    } else {
      results.push({ assetId: assetId, ok: false, error: '找不到財產編號: ' + assetId });
      continue;
    }

    const logId = 'LOG-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Taipei', 'yyyyMMddHHmmss') + '-' + Math.floor(1000 + Math.random() * 9000);
    const logRow = usesSplitLogHeaders
      ? [
          logId,
          scanTime,
          assetId,
          assetName,
          originalBuilding,
          originalClassroom,
          scannedBuilding || originalBuilding,
          scannedClassroom || originalClassroom,
          status,
          note,
          scannedBy,
          photoUrl,
        ]
      : [
          logId,
          scanTime,
          assetId,
          assetName,
          [originalBuilding, originalClassroom].filter(Boolean).join(' / '),
          scannedCombined || [originalBuilding, originalClassroom].filter(Boolean).join(' / '),
          status,
          note,
          scannedBy,
          photoUrl,
        ];
    logRowsToAppend.push(logRow);
    results.push({
      assetId: assetId,
      ok: true,
      logId: logId,
      status: status,
    });
  }

  if (newAssetRowsToAppend.length > 0) {
    const startRow = assetsSheet.getLastRow() + 1;
    assetsSheet.getRange(startRow, 1, newAssetRowsToAppend.length, 1).setNumberFormat('@');
    assetsSheet.getRange(startRow, 1, newAssetRowsToAppend.length, assetsLastCol).setValues(newAssetRowsToAppend);
  }

  if (logRowsToAppend.length > 0) {
    const logStart = logsSheet.getLastRow() + 1;
    const logColCount = logRowsToAppend[0].length;
    logsSheet.getRange(logStart, 1, logRowsToAppend.length, 1).setNumberFormat('@');
    logsSheet.getRange(logStart, 3, logRowsToAppend.length, 1).setNumberFormat('@');
    logsSheet.getRange(logStart, 1, logRowsToAppend.length, logColCount).setValues(logRowsToAppend);
  }

  return jsonResponse({
    ok: true,
    processedCount: results.length,
    results: results,
    serverTime: nowStr,
  });
}

// ==================== 管理員：新增 / 編輯 / 刪除財產 ====================

function handleSaveAsset(req) {
  requireAuth(req.token, 'Admin');
  const asset = req.asset;
  if (!asset) {
    return jsonResponse({ ok: false, error: '缺少財產資料' });
  }

  const assetId = String(asset['財產編號'] || '').trim();
  const originalId = String(req.originalAssetId || assetId).trim();
  if (!assetId) {
    return jsonResponse({ ok: false, error: '財產編號不可空白' });
  }

  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
  ensureColumnExists(sheet, '身分組');
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  const idxId = headers.indexOf('財產編號');
  const lastRow = sheet.getLastRow();

  let targetRow = -1;
  if (lastRow > 1) {
    const idColVals = sheet.getRange(2, idxId + 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < idColVals.length; i++) {
      const existing = String(idColVals[i][0] === null || idColVals[i][0] === undefined ? '' : idColVals[i][0]).trim();
      if (existing === originalId) {
        targetRow = i + 2;
      } else if (existing === assetId && originalId !== assetId) {
        return jsonResponse({ ok: false, error: '財產編號「' + assetId + '」已存在' });
      }
    }
  }

  const rowData = headers.map(function (h) {
    const val = asset[h];
    return val === undefined || val === null ? '' : String(val);
  });

  if (targetRow === -1) {
    const insertRow = lastRow + 1;
    sheet.getRange(insertRow, idxId + 1).setNumberFormat('@');
    sheet.getRange(insertRow, 1, 1, headers.length).setValues([rowData]);
  } else {
    sheet.getRange(targetRow, idxId + 1).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowData]);
  }

  return jsonResponse({ ok: true, assetId: assetId, actionType: targetRow === -1 ? 'created' : 'updated' });
}

function handleDeleteAsset(req) {
  requireAuth(req.token, 'Admin');
  const assetId = String(req.assetId || '').trim();
  if (!assetId) {
    return jsonResponse({ ok: false, error: '請提供欲刪除的財產編號' });
  }

  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return jsonResponse({ ok: false, error: '清冊中無資料' });
  }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  const idxId = headers.indexOf('財產編號');
  const idVals = sheet.getRange(2, idxId + 1, lastRow - 1, 1).getValues();

  for (let i = 0; i < idVals.length; i++) {
    const val = String(idVals[i][0] === null || idVals[i][0] === undefined ? '' : idVals[i][0]).trim();
    if (val === assetId) {
      sheet.deleteRow(i + 2);
      return jsonResponse({ ok: true, deletedAssetId: assetId });
    }
  }

  return jsonResponse({ ok: false, error: '找不到財產編號：' + assetId });
}

// ==================== 管理員：動態自訂欄位管理 ====================

function handleManageColumns(req) {
  requireAuth(req.token, 'Admin');
  const operation = String(req.operation || '').trim();
  const columnName = String(req.columnName || '').trim();
  const newColumnName = String(req.newColumnName || '').trim();

  if (!columnName) {
    return jsonResponse({ ok: false, error: '欄位名稱不可空白' });
  }

  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
  ensureColumnExists(sheet, '身分組');
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });

  if (operation === 'add') {
    if (headers.indexOf(columnName) !== -1) {
      return jsonResponse({ ok: false, error: '欄位「' + columnName + '」已存在' });
    }
    const targetCol = lastCol + 1;
    sheet.getRange(1, targetCol).setValue(columnName);
    styleHeaderRow(sheet, targetCol);
    return jsonResponse({ ok: true, headers: headers.concat([columnName]) });
  }

  const colIdx = headers.indexOf(columnName);
  if (colIdx === -1) {
    return jsonResponse({ ok: false, error: '找不到欄位「' + columnName + '」' });
  }
  if (CORE_ASSET_HEADERS.indexOf(columnName) !== -1) {
    return jsonResponse({ ok: false, error: '「' + columnName + '」為系統核心欄位，不可更名或刪除' });
  }

  if (operation === 'rename') {
    if (!newColumnName) {
      return jsonResponse({ ok: false, error: '請輸入新欄位名稱' });
    }
    if (headers.indexOf(newColumnName) !== -1) {
      return jsonResponse({ ok: false, error: '目標欄位名稱「' + newColumnName + '」已存在' });
    }
    sheet.getRange(1, colIdx + 1).setValue(newColumnName);
    headers[colIdx] = newColumnName;
    return jsonResponse({ ok: true, headers: headers });
  }

  if (operation === 'delete') {
    sheet.deleteColumn(colIdx + 1);
    headers.splice(colIdx, 1);
    return jsonResponse({ ok: true, headers: headers });
  }

  return jsonResponse({ ok: false, error: '不支援的欄位操作：' + operation });
}

// ==================== 管理員：重設盤點週期 ====================

function handleResetInventoryCycle(req) {
  const session = requireAuth(req.token, 'Admin');
  const ss = getSpreadsheet();
  const assetsSheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
  const logsSheet = ss.getSheetByName(SHEET_NAMES.LOGS);

  const lastRow = assetsSheet.getLastRow();
  if (lastRow > 1) {
    const lastCol = assetsSheet.getLastColumn();
    const headers = assetsSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    const idxStatus = headers.indexOf('盤點狀態');
    const idxTime = headers.indexOf('最後盤點時間');
    const idxBy = headers.indexOf('最後盤點人');

    const count = lastRow - 1;
    if (idxStatus >= 0) {
      assetsSheet.getRange(2, idxStatus + 1, count, 1).setValues(
        new Array(count).fill(['未盤點'])
      );
    }
    if (idxTime >= 0) {
      assetsSheet.getRange(2, idxTime + 1, count, 1).setValues(
        new Array(count).fill([''])
      );
    }
    if (idxBy >= 0) {
      assetsSheet.getRange(2, idxBy + 1, count, 1).setValues(
        new Array(count).fill([''])
      );
    }
  }

  if (logsSheet) {
    const now = formatTimestamp(new Date());
    const logId = 'RESET-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Taipei', 'yyyyMMddHHmmss');
    const logHeaders = logsSheet.getRange(1, 1, 1, logsSheet.getLastColumn()).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    if (logHeaders.indexOf('原存放大樓') !== -1) {
      logsSheet.appendRow([
        logId,
        now,
        'SYSTEM',
        '盤點週期重設',
        '-',
        '-',
        '-',
        '-',
        '系統作業',
        '管理員重設全體財產盤點狀態為「未盤點」',
        session.username || session.name,
        '',
      ]);
    } else {
      logsSheet.appendRow([
        logId,
        now,
        'SYSTEM',
        '盤點週期重設',
        '-',
        '-',
        '系統作業',
        '管理員重設全體財產盤點狀態為「未盤點」',
        session.username || session.name,
        '',
      ]);
    }
  }

  return jsonResponse({ ok: true, message: '已重設所有財產為「未盤點」狀態' });
}

// ==================== 管理員：使用者權限管理 ====================

function handleManageUsers(req) {
  requireAuth(req.token, 'Admin');
  const operation = String(req.operation || 'upsert');
  const userInput = req.user || {};
  const username = String(userInput['帳號'] || '').trim();

  if (!username) {
    return jsonResponse({ ok: false, error: '帳號不可空白' });
  }

  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.USERS);
  ensureColumnExists(sheet, '身分組');
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(function (h) { return String(h).trim(); });
  const colMap = buildHeaderIndexMap(headers);

  let targetRow = -1;
  let activeAdminCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const u = String(rows[i][colMap['帳號']] || '').trim();
    const r = String(rows[i][colMap['角色']] || '').trim();
    const active = String(rows[i][colMap['啟用狀態']] || '').trim();
    if (r === 'Admin' && active === '啟用') {
      activeAdminCount++;
    }
    if (u === username) {
      targetRow = i + 1;
    }
  }

  if (operation === 'delete') {
    if (targetRow === -1) {
      return jsonResponse({ ok: false, error: '找不到帳號：' + username });
    }
    const targetRole = String(rows[targetRow - 1][colMap['角色']] || '').trim();
    const targetActive = String(rows[targetRow - 1][colMap['啟用狀態']] || '').trim();
    if (targetRole === 'Admin' && targetActive === '啟用' && activeAdminCount <= 1) {
      return jsonResponse({ ok: false, error: '不可刪除系統最後一位啟用中的管理員' });
    }
    sheet.deleteRow(targetRow);
    return jsonResponse({ ok: true, username: username });
  }

  const name = String(userInput['姓名'] || username).trim();
  const role = String(userInput['角色'] || 'Scanner').trim() === 'Admin' ? 'Admin' : 'Scanner';
  const groupVal = String(userInput['身分組'] || '').trim();
  const activeStatus = String(userInput['啟用狀態'] || '啟用').trim() === '停用' ? '停用' : '啟用';
  const pin = String(userInput['密碼'] || '').trim();

  if (targetRow === -1) {
    if (!pin) {
      return jsonResponse({ ok: false, error: '新增帳號時必須設定密碼 / PIN 碼' });
    }
    const newRow = new Array(headers.length).fill('');
    if (colMap['帳號'] !== undefined) newRow[colMap['帳號']] = username;
    if (colMap['密碼'] !== undefined) newRow[colMap['密碼']] = pin;
    if (colMap['姓名'] !== undefined) newRow[colMap['姓名']] = name;
    if (colMap['角色'] !== undefined) newRow[colMap['角色']] = role;
    if (colMap['身分組'] !== undefined) newRow[colMap['身分組']] = groupVal;
    if (colMap['啟用狀態'] !== undefined) newRow[colMap['啟用狀態']] = activeStatus;
    if (colMap['建立時間'] !== undefined) newRow[colMap['建立時間']] = formatTimestamp(new Date());
    const insertAt = sheet.getLastRow() + 1;
    sheet.getRange(insertAt, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(insertAt, 1, 1, headers.length).setValues([newRow]);
  } else {
    const existingRow = rows[targetRow - 1].slice();
    while (existingRow.length < headers.length) existingRow.push('');
    const oldRole = String(existingRow[colMap['角色']] || '').trim();
    const oldActive = String(existingRow[colMap['啟用狀態']] || '').trim();
    if (oldRole === 'Admin' && oldActive === '啟用' && (role !== 'Admin' || activeStatus !== '啟用') && activeAdminCount <= 1) {
      return jsonResponse({ ok: false, error: '必須保留至少一位啟用中的管理員帳號' });
    }

    existingRow[colMap['姓名']] = name;
    existingRow[colMap['角色']] = role;
    if (colMap['身分組'] !== undefined) {
      existingRow[colMap['身分組']] = groupVal;
    }
    existingRow[colMap['啟用狀態']] = activeStatus;
    if (pin) {
      existingRow[colMap['密碼']] = pin;
    }
    sheet.getRange(targetRow, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([existingRow]);
  }

  return jsonResponse({ ok: true, username: username });
}

// ==================== 管理員：存放大樓管理 (Buildings) ====================

function handleManageBuildings(req) {
  requireAuth(req.token, 'Admin');
  const operation = String(req.operation || 'upsert').trim();
  const input = req.building || {};
  const code = String(input['大樓代碼'] || '').trim().toUpperCase();
  const name = String(input['大樓名稱'] || '').trim();
  const note = String(input['備註'] || '').trim();
  const originalCode = String(req.originalCode || code).trim().toUpperCase();
  const syncReferences = req.syncReferences !== false;

  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.BUILDINGS);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, BUILDING_HEADERS.length).setValues([BUILDING_HEADERS]);
    styleHeaderRow(sheet, BUILDING_HEADERS.length);
  }
  sheet.getRange('A:A').setNumberFormat('@');

  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(function (h) { return String(h).trim(); });
  const colMap = buildHeaderIndexMap(headers);
  const idxCode = colMap['大樓代碼'];
  const idxName = colMap['大樓名稱'];
  const idxNote = colMap['備註'];

  let targetRow = -1;
  let oldName = '';

  for (let i = 1; i < rows.length; i++) {
    const rowCode = String(rows[i][idxCode] || '').trim().toUpperCase();
    if (rowCode === originalCode) {
      targetRow = i + 1;
      oldName = String(rows[i][idxName] || '').trim();
    } else if (operation !== 'delete' && rowCode === code && code !== originalCode) {
      return jsonResponse({ ok: false, error: '大樓代碼「' + code + '」已存在' });
    }
  }

  if (operation === 'delete') {
    if (targetRow === -1) {
      return jsonResponse({ ok: false, error: '找不到大樓代碼：' + originalCode });
    }
    sheet.deleteRow(targetRow);
    return jsonResponse({ ok: true, deletedCode: originalCode });
  }

  if (!code || !name) {
    return jsonResponse({ ok: false, error: '大樓代碼與大樓名稱皆不可空白' });
  }

  const rowValues = [code, name, note];
  if (targetRow === -1) {
    const insertAt = sheet.getLastRow() + 1;
    sheet.getRange(insertAt, 1).setNumberFormat('@');
    sheet.getRange(insertAt, 1, 1, BUILDING_HEADERS.length).setValues([rowValues]);
  } else {
    sheet.getRange(targetRow, 1).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, BUILDING_HEADERS.length).setValues([rowValues]);

    // 同步更新 Locations 與 Assets 中的舊大樓代碼/名稱
    if (syncReferences && (code !== originalCode || (oldName && name !== oldName))) {
      const locSheet = ss.getSheetByName(SHEET_NAMES.LOCATIONS);
      if (locSheet && locSheet.getLastRow() > 1 && code !== originalCode) {
        const locRows = locSheet.getDataRange().getValues();
        const locHeaders = locRows[0].map(function (h) { return String(h).trim(); });
        const idxLocB = locHeaders.indexOf('大樓代碼');
        if (idxLocB >= 0) {
          for (let r = 1; r < locRows.length; r++) {
            if (String(locRows[r][idxLocB] || '').trim().toUpperCase() === originalCode) {
              locSheet.getRange(r + 1, idxLocB + 1).setValue(code);
            }
          }
        }
      }

      const assetsSheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
      if (assetsSheet && assetsSheet.getLastRow() > 1) {
        const aRows = assetsSheet.getDataRange().getValues();
        const aHeaders = aRows[0].map(function (h) { return String(h).trim(); });
        const idxAB = aHeaders.indexOf('存放大樓');
        if (idxAB >= 0) {
          for (let r = 1; r < aRows.length; r++) {
            const val = String(aRows[r][idxAB] || '').trim();
            if (val.toUpperCase() === originalCode && code !== originalCode) {
              assetsSheet.getRange(r + 1, idxAB + 1).setValue(code);
            } else if (oldName && val === oldName && name !== oldName) {
              assetsSheet.getRange(r + 1, idxAB + 1).setValue(name);
            }
          }
        }
      }
    }
  }

  return jsonResponse({ ok: true, code: code, name: name });
}

// ==================== 管理員：存放地點/教室管理 (Locations) ====================

function handleManageLocations(req) {
  requireAuth(req.token, 'Admin');
  const operation = String(req.operation || 'upsert').trim();

  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.LOCATIONS);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, LOCATION_HEADERS.length).setValues([LOCATION_HEADERS]);
    styleHeaderRow(sheet, LOCATION_HEADERS.length);
  }
  sheet.getRange('A:B').setNumberFormat('@');

  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(function (h) { return String(h).trim(); });
  const colMap = buildHeaderIndexMap(headers);
  const idxCode = colMap['地點代碼'];
  const idxBuildingCode = colMap['大樓代碼'];
  const idxName = colMap['地點名稱'];

  if (operation === 'bulkImport') {
    const items = Array.isArray(req.locations) ? req.locations : [];
    const existingKeys = {};
    for (let i = 1; i < rows.length; i++) {
      const c = String(rows[i][idxCode] || '').trim().toUpperCase();
      const b = String(rows[i][idxBuildingCode] || '').trim().toUpperCase();
      const n = String(rows[i][idxName] || '').trim();
      if (c) existingKeys['C:' + c] = true;
      existingKeys['BN:' + b + '::' + n] = true;
    }

    const toAppend = [];
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      const c = String(it['地點代碼'] || '').trim().toUpperCase();
      const b = String(it['大樓代碼'] || '').trim().toUpperCase();
      const n = String(it['地點名稱'] || c).trim();
      const note = String(it['備註'] || '').trim();
      if (!n && !c) continue;
      if ((c && existingKeys['C:' + c]) || existingKeys['BN:' + b + '::' + n]) continue;
      if (c) existingKeys['C:' + c] = true;
      existingKeys['BN:' + b + '::' + n] = true;
      toAppend.push([c, b, n, note]);
    }

    if (toAppend.length > 0) {
      const startAt = sheet.getLastRow() + 1;
      sheet.getRange(startAt, 1, toAppend.length, 2).setNumberFormat('@');
      sheet.getRange(startAt, 1, toAppend.length, LOCATION_HEADERS.length).setValues(toAppend);
    }
    return jsonResponse({ ok: true, importedCount: toAppend.length });
  }

  const input = req.location || {};
  const origKey = req.originalKey || {};
  const code = String(input['地點代碼'] || '').trim().toUpperCase();
  const buildingCode = String(input['大樓代碼'] || '').trim().toUpperCase();
  const name = String(input['地點名稱'] || code).trim();
  const note = String(input['備註'] || '').trim();

  const origCode = String(origKey['地點代碼'] || '').trim().toUpperCase();
  const origBuilding = String(origKey['大樓代碼'] || '').trim().toUpperCase();
  const origName = String(origKey['地點名稱'] || '').trim();

  let targetRow = -1;
  for (let i = 1; i < rows.length; i++) {
    const rCode = String(rows[i][idxCode] || '').trim().toUpperCase();
    const rB = String(rows[i][idxBuildingCode] || '').trim().toUpperCase();
    const rName = String(rows[i][idxName] || '').trim();
    if (origCode && rCode === origCode) {
      targetRow = i + 1;
      break;
    }
    if (!origCode && origName && rB === origBuilding && rName === origName) {
      targetRow = i + 1;
      break;
    }
  }

  if (operation === 'delete') {
    if (targetRow === -1) {
      return jsonResponse({ ok: false, error: '找不到指定的存放地點' });
    }
    sheet.deleteRow(targetRow);
    return jsonResponse({ ok: true });
  }

  if (!name && !code) {
    return jsonResponse({ ok: false, error: '地點代碼或地點名稱至少須填寫一項' });
  }

  // 防止重複代碼
  if (code) {
    for (let i = 1; i < rows.length; i++) {
      if (i + 1 === targetRow) continue;
      if (String(rows[i][idxCode] || '').trim().toUpperCase() === code) {
        return jsonResponse({ ok: false, error: '地點代碼「' + code + '」已存在' });
      }
    }
  }

  const rowValues = [code, buildingCode, name, note];
  if (targetRow === -1) {
    const insertAt = sheet.getLastRow() + 1;
    sheet.getRange(insertAt, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(insertAt, 1, 1, LOCATION_HEADERS.length).setValues([rowValues]);
  } else {
    sheet.getRange(targetRow, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, LOCATION_HEADERS.length).setValues([rowValues]);
  }

  return jsonResponse({ ok: true, code: code, buildingCode: buildingCode, name: name });
}

// ==================== Google Drive 照片上傳 ====================

function handleUploadPhoto(req) {
  requireAuth(req.token);
  const base64Data = String(req.base64Data || '').trim();
  const mimeType = String(req.mimeType || 'image/jpeg').trim();
  const fileName = String(req.fileName || ('asset_' + Date.now() + '.jpg')).trim();
  const assetId = String(req.assetId || '').trim();

  if (!base64Data) {
    return jsonResponse({ ok: false, error: '未收到圖片資料' });
  }

  const cleanBase64 = base64Data.indexOf('base64,') !== -1
    ? base64Data.split('base64,')[1]
    : base64Data;

  const decoded = Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(decoded, mimeType, fileName);

  const folder = getOrCreatePhotoFolder();
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const fileId = file.getId();
  // 使用 thumbnail?id=...&sz=w1200 可在現代瀏覽器穩定顯示縮圖與大圖
  const photoUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1200';
  const viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';

  // 若有傳入財產編號且工作表中存在該筆財產，一併更新其照片網址欄位
  if (assetId) {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAMES.ASSETS);
    if (sheet && sheet.getLastRow() > 1) {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
        return String(h).trim();
      });
      const idxId = headers.indexOf('財產編號');
      const idxPhoto = headers.indexOf('照片網址');
      if (idxId >= 0 && idxPhoto >= 0) {
        const idVals = sheet.getRange(2, idxId + 1, sheet.getLastRow() - 1, 1).getValues();
        for (let i = 0; i < idVals.length; i++) {
          const val = String(idVals[i][0] === null || idVals[i][0] === undefined ? '' : idVals[i][0]).trim();
          if (val === assetId) {
            sheet.getRange(i + 2, idxPhoto + 1).setValue(photoUrl);
            break;
          }
        }
      }
    }
  }

  return jsonResponse({
    ok: true,
    fileId: fileId,
    photoUrl: photoUrl,
    viewUrl: viewUrl,
    folderId: folder.getId(),
  });
}

// ==================== 共用工具函式 ====================

function getSpreadsheet() {
  if (SPREADSHEET_ID) {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('找不到綁定的 Google 試算表，請將此指令碼綁定於試算表內，或於 Code.gs 填入 SPREADSHEET_ID');
  }
  return active;
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function styleHeaderRow(sheet, colCount) {
  const headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
}

function getOrCreatePhotoFolder() {
  if (DRIVE_FOLDER_ID) {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  }
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('AUTO_PHOTO_FOLDER_ID');
  if (savedId) {
    try {
      const existing = DriveApp.getFolderById(savedId);
      if (!existing.isTrashed()) {
        return existing;
      }
    } catch (e) {
      // ignore and recreate
    }
  }
  const folders = DriveApp.getFoldersByName('財產盤點系統_照片庫');
  let folder;
  if (folders.hasNext()) {
    folder = folders.next();
  } else {
    folder = DriveApp.createFolder('財產盤點系統_照片庫');
  }
  props.setProperty('AUTO_PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function readSheetObjects(sheet) {
  if (!sheet || sheet.getLastRow() === 0) {
    return { headers: [], rows: [] };
  }
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(function (h) { return String(h).trim(); }).filter(function (h) { return h !== ''; });
  const rows = [];

  for (let r = 1; r < values.length; r++) {
    const rowArr = values[r];
    const obj = {};
    let hasAnyValue = false;
    for (let c = 0; c < headers.length; c++) {
      const cell = rowArr[c];
      let formatted = '';
      if (cell instanceof Date) {
        formatted = formatTimestamp(cell);
      } else if (cell !== null && cell !== undefined) {
        formatted = String(cell);
      }
      if (formatted !== '') {
        hasAnyValue = true;
      }
      obj[headers[c]] = formatted;
    }
    if (hasAnyValue) {
      rows.push(obj);
    }
  }

  return { headers: headers, rows: rows };
}

function ensureColumnExists(sheet, colName) {
  if (!sheet || sheet.getLastRow() === 0) return;
  const lastCol = sheet.getLastColumn();
  if (lastCol <= 0) return;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  if (headers.indexOf(colName) === -1) {
    const newCol = lastCol + 1;
    sheet.getRange(1, newCol).setValue(colName);
    styleHeaderRow(sheet, newCol);
  }
}

function splitGroupList(raw) {
  return String(raw || '')
    .split(/[,，、;；]+/)
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s !== ''; });
}

function canUserAccessAsset(session, assetObj) {
  if (!session || session.role === 'Admin') return true;
  const userGroups = splitGroupList(session.group);
  if (userGroups.indexOf('全部') !== -1 || userGroups.indexOf('*') !== -1) {
    return true;
  }
  const assetGroups = splitGroupList(assetObj && assetObj['身分組']);
  if (
    assetGroups.indexOf('全部') !== -1 ||
    assetGroups.indexOf('共用') !== -1 ||
    assetGroups.indexOf('*') !== -1
  ) {
    return true;
  }
  if (userGroups.length === 0) {
    return assetGroups.length === 0;
  }
  for (let i = 0; i < assetGroups.length; i++) {
    if (userGroups.indexOf(assetGroups[i]) !== -1) {
      return true;
    }
  }
  return false;
}

function buildHeaderIndexMap(headers) {
  const map = {};
  for (let i = 0; i < headers.length; i++) {
    map[headers[i]] = i;
  }
  return map;
}

function withScriptLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function ensureAuthSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('AUTH_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('AUTH_SECRET', secret);
  }
  return secret;
}

function createToken(userObj) {
  const secret = ensureAuthSecret();
  const payload = {
    username: userObj.username,
    name: userObj.name,
    role: userObj.role,
    group: String(userObj.group || '').trim(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Utilities.base64EncodeWebSafe(JSON.stringify(payload), Utilities.Charset.UTF_8);
  const sigBytes = Utilities.computeHmacSha256Signature(encodedPayload, secret);
  const sig = Utilities.base64EncodeWebSafe(sigBytes);
  return encodedPayload + '.' + sig;
}

function requireAuth(token, requiredRole) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) {
    throw new Error('未登入或連線憑證無效，請重新登入');
  }
  const parts = token.split('.');
  const encodedPayload = parts[0];
  const sig = parts[1];
  const secret = ensureAuthSecret();
  const expectedSigBytes = Utilities.computeHmacSha256Signature(encodedPayload, secret);
  const expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes);

  if (sig !== expectedSig) {
    throw new Error('連線憑證驗證失敗，請重新登入');
  }

  const decodedBytes = Utilities.base64DecodeWebSafe(encodedPayload);
  const payload = JSON.parse(Utilities.newBlob(decodedBytes).getDataAsString('UTF-8'));
  if (!payload.exp || Date.now() > payload.exp) {
    throw new Error('登入憑證已過期，請重新登入');
  }

  if (requiredRole === 'Admin' && payload.role !== 'Admin') {
    throw new Error('權限不足：此操作僅限管理員 (Admin) 執行');
  }

  return {
    username: payload.username,
    name: payload.name,
    role: payload.role,
    group: String(payload.group || '').trim(),
  };
}

function formatTimestamp(date) {
  const tz = Session.getScriptTimeZone() || 'Asia/Taipei';
  return Utilities.formatDate(date, tz, 'yyyy-MM-dd HH:mm:ss');
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function splitLocationText(raw) {
  const str = String(raw || '').trim();
  if (!str) return { building: '', classroom: '' };
  const parts = str.split(/\s*[\/｜|]\s*/);
  if (parts.length >= 2) {
    return {
      building: parts[0].trim(),
      classroom: parts.slice(1).join(' / ').trim(),
    };
  }
  return { building: str, classroom: '' };
}

/**
 * 若現有試算表仍為舊版單一「存放地點」欄位，重新執行 setupSheets() 時自動拆分為「存放大樓」與「存放教室」
 */
function migrateLegacyAssetsLocationColumns(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  const legacyIdx = headers.indexOf('存放地點');
  if (legacyIdx === -1) return;
  if (headers.indexOf('存放大樓') !== -1 || headers.indexOf('存放教室') !== -1) return;

  const colNum = legacyIdx + 1;
  sheet.insertColumnAfter(colNum);
  sheet.getRange(1, colNum).setValue('存放大樓');
  sheet.getRange(1, colNum + 1).setValue('存放教室');
  styleHeaderRow(sheet, lastCol + 1);

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const legacyVals = sheet.getRange(2, colNum, lastRow - 1, 1).getValues();
    const migrated = legacyVals.map(function (r) {
      const split = splitLocationText(r[0]);
      return [split.building, split.classroom];
    });
    sheet.getRange(2, colNum, lastRow - 1, 2).setValues(migrated);
  }
}

function migrateLegacyLogsLocationColumns(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  const origIdx = headers.indexOf('原存放地點');
  if (origIdx === -1) return;
  if (headers.indexOf('原存放大樓') !== -1) return;

  // 先在原存放地點右側插入「原存放教室」
  const origCol = origIdx + 1;
  sheet.insertColumnAfter(origCol);
  sheet.getRange(1, origCol).setValue('原存放大樓');
  sheet.getRange(1, origCol + 1).setValue('原存放教室');

  // 重新取得「盤點時地點」位置並在其右側插入「盤點時教室」
  const updatedHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  const scanIdx = updatedHeaders.indexOf('盤點時地點');
  if (scanIdx !== -1) {
    const scanCol = scanIdx + 1;
    sheet.insertColumnAfter(scanCol);
    sheet.getRange(1, scanCol).setValue('盤點時大樓');
    sheet.getRange(1, scanCol + 1).setValue('盤點時教室');
  }

  styleHeaderRow(sheet, sheet.getLastColumn());

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const origVals = sheet.getRange(2, origCol, lastRow - 1, 1).getValues();
    sheet.getRange(2, origCol, lastRow - 1, 2).setValues(
      origVals.map(function (r) {
        const s = splitLocationText(r[0]);
        return [s.building, s.classroom];
      })
    );
    if (scanIdx !== -1) {
      const scanCol = scanIdx + 1;
      const scanVals = sheet.getRange(2, scanCol, lastRow - 1, 1).getValues();
      sheet.getRange(2, scanCol, lastRow - 1, 2).setValues(
        scanVals.map(function (r) {
          const s = splitLocationText(r[0]);
          return [s.building, s.classroom];
        })
      );
    }
  }
}
