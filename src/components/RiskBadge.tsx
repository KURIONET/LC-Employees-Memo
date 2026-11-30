import { RISK_LEVEL_META } from '../data/lcMaster';
import type { MasterOrCustomItem, RiskLevel } from '../types/models';

export function RiskBadge({ level, compact = false }: { level?: RiskLevel; compact?: boolean }) {
  if (!level) return null;
  const meta = RISK_LEVEL_META[level];
  return (
    <span
      className={`inline-flex items-center font-mono-code font-bold tracking-wider rounded border ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-[11px]'
      }`}
      style={{
        color: meta.color,
        backgroundColor: meta.bg,
        borderColor: meta.border,
      }}
    >
      {meta.label}
    </span>
  );
}

export function EgoItemPill({
  item,
  compact = false,
  onRemove,
}: {
  item: MasterOrCustomItem;
  compact?: boolean;
  onRemove?: () => void;
}) {
  const risk = item.riskLevel ? RISK_LEVEL_META[item.riskLevel] : null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border text-zinc-200 ${
        compact ? 'px-1.5 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      }`}
      style={{
        backgroundColor: risk ? risk.bg : 'rgba(63, 63, 70, 0.45)',
        borderColor: risk ? risk.border : 'rgba(113, 113, 122, 0.5)',
      }}
    >
      {risk && (
        <span className="font-mono-code text-[10px] font-bold" style={{ color: risk.color }}>
          {risk.label}
        </span>
      )}
      {item.isCustom && !risk && (
        <span className="font-mono-code text-[10px] text-amber-300/90">独自</span>
      )}
      <span className="truncate max-w-[180px]">{item.name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="ml-0.5 text-zinc-400 hover:text-white transition-colors"
          aria-label={`${item.name}を削除`}
        >
          ×
        </button>
      )}
    </span>
  );
}
