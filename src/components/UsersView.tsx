import React, { useState } from 'react';
import { Edit3, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { UserAccount, UserRole } from '../types';

export const UsersView: React.FC = () => {
  const { users, groups, manageUser } = useApp();

  const [modal, setModal] = useState<{
    isNew: boolean;
    帳號: string;
    密碼: string;
    姓名: string;
    角色: UserRole;
    身分組: string;
    啟用狀態: '啟用' | '停用';
  } | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  const openNewUser = () => {
    setModal({
      isNew: true,
      帳號: '',
      密碼: '',
      姓名: '',
      角色: 'Scanner',
      身分組: '',
      啟用狀態: '啟用',
    });
  };

  const openEditUser = (u: UserAccount) => {
    setModal({
      isNew: false,
      帳號: u.帳號,
      密碼: '',
      姓名: u.姓名,
      角色: u.角色,
      身分組: u.身分組 || '',
      啟用狀態: u.啟用狀態,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    if (modal.isNew && !modal.密碼.trim()) {
      alert('新增帳號請設定密碼 / PIN 碼');
      return;
    }
    setSaving(true);
    try {
      await manageUser('upsert', {
        帳號: modal.帳號.trim(),
        密碼: modal.密碼.trim(),
        姓名: modal.姓名.trim() || modal.帳號.trim(),
        角色: modal.角色,
        身分組: modal.身分組.trim(),
        啟用狀態: modal.啟用狀態,
      });
      setModal(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : '儲存使用者失敗');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: UserAccount) => {
    if (!window.confirm(`確定要刪除帳號「${u.帳號} (${u.姓名})」嗎？`)) return;
    try {
      await manageUser('delete', u);
    } catch (err) {
      alert(err instanceof Error ? err.message : '刪除失敗');
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
              <Users className="h-5 w-5 text-sky-600" />
              使用者帳號與角色權限管理
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              管理員 (Admin) 擁有完整清冊、欄位與報表權限；盤點人員 (Scanner) 僅可查看與盤點對應「身分組」的器材（設為「全部」可看所有器材）。
            </p>
          </div>

          <button
            type="button"
            onClick={openNewUser}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-black text-white hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4 text-sky-400" />
            新增使用者
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-600">
                <th className="py-3 px-3">帳號</th>
                <th className="py-3 px-3">操作人姓名</th>
                <th className="py-3 px-3">角色權限</th>
                <th className="py-3 px-3">身分組</th>
                <th className="py-3 px-3">狀態</th>
                <th className="py-3 px-3">建立時間</th>
                <th className="py-3 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.map((u) => (
                <tr key={u.帳號} className="hover:bg-slate-50">
                  <td className="py-3 px-3 font-mono font-black text-slate-900">{u.帳號}</td>
                  <td className="py-3 px-3 font-bold text-slate-800">{u.姓名}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-black border ${
                        u.角色 === 'Admin'
                          ? 'border-sky-300 bg-sky-50 text-sky-900'
                          : 'border-slate-300 bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Shield className="h-3 w-3" />
                      {u.角色 === 'Admin' ? '管理員 (Admin)' : '盤點人員 (Scanner)'}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-black border ${
                        u.身分組 === '全部'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : u.身分組
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {u.身分組 || '未指定'}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                        u.啟用狀態 === '啟用'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {u.啟用狀態}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-500">{u.建立時間 || '-'}</td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                        title="編輯帳號 / 重設 PIN"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(u)}
                        className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                        title="刪除帳號"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">
                {modal.isNew ? '新增使用者帳號' : `編輯帳號 [${modal.帳號}]`}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">登入帳號</label>
                <input
                  type="text"
                  required
                  disabled={!modal.isNew}
                  value={modal.帳號}
                  onChange={(e) => setModal({ ...modal, 帳號: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  操作人姓名（會自動寫入盤點人紀錄）
                </label>
                <input
                  type="text"
                  required
                  value={modal.姓名}
                  onChange={(e) => setModal({ ...modal, 姓名: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {modal.isNew ? '密碼 / PIN 碼' : '重設密碼 / PIN 碼（不修改請留空）'}
                </label>
                <input
                  type="text"
                  required={modal.isNew}
                  value={modal.密碼}
                  onChange={(e) => setModal({ ...modal, 密碼: e.target.value })}
                  placeholder={modal.isNew ? '輸入 4 位以上 PIN 或密碼' : '留空代表維持原密碼'}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">角色權限</label>
                  <select
                    value={modal.角色}
                    onChange={(e) => setModal({ ...modal, 角色: e.target.value as UserRole })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
                  >
                    <option value="Scanner">盤點人員 (Scanner)</option>
                    <option value="Admin">管理員 (Admin)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">啟用狀態</label>
                  <select
                    value={modal.啟用狀態}
                    onChange={(e) =>
                      setModal({ ...modal, 啟用狀態: e.target.value as '啟用' | '停用' })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
                  >
                    <option value="啟用">啟用</option>
                    <option value="停用">停用</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  身分組（決定可查看與盤點的器材範圍）
                </label>
                <input
                  type="text"
                  list="user-group-options"
                  value={modal.身分組}
                  onChange={(e) => setModal({ ...modal, 身分組: e.target.value })}
                  placeholder="例如：資訊組（多組用逗號分隔；填「全部」可看所有器材）"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
                />
                <datalist id="user-group-options">
                  <option value="全部">全部（不限身分組）</option>
                  {groups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
                <p className="mt-1 text-[11px] text-slate-500">
                  留空代表僅能看到未指定身分組或「共用」器材；管理員固定可管理全部器材。
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[48px] rounded-xl bg-slate-900 text-base font-black text-white"
                >
                  {saving ? '儲存中...' : '儲存帳號設定'}
                </button>
                <button
                  type="button"
                  onClick={() => setModal(null)}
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
