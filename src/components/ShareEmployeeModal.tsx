import { useEffect, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, Link2, Loader2, X } from 'lucide-react';
import type { Branch, Employee } from '../types/models';
import { generateEmployeeCardPng } from '../utils/profileCardCanvas';
import { encodeShareUrl } from '../utils/shareCodec';

interface ShareEmployeeModalProps {
  employee: Employee;
  branch: Branch;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function ShareEmployeeModal({
  employee,
  branch,
  onClose,
  onNotify,
}: ShareEmployeeModalProps) {
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [shareUrl, setShareUrl] = useState<string>('');
  const [urlInfo, setUrlInfo] = useState<{ length: number; isLong: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';

    async function buildAll() {
      setLoading(true);
      setError('');
      try {
        const [blob, encoded] = await Promise.all([
          generateEmployeeCardPng(employee, branch, { embedData: true }),
          encodeShareUrl([branch], [employee]),
        ]);
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPngBlob(blob);
        setPreviewUrl(objectUrl);
        setShareUrl(encoded.url);
        setUrlInfo({ length: encoded.length, isLong: encoded.isLong });
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : '共有データの生成に失敗しました。');
      } finally {
        if (active) setLoading(false);
      }
    }

    void buildAll();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [employee, branch]);

  function handleDownloadPng() {
    if (!pngBlob) return;
    const url = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    const safeName = (employee.gameData.name || 'employee').replace(/[\\/:*?"<>|]/g, '_');
    a.href = url;
    a.download = `lc-card-${safeName}.png`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`「${employee.gameData.name}」のPNGプロフィールカードを保存しました`);
  }

  async function handleCopyUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('共有URLをクリップボードにコピーしました');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('クリップボードへのコピーに失敗しました。下のテキスト欄から手動コピーしてください。');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-[#16161f] border border-zinc-700 shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h3 className="font-serif-jp text-lg font-bold text-zinc-100">
              職員データを共有 / プロフィールカード出力
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              サーバーにデータを送信せず、PNG画像や圧縮URLで管理人同士と安全に共有できます。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
              {error}
            </div>
          )}

          {/* 1. PNGカードプレビュー＆ダウンロード */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4" />
                1. データ埋め込みPNG名簿カード（960×675）
              </h4>
              <span className="text-[11px] text-emerald-400 font-medium">
                ● 職員・支部データ＋画像埋め込み済
              </span>
            </div>

            <div className="rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden aspect-[960/675] max-h-[440px] mx-auto flex items-center justify-center">
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  カード画像を生成しています...
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`${employee.gameData.name} プロフィールカード`}
                  className="w-full h-full object-contain"
                />
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                元PNGファイルを相手の「読み込み」画面へドロップすると設定と画像がそのまま取り込めます。
                <br />
                ※X等で自動再圧縮されると埋め込みデータが消えるため、SNS共有時は下の共有URLも併用すると確実です。
              </p>
              <button
                type="button"
                disabled={!pngBlob}
                onClick={handleDownloadPng}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs shrink-0 shadow-lg shadow-amber-500/15"
              >
                <Download className="w-4 h-4" />
                PNGカードを保存
              </button>
            </div>
          </section>

          {/* 2. 圧縮URL共有 */}
          <section className="space-y-2.5 pt-4 border-t border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                <Link2 className="w-4 h-4" />
                2. 圧縮URLで共有（テキスト設定のみ・サーバー不使用）
              </h4>
              {urlInfo && (
                <span className="font-mono-code text-[11px] text-zinc-500">
                  {urlInfo.length.toLocaleString()} 文字
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono-code text-[11px] text-zinc-300 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                disabled={!shareUrl}
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 font-bold text-xs shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'コピー済' : 'URLをコピー'}
              </button>
            </div>

            <p className="text-[11px] text-zinc-500">
              ※URL長を抑えるためサムネイル画像は含まれません。相手がリンクを開くとプレビュー表示され、「他管理人の支部」として保存できます。
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
