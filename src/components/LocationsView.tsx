import React, { useMemo, useState } from 'react';
import {
  Building2,
  DoorOpen,
  Edit3,
  Info,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BuildingRecord, LocationRecord } from '../types';
import { formatBuildingLabel, resolveAssetLocation } from '../utils/location';
import { InlineTextCell } from './InlineEditCells';

export const LocationsView: React.FC = () => {
  const {
    assets,
    buildingRecords,
    locationRecords,
    manageBuilding,
    manageLocation,
  } = useApp();

  // 大樓編輯彈窗
  const [buildingModal, setBuildingModal] = useState<{
    isNew: boolean;
    originalCode?: string;
    大樓代碼: string;
    大樓名稱: string;
    備註: string;
    syncReferences: boolean;
  } | null>(null);
  const [savingBuilding, setSavingBuilding] = useState<boolean>(false);

  // 地點/教室編輯與篩選
  const [locBuildingFilter, setLocBuildingFilter] = useState<string>('ALL');
  const [locKeyword, setLocKeyword] = useState<string>('');
  const [locationModal, setLocationModal] = useState<{
    isNew: boolean;
    originalKey?: { 地點代碼?: string; 大樓代碼?: string; 地點名稱?: string };
    地點代碼: string;
    大樓代碼: string;
    地點名稱: string;
    備註: string;
  } | null>(null);
  const [savingLocation, setSavingLocation] = useState<boolean>(false);
  const [importingBulk, setImportingBulk] = useState<boolean>(false);

  // 快速直接新增列
  const [quickBuilding, setQuickBuilding] = useState({ code: '', name: '', note: '' });
  const [quickLoc, setQuickLoc] = useState({ code: '', buildingCode: '', name: '', note: '' });

  // 統計每棟大樓與每個地點目前的財產數（含前綴代碼自動歸類，例如 LE103 -> LE）
  const { assetCountByBuilding, assetCountByRoom, unregisteredLocations } = useMemo(() => {
    const bCount = new Map<string, number>();
    const rCount = new Map<string, number>();
    const unregisteredMap = new Map<string, LocationRecord>();

    const registeredRoomKeys = new Set<string>();
    for (const loc of locationRecords) {
      const c = String(loc.地點代碼 || '').trim().toUpperCase();
      const b = String(loc.大樓代碼 || '').trim().toUpperCase();
      const n = String(loc.地點名稱 || '').trim();
      if (c) registeredRoomKeys.add(`C:${c}`);
      registeredRoomKeys.add(`BN:${b}::${n}`);
    }

    for (const asset of assets) {
      const resolved = resolveAssetLocation(asset, buildingRecords, locationRecords);
      bCount.set(resolved.buildingKey, (bCount.get(resolved.buildingKey) || 0) + 1);
      const rk = `${resolved.buildingKey}::${resolved.roomKey}`;
      rCount.set(rk, (rCount.get(rk) || 0) + 1);

      const isCodeReg = resolved.roomCode && registeredRoomKeys.has(`C:${resolved.roomCode}`);
      const isNameReg = registeredRoomKeys.has(
        `BN:${resolved.buildingCode || resolved.buildingKey}::${resolved.roomName}`
      );
      if (!isCodeReg && !isNameReg && resolved.roomKey !== '未指定教室') {
        const uKey = `${resolved.buildingCode || resolved.buildingKey}::${resolved.roomKey}`;
        if (!unregisteredMap.has(uKey)) {
          unregisteredMap.set(uKey, {
            地點代碼: resolved.roomCode,
            大樓代碼: resolved.buildingCode || resolved.buildingKey,
            地點名稱: resolved.roomName,
            備註: '從現有清冊自動偵測',
          });
        }
      }
    }

    return {
      assetCountByBuilding: bCount,
      assetCountByRoom: rCount,
      unregisteredLocations: Array.from(unregisteredMap.values()),
    };
  }, [assets, buildingRecords, locationRecords]);

  const buildingNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of buildingRecords) {
      map.set(
        String(b.大樓代碼 || '').trim().toUpperCase(),
        String(b.大樓名稱 || '').trim()
      );
    }
    return map;
  }, [buildingRecords]);

  const locationCountByBuilding = useMemo(() => {
    const map = new Map<string, number>();
    for (const loc of locationRecords) {
      const code = String(loc.大樓代碼 || '').trim().toUpperCase();
      map.set(code, (map.get(code) || 0) + 1);
    }
    return map;
  }, [locationRecords]);

  const filteredLocations = useMemo(() => {
    const q = locKeyword.trim().toLowerCase();
    return locationRecords.filter((loc) => {
      const bCode = String(loc.大樓代碼 || '').trim().toUpperCase();
      if (locBuildingFilter !== 'ALL' && bCode !== locBuildingFilter) return false;
      if (!q) return true;
      const bName = buildingNameByCode.get(bCode) || '';
      return (
        String(loc.地點代碼 || '').toLowerCase().includes(q) ||
        String(loc.地點名稱 || '').toLowerCase().includes(q) ||
        bCode.toLowerCase().includes(q) ||
        bName.toLowerCase().includes(q) ||
        String(loc.備註 || '').toLowerCase().includes(q)
      );
    });
  }, [locationRecords, locBuildingFilter, locKeyword, buildingNameByCode]);

  const handleSaveBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buildingModal) return;
    setSavingBuilding(true);
    try {
      await manageBuilding({
        operation: 'upsert',
        building: {
          大樓代碼: buildingModal.大樓代碼.trim().toUpperCase(),
          大樓名稱: buildingModal.大樓名稱.trim(),
          備註: buildingModal.備註.trim(),
        },
        originalCode: buildingModal.originalCode,
        syncReferences: buildingModal.syncReferences,
      });
      setBuildingModal(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : '儲存大樓失敗');
    } finally {
      setSavingBuilding(false);
    }
  };

  const handleDeleteBuilding = async (b: BuildingRecord) => {
    const code = String(b.大樓代碼 || '').trim().toUpperCase();
    if (
      !window.confirm(
        `確定要刪除大樓 [${code}] ${b.大樓名稱} 嗎？\n（注意：財產清冊主檔資料不會被刪除）`
      )
    ) {
      return;
    }
    try {
      await manageBuilding({
        operation: 'delete',
        building: b,
        originalCode: code,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : '刪除大樓失敗');
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationModal) return;
    setSavingLocation(true);
    try {
      await manageLocation({
        operation: 'upsert',
        location: {
          地點代碼: locationModal.地點代碼.trim().toUpperCase(),
          大樓代碼: locationModal.大樓代碼.trim().toUpperCase(),
          地點名稱: locationModal.地點名稱.trim() || locationModal.地點代碼.trim().toUpperCase(),
          備註: locationModal.備註.trim(),
        },
        originalKey: locationModal.originalKey,
      });
      setLocationModal(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : '儲存地點失敗');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleDeleteLocation = async (loc: LocationRecord) => {
    if (
      !window.confirm(
        `確定要刪除存放地點「${loc.地點代碼 ? `${loc.地點代碼} · ` : ''}${loc.地點名稱}」嗎？`
      )
    ) {
      return;
    }
    try {
      await manageLocation({
        operation: 'delete',
        location: loc,
        originalKey: {
          地點代碼: loc.地點代碼,
          大樓代碼: loc.大樓代碼,
          地點名稱: loc.地點名稱,
        },
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : '刪除地點失敗');
    }
  };

  const handleBulkImportUnregistered = async () => {
    if (unregisteredLocations.length === 0) return;
    setImportingBulk(true);
    try {
      const count = await manageLocation({
        operation: 'bulkImport',
        locations: unregisteredLocations,
      });
      alert(`已成功匯入 ${count} 個地點至 Locations 工作表！`);
    } catch (err) {
      alert(err instanceof Error ? err.message : '批次匯入失敗');
    } finally {
      setImportingBulk(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ==================== 區塊 1：存放大樓管理（代碼 / 名稱） ==================== */}
      <section className="rounded-2xl bg-white p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
              <Building2 className="h-5 w-5 text-sky-600" />
              存放大樓管理（大樓代碼 / 名稱）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              建立大樓代碼與完整名稱對應（同步寫入 Google Sheets 的 <code className="rounded bg-slate-100 px-1 font-bold">Buildings</code> 工作表）。
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setBuildingModal({
                isNew: true,
                大樓代碼: '',
                大樓名稱: '',
                備註: '',
                syncReferences: true,
              })
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4 text-sky-400" />
            新增大樓
          </button>
        </div>

        {/* 代碼前綴自動歸類說明 */}
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
          <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
          <p className="leading-relaxed">
            <strong>代碼前綴自動歸類支援：</strong>若您的財產清冊中只有地點代碼（例如存放教室僅填{' '}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">LE103</code>
            ，而沒有填大樓欄位），只要在此建立大樓代碼{' '}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">LE</code>
            （如「理工大樓」），系統便會自動將所有{' '}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">LE...</code>{' '}
            開頭的教室歸類至該棟大樓！
          </p>
        </div>

        {/* 快速直接新增大樓列 */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!quickBuilding.code.trim() || !quickBuilding.name.trim()) return;
            setSavingBuilding(true);
            try {
              await manageBuilding({
                operation: 'upsert',
                building: {
                  大樓代碼: quickBuilding.code.trim().toUpperCase(),
                  大樓名稱: quickBuilding.name.trim(),
                  備註: quickBuilding.note.trim(),
                },
              });
              setQuickBuilding({ code: '', name: '', note: '' });
            } catch (err) {
              alert(err instanceof Error ? err.message : '新增大樓失敗');
            } finally {
              setSavingBuilding(false);
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-[120px_1fr_1fr_auto] gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
        >
          <input
            type="text"
            required
            value={quickBuilding.code}
            onChange={(e) => setQuickBuilding({ ...quickBuilding, code: e.target.value.toUpperCase() })}
            placeholder="大樓代碼 * (如 LE)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm font-bold uppercase"
          />
          <input
            type="text"
            required
            value={quickBuilding.name}
            onChange={(e) => setQuickBuilding({ ...quickBuilding, name: e.target.value })}
            placeholder="大樓名稱 * (如 理工大樓)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
          />
          <input
            type="text"
            value={quickBuilding.note}
            onChange={(e) => setQuickBuilding({ ...quickBuilding, note: e.target.value })}
            placeholder="備註 (選填)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={savingBuilding}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
          >
            快速新增大樓
          </button>
        </form>

        {buildingRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
            尚無大樓設定，請點擊右上方「新增大樓」
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-600">
                  <th className="py-3 px-3 whitespace-nowrap">大樓代碼</th>
                  <th className="py-3 px-3">大樓名稱</th>
                  <th className="py-3 px-3 whitespace-nowrap">已建地點數</th>
                  <th className="py-3 px-3 whitespace-nowrap">歸屬財產數</th>
                  <th className="py-3 px-3">備註</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {buildingRecords.map((b) => {
                  const code = String(b.大樓代碼 || '').trim().toUpperCase();
                  const locCount = locationCountByBuilding.get(code) || 0;
                  const assetCount = assetCountByBuilding.get(code) || 0;
                  return (
                    <tr key={code} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black text-sky-300">
                          {code}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-black text-slate-900">
                        <InlineTextCell
                          value={b.大樓名稱}
                          className="font-black"
                          onCommit={async (nextName) => {
                            if (!nextName) return;
                            try {
                              await manageBuilding({
                                operation: 'upsert',
                                originalCode: code,
                                syncReferences: true,
                                building: { 大樓代碼: code, 大樓名稱: nextName, 備註: b.備註 || '' },
                              });
                            } catch (err) {
                              alert(err instanceof Error ? err.message : '更新失敗');
                            }
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-xs font-bold text-slate-700">{locCount} 間</td>
                      <td className="py-2.5 px-3 text-xs font-bold text-sky-800">{assetCount} 件</td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        <InlineTextCell
                          value={b.備註 || ''}
                          placeholder="點此填寫備註"
                          className="text-xs text-slate-600"
                          onCommit={async (nextNote) => {
                            try {
                              await manageBuilding({
                                operation: 'upsert',
                                originalCode: code,
                                syncReferences: false,
                                building: { 大樓代碼: code, 大樓名稱: b.大樓名稱, 備註: nextNote },
                              });
                            } catch (err) {
                              alert(err instanceof Error ? err.message : '更新失敗');
                            }
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setBuildingModal({
                                isNew: false,
                                originalCode: code,
                                大樓代碼: code,
                                大樓名稱: b.大樓名稱,
                                備註: b.備註 || '',
                                syncReferences: true,
                              })
                            }
                            className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                            title="編輯大樓"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBuilding(b)}
                            className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                            title="刪除大樓"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ==================== 區塊 2：存放地點 / 教室管理 ==================== */}
      <section className="rounded-2xl bg-white p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
              <DoorOpen className="h-5 w-5 text-sky-600" />
              存放地點 / 教室管理
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              建立地點代碼（如 <code className="rounded bg-slate-100 px-1 font-bold">LE103</code>）與所屬大樓、中文名稱之對照（寫入 <code className="rounded bg-slate-100 px-1 font-bold">Locations</code> 工作表）。
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setLocationModal({
                isNew: true,
                地點代碼: '',
                大樓代碼:
                  locBuildingFilter !== 'ALL'
                    ? locBuildingFilter
                    : String(buildingRecords[0]?.大樓代碼 || '').toUpperCase(),
                地點名稱: '',
                備註: '',
              })
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4 text-sky-400" />
            新增地點 / 教室
          </button>
        </div>

        {/* 自動偵測尚未建檔的清冊地點提示 */}
        {unregisteredLocations.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                偵測到財產清冊中有 <strong>{unregisteredLocations.length} 個地點／代碼</strong> 尚未建立於{' '}
                <code className="rounded bg-amber-200/70 px-1 font-bold">Locations</code> 對照表（例如：
                {unregisteredLocations
                  .slice(0, 3)
                  .map((u) => u.地點代碼 || u.地點名稱)
                  .join('、')}
                ）。
              </span>
            </div>
            <button
              type="button"
              disabled={importingBulk}
              onClick={handleBulkImportUnregistered}
              className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
            >
              {importingBulk ? '匯入中...' : `一鍵匯入這 ${unregisteredLocations.length} 個地點`}
            </button>
          </div>
        )}

        {/* 快速直接新增地點列 */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const targetB = (
              quickLoc.buildingCode ||
              (locBuildingFilter !== 'ALL'
                ? locBuildingFilter
                : String(buildingRecords[0]?.大樓代碼 || ''))
            )
              .trim()
              .toUpperCase();
            const code = quickLoc.code.trim().toUpperCase();
            const name = quickLoc.name.trim() || code;
            if (!targetB || !name) return;
            setSavingLocation(true);
            try {
              await manageLocation({
                operation: 'upsert',
                location: {
                  地點代碼: code,
                  大樓代碼: targetB,
                  地點名稱: name,
                  備註: quickLoc.note.trim(),
                },
              });
              setQuickLoc((prev) => ({ ...prev, code: '', name: '', note: '' }));
            } catch (err) {
              alert(err instanceof Error ? err.message : '新增地點失敗');
            } finally {
              setSavingLocation(false);
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[180px_130px_1fr_1fr_auto] gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
        >
          <select
            value={
              quickLoc.buildingCode ||
              (locBuildingFilter !== 'ALL'
                ? locBuildingFilter
                : String(buildingRecords[0]?.大樓代碼 || '').toUpperCase())
            }
            onChange={(e) => setQuickLoc({ ...quickLoc, buildingCode: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold"
          >
            <option value="">選擇所屬大樓</option>
            {buildingRecords.map((b) => {
              const c = String(b.大樓代碼 || '').trim().toUpperCase();
              return (
                <option key={c} value={c}>
                  {formatBuildingLabel(c, b.大樓名稱)}
                </option>
              );
            })}
          </select>
          <input
            type="text"
            value={quickLoc.code}
            onChange={(e) => setQuickLoc({ ...quickLoc, code: e.target.value.toUpperCase() })}
            placeholder="地點代碼 (如 LE103)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm font-bold uppercase"
          />
          <input
            type="text"
            required
            value={quickLoc.name}
            onChange={(e) => setQuickLoc({ ...quickLoc, name: e.target.value })}
            placeholder="地點 / 教室名稱 *"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
          />
          <input
            type="text"
            value={quickLoc.note}
            onChange={(e) => setQuickLoc({ ...quickLoc, note: e.target.value })}
            placeholder="備註 (選填)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={savingLocation}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
          >
            快速新增地點
          </button>
        </form>

        {/* 篩選列 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={locKeyword}
              onChange={(e) => setLocKeyword(e.target.value)}
              placeholder="搜尋地點代碼（如 LE103）、教室名稱、大樓..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm"
            />
          </div>

          <select
            value={locBuildingFilter}
            onChange={(e) => setLocBuildingFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
          >
            <option value="ALL">所有大樓 ({locationRecords.length} 處)</option>
            {buildingRecords.map((b) => {
              const code = String(b.大樓代碼 || '').trim().toUpperCase();
              return (
                <option key={code} value={code}>
                  {formatBuildingLabel(code, b.大樓名稱)}
                </option>
              );
            })}
          </select>
        </div>

        {filteredLocations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
            尚無符合條件的存放地點資料
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-600">
                  <th className="py-3 px-3 whitespace-nowrap">地點代碼</th>
                  <th className="py-3 px-3 whitespace-nowrap">所屬大樓</th>
                  <th className="py-3 px-3">地點 / 教室名稱</th>
                  <th className="py-3 px-3 whitespace-nowrap">財產數</th>
                  <th className="py-3 px-3">備註</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLocations.map((loc, idx) => {
                  const rCode = String(loc.地點代碼 || '').trim().toUpperCase();
                  const bCode = String(loc.大樓代碼 || '').trim().toUpperCase();
                  const bName = buildingNameByCode.get(bCode) || '';
                  const roomKey = rCode || String(loc.地點名稱 || '').trim();
                  const count = assetCountByRoom.get(`${bCode || '未指定大樓'}::${roomKey}`) || 0;
                  return (
                    <tr key={`${bCode}-${roomKey}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {rCode ? (
                          <span className="inline-block rounded-lg bg-sky-100 border border-sky-300 px-2.5 py-0.5 font-mono text-xs font-black text-sky-950">
                            {rCode}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">無代碼</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-bold text-slate-800 whitespace-nowrap">
                        {formatBuildingLabel(bCode, bName)}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-900">
                        <InlineTextCell
                          value={loc.地點名稱}
                          className="font-bold"
                          onCommit={async (nextName) => {
                            if (!nextName) return;
                            try {
                              await manageLocation({
                                operation: 'upsert',
                                originalKey: {
                                  地點代碼: rCode,
                                  大樓代碼: bCode,
                                  地點名稱: loc.地點名稱,
                                },
                                location: {
                                  地點代碼: rCode,
                                  大樓代碼: bCode,
                                  地點名稱: nextName,
                                  備註: loc.備註 || '',
                                },
                              });
                            } catch (err) {
                              alert(err instanceof Error ? err.message : '更新失敗');
                            }
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-xs font-bold text-sky-800">{count} 件</td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        <InlineTextCell
                          value={loc.備註 || ''}
                          placeholder="點此填寫備註"
                          className="text-xs text-slate-600"
                          onCommit={async (nextNote) => {
                            try {
                              await manageLocation({
                                operation: 'upsert',
                                originalKey: {
                                  地點代碼: rCode,
                                  大樓代碼: bCode,
                                  地點名稱: loc.地點名稱,
                                },
                                location: {
                                  地點代碼: rCode,
                                  大樓代碼: bCode,
                                  地點名稱: loc.地點名稱,
                                  備註: nextNote,
                                },
                              });
                            } catch (err) {
                              alert(err instanceof Error ? err.message : '更新失敗');
                            }
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLocationModal({
                                isNew: false,
                                originalKey: {
                                  地點代碼: rCode,
                                  大樓代碼: bCode,
                                  地點名稱: loc.地點名稱,
                                },
                                地點代碼: rCode,
                                大樓代碼: bCode,
                                地點名稱: loc.地點名稱,
                                備註: loc.備註 || '',
                              })
                            }
                            className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                            title="編輯地點"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLocation(loc)}
                            className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                            title="刪除地點"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ==================== 彈窗 1：新增 / 編輯大樓 ==================== */}
      {buildingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                {buildingModal.isNew ? '新增存放大樓' : `編輯大樓 [${buildingModal.originalCode}]`}
              </h3>
              <button
                type="button"
                onClick={() => setBuildingModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBuilding} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  大樓代碼 <span className="text-red-600">*</span>
                  <span className="ml-1 font-normal text-slate-500">（例如：LE、CS、TA）</span>
                </label>
                <input
                  type="text"
                  required
                  value={buildingModal.大樓代碼}
                  onChange={(e) =>
                    setBuildingModal({ ...buildingModal, 大樓代碼: e.target.value.toUpperCase() })
                  }
                  placeholder="例如：LE"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-base font-bold uppercase"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  大樓名稱 <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={buildingModal.大樓名稱}
                  onChange={(e) =>
                    setBuildingModal({ ...buildingModal, 大樓名稱: e.target.value })
                  }
                  placeholder="例如：理工大樓"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">備註</label>
                <input
                  type="text"
                  value={buildingModal.備註}
                  onChange={(e) => setBuildingModal({ ...buildingModal, 備註: e.target.value })}
                  placeholder="選填說明..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              {!buildingModal.isNew && (
                <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buildingModal.syncReferences}
                    onChange={(e) =>
                      setBuildingModal({ ...buildingModal, syncReferences: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  同步更新「Locations」與「Assets」清冊中舊的大樓代碼或名稱
                </label>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingBuilding}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white disabled:opacity-60"
                >
                  {savingBuilding ? '儲存中...' : '儲存大樓設定'}
                </button>
                <button
                  type="button"
                  onClick={() => setBuildingModal(null)}
                  className="rounded-xl bg-slate-200 px-5 text-sm font-bold text-slate-700"
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== 彈窗 2：新增 / 編輯存放地點 ==================== */}
      {locationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                {locationModal.isNew ? '新增存放地點 / 教室' : '編輯存放地點 / 教室'}
              </h3>
              <button
                type="button"
                onClick={() => setLocationModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLocation} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  所屬大樓 <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={locationModal.大樓代碼}
                  onChange={(e) =>
                    setLocationModal({ ...locationModal, 大樓代碼: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
                >
                  <option value="">請選擇所屬大樓</option>
                  {buildingRecords.map((b) => {
                    const code = String(b.大樓代碼 || '').trim().toUpperCase();
                    return (
                      <option key={code} value={code}>
                        {formatBuildingLabel(code, b.大樓名稱)}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  地點代碼
                  <span className="ml-1 font-normal text-slate-500">（例如：LE103，可供條碼或清冊精確對應）</span>
                </label>
                <input
                  type="text"
                  value={locationModal.地點代碼}
                  onChange={(e) =>
                    setLocationModal({
                      ...locationModal,
                      地點代碼: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="例如：LE103"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-base font-bold uppercase"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  地點 / 教室名稱 <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={locationModal.地點名稱}
                  onChange={(e) =>
                    setLocationModal({ ...locationModal, 地點名稱: e.target.value })
                  }
                  placeholder="例如：103普通教室"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">備註</label>
                <input
                  type="text"
                  value={locationModal.備註}
                  onChange={(e) =>
                    setLocationModal({ ...locationModal, 備註: e.target.value })
                  }
                  placeholder="選填說明..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingLocation}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white disabled:opacity-60"
                >
                  {savingLocation ? '儲存中...' : '儲存地點設定'}
                </button>
                <button
                  type="button"
                  onClick={() => setLocationModal(null)}
                  className="rounded-xl bg-slate-200 px-5 text-sm font-bold text-slate-700"
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
