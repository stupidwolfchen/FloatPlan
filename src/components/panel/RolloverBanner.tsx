import React from 'react';
import { History } from 'lucide-react';
import type { Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';

interface RolloverBannerProps {
  rolloverTasks: Task[];
  locale: ResolvedLocale;
  onMoveAll: () => void;
  onAbandonAll: () => void;
}

export const RolloverBanner: React.FC<RolloverBannerProps> = ({
  rolloverTasks,
  locale,
  onMoveAll,
  onAbandonAll,
}) => {
  if (rolloverTasks.length === 0) return null;
  const t = getMessages(locale).panel;

  return (
    <div className="rounded-xl border border-[var(--fp-accent-border)] bg-[var(--fp-card)] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <History className="w-3.5 h-3.5 text-[var(--fp-accent)] shrink-0" />
        <span className="text-xs text-[var(--fp-text)] truncate">
          {t.rolloverPrefix}
          <strong className="font-mono tabular-nums">{rolloverTasks.length}</strong>
          {t.rolloverSuffix}
        </span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onMoveAll}
          className="rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
        >
          {t.moveAll}
        </button>
        <button
          type="button"
          onClick={onAbandonAll}
          className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)]"
        >
          {t.ignoreAll}
        </button>
      </div>
    </div>
  );
};
