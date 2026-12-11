import React from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  CloudOff,
  DoorOpen,
  Edit3,
  RefreshCw,
  ScanBarcode,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { OfflineOp } from '../types';

function getOpIcon(kind: OfflineOp['kind']) {
  switch (kind) {
    case 'scan':
      return <ScanBarcode className="h-4 w-4 text-sky-600" />;
    case 'saveAsset':
      return <Edit3 className="h-4 w-4 text-emerald-600" />;
    case 'deleteAsset':
      return <Trash2 className="h-4 w-4 text-red-600" />;
    case 'manageBuilding':
      return <Building2 className="h-4 w-4 text-indigo-600" />;
    case 'manageLocation':
      return <DoorOpen className="h-4 w-4 text-amber-600" />;
    case 'uploadPhoto':
      return <Camera className="h-4 w-4 text-purple-600" />;
  }
}

export const OfflineQueueModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    isOnline,
    syncStatus,
    syncError,
    offlineQueue,
    retrySync,
    removeOfflineOp,
  } = useApp();

  const isSyncing = syncStatus === 'syncing';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            {isOnline ? (
              <Wifi className="h-5 w-5 text-emerald-600" />
            ) : (
              <WifiOff className="h-5 w-5 text-amber-600" />
            )}
            <h3 className="text-lg font-black text-slate-900">
              離線暫存與同步佇列 ({offlineQueue.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {/* 網路與狀態提示 */}
          <div
            className={`rounded-xl border p-3 text-xs font-bold ${
              !isOnline
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : syncError
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
          >
            {!isOnline ? (
              <p>
                目前處於離線狀態：所有掃描盤點、表格編輯、場地修改與拍照均已安全儲存於本機，恢復網路連線後系統會自動依序補同步至 Google Sheets。
              </p>
            ) : syncError ? (
              <p>同步遇到問題：{syncError}</p>
            ) : offlineQueue.length === 0 ? (
              <p className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                所有本機操作均已同步至雲端，目前沒有待上傳項目。
              </p>
            ) : (
              <p>已恢復網路連線，可自動或手動立即同步以下項目。</p>
            )}
          </div>

          {/* 待同步項目清單 */}
          {offlineQueue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
              目前暫存佇列為空
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {offlineQueue.map((op, index) => (
                <div
                  key={op.id}
                  className="flex items-center justify-between gap-2.5 p-3 text-sm"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                      {getOpIcon(op.kind)}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">
                        #{index + 1} · {op.summary}
                      </p>
                      <p className="text-[11px] text-slate-500">{op.createdAt}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`確定要移除這筆暫存操作「${op.summary}」嗎？（移除後不會上傳雲端）`)) {
                        removeOfflineOp(op.id);
                      }
                    }}
                    className="shrink-0 rounded-lg bg-slate-100 p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    title="移除此筆暫存"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5 bg-slate-50">
          <button
            type="button"
            disabled={!isOnline || isSyncing || offlineQueue.length === 0}
            onClick={() => retrySync()}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isOnline ? (
              <>
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? '正在補同步...' : '立即同步全部'}
              </>
            ) : (
              <>
                <CloudOff className="h-4 w-4" />
                等待網路恢復連線
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-slate-200 px-4 text-sm font-bold text-slate-700"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};
