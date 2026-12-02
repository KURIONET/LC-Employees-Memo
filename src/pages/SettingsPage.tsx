import { useState } from 'react';
import { Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { DEFAULT_CUSTOM_FIELD_PRESETS } from '../data/lcMaster';
import { db } from '../db/database';
import type { AppSettings } from '../types/models';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onSeedSample: () => Promise<void>;
  onNotify: (message: string) => void;
}

export function SettingsPage({
  settings,
  onUpdateSettings,
  onSeedSample,
  onNotify,
}: SettingsPageProps) {
  const [newPreset, setNewPreset] = useState('');

  async function addPreset() {
    const label = newPreset.trim();
    if (!label) return;
    if (settings.customPresetLabels.includes(label)) {
      setNewPreset('');
      return;
    }
    await onUpdateSettings({
      ...settings,
      customPresetLabels: [...settings.customPresetLabels, label],
    });
    setNewPreset('');
    onNotify(`プリセット項目「${label}」を追加しました`);
  }

  async function removePreset(label: string) {
    await onUpdateSettings({
      ...settings,
      customPresetLabels: settings.customPresetLabels.filter((l) => l !== label),
    });
  }

  async function resetPresets() {
    await onUpdateSettings({
      ...settings,
      customPresetLabels: DEFAULT_CUSTOM_FIELD_PRESETS.map((p) => p.label),
    });
    onNotify('カスタム項目プリセットを初期値に戻しました');
  }

  async function handleClearAllData() {
    if (
      !window.confirm(
        '登録されているすべての支部データ・職員データを完全に削除します。\n必要であれば事前にJSON書き出しでバックアップしてください。\n本当に削除しますか？'
      )
    ) {
      return;
    }
    await db.transaction('rw', db.branches, db.employees, async () => {
      await db.branches.clear();
      await db.employees.clear();
    });
    onNotify('すべての支部・職員データを初期化しました');
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif-jp text-2xl font-bold text-zinc-100">設定</h2>
        <p className="text-sm text-zinc-400 mt-1">
          ハイブリッド型カスタム項目のプリセット候補や表示設定、端末データの管理を行えます。
        </p>
      </div>

      {/* カスタム項目プリセット管理 */}
      <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-zinc-100 text-sm">カスタム項目のプリセット候補</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              職員の編集画面に表示されるワンクリック追加ボタンの候補を自由に編集できます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void resetPresets()}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-300"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 初期候補に戻す
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {settings.customPresetLabels.map((label) => (
            <span
              key={label}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200"
            >
              {label}
              <button
                type="button"
                onClick={() => void removePreset(label)}
                className="text-zinc-500 hover:text-red-300"
                aria-label={`${label}を削除`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2 max-w-md">
          <input
            type="text"
            value={newPreset}
            onChange={(e) => setNewPreset(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void addPreset();
              }
            }}
            placeholder="新しいプリセット項目名（例：よく行く場所）"
            className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={() => void addPreset()}
            disabled={!newPreset.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> 追加
          </button>
        </div>
      </section>

      {/* 表示設定 */}
      <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-3">
        <h3 className="font-bold text-zinc-100 text-sm">職員一覧のデフォルト表示</h3>
        <div className="flex gap-2">
          {(
            [
              { value: 'grid', label: 'IDカード表示（グリッド）' },
              { value: 'list', label: 'コンパクト一覧（テーブル）' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => void onUpdateSettings({ ...settings, defaultViewMode: opt.value })}
              className={`px-4 py-2 rounded-lg text-xs border transition-colors ${
                settings.defaultViewMode === opt.value
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-bold'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* データ管理 */}
      <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-4">
        <h3 className="font-bold text-zinc-100 text-sm">データ管理</h3>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void onSeedSample()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-medium border border-zinc-700"
          >
            <Sparkles className="w-4 h-4" /> サンプル支部・職員を追加投入
          </button>

          <button
            type="button"
            onClick={() => void handleClearAllData()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-medium border border-red-500/40"
          >
            <Trash2 className="w-4 h-4" /> すべての登録データを初期化
          </button>
        </div>
      </section>

      {/* アプリ情報・バージョン */}
      <section className="rounded-2xl bg-[#16161d] border border-zinc-800 px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <span>LC 職員名簿 — Lobotomy Corporation 非公式二次創作支援ツール</span>
        <span className="font-mono-code text-amber-300/90 font-bold">v{__APP_VERSION__}</span>
      </section>
    </div>
  );
}
