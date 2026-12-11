import React, { useEffect, useRef, useState } from 'react';

interface InlineTextCellProps {
  value: string;
  placeholder?: string;
  listId?: string;
  className?: string;
  onCommit: (nextValue: string) => void;
}

/**
 * 表格直接編輯文字儲存格：
 * - 聚焦輸入期間鎖定本地 draft，避免背景 10 秒自動同步干擾打字
 * - 離開焦點 (onBlur) 或按下 Enter 立即寫入雲端；按 Escape 還原
 */
export const InlineTextCell: React.FC<InlineTextCellProps> = ({
  value,
  placeholder = '',
  listId,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(value);
  const focusedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value);
    }
  }, [value]);

  const commitIfChanged = () => {
    const trimmed = draft.trim();
    if (trimmed !== value.trim()) {
      onCommit(trimmed);
    } else {
      setDraft(value);
    }
  };

  return (
    <input
      type="text"
      list={listId}
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        focusedRef.current = false;
        commitIfChanged();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          focusedRef.current = false;
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          focusedRef.current = false;
          setDraft(value);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={`w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-slate-900 transition hover:border-slate-300 hover:bg-white focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25 ${className}`}
    />
  );
};

interface InlineSelectCellProps {
  value: string;
  options: Array<{ value: string; label: string }>;
  className?: string;
  onCommit: (nextValue: string) => void;
}

export const InlineSelectCell: React.FC<InlineSelectCellProps> = ({
  value,
  options,
  className = '',
  onCommit,
}) => {
  const hasCurrent = options.some((o) => o.value === value);

  return (
    <select
      value={value}
      onChange={(e) => onCommit(e.target.value)}
      className={`w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-sm font-bold text-slate-900 transition hover:border-slate-300 hover:bg-white focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25 ${className}`}
    >
      {!hasCurrent && value && <option value={value}>{value}</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
};
