import * as XLSX from 'xlsx';
import type { Asset, InventoryLog } from '../types';
import { getAssetBuilding, getAssetClassroom, getLogOriginalLocation, getLogScannedLocation } from './location';

export type ExportFormat = 'xlsx' | 'csv';

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
}

function downloadWorksheet(
  rows: Record<string, string>[],
  sheetName: string,
  filePrefix: string,
  format: ExportFormat,
  orderedHeaders?: string[]
) {
  const safeRows = rows.length > 0 ? rows : [{}];
  const worksheet = XLSX.utils.json_to_sheet(safeRows, {
    header: orderedHeaders,
  });

  // 自動估算欄寬，讓 Excel 開啟後不擠成一團
  const keys = orderedHeaders && orderedHeaders.length > 0
    ? orderedHeaders
    : Object.keys(safeRows[0] || {});

  worksheet['!cols'] = keys.map((key) => {
    let maxLen = key.length * 2 + 4;
    for (const row of safeRows) {
      const val = String(row[key] ?? '');
      // 中文字約佔 2 個字元寬度
      const visualLen = val.replace(/[^\x00-\xff]/g, 'xx').length + 2;
      if (visualLen > maxLen) maxLen = visualLen;
    }
    return { wch: Math.min(Math.max(maxLen, 12), 45) };
  });

  const fileName = `${filePrefix}_${getDateStamp()}.${format}`;

  if (format === 'xlsx') {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
    XLSX.writeFile(workbook, fileName);
    return;
  }

  // CSV 加上 UTF-8 BOM (\uFEFF)，確保 Windows 版 Excel 開啟繁體中文完全不亂碼
  const csvContent = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * 1. 匯出完整盤點紀錄表 (Inventory_Logs)
 */
export function exportFullLogs(logs: InventoryLog[], format: ExportFormat) {
  const headers = [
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
  const rows = logs.map((log) => {
    const orig = getLogOriginalLocation(log);
    const scanned = getLogScannedLocation(log);
    return {
      紀錄ID: log.紀錄ID || '',
      盤點時間: log.盤點時間 || '',
      財產編號: log.財產編號 || '',
      財產名稱: log.財產名稱 || '',
      原存放大樓: orig.building,
      原存放教室: orig.classroom,
      盤點時大樓: scanned.building,
      盤點時教室: scanned.classroom,
      盤點狀態: log.盤點狀態 || '',
      異常說明: log.異常說明 || '',
      盤點人員: log.盤點人員 || '',
      照片網址: log.照片網址 || '',
    };
  });
  downloadWorksheet(rows, '完整盤點紀錄', '完整盤點紀錄表', format, headers);
}

/**
 * 2. 匯出異常與未盤點項目清單 (異常、遺失、位置變更、未盤點)
 */
export function exportAnomaliesAndMissing(
  assets: Asset[],
  headers: string[],
  format: ExportFormat
) {
  const priority: Record<string, number> = {
    異常: 1,
    遺失: 2,
    位置變更: 3,
    未盤點: 4,
    '': 5,
  };

  const filtered = assets
    .filter((a) => {
      const st = (a.盤點狀態 || '未盤點').trim();
      return st !== '正常';
    })
    .sort((a, b) => {
      const pa = priority[(a.盤點狀態 || '未盤點').trim()] ?? 9;
      const pb = priority[(b.盤點狀態 || '未盤點').trim()] ?? 9;
      if (pa !== pb) return pa - pb;
      const bCmp = getAssetBuilding(a).localeCompare(getAssetBuilding(b), 'zh-Hant');
      if (bCmp !== 0) return bCmp;
      return getAssetClassroom(a).localeCompare(getAssetClassroom(b), 'zh-Hant');
    });

  const rows = filtered.map((asset) => {
    const out: Record<string, string> = {};
    for (const h of headers) {
      out[h] = String(asset[h] ?? '');
    }
    if (!out['盤點狀態']) {
      out['盤點狀態'] = '未盤點';
    }
    return out;
  });

  downloadWorksheet(rows, '異常與未盤點清單', '異常與未盤點項目清單', format, headers);
}

/**
 * 3. 匯出完整財產清冊總表
 */
export function exportAllAssets(
  assets: Asset[],
  headers: string[],
  format: ExportFormat
) {
  const rows = assets.map((asset) => {
    const out: Record<string, string> = {};
    for (const h of headers) {
      out[h] = String(asset[h] ?? '');
    }
    return out;
  });
  downloadWorksheet(rows, '財產清冊總表', '財產清冊總表', format, headers);
}
