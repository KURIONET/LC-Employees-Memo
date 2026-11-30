import { useState } from 'react';
import { Building2, Edit3, Network, Plus, Share2, Trash2, Users, X } from 'lucide-react';
import { BRANCH_THEME_COLORS } from '../data/lcMaster';
import { createId, db } from '../db/database';
import type { Branch, BranchOwnership, Employee } from '../types/models';
import { encodeShareUrl } from '../utils/shareCodec';

interface BranchesPageProps {
  branches: Branch[];
  employees: Employee[];
  onFilterByBranch: (branchId: string) => void;
  onOpenBranchGraph: (branchId: string) => void;
  onNotify: (message: string) => void;
}

interface BranchFormState {
  id: string | null;
  name: string;
  manager: string;
  ownership: BranchOwnership;
  themeColor: string;
  note: string;
}

const INITIAL_FORM: BranchFormState = {
  id: null,
  name: '',
  manager: '',
  ownership: 'own',
  themeColor: BRANCH_THEME_COLORS[0],
  note: '',
};

export function BranchesPage({
  branches,
  employees,
  onFilterByBranch,
  onOpenBranchGraph,
  onNotify,
}: BranchesPageProps) {
  const [ownershipTab, setOwnershipTab] = useState<'all' | BranchOwnership>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<BranchFormState>(INITIAL_FORM);
  const [error, setError] = useState('');

  const employeeCounts = new Map<string, number>();
  for (const emp of employees) {
    employeeCounts.set(emp.branchId, (employeeCounts.get(emp.branchId) ?? 0) + 1);
  }

  const filteredBranches = branches.filter((b) =>
    ownershipTab === 'all' ? true : b.ownership === ownershipTab
  );

  function openCreateModal() {
    setForm(INITIAL_FORM);
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(branch: Branch) {
    setForm({
      id: branch.id,
      name: branch.name,
      manager: branch.manager,
      ownership: branch.ownership,
      themeColor: branch.themeColor,
      note: branch.note,
    });
    setError('');
    setIsModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('支部名を入力してください。');
      return;
    }
    const now = new Date().toISOString();
    if (form.id) {
      const existing = branches.find((b) => b.id === form.id);
      await db.branches.put({
        id: form.id,
        name: form.name.trim(),
        manager: form.manager.trim(),
        ownership: form.ownership,
        themeColor: form.themeColor,
        note: form.note.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });
    } else {
      await db.branches.add({
        id: createId(),
        name: form.name.trim(),
        manager: form.manager.trim(),
        ownership: form.ownership,
        themeColor: form.themeColor,
        note: form.note.trim(),
        createdAt: now,
        updatedAt: now,
      });
    }
    setIsModalOpen(false);
  }

  async function handleDelete(branch: Branch) {
    const count = employeeCounts.get(branch.id) ?? 0;
    const msg =
      count > 0
        ? `「${branch.name}」を削除しますか？\n※この支部に所属する職員 ${count} 名も一緒に削除されます。`
        : `「${branch.name}」を削除しますか？`;
    if (!window.confirm(msg)) return;

    await db.transaction('rw', db.branches, db.employees, async () => {
      await db.employees.where('branchId').equals(branch.id).delete();
      await db.branches.delete(branch.id);
    });
  }

  async function handleShareBranch(branch: Branch) {
    const branchEmps = employees.filter((e) => e.branchId === branch.id);
    try {
      const encoded = await encodeShareUrl([branch], branchEmps);
      await navigator.clipboard.writeText(encoded.url);
      if (encoded.isLong) {
        onNotify(
          `支部「${branch.name}」の共有URLをコピーしました（${encoded.length.toLocaleString()}文字と長いため、大人数の場合はJSON書き出し推奨）`
        );
      } else {
        onNotify(
          `支部「${branch.name}」（職員${branchEmps.length}名）の共有URLをコピーしました`
        );
      }
    } catch {
      onNotify('共有URLのコピーに失敗しました。読み込み/書き出し画面からJSON書き出しをご利用ください。');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-jp text-2xl font-bold text-zinc-100">支部を管理</h2>
          <p className="text-sm text-zinc-400 mt-1">
            このページでは支部の情報の「追加・編集・削除」を行うことができます。自支部と他管理人の支部を分けて整理できます。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          支部を追加
        </button>
      </div>

      {/* 区分フィルタータブ */}
      <div className="inline-flex rounded-lg bg-[#16161c] p-1 border border-zinc-800">
        {(
          [
            { id: 'all', label: `すべて (${branches.length})` },
            { id: 'own', label: `自支部 (${branches.filter((b) => b.ownership === 'own').length})` },
            { id: 'other', label: `他管理人の支部 (${branches.filter((b) => b.ownership === 'other').length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setOwnershipTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              ownershipTab === tab.id
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredBranches.length === 0 ? (
        <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-10 text-center">
          <Building2 className="w-10 h-10 text-zinc-600 mx-auto" />
          <p className="mt-3 text-sm text-zinc-400">表示できる支部がありません。</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> 最初の支部を追加
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBranches.map((branch) => {
            const count = employeeCounts.get(branch.id) ?? 0;
            return (
              <div
                key={branch.id}
                className="rounded-xl bg-[#16161c] border border-zinc-800 overflow-hidden flex flex-col"
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: branch.themeColor }} />
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-bold text-zinc-100 truncate">{branch.name}</h3>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full border ${
                              branch.ownership === 'own'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                            }`}
                          >
                            {branch.ownership === 'own' ? '自支部' : '他管理人'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          管理人：<span className="text-zinc-200">{branch.manager || '未設定'}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleShareBranch(branch)}
                          className="p-2 rounded-lg text-zinc-400 hover:text-sky-300 hover:bg-sky-500/10 transition-colors"
                          title="この支部と所属職員を圧縮URLで共有"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(branch)}
                          className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                          title="編集"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(branch)}
                          className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          title="削除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {branch.note && (
                      <p className="mt-3 text-xs text-zinc-400 whitespace-pre-wrap line-clamp-3 leading-relaxed bg-zinc-900/60 rounded-lg p-3 border border-zinc-800/80">
                        {branch.note}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-zinc-800/80">
                    <span className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-zinc-500" />
                      所属職員 <strong className="font-mono-code text-zinc-200">{count}</strong> 名
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenBranchGraph(branch.id)}
                        className="text-xs text-sky-400 hover:text-sky-300 font-medium inline-flex items-center gap-1"
                      >
                        <Network className="w-3.5 h-3.5" /> 相関図
                      </button>
                      <button
                        type="button"
                        onClick={() => onFilterByBranch(branch.id)}
                        className="text-xs text-amber-400 hover:text-amber-300 font-medium"
                      >
                        職員を見る →
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 追加・編集モーダル */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#181820] border border-zinc-700 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="font-serif-jp text-lg font-bold text-zinc-100">
                {form.id ? '支部情報を編集' : '支部を追加'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  支部名 <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例）〇〇支部"
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">管理人</label>
                  <input
                    type="text"
                    value={form.manager}
                    onChange={(e) => setForm({ ...form, manager: e.target.value })}
                    placeholder="例）X"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">区分</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { value: 'own', label: '自支部' },
                        { value: 'other', label: '他管理人' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm({ ...form, ownership: opt.value })}
                        className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                          form.ownership === opt.value
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">イメージカラー</label>
                <div className="flex flex-wrap gap-2">
                  {BRANCH_THEME_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setForm({ ...form, themeColor: color })}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        form.themeColor === color ? 'border-white scale-110' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                      aria-label={color}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">備考</label>
                <textarea
                  rows={4}
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder="例）支部独自設定、設備、規律など"
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm"
                >
                  保存する
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
