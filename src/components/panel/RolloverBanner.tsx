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
    <div className="rounded-xl border border-sky-400/30 bg-[#282E3A]/80 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <History className="w-3.5 h-3.5 text-sky-300 shrink-0" />
        <span className="text-xs text-slate-200 truncate">
          {t.rolloverPrefix}
          <strong className="font-mono tabular-nums">{rolloverTasks.length}</strong>
          {t.rolloverSuffix}
        </span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onMoveAll}
          className="rounded-lg border border-sky-400/40 bg-sky-400/20 px-2 py-1 text-[11px] text-sky-100 hover:bg-sky-400/30"
        >
          {t.moveAll}
        </button>
        <button
          type="button"
          onClick={onAbandonAll}
          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
        >
          {t.ignoreAll}
        </button>
      </div>
    </div>
  );
};
