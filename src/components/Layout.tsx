import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  ClipboardList,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  LogOut,
  Package,
  RefreshCw,
  ScanBarcode,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OfflineQueueModal } from './OfflineQueueModal';
import type { NavTab } from '../types';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    appMode,
    user,
    activeTab,
    setActiveTab,
    logout,
    refreshData,
    refreshing,
    lastSyncedAt,
    isOnline,
    forceOffline,
    autoSyncEnabled,
    toggleAutoSync,
    syncIntervalSec,
    syncStatus,
    pendingSyncCount,
    offlineQueue,
    syncError,
  } = useApp();
  const [showOfflineModal, setShowOfflineModal] = useState<boolean>(false);

  const isAdmin = user?.role === 'Admin';

  const navItems: Array<{
    id: NavTab;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
  }> = [
    { id: 'scanner', label: '條碼盤點', mobileLabel: '盤點', icon: <ScanBarcode className="h-5 w-5" /> },
    { id: 'dashboard', label: '盤點總覽', mobileLabel: '總覽', icon: <BarChart3 className="h-5 w-5" /> },
    { id: 'assets', label: '財產清冊', mobileLabel: '清冊', icon: <Package className="h-5 w-5" /> },
    { id: 'locations', label: '場地管理', mobileLabel: '場地', icon: <Building2 className="h-5 w-5" />, adminOnly: true },
    { id: 'reports', label: '紀錄匯出', mobileLabel: '報表', icon: <FileSpreadsheet className="h-5 w-5" /> },
    { id: 'users', label: '帳號權限', mobileLabel: '帳號', icon: <Users className="h-5 w-5" />, adminOnly: true },
    { id: 'connection', label: '連線', mobileLabel: '連線', icon: <Wifi className="h-5 w-5" />, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="min-h-screen bg-slate-100 pb-20 md:pb-6">
      {/* 頂部高對比導覽列 */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-slate-950 font-black">
              <ClipboardList className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-extrabold tracking-tight sm:text-lg">
                  財產盤點管理系統
                </h1>
                {appMode === 'test' && (
                  <span className="shrink-0 rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-black text-slate-950">
                    測試模式
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Shield className="h-3 w-3 text-sky-400" />
                  {user?.name} ({isAdmin ? '管理員' : '盤點人員'}
                  {user?.group && user.group !== '全部' ? ` · ${user.group}` : ''})
                </span>
              </div>
            </div>
          </div>

          {/* 桌面版頁籤 */}
          <nav className="hidden md:flex items-center gap-1">
            {visibleNav.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 lg:px-3.5 py-2 text-xs lg:text-sm font-bold whitespace-nowrap transition ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* 右側即時同步狀態與動作 */}
          <div className="flex items-center gap-2 shrink-0">
            {syncStatus === 'offline' ? (
              <button
                type="button"
                onClick={() => setShowOfflineModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <WifiOff className="h-3.5 w-3.5" />
                離線作業{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
              </button>
            ) : syncStatus === 'syncing' ? (
              <button
                type="button"
                onClick={() => setShowOfflineModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-900/80 border border-sky-500/60 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-800"
              >
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                補同步中 ({pendingSyncCount})
              </button>
            ) : syncStatus === 'error' ? (
              <button
                type="button"
                onClick={() => setShowOfflineModal(true)}
                title={syncError}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-500"
              >
                <CloudOff className="h-3.5 w-3.5" />
                待處理 ({pendingSyncCount})
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleAutoSync}
                title={
                  autoSyncEnabled
                    ? `每 ${syncIntervalSec} 秒自動與雲端即時同步（最近同步：${lastSyncedAt || '剛剛'}），點擊可暫停`
                    : '目前已暫停自動同步，點擊開啟即時同步'
                }
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  autoSyncEnabled
                    ? 'bg-emerald-900/60 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900'
                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {autoSyncEnabled ? (
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
                {autoSyncEnabled ? '即時同步中' : '手動同步'}
              </button>
            )}

            <button
              type="button"
              onClick={() => refreshData().catch(() => {})}
              disabled={refreshing}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-50"
              title="重新整理最新清冊"
              aria-label="重新整理最新清冊"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={logout}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-red-600 hover:text-white transition"
              title="登出"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">登出</span>
            </button>
          </div>
        </div>
      </header>

      {/* 離線作業提示橫幅（無網路時出現，告知可繼續作業且恢復連線自動同步） */}
      {!isOnline && (
        <div className="bg-amber-100 border-b-2 border-amber-400 px-3 py-2 text-xs text-amber-950">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-3">
            <span className="flex items-center gap-2 font-bold">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
              {forceOffline
                ? '手動離線作業模式：目前強制離線運作，所有異動與拍照將暫存本機，關閉後即自動補同步'
                : '離線作業模式：目前無網路連線，您仍可繼續掃描盤點、編輯清冊、管理場地與拍照，恢復連線後將自動同步'}
              {offlineQueue.length > 0 ? `（已暫存 ${offlineQueue.length} 筆）` : ''}。
            </span>
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOfflineModal(true)}
                className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                檢視暫存清單 ({offlineQueue.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* 主內容區（財產清冊頁使用全寬以完整顯示所有欄位） */}
      <main
        className={`mx-auto px-3 py-4 sm:px-6 sm:py-6 ${
          activeTab === 'assets' ? 'max-w-full' : 'max-w-7xl'
        }`}
      >
        {children}
      </main>

      {/* 手機版底部固定高對比導覽列（大觸控區，單手友善） */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-300 bg-white/95 backdrop-blur md:hidden shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
        <div className="flex items-stretch justify-around">
          {visibleNav.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] sm:text-xs font-bold transition ${
                  active
                    ? 'bg-slate-900 text-sky-400'
                    : 'text-slate-600 active:bg-slate-100'
                }`}
              >
                {item.icon}
                <span>{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showOfflineModal && (
        <OfflineQueueModal onClose={() => setShowOfflineModal(false)} />
      )}
    </div>
  );
};
