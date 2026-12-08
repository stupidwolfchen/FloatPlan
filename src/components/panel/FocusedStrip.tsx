import React from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Minimize2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { FocusState, Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import { LiveTimerText } from '../LiveTimerText';

interface FocusedStripProps {
  focusedTasks: Task[];
  locale: ResolvedLocale;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCollapseCapsule: () => void;
  onToggleFocus: (taskId: string) => void;
  onToggleComplete: (task: Task) => void;
  onStopFocus: (taskId: string) => void;
  onSetFocusState: (taskId: string, state: FocusState) => void;
  onJumpToSource: (taskId: string) => void;
}

const NEXT_STATE: Record<FocusState, FocusState> = {
  focusing: 'waiting',
  waiting: 'needs_attention',
  needs_attention: 'focusing',
};

export const FocusedStrip: React.FC<FocusedStripProps> = ({
  focusedTasks,
  locale,
  collapsed,
  onToggleCollapse,
  onCollapseCapsule,
  onToggleFocus,
  onToggleComplete,
  onStopFocus,
  onSetFocusState,
  onJumpToSource,
}) => {
  if (focusedTasks.length === 0) return null;
  const t = getMessages(locale).panel;

  return (
    <div className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-2.5 py-1.5 space-y-1 shrink-0">
      <div className="flex items-center justify-between text-[11px] text-sky-200">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1 font-medium hover:text-sky-100"
          title={collapsed ? t.focusStripExpand : t.focusStripCollapse}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          <span className="tabular-nums">{t.focusStripTitle(focusedTasks.length)}</span>
        </button>
        <button
          type="button"
          onClick={onCollapseCapsule}
          className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/30 transition-colors whitespace-nowrap"
        >
          <Minimize2 className="w-3 h-3" />
          {t.collapseToCapsuleBtn}
        </button>
      </div>
      {!collapsed && (
        <div className="space-y-1 max-h-[96px] overflow-y-auto fp-scroll">
          {focusedTasks.map((ft) => {
            const running = ft.focusStartedAt !== null;
            const fState: FocusState = ft.focusState ?? 'focusing';
            const hasSource = Boolean(
              ft.sourceApp || ft.sourceBundleId || ft.sourceWindowTitle || ft.sourcePid,
            );
            const dotClass =
              fState === 'needs_attention'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] motion-safe:animate-ping'
                : fState === 'waiting'
                  ? 'bg-indigo-300/70'
                  : running
                    ? 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.75)]'
                    : 'bg-slate-400';

            const stateLabel =
              fState === 'needs_attention'
                ? t.stateAttention
                : fState === 'waiting'
                  ? t.stateWaiting
                  : t.stateFocusing;

            const statePillClass =
              fState === 'needs_attention'
                ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-100'
                : fState === 'waiting'
                  ? 'border-indigo-400/35 bg-indigo-400/15 text-indigo-200'
                  : 'border-amber-400/35 bg-amber-400/15 text-amber-100';

            return (
              <div
                key={ft.id}
                className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-0.5 text-[11.5px] transition-opacity ${
                  fState === 'needs_attention'
                    ? 'bg-emerald-500/15 border border-emerald-400/40'
                    : fState === 'waiting'
                      ? 'bg-[#282E3A]/45 opacity-75'
                      : 'bg-[#282E3A]/65'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                  <span className="truncate text-slate-100">{ft.title}</span>
                  {ft.attentionMessage && (
                    <span className="truncate text-[10px] text-emerald-200/90 max-w-[110px]">
                      · {ft.attentionMessage}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetFocusState(ft.id, NEXT_STATE[fState])}
                    className={`rounded border px-1.5 py-0.2 text-[9.5px] font-medium hover:brightness-110 ${statePillClass}`}
                    title={t.cycleFocusStateTitle}
                  >
                    {stateLabel}
                  </button>
                  {hasSource && (
                    <button
                      type="button"
                      onClick={() => onJumpToSource(ft.id)}
                      className="p-0.5 rounded hover:bg-emerald-400/20 text-emerald-200"
                      title={t.jumpSourceTitle(ft.sourceApp)}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  <LiveTimerText
                    task={ft}
                    mode="clock"
                    className="text-[10px] text-sky-200/85 mx-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleFocus(ft.id)}
                    className="p-1 rounded hover:bg-white/10 text-slate-200"
                    title={running ? t.pause : t.resume}
                  >
                    {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleComplete(ft)}
                    className="p-1 rounded hover:bg-sky-400/20 text-sky-200"
                    title={t.complete}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStopFocus(ft.id)}
                    className="p-1 rounded hover:bg-white/10 text-slate-400"
                    title={t.removeFocus}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
