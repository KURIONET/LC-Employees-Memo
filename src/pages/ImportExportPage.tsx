import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileJson,
  Image as ImageIcon,
  Link2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  exportDatabaseBundle,
  importDatabaseBundle,
  migrateImportBundle,
} from '../db/database';
import type { Branch, Employee, ExportBundle } from '../types/models';
import {
  buildLobotomySaveBundle,
  inspectLobotomySaveFile,
  type ParsedLcRawFile,
} from '../utils/lcSaveImporter';
import { extractBundleFromPng } from '../utils/pngMetadata';
import { applyImportOwnership, decodeShareInput } from '../utils/shareCodec';

interface ImportExportPageProps {
  branches: Branch[];
  employees: Employee[];
  onNotify: (message: string) => void;
  onOpenReceiveModal: (
    bundle: ExportBundle,
    sourceLabel: string,
    options?: { defaultAsOtherBranch?: boolean; warnings?: string[] }
  ) => void;
}

const LC_SAVE_PATH = '%USERPROFILE%\\AppData\\LocalLow\\Project_Moon\\Lobotomy';

export function ImportExportPage({
  branches,
  employees,
  onNotify,
  onOpenReceiveModal,
}: ImportExportPageProps) {
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importAsOther, setImportAsOther] = useState(false);
  const [pendingBundle, setPendingBundle] = useState<{
    bundle: ExportBundle;
    source: string;
  } | null>(null);
  const [shareUrlInput, setShareUrlInput] = useState('');
  const [lcBranchName, setLcBranchName] = useState('');
  const [error, setError] = useState('');
  const [urlError, setUrlError] = useState('');
  const [lcError, setLcError] = useState('');
  const [lcLoading, setLcLoading] = useState(false);
  const [lcSaveData, setLcSaveData] = useState<ParsedLcRawFile | null>(null);
  const [lcSaveGlobal, setLcSaveGlobal] = useState<ParsedLcRawFile | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const lcSaveRef = useRef<HTMLInputElement>(null);
  const lcDataOnlyRef = useRef<HTMLInputElement>(null);
  const lcGlobalOnlyRef = useRef<HTMLInputElement>(null);

  function toggleBranch(id: string) {
    setSelectedBranchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleExport() {
    const bundle = await exportDatabaseBundle(
      selectedBranchIds.length > 0 ? selectedBranchIds : undefined
    );
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `lc-employees-memo-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`JSONを書き出しました（支部 ${bundle.branches.length}件 / 職員 ${bundle.employees.length}名）`);
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const isPngFile =
        file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
      if (isPngFile) {
        const extracted = await extractBundleFromPng(file);
        setPendingBundle({ bundle: extracted, source: `PNG名簿カード (${file.name})` });
        setImportAsOther(true);
        setImportMode('merge');
      } else {
        const text = await file.text();
        const raw = JSON.parse(text);
        const migrated = migrateImportBundle(raw);
        setPendingBundle({ bundle: migrated, source: `JSONファイル (${file.name})` });
        setImportAsOther(false);
      }
    } catch (err) {
      setPendingBundle(null);
      setError(err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました。');
    }
  }

  async function executeImport() {
    if (!pendingBundle) return;
    if (
      importMode === 'replace' &&
      !window.confirm('現在の端末データをすべて上書き置き換えします。よろしいですか？')
    ) {
      return;
    }
    const prepared = applyImportOwnership(pendingBundle.bundle, importAsOther);
    const result = await importDatabaseBundle(prepared, importMode);
    setPendingBundle(null);
    onNotify(
      `データを読み込みました（支部 ${result.branchesCount}件 / 職員 ${result.employeesCount}名）`
    );
  }

  async function handleDecodeShareUrl() {
    setUrlError('');
    if (!shareUrlInput.trim()) return;
    try {
      const bundle = await decodeShareInput(shareUrlInput);
      setShareUrlInput('');
      onOpenReceiveModal(bundle, '共有URL', { defaultAsOtherBranch: true });
    } catch (err) {
      setUrlError(
        err instanceof Error
          ? err.message
          : '共有URLの解析に失敗しました。URLが途中で切れていないかご確認ください。'
      );
    }
  }

  function openLcPreview(dataFile: ParsedLcRawFile, globalFile: ParsedLcRawFile | null) {
    try {
      const result = buildLobotomySaveBundle(dataFile, globalFile, lcBranchName);
      const fileNames = globalFile
        ? `${dataFile.file.name} + ${globalFile.file.name}`
        : dataFile.file.name;
      const formatLabel =
        result.sourceFormat === 'dat-nrbf'
          ? `LCセーブデータ (.dat / ${fileNames})`
          : `Save as XML (.xml / ${fileNames})`;
      onOpenReceiveModal(result.bundle, formatLabel, {
        defaultAsOtherBranch: false,
        warnings: result.warnings,
      });
    } catch (err) {
      setLcError(
        err instanceof Error ? err.message : 'セーブデータの解析に失敗しました。'
      );
    }
  }

  async function handleLcSaveSelect(fileList: FileList | File[] | null | undefined) {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;
    setLcError('');
    setLcLoading(true);
    try {
      const inspected = await Promise.all(files.map((f) => inspectLobotomySaveFile(f)));
      let nextData = lcSaveData;
      let nextGlobal = lcSaveGlobal;
      const unknownNames: string[] = [];

      for (const item of inspected) {
        if (item.kind === 'both') {
          nextData = item;
          if (!nextGlobal) nextGlobal = item;
        } else if (item.kind === 'saveData') {
          nextData = item;
        } else if (item.kind === 'saveGlobal') {
          nextGlobal = item;
        } else {
          unknownNames.push(item.file.name);
        }
      }

      setLcSaveData(nextData);
      setLcSaveGlobal(nextGlobal);

      if (unknownNames.length > 0 && !nextData && !nextGlobal) {
        setLcError(
          `「${unknownNames.join(', ')}」から職員情報またはE.G.O.装備一覧が見つかりませんでした。saveData*.dat と saveGlobal*.dat を選択してください。`
        );
        return;
      }

      // saveData と saveGlobal の両方が揃った（または単体でインベントリ内蔵の）場合は即座にプレビューを開く
      if (nextData && (nextGlobal || nextData.kind === 'both')) {
        openLcPreview(nextData, nextGlobal && nextGlobal !== nextData ? nextGlobal : null);
      } else if (nextData && !nextGlobal) {
        onNotify(
          `${nextData.file.name} を読み込みました。続けて saveGlobal*.dat を選択すると装備名も自動変換されます。`
        );
      } else if (!nextData && nextGlobal) {
        onNotify(
          `${nextGlobal.file.name}（装備 ${nextGlobal.equipCount}件）を読み込みました。続けて saveData*.dat を選択してください。`
        );
      }
    } catch (err) {
      setLcError(
        err instanceof Error ? err.message : 'セーブデータの解析に失敗しました。'
      );
    } finally {
      setLcLoading(false);
    }
  }

  async function copySavePath() {
    try {
      await navigator.clipboard.writeText(LC_SAVE_PATH);
      onNotify('Lobotomy Corporation セーブフォルダのパスをコピーしました');
    } catch {
      onNotify('クリップボードへのコピーに失敗しました');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif-jp text-2xl font-bold text-zinc-100">読み込み / 書き出し</h2>
        <p className="text-sm text-zinc-400 mt-1">
          JSONバックアップ、データ埋め込みPNG名簿カード、共有URL、および Lobotomy Corporation セーブデータからの自動抽出に対応しています。
        </p>
      </div>

      {/* Lobotomy Corporation セーブデータ自動抽出（Phase 3） */}
      <section className="rounded-2xl bg-gradient-to-br from-[#191722] via-[#16161d] to-[#1a1612] border border-amber-500/35 p-6 space-y-4 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-zinc-100">
                Lobotomy Corporation セーブデータから職員を自動抽出
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                MOD不要の <code className="font-mono-code text-amber-300">saveData*.dat</code> ＋{' '}
                <code className="font-mono-code text-emerald-300">saveGlobal*.dat</code>（同時選択対応）と、
                <code className="font-mono-code text-sky-300">Save as XML</code> MOD出力の{' '}
                <code className="font-mono-code text-sky-300">.xml</code> に対応（ブラウザ内完結・外部送信なし）
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 font-medium">Windows セーブファイル保存先</span>
              <button
                type="button"
                onClick={() => void copySavePath()}
                className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300"
              >
                <Copy className="w-3 h-3" /> パスをコピー
              </button>
            </div>
            <code className="block font-mono-code text-[11px] text-zinc-300 break-all">
              {LC_SAVE_PATH}
            </code>
          </div>

          <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3 space-y-1.5">
            <label className="block text-zinc-400 font-medium">
              取り込み先の支部名（任意・未入力時は自動命名）
            </label>
            <input
              type="text"
              value={lcBranchName}
              onChange={(e) => setLcBranchName(e.target.value)}
              placeholder="例）第X-04支部（Day 45）"
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <input
          ref={lcSaveRef}
          type="file"
          multiple
          accept=".dat,.xml,application/xml,text/xml,application/octet-stream"
          onChange={(e) => {
            void handleLcSaveSelect(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={lcDataOnlyRef}
          type="file"
          accept=".dat,.xml,application/xml,text/xml,application/octet-stream"
          onChange={(e) => {
            void handleLcSaveSelect(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={lcGlobalOnlyRef}
          type="file"
          accept=".dat,.xml,application/xml,text/xml,application/octet-stream"
          onChange={(e) => {
            void handleLcSaveSelect(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleLcSaveSelect(e.dataTransfer.files);
          }}
          onClick={() => lcSaveRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-amber-500/40 hover:border-amber-400 bg-zinc-950/45 p-5 text-center transition-colors"
        >
          <p className="text-xs sm:text-sm text-amber-200 font-bold">
            {lcLoading
              ? 'セーブデータを解析しています...'
              : 'saveData*.dat と saveGlobal*.dat をまとめて選択 / ここにドロップ（複数選択OK）'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">
            職員名・所属部門・ステータス＆職員ランク・パニック性質・装備E.G.O.（武器/防具/ギフト）・見た目パーツ番号＆髪色を自動抽出します
          </p>
          <p className="mt-1 text-[11px] text-emerald-300/90">
            ※装備のE.G.O.名を正しく変換するため、同じフォルダ内の <code className="font-mono-code">saveData*.dat</code> と <code className="font-mono-code">saveGlobal*.dat</code> の2ファイルを一緒に選ぶのがおすすめです
          </p>
        </div>

        {/* 2ファイルの読み込みステータス＆個別選択スロット */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div
            className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
              lcSaveData
                ? 'bg-amber-500/10 border-amber-500/40'
                : 'bg-zinc-950/60 border-zinc-800'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                {lcSaveData ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-zinc-600 shrink-0" />
                )}
                ① 職員データ（saveData*.dat / 必須）
              </div>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5 font-mono-code">
                {lcSaveData
                  ? `${lcSaveData.file.name}（職員 ${lcSaveData.agentCount}名${
                      lcSaveData.detectedDay !== null ? ` / Day ${lcSaveData.detectedDay + 1}` : ''
                    }）`
                  : '未選択'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => lcDataOnlyRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium shrink-0"
            >
              {lcSaveData ? '変更' : '選択'}
            </button>
          </div>

          <div
            className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
              lcSaveGlobal
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-zinc-950/60 border-zinc-800'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                {lcSaveGlobal ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-zinc-600 shrink-0" />
                )}
                ② 装備一覧（saveGlobal*.dat / E.G.O.名解決用）
              </div>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5 font-mono-code">
                {lcSaveGlobal
                  ? `${lcSaveGlobal.file.name}（装備ID ${lcSaveGlobal.equipCount}件）`
                  : '未選択（選ぶと武器/防具が正式名に変換されます）'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => lcGlobalOnlyRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium shrink-0"
            >
              {lcSaveGlobal ? '変更' : '選択'}
            </button>
          </div>
        </div>

        {(lcSaveData || lcSaveGlobal) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setLcSaveData(null);
                setLcSaveGlobal(null);
                setLcError('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-zinc-200 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 選択をクリア
            </button>
            {lcSaveData && (
              <div className="flex items-center gap-2">
                {!lcSaveGlobal && lcSaveData.kind !== 'both' && (
                  <button
                    type="button"
                    onClick={() => lcGlobalOnlyRef.current?.click()}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-bold text-xs"
                  >
                    saveGlobal*.dat を追加選択
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    openLcPreview(
                      lcSaveData,
                      lcSaveGlobal && lcSaveGlobal !== lcSaveData ? lcSaveGlobal : null
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs"
                >
                  {lcSaveGlobal || lcSaveData.kind === 'both'
                    ? '抽出プレビューを開く'
                    : '装備IDのままプレビューを開く'}
                </button>
              </div>
            )}
          </div>
        )}

        {lcError && (
          <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
            {lcError}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 書き出し（Export） */}
        <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-zinc-100">JSONファイルとして書き出す</h3>
              <p className="text-xs text-zinc-400">
                現在のデータ（支部 {branches.length}件・職員 {employees.length}名）を保存
              </p>
            </div>
          </div>

          {branches.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-medium text-zinc-300">
                書き出す支部を選択（未選択の場合は全支部を書き出し）
              </p>
              <div className="flex flex-wrap gap-1.5">
                {branches.map((b) => {
                  const selected = selectedBranchIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => toggleBranch(b.id)}
                      className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                        selected
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-1.5"
                        style={{ backgroundColor: b.themeColor }}
                      />
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={branches.length === 0 && employees.length === 0}
            onClick={() => void handleExport()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-sm transition-colors"
          >
            <FileJson className="w-4 h-4" />
            {selectedBranchIds.length > 0
              ? `選択した ${selectedBranchIds.length} 支部を書き出す`
              : '全データをJSONで書き出す'}
          </button>

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            ※個別の職員プロフィールカード（データ埋め込みPNG）や1職員の共有URLは、各職員の詳細画面にある「共有 / カード画像」ボタンから出力できます。
          </p>
        </section>

        {/* 読み込み（JSON & PNG名簿カード両対応） */}
        <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-zinc-100">JSON / PNG名簿カードを読み込む</h3>
              <p className="text-xs text-zinc-400">
                バックアップJSON、またはデータ埋め込み済みのPNGカード画像をドロップして取り込みます
              </p>
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json,.png,image/png"
            onChange={(e) => {
              void handleFileSelect(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFileSelect(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-zinc-700 hover:border-sky-400/70 bg-zinc-900/50 p-6 text-center transition-colors"
          >
            <div className="flex items-center justify-center gap-3 text-zinc-500">
              <FileJson className="w-7 h-7" />
              <ImageIcon className="w-7 h-7 text-amber-400/80" />
            </div>
            <p className="mt-2.5 text-xs text-zinc-300 font-medium">
              クリックして JSON / PNGカードを選択、またはここにドラッグ＆ドロップ
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              PNGカードに埋め込まれた職員設定・画像も自動で抽出されます
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
              {error}
            </div>
          )}

          {pendingBundle && (
            <div className="rounded-xl bg-zinc-900 border border-sky-500/40 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-sky-300 font-bold">
                <CheckCircle2 className="w-4 h-4" />
                読み込み準備完了（{pendingBundle.source}）
              </div>
              <p className="text-xs text-zinc-300">
                支部 <strong className="font-mono-code text-zinc-100">{pendingBundle.bundle.branches.length}</strong> 件 ／
                職員 <strong className="font-mono-code text-zinc-100">{pendingBundle.bundle.employees.length}</strong> 名
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`py-2 px-3 rounded-lg text-xs border ${
                    importMode === 'merge'
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400 font-bold'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                  }`}
                >
                  既存データに追加・統合
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`py-2 px-3 rounded-lg text-xs border ${
                    importMode === 'replace'
                      ? 'bg-red-500/20 text-red-200 border-red-400 font-bold'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                  }`}
                >
                  全データを置き換え
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={importAsOther}
                  onChange={(e) => setImportAsOther(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>「他管理人の支部」区分として取り込む</span>
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingBundle(null)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={() => void executeImport()}
                  className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs"
                >
                  取り込みを実行
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 共有URL貼り付けインポート */}
      <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-400">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-zinc-100">共有URLを貼り付けて取り込む</h3>
            <p className="text-xs text-zinc-400">
              他の管理人から受け取った <code className="font-mono-code text-zinc-300">#share=...</code> 付きURLを直接貼り付けてプレビュー・取り込みができます。
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={shareUrlInput}
            onChange={(e) => setShareUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleDecodeShareUrl();
              }
            }}
            placeholder="https://.../#share=... を貼り付け"
            className="flex-1 px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            disabled={!shareUrlInput.trim()}
            onClick={() => void handleDecodeShareUrl()}
            className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-bold text-xs shrink-0"
          >
            プレビューを開く
          </button>
        </div>

        {urlError && (
          <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
            {urlError}
          </div>
        )}
      </section>
    </div>
  );
}
