import React from 'react';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import { formatMinutesCompact, type CapacitySummary } from '../../lib/sorting';

interface CapacityBarProps {
  capacity: CapacitySummary;
  locale: ResolvedLocale;
}

export const CapacityBar: React.FC<CapacityBarProps> = ({ capacity, locale }) => {
  const t = getMessages(locale).panel;

  const capFillPct = Math.min(100, Math.round(capacity.ratio * 100));
  const capSpentPct = Math.min(100, Math.round(capacity.spentRatio * 100));
  const capRemainingPct = Math.min(100 - capSpentPct, Math.max(0, capFillPct - capSpentPct));

  const capacityTooltip = t.capacityTooltip({
    spent: formatMinutesCompact(capacity.spentMin),
    actual: formatMinutesCompact(capacity.actualFocusedMin),
    remaining: formatMinutesCompact(capacity.remainingMin),
    overload: capacity.overloadMin > 0 ? formatMinutesCompact(capacity.overloadMin) : null,
    available: formatMinutesCompact(capacity.availableMin),
    inferredCount: capacity.inferredCount,
    crossDayCount: capacity.crossDayCount,
    unestimatedCount: capacity.unestimatedCount,
  });

  return (
    <div
      className="rounded-xl bg-[#282E3A]/60 border border-white/10 px-2.5 py-1.5 space-y-1.5 shrink-0"
      title={capacityTooltip}
    >
      <div className="flex items-center justify-between text-[11px] gap-2">
        <span className="text-slate-300 shrink-0">{t.capacityLabel}</span>
        <div className="flex items-center gap-1.5 font-mono tabular-nums min-w-0">
          <span className={capacity.overloadMin > 0 ? 'text-rose-300' : 'text-slate-200'}>
            {(capacity.totalPlannedMin / 60).toFixed(1)}h /{' '}
            {(capacity.capacityMin / 60).toFixed(1)}h
          </span>
          {capacity.overloadMin > 0 ? (
            <span className="rounded bg-rose-500/25 border border-rose-400/40 px-1.5 py-0.5 text-[10px] text-rose-200 shrink-0">
              {t.overloadTag(formatMinutesCompact(capacity.overloadMin))}
            </span>
          ) : capacity.availableMin > 0 ? (
            <span className="text-[10px] text-slate-400 shrink-0">
              {t.availableTag(formatMinutesCompact(capacity.availableMin))}
            </span>
          ) : (
            <span className="text-[10px] text-sky-300/90 shrink-0">{t.fullTag}</span>
          )}
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden flex">
        {capSpentPct > 0 && (
          <div
            className={`h-full transition-all duration-150 ${
              capacity.spentMin > capacity.capacityMin ? 'bg-rose-400' : 'bg-sky-400'
            }`}
            style={{ width: `${capSpentPct}%` }}
          />
        )}
        {capRemainingPct > 0 && (
          <div
            className={`h-full transition-all duration-150 ${
              capacity.overloadMin > 0 ? 'bg-rose-400/90' : 'bg-slate-200/80'
            }`}
            style={{ width: `${capRemainingPct}%` }}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
          <span className="inline-flex items-center gap-1 text-sky-200/90">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            {t.spentLegend(formatMinutesCompact(capacity.spentMin))}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                capacity.overloadMin > 0 ? 'bg-rose-400' : 'bg-slate-200/80'
              }`}
            />
            {t.remainingLegend(formatMinutesCompact(capacity.remainingMin))}
          </span>
        </div>
        {(capacity.unestimatedCount > 0 ||
          capacity.crossDayCount > 0 ||
          capacity.inferredCount > 0) && (
          <div className="truncate text-right text-slate-400">
            {[
              capacity.unestimatedCount > 0 ? t.unestimatedShort(capacity.unestimatedCount) : null,
              capacity.inferredCount > 0 ? t.inferredShort(capacity.inferredCount) : null,
              capacity.crossDayCount > 0 ? t.crossDayShort(capacity.crossDayCount) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
};
