import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, History, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StatusBadge } from './StatusBadge';
import { PhotoLightbox } from './PhotoLightbox';
import { exportAllAssets, exportAnomaliesAndMissing, exportFullLogs } from '../utils/export';
import {
  getLogOriginalLocation,
  getLogScannedLocation,
  resolveBuildingAndRoom,
} from '../utils/location';

export const ReportsView: React.FC = () => {
  const { logs, assets, headers, buildingRecords, locationRecords, buildingOptions } = useApp();
  const [keyword, setKeyword] = useState<string>('');
  const [buildingFilter, setBuildingFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  const anomalyCount = useMemo(
    () => assets.filter((a) => (a.盤點狀態 || '未盤點').trim() !== '正常').length,
    [assets]
  );

  const filteredLogs = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return logs.filter((log) => {
      const origRaw = getLogOriginalLocation(log);
      const scannedRaw = getLogScannedLocation(log);
      const orig = resolveBuildingAndRoom(
        origRaw.building,
        origRaw.classroom,
        buildingRecords,
        locationRecords
      );
      const scanned = resolveBuildingAndRoom(
        scannedRaw.building,
        scannedRaw.classroom,
        buildingRecords,
        locationRecords
      );

      if (
        buildingFilter !== 'ALL' &&
        orig.buildingKey !== buildingFilter &&
        scanned.buildingKey !== buildingFilter
      ) {
        return false;
      }
      if (statusFilter !== 'ALL' && log.盤點狀態 !== statusFilter) return false;
      if (!q) return true;
      return (
        log.財產編號.toLowerCase().includes(q) ||
        log.財產名稱.toLowerCase().includes(q) ||
        log.盤點人員.toLowerCase().includes(q) ||
        orig.fullLabel.toLowerCase().includes(q) ||
        scanned.fullLabel.toLowerCase().includes(q) ||
        log.異常說明.toLowerCase().includes(q)
      );
    });
  }, [logs, buildingRecords, locationRecords, keyword, buildingFilter, statusFilter]);

  return (
    <div className="space-y-5">
      {/* 一鍵報表匯出區 */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sky-700 font-black">
              <FileSpreadsheet className="h-5 w-5" />
              1. 完整盤點紀錄表
            </div>
            <p className="mt-1 text-xs text-slate-600">
              匯出所有歷史流水紀錄（時間、財產編號、原/實盤大樓與教室、狀態、說明與盤點人），共 {logs.length} 筆。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => exportFullLogs(logs, 'xlsx')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-black text-white hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportFullLogs(logs, 'csv')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 text-xs font-black text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              CSV (UTF-8)
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-red-50 p-4 border-2 border-red-200 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-red-800 font-black">
              <AlertTriangle className="h-5 w-5" />
              2. 異常與未盤點項目清單
            </div>
            <p className="mt-1 text-xs text-red-900/80">
              獨立篩選「異常」、「遺失」、「位置變更」與「未盤點」項目方便追蹤呈報，目前共 {anomalyCount} 筆。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => exportAnomaliesAndMissing(assets, headers, 'xlsx')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-black text-white hover:bg-red-500"
            >
              <Download className="h-4 w-4" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportAnomaliesAndMissing(assets, headers, 'csv')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-red-300 bg-white px-3 text-xs font-black text-red-800 hover:bg-red-100"
            >
              <Download className="h-4 w-4" />
              CSV (UTF-8)
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-700 font-black">
              <FileSpreadsheet className="h-5 w-5" />
              3. 最新財產清冊總表
            </div>
            <p className="mt-1 text-xs text-slate-600">
              匯出含所有動態自訂欄位的最新財產清冊主檔，共 {assets.length} 項財產。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => exportAllAssets(assets, headers, 'xlsx')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-black text-white hover:bg-emerald-600"
            >
              <Download className="h-4 w-4" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportAllAssets(assets, headers, 'csv')}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 text-xs font-black text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              CSV (UTF-8)
            </button>
          </div>
        </div>
      </section>

      {/* 歷史稽核紀錄查詢表 */}
      <section className="rounded-2xl bg-white p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
            <History className="h-5 w-5 text-sky-600" />
            盤點流水紀錄明細 (Inventory_Logs)
          </h3>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜尋編號、名稱、LE103、大樓..."
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <select
              value={buildingFilter}
              onChange={(e) => setBuildingFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
            >
              <option value="ALL">全部大樓</option>
              {buildingOptions.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
            >
              <option value="ALL">全部狀態</option>
              <option value="正常">正常</option>
              <option value="位置變更">位置變更</option>
              <option value="異常">異常</option>
              <option value="遺失">遺失</option>
              <option value="系統作業">系統作業</option>
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">無符合條件的盤點紀錄</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-600">
                  <th className="py-3 px-3 whitespace-nowrap">盤點時間</th>
                  <th className="py-3 px-3 whitespace-nowrap">財產編號</th>
                  <th className="py-3 px-3">財產名稱</th>
                  <th className="py-3 px-3 whitespace-nowrap">原位置 → 實盤位置（大樓 / 地點）</th>
                  <th className="py-3 px-3 whitespace-nowrap">狀態</th>
                  <th className="py-3 px-3">異常說明</th>
                  <th className="py-3 px-3 whitespace-nowrap">盤點人員</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((log) => {
                  const origRaw = getLogOriginalLocation(log);
                  const scannedRaw = getLogScannedLocation(log);
                  const orig = resolveBuildingAndRoom(
                    origRaw.building,
                    origRaw.classroom,
                    buildingRecords,
                    locationRecords
                  );
                  const scanned = resolveBuildingAndRoom(
                    scannedRaw.building,
                    scannedRaw.classroom,
                    buildingRecords,
                    locationRecords
                  );
                  return (
                    <tr key={log.紀錄ID} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {log.盤點時間}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-black text-slate-900 whitespace-nowrap">
                        {log.財產編號}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{log.財產名稱}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {orig.fullLabel === scanned.fullLabel ? (
                          scanned.fullLabel
                        ) : (
                          <span className="font-bold text-amber-800">
                            {orig.fullLabel} → {scanned.fullLabel}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusBadge status={log.盤點狀態} />
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">
                        {log.異常說明 || '-'}
                        {log.照片網址 && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: log.照片網址 || '',
                                title: `[${log.財產編號}] 異常存證照片`,
                              })
                            }
                            className="ml-2 text-sky-700 font-bold underline"
                          >
                            看照片
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-bold text-slate-700 whitespace-nowrap">
                        {log.盤點人員}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {lightbox && (
        <PhotoLightbox
          url={lightbox.url}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
