import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Columns3,
  Edit3,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_ASSET_HEADERS, type Asset, type InventoryStatus } from '../types';
import { StatusBadge, getStatusStyles, normalizeStatus } from './StatusBadge';
import { PhotoLightbox } from './PhotoLightbox';
import { compressImageToBase64, resolveImageUrls } from '../utils/image';
import { resolveAssetLocation, resolveBuildingAndRoom } from '../utils/location';

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const AssetListView: React.FC = () => {
  const {
    user,
    assets,
    headers,
    customHeaders,
    visibleColumns,
    toggleColumnVisibility,
    resetVisibleColumns,
    buildingRecords,
    locationRecords,
    buildingOptions,
    getRoomOptionsForBuilding,
    custodians,
    groups,
    saveAsset,
    deleteAsset,
    manageColumn,
    resetInventoryCycle,
    submitScan,
    uploadPhoto,
  } = useApp();

  const isAdmin = user?.role === 'Admin';

  // 篩選條件（兩層地點連動：大樓代碼/名稱 -> 地點代碼/名稱）
  const [keyword, setKeyword] = useState<string>('');
  const [buildingFilter, setBuildingFilter] = useState<string>('ALL');
  const [roomFilter, setRoomFilter] = useState<string>('ALL');
  const [custodianFilter, setCustodianFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // 燈箱預覽
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  // Admin 新增 / 編輯財產表單
  const [editModal, setEditModal] = useState<{
    isNew: boolean;
    originalId?: string;
    draft: Asset;
  } | null>(null);
  const [savingAsset, setSavingAsset] = useState<boolean>(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);

  // Scanner 盤點 / 回報異常視窗
  const [reportModal, setReportModal] = useState<{
    asset: Asset;
    status: InventoryStatus;
    building: string;
    classroom: string;
    note: string;
    photoUrl: string;
  } | null>(null);

  // Admin 欄位管理視窗
  const [colModalOpen, setColModalOpen] = useState<boolean>(false);
  const [newColName, setNewColName] = useState<string>('');
  const [renamingCol, setRenamingCol] = useState<{ oldName: string; newName: string } | null>(null);
  const [colBusy, setColBusy] = useState<boolean>(false);

  // 預先解析所有財產之大樓與教室（讓僅填 LE103 也能自動對上 [LE] 理工大樓）
  const resolvedByAssetId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveAssetLocation>>();
    for (const a of assets) {
      map.set(a.財產編號, resolveAssetLocation(a, buildingRecords, locationRecords));
    }
    return map;
  }, [assets, buildingRecords, locationRecords]);

  // 根據目前選定的大樓，只顯示該大樓底下的教室選項
  const availableRoomsForFilter = useMemo(
    () => getRoomOptionsForBuilding(buildingFilter),
    [getRoomOptionsForBuilding, buildingFilter]
  );

  const handleBuildingFilterChange = (nextBuildingKey: string) => {
    setBuildingFilter(nextBuildingKey);
    setRoomFilter('ALL');
  };

  const filteredAssets = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return assets.filter((a) => {
      const resolved =
        resolvedByAssetId.get(a.財產編號) ||
        resolveAssetLocation(a, buildingRecords, locationRecords);
      if (buildingFilter !== 'ALL' && resolved.buildingKey !== buildingFilter) return false;
      if (roomFilter !== 'ALL' && resolved.roomKey !== roomFilter) return false;
      if (custodianFilter !== 'ALL' && (a.保管人 || '').trim() !== custodianFilter) return false;
      if (groupFilter !== 'ALL') {
        const assetGroups = String(a.身分組 || '')
          .split(/[,，、;；]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (groupFilter === 'UNASSIGNED') {
          if (assetGroups.length > 0) return false;
        } else if (!assetGroups.includes(groupFilter)) {
          return false;
        }
      }
      const st = normalizeStatus(a.盤點狀態);
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'ISSUE') {
          if (st !== '異常' && st !== '遺失' && st !== '位置變更') return false;
        } else if (st !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      if (
        resolved.buildingLabel.toLowerCase().includes(q) ||
        resolved.roomLabel.toLowerCase().includes(q)
      ) {
        return true;
      }
      return headers.some((h) => String(a[h] || '').toLowerCase().includes(q));
    });
  }, [
    assets,
    resolvedByAssetId,
    buildingRecords,
    locationRecords,
    headers,
    keyword,
    buildingFilter,
    roomFilter,
    custodianFilter,
    groupFilter,
    statusFilter,
  ]);

  const openNewAssetModal = () => {
    const empty: Record<string, string> = {};
    for (const h of headers) {
      empty[h] = h === '盤點狀態' ? '未盤點' : '';
    }
    if (buildingFilter !== 'ALL') empty['存放大樓'] = buildingFilter;
    if (roomFilter !== 'ALL') empty['存放教室'] = roomFilter;
    setEditModal({
      isNew: true,
      draft: empty as Asset,
    });
  };

  const openEditAssetModal = (asset: Asset) => {
    const copy: Record<string, string> = {};
    for (const h of headers) {
      copy[h] = String(asset[h] ?? '');
    }
    const resolved = resolvedByAssetId.get(asset.財產編號);
    if (!copy['存放大樓'] && resolved && resolved.buildingKey !== '未指定大樓') {
      copy['存放大樓'] = resolved.buildingCode || resolved.buildingName;
    }
    if (!copy['存放教室'] && resolved && resolved.roomKey !== '未指定教室') {
      copy['存放教室'] = resolved.roomCode || resolved.roomName;
    }
    setEditModal({
      isNew: false,
      originalId: asset.財產編號,
      draft: copy as Asset,
    });
  };

  const handleSaveAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;
    if (!editModal.draft.財產編號?.trim()) {
      alert('請輸入財產編號');
      return;
    }
    if (!editModal.draft.財產名稱?.trim()) {
      alert('請輸入財產名稱');
      return;
    }
    setSavingAsset(true);
    try {
      await saveAsset(editModal.draft, editModal.originalId);
      setEditModal(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setSavingAsset(false);
    }
  };

  const handleDelete = async (asset: Asset) => {
    if (!window.confirm(`確定要刪除財產 [${asset.財產編號}] ${asset.財產名稱} 嗎？此操作無法復原。`)) {
      return;
    }
    try {
      await deleteAsset(asset.財產編號);
    } catch (err) {
      alert(err instanceof Error ? err.message : '刪除失敗');
    }
  };

  const handleResetCycle = async () => {
    if (
      !window.confirm(
        '確定要開啟新一輪盤點週期嗎？\n所有財產的「盤點狀態」將重設為「未盤點」（歷史盤點紀錄仍會保留於 Inventory_Logs）。'
      )
    ) {
      return;
    }
    try {
      await resetInventoryCycle();
      alert('已重設所有財產為「未盤點」狀態！');
    } catch (err) {
      alert(err instanceof Error ? err.message : '重設失敗');
    }
  };

  const handleUploadAssetPhoto = async (
    file: File,
    onUrlReady: (url: string) => void,
    assetId?: string
  ) => {
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageToBase64(file);
      const url = await uploadPhoto({ ...compressed, assetId });
      onUrlReady(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : '照片上傳失敗');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitScannerReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModal) return;
    const orig = resolveAssetLocation(reportModal.asset, buildingRecords, locationRecords);
    const nextResolved = resolveBuildingAndRoom(
      reportModal.building,
      reportModal.classroom,
      buildingRecords,
      locationRecords
    );
    const nextB = nextResolved.buildingKey !== '未指定大樓' ? nextResolved.buildingKey : orig.buildingKey;
    const nextC = nextResolved.roomKey !== '未指定教室' ? nextResolved.roomKey : orig.roomKey;
    await submitScan({
      assetId: reportModal.asset.財產編號,
      assetName: reportModal.asset.財產名稱,
      scannedBuilding: nextB,
      scannedClassroom: nextC,
      status: reportModal.status,
      note: reportModal.note,
      updateLocation:
        reportModal.status === '位置變更' && (nextB !== orig.buildingKey || nextC !== orig.roomKey),
      photoUrl: reportModal.photoUrl,
      scannedAt: nowTimestamp(),
    });
    setReportModal(null);
  };

  const displayedCols = headers.filter((h) => visibleColumns.includes(h));

  return (
    <div className="space-y-4">
      {/* 頂部操作列 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              財產清冊查詢與管理
              <span className="ml-2 text-sm font-bold text-slate-500">
                (顯示 {filteredAssets.length} / {assets.length} 筆)
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              列表僅供檢視與篩選；若要更新盤點狀態或修改資料，請點擊該筆資料右側的「盤點/異常」或「編輯」按鈕。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setColModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 text-xs font-black text-slate-800 hover:bg-slate-50"
            >
              <Columns3 className="h-4 w-4 text-sky-600" />
              {isAdmin ? '欄位管理與自訂' : '顯示欄位設定'}
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleResetCycle}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-3 text-xs font-black text-amber-900 hover:bg-amber-100"
                >
                  <RotateCcw className="h-4 w-4" />
                  重設盤點週期
                </button>
                <button
                  type="button"
                  onClick={openNewAssetModal}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4 text-sky-400" />
                  新增財產
                </button>
              </>
            )}
          </div>
        </div>

        {/* 搜尋與大樓 / 地點兩層連動篩選列 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋編號、名稱、LE103、大樓..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm"
            />
          </div>

          <select
            value={buildingFilter}
            onChange={(e) => handleBuildingFilterChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
          >
            <option value="ALL">所有存放大樓</option>
            {buildingOptions.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>

          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
          >
            <option value="ALL">
              {buildingFilter === 'ALL' ? '所有存放地點 / 教室' : '該大樓全部地點'}
            </option>
            {availableRoomsForFilter.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>

          <select
            value={custodianFilter}
            onChange={(e) => setCustodianFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
          >
            <option value="ALL">所有保管人</option>
            {custodians.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800"
          >
            <option value="ALL">所有身分組</option>
            <option value="UNASSIGNED">未指定身分組</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {/* 盤點狀態快速篩選藥丸 */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL', label: '全部' },
            { id: '未盤點', label: '未盤點' },
            { id: '正常', label: '正常' },
            { id: '位置變更', label: '位置變更' },
            { id: '異常', label: '異常' },
            { id: '遺失', label: '遺失' },
            { id: 'ISSUE', label: '全部異動/異常' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                statusFilter === pill.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </section>

      {/* 手機版：高對比唯讀卡片列表（透過下方按鈕開啟彈窗編輯） */}
      <section className="grid grid-cols-1 gap-3 md:hidden">
        {filteredAssets.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 border border-slate-200">
            查無符合篩選條件的財產資料
          </div>
        ) : (
          filteredAssets.map((asset) => {
            const st = getStatusStyles(asset.盤點狀態);
            const { thumbnailUrl } = resolveImageUrls(asset.照片網址);
            const resolved =
              resolvedByAssetId.get(asset.財產編號) ||
              resolveAssetLocation(asset, buildingRecords, locationRecords);

            return (
              <div
                key={asset.財產編號}
                className={`rounded-2xl bg-white p-4 shadow-sm border border-slate-200 border-l-4 ${st.cardBorder} space-y-2.5`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-black text-slate-900">
                        {asset.財產編號}
                      </span>
                      <StatusBadge status={asset.盤點狀態} />
                    </div>

                    <h3 className="font-black text-base text-slate-900 mt-1">
                      {asset.財產名稱}
                    </h3>
                  </div>

                  {thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: asset.照片網址,
                          title: `[${asset.財產編號}] ${asset.財產名稱}`,
                        })
                      }
                      className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-300 bg-slate-100"
                    >
                      <img
                        src={thumbnailUrl}
                        alt={asset.財產名稱}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-600">
                  {displayedCols
                    .filter((c) => !['財產編號', '財產名稱', '盤點狀態', '照片網址'].includes(c))
                    .map((col) => {
                      const val =
                        col === '存放大樓'
                          ? resolved.buildingLabel
                          : col === '存放教室'
                          ? resolved.roomLabel
                          : asset[col] || '-';
                      return (
                        <div key={col} className="truncate">
                          <span className="font-bold text-slate-500">{col}：</span>
                          <span className="font-semibold text-slate-800">{val}</span>
                        </div>
                      );
                    })}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      setReportModal({
                        asset,
                        status:
                          normalizeStatus(asset.盤點狀態) === '未盤點'
                            ? '正常'
                            : normalizeStatus(asset.盤點狀態),
                        building: resolved.buildingCode || resolved.buildingName,
                        classroom: resolved.roomCode || resolved.roomName,
                        note: asset.備註 || '',
                        photoUrl: asset.照片網址 || '',
                      })
                    }
                    className="rounded-xl bg-sky-50 border border-sky-300 px-3 py-2 text-xs font-black text-sky-900"
                  >
                    盤點 / 回報異常
                  </button>

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditAssetModal(asset)}
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(asset)}
                        className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                      >
                        刪除
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 桌面版：全寬完整顯示資料表 + 操作按鈕（點擊操作按鈕後於彈窗內編輯） */}
      <section className="hidden md:block rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs lg:text-[13px] border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-600">
                {displayedCols.map((col) => (
                  <th
                    key={col}
                    className={`py-2.5 px-2.5 ${
                      col === '財產編號' || col === '照片網址' || col === '盤點狀態'
                        ? 'whitespace-nowrap'
                        : ''
                    }`}
                  >
                    {col}
                  </th>
                ))}
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredAssets.length === 0 ? (
                <tr>
                  <td
                    colSpan={displayedCols.length + 1}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    查無符合篩選條件的財產資料
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset) => {
                  const { thumbnailUrl } = resolveImageUrls(asset.照片網址);
                  const resolved =
                    resolvedByAssetId.get(asset.財產編號) ||
                    resolveAssetLocation(asset, buildingRecords, locationRecords);

                  return (
                    <tr key={asset.財產編號} className="hover:bg-slate-50/80">
                      {displayedCols.map((col) => {
                        if (col === '財產編號') {
                          return (
                            <td
                              key={col}
                              className="py-2 px-2.5 font-mono font-black text-slate-900 whitespace-nowrap"
                            >
                              {asset[col]}
                            </td>
                          );
                        }

                        if (col === '照片網址') {
                          return (
                            <td key={col} className="py-2 px-2.5 whitespace-nowrap">
                              {thumbnailUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      url: asset.照片網址,
                                      title: `[${asset.財產編號}] ${asset.財產名稱}`,
                                    })
                                  }
                                  className="group relative h-10 w-10 overflow-hidden rounded-lg border border-slate-300 bg-slate-100"
                                >
                                  <img
                                    src={thumbnailUrl}
                                    alt={asset.財產名稱}
                                    className="h-full w-full object-cover group-hover:scale-110 transition"
                                  />
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                                  <ImageIcon className="h-4 w-4" />無
                                </span>
                              )}
                            </td>
                          );
                        }

                        if (col === '存放大樓') {
                          return (
                            <td
                              key={col}
                              className="py-2 px-2.5 font-bold text-slate-800 break-words"
                            >
                              {resolved.buildingLabel}
                            </td>
                          );
                        }

                        if (col === '存放教室') {
                          return (
                            <td
                              key={col}
                              className="py-2 px-2.5 font-semibold text-slate-800 break-words"
                            >
                              {resolved.roomLabel}
                            </td>
                          );
                        }

                        if (col === '盤點狀態') {
                          return (
                            <td key={col} className="py-2 px-2.5 whitespace-nowrap">
                              <StatusBadge status={asset[col]} />
                            </td>
                          );
                        }

                        return (
                          <td
                            key={col}
                            className={`py-2 px-2.5 text-slate-800 break-words ${
                              col === '財產名稱' ? 'font-bold min-w-[140px]' : ''
                            }`}
                          >
                            {asset[col] || '-'}
                          </td>
                        );
                      })}
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setReportModal({
                                asset,
                                status:
                                  normalizeStatus(asset.盤點狀態) === '未盤點'
                                    ? '正常'
                                    : normalizeStatus(asset.盤點狀態),
                                building: resolved.buildingCode || resolved.buildingName,
                                classroom: resolved.roomCode || resolved.roomName,
                                note: asset.備註 || '',
                                photoUrl: asset.照片網址 || '',
                              })
                            }
                            className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100"
                          >
                            盤點/異常
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditAssetModal(asset)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                                title="編輯財產資料（含照片上傳與自訂欄位）"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                編輯
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(asset)}
                                className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                                title="刪除財產"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================== 燈箱預覽 ==================== */}
      {lightbox && (
        <PhotoLightbox
          url={lightbox.url}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* ==================== Admin 新增/編輯財產彈窗 (含動態欄位與大樓/地點選單提示) ==================== */}
      {editModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-black text-slate-900">
                {editModal.isNew ? '新增財產資料' : `編輯財產 [${editModal.originalId}]`}
              </h3>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssetSubmit} className="overflow-y-auto p-5 space-y-3.5">
              <datalist id="edit-building-options">
                {buildingOptions.map((b) => (
                  <option key={b.key} value={b.code || b.name}>
                    {b.label}
                  </option>
                ))}
              </datalist>
              <datalist id="edit-classroom-options">
                {getRoomOptionsForBuilding(
                  resolveBuildingAndRoom(
                    editModal.draft.存放大樓 || '',
                    '',
                    buildingRecords,
                    locationRecords
                  ).buildingKey || 'ALL'
                ).map((r) => (
                  <option key={r.key} value={r.code || r.name}>
                    {r.label}
                  </option>
                ))}
              </datalist>
              <datalist id="edit-group-options">
                <option value="共用">共用（所有身分組皆可見）</option>
                <option value="全部">全部（所有身分組皆可見）</option>
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>

              {headers.map((col) => {
                const value = editModal.draft[col] || '';
                if (col === '盤點狀態') {
                  return (
                    <div key={col}>
                      <label className="mb-1 block text-xs font-bold text-slate-700">{col}</label>
                      <select
                        value={value || '未盤點'}
                        onChange={(e) =>
                          setEditModal((m) =>
                            m ? { ...m, draft: { ...m.draft, [col]: e.target.value } } : null
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
                      >
                        <option value="未盤點">未盤點</option>
                        <option value="正常">正常</option>
                        <option value="位置變更">位置變更</option>
                        <option value="異常">異常</option>
                        <option value="遺失">遺失</option>
                      </select>
                    </div>
                  );
                }

                if (col === '照片網址') {
                  const { thumbnailUrl } = resolveImageUrls(value);
                  return (
                    <div key={col} className="space-y-2">
                      <label className="block text-xs font-bold text-slate-700">
                        {col}（支援直接拍照上傳至 Google Drive 或貼上網址）
                      </label>
                      <div className="flex gap-2 items-center">
                        <input
                          type="text"
                          value={value}
                          onChange={(e) =>
                            setEditModal((m) =>
                              m ? { ...m, draft: { ...m.draft, [col]: e.target.value } } : null
                            )
                          }
                          placeholder="https://drive.google.com/..."
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                        />
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-black text-white hover:bg-slate-800 shrink-0">
                          <Camera className="h-4 w-4 text-sky-400" />
                          {uploadingPhoto ? '上傳中...' : '拍照上傳'}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              handleUploadAssetPhoto(
                                file,
                                (url) =>
                                  setEditModal((m) =>
                                    m ? { ...m, draft: { ...m.draft, 照片網址: url } } : null
                                  ),
                                editModal.draft.財產編號
                              );
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      {thumbnailUrl && (
                        <img
                          src={thumbnailUrl}
                          alt="預覽"
                          className="h-24 w-24 rounded-xl border border-slate-300 object-cover"
                        />
                      )}
                    </div>
                  );
                }

                const isRequired = col === '財產編號' || col === '財產名稱';
                const listId =
                  col === '存放大樓'
                    ? 'edit-building-options'
                    : col === '存放教室'
                    ? 'edit-classroom-options'
                    : col === '身分組'
                    ? 'edit-group-options'
                    : undefined;

                return (
                  <div key={col}>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {col}
                      {isRequired && <span className="ml-1 text-red-600">*</span>}
                    </label>
                    <input
                      type="text"
                      list={listId}
                      required={isRequired}
                      value={value}
                      placeholder={
                        col === '身分組'
                          ? '例如：資訊組（多組用逗號分隔；填「共用」則全部可見）'
                          : undefined
                      }
                      onChange={(e) =>
                        setEditModal((m) =>
                          m ? { ...m, draft: { ...m.draft, [col]: e.target.value } } : null
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                    />
                  </div>
                );
              })}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingAsset || uploadingPhoto}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingAsset ? '儲存至雲端...' : '儲存財產資料'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="rounded-xl bg-slate-200 px-5 text-sm font-bold text-slate-700"
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== 盤點員/管理員 盤點狀態回報彈窗 ==================== */}
      {reportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-slate-900">更新盤點狀態 / 異常回報</h3>
                <p className="text-sm font-bold text-slate-600">
                  [{reportModal.asset.財產編號}] {reportModal.asset.財產名稱}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitScannerReport} className="space-y-3.5">
              <div className="grid grid-cols-4 gap-2">
                {(['正常', '位置變更', '異常', '遺失'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportModal((m) => (m ? { ...m, status: st } : null))}
                    className={`min-h-[44px] rounded-xl border-2 text-xs sm:text-sm font-black ${
                      reportModal.status === st
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">盤點時大樓</label>
                  <input
                    type="text"
                    list="report-building-options"
                    value={reportModal.building}
                    onChange={(e) =>
                      setReportModal((m) => (m ? { ...m, building: e.target.value } : null))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                  />
                  <datalist id="report-building-options">
                    {buildingOptions.map((b) => (
                      <option key={b.key} value={b.code || b.name}>
                        {b.label}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">盤點時教室/代碼</label>
                  <input
                    type="text"
                    list="report-classroom-options"
                    value={reportModal.classroom}
                    onChange={(e) =>
                      setReportModal((m) => (m ? { ...m, classroom: e.target.value } : null))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                  />
                  <datalist id="report-classroom-options">
                    {getRoomOptionsForBuilding(
                      resolveBuildingAndRoom(
                        reportModal.building || '',
                        '',
                        buildingRecords,
                        locationRecords
                      ).buildingKey || 'ALL'
                    ).map((r) => (
                      <option key={r.key} value={r.code || r.name}>
                        {r.label}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">異常說明 / 備註</label>
                <textarea
                  rows={2}
                  value={reportModal.note}
                  onChange={(e) =>
                    setReportModal((m) => (m ? { ...m, note: e.target.value } : null))
                  }
                  placeholder="輸入設備損壞情況或移動原因..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
                />
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100">
                  <Upload className="h-4 w-4" />
                  {uploadingPhoto ? '上傳中...' : '拍照 / 上傳存證照片'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      handleUploadAssetPhoto(
                        file,
                        (url) => setReportModal((m) => (m ? { ...m, photoUrl: url } : null)),
                        reportModal.asset.財產編號
                      );
                      e.target.value = '';
                    }}
                  />
                </label>
                {reportModal.photoUrl && (
                  <span className="text-xs font-bold text-emerald-700">已附加照片</span>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={uploadingPhoto}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white"
                >
                  送出盤點紀錄
                </button>
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="rounded-xl bg-slate-200 px-5 text-sm font-bold text-slate-700"
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== 欄位顯示控制 & Admin 動態欄位管理彈窗 ==================== */}
      {colModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-black text-slate-900">
                {isAdmin ? '欄位管理與自訂擴充' : '清冊顯示欄位設定'}
              </h3>
              <button
                type="button"
                onClick={() => setColModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-black text-slate-800">勾選於清冊列表顯示的欄位</p>
                  <button
                    type="button"
                    onClick={resetVisibleColumns}
                    className="text-xs font-bold text-sky-700 hover:underline"
                  >
                    全部顯示
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {headers.map((col) => {
                    const checked = visibleColumns.includes(col);
                    const locked = col === '財產編號' || col === '財產名稱';
                    return (
                      <button
                        key={col}
                        type="button"
                        disabled={locked}
                        onClick={() => toggleColumnVisibility(col)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          checked
                            ? 'border-sky-400 bg-sky-50 text-sky-950'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        } ${locked ? 'opacity-70 cursor-not-allowed' : ''}`}
                      >
                        <span className="truncate">{col}</span>
                        {checked && <Check className="h-4 w-4 text-sky-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isAdmin && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div>
                    <p className="text-sm font-black text-slate-900">
                      管理 Google Sheets 自訂欄位
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      系統核心 {CORE_ASSET_HEADERS.length} 個欄位受保護不可刪除；您可自由新增、更名或移除自訂欄位（亦可在試算表右側直接新增欄標題）。
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="新欄位名稱（如：廠牌型號、購買金額）"
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={colBusy || !newColName.trim()}
                      onClick={async () => {
                        setColBusy(true);
                        try {
                          await manageColumn('add', newColName.trim());
                          setNewColName('');
                        } catch (err) {
                          alert(err instanceof Error ? err.message : '新增欄位失敗');
                        } finally {
                          setColBusy(false);
                        }
                      }}
                      className="rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      新增欄位
                    </button>
                  </div>

                  {customHeaders.length === 0 ? (
                    <p className="text-xs text-slate-400">目前尚無自訂擴充欄位</p>
                  ) : (
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                      {customHeaders.map((col) => (
                        <div key={col} className="flex items-center justify-between gap-2 p-2.5">
                          {renamingCol?.oldName === col ? (
                            <div className="flex flex-1 gap-2">
                              <input
                                type="text"
                                value={renamingCol.newName}
                                onChange={(e) =>
                                  setRenamingCol({ oldName: col, newName: e.target.value })
                                }
                                className="flex-1 rounded-lg border border-sky-400 px-2.5 py-1 text-sm"
                              />
                              <button
                                type="button"
                                disabled={colBusy}
                                onClick={async () => {
                                  setColBusy(true);
                                  try {
                                    await manageColumn('rename', col, renamingCol.newName);
                                    setRenamingCol(null);
                                  } catch (err) {
                                    alert(err instanceof Error ? err.message : '更名失敗');
                                  } finally {
                                    setColBusy(false);
                                  }
                                }}
                                className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-bold text-white"
                              >
                                儲存
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingCol(null)}
                                className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="text-sm font-bold text-slate-800">
                                {col}
                                {(CORE_ASSET_HEADERS as readonly string[]).includes(col) && (
                                  <span className="ml-1 text-[10px] text-slate-400">(核心)</span>
                                )}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={colBusy}
                                  onClick={() => setRenamingCol({ oldName: col, newName: col })}
                                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-200"
                                >
                                  更名
                                </button>
                                <button
                                  type="button"
                                  disabled={colBusy}
                                  onClick={async () => {
                                    if (!window.confirm(`確定刪除欄位「${col}」及其所有資料？`)) {
                                      return;
                                    }
                                    setColBusy(true);
                                    try {
                                      await manageColumn('delete', col);
                                    } catch (err) {
                                      alert(err instanceof Error ? err.message : '刪除失敗');
                                    } finally {
                                      setColBusy(false);
                                    }
                                  }}
                                  className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                                >
                                  刪除
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
