import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  DoorOpen,
  FileSpreadsheet,
  MoveRight,
  Package,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StatusBadge, normalizeStatus } from './StatusBadge';
import { exportAnomaliesAndMissing, exportFullLogs } from '../utils/export';
import {
  getLogOriginalLocation,
  getLogScannedLocation,
  resolveAssetLocation,
  resolveBuildingAndRoom,
} from '../utils/location';
import type { LocationTarget } from '../types';

interface DashboardViewProps {
  onGoToScanLocation: (target: LocationTarget) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onGoToScanLocation }) => {
  const {
    assets,
    logs,
    headers,
    buildingRecords,
    locationRecords,
    lastSyncedAt,
    setActiveTab,
  } = useApp();
  const [buildingTab, setBuildingTab] = useState<string>('ALL');

  const stats = useMemo(() => {
    let normal = 0;
    let moved = 0;
    let abnormal = 0;
    let missing = 0;
    let unchecked = 0;

    for (const a of assets) {
      const st = normalizeStatus(a.盤點狀態);
      if (st === '正常') normal++;
      else if (st === '位置變更') moved++;
      else if (st === '異常') abnormal++;
      else if (st === '遺失') missing++;
      else unchecked++;
    }

    const total = assets.length;
    const checked = total - unchecked;
    const completionPct = total > 0 ? Math.round((checked / total) * 100) : 0;

    return {
      total,
      checked,
      normal,
      moved,
      abnormal,
      missing,
      issueCount: abnormal + missing,
      unchecked,
      completionPct,
    };
  }, [assets]);

  // 依標準化「大樓 ([代碼] 名稱) -> 教室 (代碼 · 名稱)」兩層分組統計
  const buildingGroups = useMemo(() => {
    interface RoomEntry {
      roomKey: string;
      roomLabel: string;
      total: number;
      checked: number;
      issues: number;
    }
    interface BuildingEntry {
      buildingKey: string;
      buildingLabel: string;
      total: number;
      checked: number;
      issues: number;
      roomsMap: Map<string, RoomEntry>;
    }

    const map = new Map<string, BuildingEntry>();

    for (const a of assets) {
      const resolved = resolveAssetLocation(a, buildingRecords, locationRecords);
      const st = normalizeStatus(a.盤點狀態);
      const isChecked = st !== '未盤點';
      const isIssue = st === '異常' || st === '遺失' || st === '位置變更';

      let bEntry = map.get(resolved.buildingKey);
      if (!bEntry) {
        bEntry = {
          buildingKey: resolved.buildingKey,
          buildingLabel: resolved.buildingLabel,
          total: 0,
          checked: 0,
          issues: 0,
          roomsMap: new Map(),
        };
        map.set(resolved.buildingKey, bEntry);
      }
      bEntry.total++;
      if (isChecked) bEntry.checked++;
      if (isIssue) bEntry.issues++;

      let rEntry = bEntry.roomsMap.get(resolved.roomKey);
      if (!rEntry) {
        rEntry = {
          roomKey: resolved.roomKey,
          roomLabel: resolved.roomLabel,
          total: 0,
          checked: 0,
          issues: 0,
        };
        bEntry.roomsMap.set(resolved.roomKey, rEntry);
      }
      rEntry.total++;
      if (isChecked) rEntry.checked++;
      if (isIssue) rEntry.issues++;
    }

    return Array.from(map.values())
      .sort((a, b) => a.buildingLabel.localeCompare(b.buildingLabel, 'zh-Hant'))
      .map((bEntry) => ({
        buildingKey: bEntry.buildingKey,
        buildingLabel: bEntry.buildingLabel,
        total: bEntry.total,
        checked: bEntry.checked,
        issues: bEntry.issues,
        rooms: Array.from(bEntry.roomsMap.values()).sort((x, y) =>
          x.roomLabel.localeCompare(y.roomLabel, 'zh-Hant')
        ),
      }));
  }, [assets, buildingRecords, locationRecords]);

  const displayedGroups = useMemo(() => {
    if (buildingTab === 'ALL') return buildingGroups;
    return buildingGroups.filter((g) => g.buildingKey === buildingTab);
  }, [buildingGroups, buildingTab]);

  return (
    <div className="space-y-5">
      {/* 整體盤點完成率大卡 */}
      <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
              INVENTORY PROGRESS
            </p>
            <h2 className="text-xl font-black sm:text-2xl mt-0.5">整體盤點進度總覽</h2>
            {lastSyncedAt && (
              <p className="text-xs text-slate-400 mt-1">最近同步時間：{lastSyncedAt}</p>
            )}
          </div>
          <div className="text-right">
            <span className="text-4xl font-black text-sky-400">{stats.completionPct}%</span>
            <p className="text-xs font-bold text-slate-300">
              已盤 {stats.checked} / 總計 {stats.total} 件
            </p>
          </div>
        </div>

        <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${stats.completionPct}%` }}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportFullLogs(logs, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            <FileSpreadsheet className="h-4 w-4 text-sky-300" />
            匯出完整紀錄 (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportAnomaliesAndMissing(assets, headers, 'xlsx')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/20 border border-red-400/40 px-3.5 py-2 text-xs font-bold text-red-200 hover:bg-red-500/30"
          >
            <AlertOctagon className="h-4 w-4 text-red-300" />
            匯出異常與未盤清單 (.xlsx)
          </button>
        </div>
      </section>

      {/* 四色狀態 KPI 卡片 */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
          <div className="flex items-center justify-between text-emerald-800">
            <span className="text-xs font-black">盤點正常</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-emerald-950">{stats.normal}</p>
          <p className="text-xs font-semibold text-emerald-700 mt-0.5">位置與狀態相符</p>
        </div>

        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center justify-between text-amber-800">
            <span className="text-xs font-black">位置變更</span>
            <MoveRight className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-amber-950">{stats.moved}</p>
          <p className="text-xs font-semibold text-amber-700 mt-0.5">已更新至新大樓/教室</p>
        </div>

        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4">
          <div className="flex items-center justify-between text-red-800">
            <span className="text-xs font-black">異常 / 遺失</span>
            <AlertOctagon className="h-5 w-5 text-red-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-red-950">{stats.issueCount}</p>
          <p className="text-xs font-semibold text-red-700 mt-0.5">
            異常 {stats.abnormal} · 遺失 {stats.missing}
          </p>
        </div>

        <div className="rounded-2xl border-2 border-slate-300 bg-white p-4">
          <div className="flex items-center justify-between text-slate-700">
            <span className="text-xs font-black">尚未盤點</span>
            <Clock className="h-5 w-5 text-slate-500" />
          </div>
          <p className="mt-2 text-3xl font-black text-slate-900">{stats.unchecked}</p>
          <p className="text-xs font-semibold text-slate-500 mt-0.5">待前往各教室掃描</p>
        </div>
      </section>

      {/* 各棟大樓 -> 教室 兩層進度統計 */}
      <section className="rounded-2xl bg-white p-4 sm:p-5 shadow-sm border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
            <Building2 className="h-5 w-5 text-sky-600" />
            各棟大樓與教室盤點進度
          </h3>
          <span className="text-xs font-bold text-slate-500">
            共 {buildingGroups.length} 棟大樓
          </span>
        </div>

        {/* 大樓快速切換標籤 */}
        {buildingGroups.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setBuildingTab('ALL')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                buildingTab === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              全部大樓 ({buildingGroups.length})
            </button>
            {buildingGroups.map((g) => {
              const bPct = g.total > 0 ? Math.round((g.checked / g.total) * 100) : 0;
              return (
                <button
                  key={g.buildingKey}
                  type="button"
                  onClick={() => setBuildingTab(g.buildingKey)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                    buildingTab === g.buildingKey
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {g.buildingLabel} ({bPct}%)
                </button>
              );
            })}
          </div>
        )}

        {displayedGroups.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">尚無財產資料</div>
        ) : (
          <div className="space-y-4">
            {displayedGroups.map((group) => {
              const bPct = group.total > 0 ? Math.round((group.checked / group.total) * 100) : 0;
              return (
                <div
                  key={group.buildingKey}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4 space-y-3"
                >
                  {/* 大樓標頭 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-slate-800" />
                      <span className="text-base font-black text-slate-900">
                        {group.buildingLabel}
                      </span>
                      <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-black text-slate-700">
                        {group.rooms.length} 處地點
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-600">
                      大樓合計：已盤 {group.checked} / {group.total} 件 ({bPct}%)
                      {group.issues > 0 && (
                        <span className="ml-2 text-red-600 font-black">· 異常/異動 {group.issues}</span>
                      )}
                    </div>
                  </div>

                  {/* 該大樓底下的教室網格 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {group.rooms.map((room) => {
                      const pct =
                        room.total > 0 ? Math.round((room.checked / room.total) * 100) : 0;
                      return (
                        <div
                          key={`${group.buildingKey}-${room.roomKey}`}
                          className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-black text-slate-900 text-sm">
                                <DoorOpen className="h-4 w-4 shrink-0 text-sky-600" />
                                <span className="truncate">{room.roomLabel}</span>
                              </p>
                              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                                已盤 {room.checked} / {room.total} 件 ({pct}%)
                                {room.issues > 0 && (
                                  <span className="ml-1.5 text-red-600 font-bold">
                                    · 異動 {room.issues}
                                  </span>
                                )}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onGoToScanLocation({
                                  building: group.buildingKey,
                                  classroom: room.roomKey,
                                })
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                            >
                              盤點
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full transition-all ${
                                pct === 100 ? 'bg-emerald-500' : 'bg-sky-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 最近盤點動態 */}
      <section className="rounded-2xl bg-white p-4 sm:p-5 shadow-sm border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
            <Package className="h-5 w-5 text-sky-600" />
            最新盤點作業紀錄
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className="text-xs font-bold text-sky-700 hover:underline"
          >
            查看全部紀錄 →
          </button>
        </div>

        {logs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">尚無盤點紀錄</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {logs.slice(0, 6).map((log) => {
              const orig = getLogOriginalLocation(log);
              const scanned = getLogScannedLocation(log);
              const resolved = resolveBuildingAndRoom(
                scanned.building || orig.building,
                scanned.classroom || orig.classroom,
                buildingRecords,
                locationRecords
              );
              return (
                <div key={log.紀錄ID} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-slate-800">
                        {log.財產編號}
                      </span>
                      <StatusBadge status={log.盤點狀態} />
                    </div>
                    <p className="truncate font-bold text-slate-900 mt-0.5">{log.財產名稱}</p>
                    <p className="text-xs text-slate-500">
                      {log.盤點人員} · {resolved.fullLabel}
                      {log.異常說明 ? ` · ${log.異常說明}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-slate-400">
                    {log.盤點時間}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
