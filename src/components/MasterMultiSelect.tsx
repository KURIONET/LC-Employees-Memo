import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import {
  ABNORMALITY_EGO_CATALOG,
  DEFAULT_AGENT_EQUIPMENTS,
  RISK_LEVEL_META,
} from '../data/lcMaster';
import type { MasterOrCustomItem, RiskLevel } from '../types/models';
import { normalizeText } from '../utils/search';
import { EgoItemPill, RiskBadge } from './RiskBadge';

interface MasterMultiSelectProps {
  label: string;
  kind: 'weapon' | 'suit' | 'gift' | 'abnormality';
  items: MasterOrCustomItem[];
  onChange: (next: MasterOrCustomItem[]) => void;
}

interface PickerOption {
  key: string;
  id: string;
  displayName: string;
  subName: string;
  searchTarget: string;
  riskLevel: RiskLevel;
}

const RISK_OPTIONS: (RiskLevel | '')[] = ['', 'ZAYIN', 'TETH', 'HE', 'WAW', 'ALEPH'];

export function MasterMultiSelect({ label, kind, items, onChange }: MasterMultiSelectProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [customRisk, setCustomRisk] = useState<RiskLevel | ''>('');

  const allOptions = useMemo<PickerOption[]>(() => {
    const list: PickerOption[] = [];

    if (kind === 'weapon') {
      const def = DEFAULT_AGENT_EQUIPMENTS.weapon;
      list.push({
        key: def.id,
        id: def.id,
        displayName: def.name,
        subName: `初期装備 / ${def.englishName}`,
        searchTarget: normalizeText(`${def.name} ${def.englishName} 初期装備 ZAYIN`),
        riskLevel: def.riskLevel,
      });
      for (const entry of ABNORMALITY_EGO_CATALOG) {
        if (!entry.weaponRiskLevel || !entry.egoName) continue;
        list.push({
          key: `${entry.id}-weapon`,
          id: entry.id,
          displayName: entry.egoName,
          subName: `${entry.abnormalityName} / ${entry.egoEnglishName ?? ''}`,
          searchTarget: normalizeText(
            `${entry.egoName} ${entry.egoEnglishName ?? ''} ${entry.abnormalityName} ${entry.code} ${entry.weaponRiskLevel}`
          ),
          riskLevel: entry.weaponRiskLevel,
        });
      }
      return list;
    }

    if (kind === 'suit') {
      const def = DEFAULT_AGENT_EQUIPMENTS.suit;
      list.push({
        key: def.id,
        id: def.id,
        displayName: def.name,
        subName: `初期装備 / ${def.englishName}`,
        searchTarget: normalizeText(`${def.name} ${def.englishName} 初期装備 ZAYIN`),
        riskLevel: def.riskLevel,
      });
      for (const entry of ABNORMALITY_EGO_CATALOG) {
        if (!entry.suitRiskLevel || !entry.egoName) continue;
        list.push({
          key: `${entry.id}-suit`,
          id: entry.id,
          displayName: entry.egoName,
          subName: `${entry.abnormalityName} / ${entry.egoEnglishName ?? ''}`,
          searchTarget: normalizeText(
            `${entry.egoName} ${entry.egoEnglishName ?? ''} ${entry.abnormalityName} ${entry.code} ${entry.suitRiskLevel}`
          ),
          riskLevel: entry.suitRiskLevel,
        });
      }
      return list;
    }

    if (kind === 'gift') {
      for (const entry of ABNORMALITY_EGO_CATALOG) {
        if (!entry.gifts || entry.gifts.length === 0) continue;
        for (const giftName of entry.gifts) {
          list.push({
            key: `${entry.id}-gift-${giftName}`,
            id: entry.id,
            displayName: giftName,
            subName: `${entry.abnormalityName} (${entry.code})`,
            searchTarget: normalizeText(
              `${giftName} ${entry.egoName ?? ''} ${entry.egoEnglishName ?? ''} ${entry.abnormalityName} ${entry.code} ${entry.riskLevel}`
            ),
            riskLevel: entry.riskLevel,
          });
        }
      }
      return list;
    }

    // abnormality
    for (const entry of ABNORMALITY_EGO_CATALOG) {
      list.push({
        key: `${entry.id}-abno`,
        id: entry.id,
        displayName: entry.abnormalityName,
        subName: [entry.code, entry.egoName ? `E.G.O.: ${entry.egoName}` : entry.isTool ? 'ツール型' : '']
          .filter(Boolean)
          .join(' / '),
        searchTarget: normalizeText(
          `${entry.abnormalityName} ${entry.code} ${entry.egoName ?? ''} ${entry.egoEnglishName ?? ''} ${entry.riskLevel} ${entry.isTool ? 'ツール' : ''}`
        ),
        riskLevel: entry.riskLevel,
      });
    }
    return list;
  }, [kind]);

  const filteredOptions = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return allOptions.slice(0, 30);
    return allOptions.filter((o) => o.searchTarget.includes(q)).slice(0, 40);
  }, [allOptions, query]);

  function addItem(newItem: MasterOrCustomItem) {
    if (items.some((i) => i.name === newItem.name && i.isCustom === newItem.isCustom)) {
      return;
    }
    onChange([...items, newItem]);
  }

  function addCustom() {
    const trimmed = query.trim();
    if (!trimmed) return;
    addItem({
      name: trimmed,
      isCustom: true,
      riskLevel: customRisk || undefined,
    });
    setQuery('');
    setCustomRisk('');
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-zinc-300">{label}</label>
        <span className="text-[11px] text-zinc-500">LC公式マスタから選択／独自入力可</span>
      </div>

      {/* 選択済みピル */}
      <div className="min-h-[38px] p-2 rounded-lg bg-zinc-950/70 border border-zinc-800 flex flex-wrap gap-1.5 items-center">
        {items.length === 0 ? (
          <span className="text-xs text-zinc-600 px-1">未設定</span>
        ) : (
          items.map((item, idx) => (
            <EgoItemPill
              key={`${item.name}-${idx}`}
              item={item}
              onRemove={() => onChange(items.filter((_, i) => i !== idx))}
            />
          ))
        )}
      </div>

      {/* 検索＆追加エリア */}
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom();
                }
              }}
              placeholder={
                kind === 'abnormality'
                  ? '幻想体名・分類番号・危険度で検索、または独自名を入力...'
                  : 'E.G.O.名（日本語/英語）・元幻想体名で検索、または独自名を入力...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <select
            value={customRisk}
            onChange={(e) => setCustomRisk(e.target.value as RiskLevel | '')}
            className="px-2 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-mono-code text-zinc-300 focus:outline-none focus:border-amber-500"
            title="独自項目追加時の危険度（任意）"
          >
            {RISK_OPTIONS.map((r) => (
              <option key={r || 'none'} value={r} className="bg-zinc-900">
                {r || '危険度なし'}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addCustom}
            disabled={!query.trim()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs text-amber-300 border border-zinc-700 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> 独自追加
          </button>
        </div>

        {isOpen && (
          <div className="mt-1.5 rounded-xl bg-[#181822] border border-zinc-700 shadow-xl max-h-60 overflow-y-auto p-1.5 space-y-1 z-20">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] text-zinc-500 border-b border-zinc-800">
              <span>LC公式マスタ候補（全{allOptions.length}件中 {filteredOptions.length}件表示）</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                閉じる
              </button>
            </div>
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-3 text-xs text-zinc-500 text-center">
                マスタに該当なし — 上の「独自追加」ボタンでそのまま登録できます。
              </p>
            ) : (
              filteredOptions.map((opt) => {
                const alreadyAdded = items.some((i) => i.name === opt.displayName && !i.isCustom);
                const riskMeta = RISK_LEVEL_META[opt.riskLevel];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => {
                      addItem({
                        id: opt.id,
                        name: opt.displayName,
                        isCustom: false,
                        riskLevel: opt.riskLevel,
                      });
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition-colors ${
                      alreadyAdded
                        ? 'opacity-40 cursor-default bg-zinc-900/50'
                        : 'hover:bg-zinc-800 text-zinc-200'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <RiskBadge level={opt.riskLevel} compact />
                      <span className="font-medium truncate">{opt.displayName}</span>
                      <span className="text-[11px] text-zinc-500 truncate">({opt.subName})</span>
                    </div>
                    <span className="text-[11px] shrink-0" style={{ color: riskMeta.color }}>
                      {alreadyAdded ? '選択済' : '+ 追加'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
