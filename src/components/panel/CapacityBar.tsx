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
  const isZh = locale === 'zh-CN';
  const estimatedCompletedMin = Math.max(0, capacity.spentMin - capacity.actualFocusedMin);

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
      className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] px-2.5 py-1.5 space-y-1.5 shrink-0"
      title={capacityTooltip}
    >
      <div className="flex items-center justify-between text-[11px] gap-2">
        <span className="text-[var(--fp-text-2)] shrink-0">{t.capacityLabel}</span>
        <div className="flex items-center gap-1.5 font-mono tabular-nums min-w-0">
          <span className={capacity.overloadMin > 0 ? 'text-[var(--fp-rose)]' : 'text-[var(--fp-text)]'}>
            {(capacity.totalPlannedMin / 60).toFixed(1)}h /{' '}
            {(capacity.capacityMin / 60).toFixed(1)}h
          </span>
          {capacity.overloadMin > 0 ? (
            <span className="rounded bg-[var(--fp-rose-soft)] border border-[var(--fp-rose-border)] px-1.5 py-0.5 text-[11px] text-[var(--fp-rose)] shrink-0">
              {t.overloadTag(formatMinutesCompact(capacity.overloadMin))}
            </span>
          ) : capacity.availableMin > 0 ? (
            <span className="text-[11px] text-[var(--fp-text-3)] shrink-0">
              {t.availableTag(formatMinutesCompact(capacity.availableMin))}
            </span>
          ) : (
            <span className="text-[11px] text-[var(--fp-accent)] shrink-0">{t.fullTag}</span>
          )}
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[var(--fp-card-subtle)] overflow-hidden flex">
        {capSpentPct > 0 && (
          <div
            className="h-full transition-[width,background-color] duration-150"
            style={{
              width: `${capSpentPct}%`,
              backgroundColor:
                capacity.spentMin > capacity.capacityMin ? 'var(--fp-rose)' : 'var(--fp-accent)',
            }}
          />
        )}
        {capRemainingPct > 0 && (
          <div
            className="h-full transition-[width,background-color] duration-150"
            style={{
              width: `${capRemainingPct}%`,
              backgroundColor:
                capacity.overloadMin > 0 ? 'var(--fp-rose)' : 'var(--fp-border-strong)',
            }}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--fp-text-3)]">
        <div className="flex items-center gap-2 font-mono tabular-nums flex-wrap min-w-0">
          <span
            className="inline-flex items-center gap-1 text-[var(--fp-accent)]"
            title={
              estimatedCompletedMin > 0
                ? isZh
                  ? `真实专注 ${formatMinutesCompact(capacity.actualFocusedMin)} + 直接勾选完成按预估结算 ${formatMinutesCompact(estimatedCompletedMin)}`
                  : `Actual focus ${formatMinutesCompact(capacity.actualFocusedMin)} + estimated completion ${formatMinutesCompact(estimatedCompletedMin)}`
                : undefined
            }
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: 'var(--fp-accent)' }}
            />
            {estimatedCompletedMin > 0
              ? isZh
                ? `已专注 ${formatMinutesCompact(capacity.actualFocusedMin)} · 预估结算 ${formatMinutesCompact(estimatedCompletedMin)}`
                : `Focused ${formatMinutesCompact(capacity.actualFocusedMin)} · Est. ${formatMinutesCompact(estimatedCompletedMin)}`
              : t.spentLegend(formatMinutesCompact(capacity.spentMin))}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--fp-text-2)]">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                backgroundColor:
                  capacity.overloadMin > 0 ? 'var(--fp-rose)' : 'var(--fp-text-3)',
              }}
            />
            {t.remainingLegend(formatMinutesCompact(capacity.remainingMin))}
          </span>
        </div>
        {(capacity.unestimatedCount > 0 ||
          capacity.crossDayCount > 0 ||
          capacity.inferredCount > 0) && (
          <div className="truncate text-right text-[var(--fp-text-3)]">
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
