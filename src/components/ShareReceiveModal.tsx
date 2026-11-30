import { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Download, Users, X } from 'lucide-react';
import { DEPARTMENT_MAP, getDepartmentDisplayName, RANK_LABELS } from '../data/lcMaster';
import { importDatabaseBundle } from '../db/database';
import type { ExportBundle } from '../types/models';
import { applyImportOwnership } from '../utils/shareCodec';
import { formatColorAsRgb, toPickerHexColor } from '../utils/color';
import { EgoItemPill } from './RiskBadge';

interface ShareReceiveModalProps {
  bundle: ExportBundle;
  sourceLabel: string;
  defaultAsOtherBranch?: boolean;
  warnings?: string[];
  onImported: (result: { branchesCount: number; employeesCount: number; firstBranchId?: string }) => void;
  onClose: () => void;
}

export function ShareReceiveModal({
  bundle,
  sourceLabel,
  defaultAsOtherBranch = true,
  warnings = [],
  onImported,
  onClose,
}: ShareReceiveModalProps) {
  const [asOtherBranch, setAsOtherBranch] = useState(defaultAsOtherBranch);
  const [importing, setImporting] = useState(false);

  const branchMap = new Map(bundle.branches.map((b) => [b.id, b]));

  async function handleConfirmImport() {
    setImporting(true);
    try {
      const prepared = applyImportOwnership(bundle, asOtherBranch);
      const res = await importDatabaseBundle(prepared, 'merge');
      onImported({
        ...res,
        firstBranchId: prepared.branches[0]?.id,
      });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-[#16161f] border border-sky-500/45 shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-sky-500/10">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <h3 className="font-serif-jp text-lg font-bold text-zinc-100">
                共有データを受け取りました
              </h3>
              <p className="text-xs text-zinc-400">
                取得元: {sourceLabel}（支部 {bundle.branches.length}件 ／ 職員 {bundle.employees.length}名）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          {warnings.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3.5 space-y-1">
              {warnings.map((w, idx) => (
                <p key={idx} className="text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* 支部プレビュー */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-400" /> 含まれる支部
            </h4>
            <div className="space-y-2">
              {bundle.branches.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl bg-zinc-900/80 border border-zinc-800 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.themeColor }}
                      />
                      <span className="font-bold text-sm text-zinc-100 truncate">{b.name}</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      管理人: {b.manager || '未設定'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 職員プレビュー */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" /> 含まれる職員
            </h4>
            <div className="space-y-2.5">
              {bundle.employees.map((emp) => {
                const dept = DEPARTMENT_MAP[emp.gameData.department];
                const branch = branchMap.get(emp.branchId);
                return (
                  <div
                    key={emp.id}
                    className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-lg overflow-hidden border border-zinc-700 bg-zinc-950 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: dept?.bgTint }}
                      >
                        {emp.profileData.avatarDataUrl ? (
                          <img
                            src={emp.profileData.avatarDataUrl}
                            alt={emp.gameData.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="font-serif-jp font-bold text-lg" style={{ color: dept?.color }}>
                            {(emp.gameData.name || '?').slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-zinc-100 truncate">
                            {emp.gameData.name || '名称未設定'}
                          </span>
                          <span className="font-mono-code text-[11px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
                            Rank {RANK_LABELS[emp.gameData.rank]}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 truncate">
                          {branch?.name ?? '支部未設定'} ／{' '}
                          {getDepartmentDisplayName(
                            emp.gameData.department,
                            emp.gameData.customDepartment,
                            true
                          )}
                          {emp.gameData.englishName ? ` ／ ${emp.gameData.englishName}` : ''}
                        </p>
                      </div>
                    </div>

                    {(emp.gameData.egoWeapons.length > 0 ||
                      emp.gameData.egoSuits.length > 0 ||
                      emp.gameData.egoGifts.length > 0) && (
                      <div className="space-y-1.5">
                        {(emp.gameData.egoWeapons.length > 0 || emp.gameData.egoSuits.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {emp.gameData.egoWeapons.slice(0, 2).map((w, i) => (
                              <EgoItemPill key={`w-${i}`} item={w} compact />
                            ))}
                            {emp.gameData.egoSuits.slice(0, 2).map((s, i) => (
                              <EgoItemPill key={`s-${i}`} item={s} compact />
                            ))}
                          </div>
                        )}
                        {emp.gameData.egoGifts.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] text-zinc-500">ギフト:</span>
                            {emp.gameData.egoGifts.map((g, i) => (
                              <EgoItemPill key={`g-${i}`} item={g} compact />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {emp.gameData.appearance &&
                      (emp.gameData.appearance.frontHair !== null ||
                        emp.gameData.appearance.rearHair !== null ||
                        emp.gameData.appearance.hairColor) && (
                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-zinc-400">
                          <span className="text-zinc-500">見た目:</span>
                          {emp.gameData.appearance.hairColor && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 font-mono-code">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/25"
                                style={{ backgroundColor: toPickerHexColor(emp.gameData.appearance.hairColor) }}
                              />
                              {formatColorAsRgb(emp.gameData.appearance.hairColor)}
                            </span>
                          )}
                          {emp.gameData.appearance.frontHair !== null && (
                            <span>前髪 #{emp.gameData.appearance.frontHair}</span>
                          )}
                          {emp.gameData.appearance.rearHair !== null && (
                            <span>後ろ髪 #{emp.gameData.appearance.rearHair}</span>
                          )}
                          {emp.gameData.appearance.normalEye !== null && (
                            <span>目 #{emp.gameData.appearance.normalEye}</span>
                          )}
                        </div>
                      )}

                    {emp.profileData.personality && (
                      <p className="text-xs text-zinc-400 line-clamp-2">{emp.profileData.personality}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 取り込み区分オプション */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={asOtherBranch}
              onChange={(e) => setAsOtherBranch(e.target.checked)}
              className="mt-0.5 accent-amber-500"
            />
            <div className="text-xs">
              <span className="font-bold text-zinc-200 block">
                「他管理人の支部」として自分の名簿に保存する（推奨）
              </span>
              <span className="text-zinc-500">
                オフにすると、共有データに記録されていた元の支部区分のまま保存されます。
              </span>
            </div>
          </label>
        </div>

        <div className="px-6 py-4 border-t border-zinc-800 flex justify-end gap-2.5 bg-zinc-950/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium"
          >
            閉じる（保存しない）
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleConfirmImport()}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-zinc-950 font-bold text-xs"
          >
            <Download className="w-4 h-4" />
            {importing ? '保存中...' : '自分の名簿に追加・統合する'}
          </button>
        </div>
      </div>
    </div>
  );
}
