import React from 'react';

export function normalizeStatus(status?: string): string {
  const s = (status || '').trim();
  return s || '未盤點';
}

export function getStatusStyles(status?: string) {
  const s = normalizeStatus(status);
  switch (s) {
    case '正常':
      return {
        badge: 'bg-emerald-100 text-emerald-900 border-emerald-400',
        dot: 'bg-emerald-600',
        bar: 'bg-emerald-500',
        cardBorder: 'border-l-emerald-500',
      };
    case '位置變更':
      return {
        badge: 'bg-amber-100 text-amber-900 border-amber-400',
        dot: 'bg-amber-500',
        bar: 'bg-amber-500',
        cardBorder: 'border-l-amber-500',
      };
    case '異常':
    case '遺失':
      return {
        badge: 'bg-red-100 text-red-900 border-red-400',
        dot: 'bg-red-600',
        bar: 'bg-red-500',
        cardBorder: 'border-l-red-600',
      };
    case '系統作業':
      return {
        badge: 'bg-sky-100 text-sky-900 border-sky-400',
        dot: 'bg-sky-600',
        bar: 'bg-sky-500',
        cardBorder: 'border-l-sky-500',
      };
    default:
      return {
        badge: 'bg-slate-200 text-slate-800 border-slate-400',
        dot: 'bg-slate-500',
        bar: 'bg-slate-400',
        cardBorder: 'border-l-slate-400',
      };
  }
}

export const StatusBadge: React.FC<{ status?: string; size?: 'sm' | 'md' }> = ({
  status,
  size = 'sm',
}) => {
  const label = normalizeStatus(status);
  const st = getStatusStyles(label);
  const sizeClass =
    size === 'md'
      ? 'px-3 py-1 text-sm font-bold'
      : 'px-2.5 py-0.5 text-xs font-bold';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border whitespace-nowrap ${st.badge} ${sizeClass}`}
    >
      <span className={`h-2 w-2 rounded-full ${st.dot}`} />
      {label}
    </span>
  );
};
