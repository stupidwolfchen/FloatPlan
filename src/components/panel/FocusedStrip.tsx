import React, { useRef } from 'react';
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
import { shouldShowFocusState } from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import { FocusStatusGlyph } from '../VisualFeedback';

interface FocusedStripProps {
  focusedTasks: Task[];
  locale: ResolvedLocale;
  collapsed: boolean;
  showFocusStateBadges?: boolean;
  onToggleCollapse: () => void;
  onCollapseCapsule: () => void;
  onToggleFocus: (taskId: string) => void;
  onToggleComplete: (task: Task) => void;
  onStopFocus: (taskId: string) => void;
  onSetFocusState: (taskId: string, state: FocusState) => void;
  onJumpToSource: (taskId: string) => void;
  onInspectTask?: (taskId: string) => void;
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
  showFocusStateBadges = false,
  onToggleCollapse,
  onCollapseCapsule,
  onToggleFocus,
  onToggleComplete,
  onStopFocus,
  onSetFocusState,
  onJumpToSource,
  onInspectTask,
}) => {
  const clickTimerRef = useRef<number | null>(null);
  if (focusedTasks.length === 0) return null;
  const t = getMessages(locale).panel;

  return (
    <div
      className="rounded-2xl px-2.5 py-2 space-y-1.5 shrink-0 transition-colors"
      style={{
        backgroundColor: 'var(--fp-accent-soft)',
        border: '1px solid var(--fp-accent-border)',
      }}
    >
      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--fp-accent)' }}>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1 font-medium hover:opacity-90"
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
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-90 whitespace-nowrap"
          style={{
            backgroundColor: 'var(--fp-card)',
            border: '1px solid var(--fp-accent-border)',
            color: 'var(--fp-accent)',
          }}
        >
          <Minimize2 className="w-3 h-3" />
          {t.collapseToCapsuleBtn}
        </button>
      </div>

      {!collapsed && (
        <div className="space-y-1 max-h-[104px] overflow-y-auto fp-scroll">
          {focusedTasks.map((ft) => {
            const running = ft.focusStartedAt !== null;
            const fState: FocusState = ft.focusState ?? 'focusing';
            const hasSource = Boolean(
              ft.sourceApp || ft.sourceBundleId || ft.sourceWindowTitle || ft.sourcePid,
            );

            const showStateBadge = shouldShowFocusState(ft, showFocusStateBadges);
            const stateLabel =
              fState === 'needs_attention'
                ? locale === 'en'
                  ? 'Review'
                  : '待确认'
                : fState === 'waiting'
                  ? ft.sourceApp
                    ? locale === 'en'
                      ? `Waiting · ${ft.sourceApp}`
                      : `AI 处理中`
                    : locale === 'en'
                      ? 'Waiting'
                      : '等待回复'
                  : running
                    ? t.stateFocusing
                    : locale === 'en'
                      ? 'Paused'
                      : '已暂停';

            return (
              <div
                key={ft.id}
                className={`flex items-center justify-between gap-1.5 rounded-xl px-2 py-1 text-[11.5px] transition-all ${
                  fState === 'waiting' ? 'opacity-75' : ''
                }`}
                style={{
                  backgroundColor:
                    fState === 'needs_attention' ? 'var(--fp-emerald-soft)' : 'var(--fp-card)',
                  border:
                    fState === 'needs_attention'
                      ? '1px solid var(--fp-emerald-border)'
                      : '1px solid var(--fp-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (clickTimerRef.current) {
                      window.clearTimeout(clickTimerRef.current);
                      clickTimerRef.current = null;
                    }
                    clickTimerRef.current = window.setTimeout(() => {
                      clickTimerRef.current = null;
                      if (!running) {
                        onToggleFocus(ft.id);
                      }
                    }, 190);
                  }}
                  onDoubleClick={() => {
                    if (clickTimerRef.current) {
                      window.clearTimeout(clickTimerRef.current);
                      clickTimerRef.current = null;
                    }
                    onInspectTask?.(ft.id);
                  }}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/ftitle cursor-pointer"
                  title={
                    locale === 'en'
                      ? running
                        ? 'Currently focusing · Double-click to open details'
                        : 'Click to make primary focus · Double-click to open details'
                      : running
                        ? '当前主专注项｜双击展开详情'
                        : '单击切为主专注项｜双击展开详情'
                  }
                >
                  <FocusStatusGlyph focusState={fState} isRunning={running} size="sm" />
                  <span
                    className="truncate font-medium transition-colors group-hover/ftitle:text-[var(--fp-accent)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {ft.title}
                  </span>
                  {ft.attentionMessage && (
                    <span
                      className="truncate text-[10px] max-w-[110px]"
                      style={{ color: 'var(--fp-emerald)' }}
                    >
                      · {ft.attentionMessage}
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {showStateBadge && (
                    <button
                      type="button"
                      onClick={() => onSetFocusState(ft.id, NEXT_STATE[fState])}
                      className="rounded-md px-1.5 py-0.5 text-[9.5px] font-medium transition-opacity hover:opacity-85"
                      style={{
                        backgroundColor:
                          fState === 'needs_attention'
                            ? 'var(--fp-emerald-soft)'
                            : fState === 'waiting'
                              ? 'var(--fp-card-subtle)'
                              : 'var(--fp-accent-soft)',
                        color:
                          fState === 'needs_attention'
                            ? 'var(--fp-emerald)'
                            : fState === 'waiting'
                              ? 'var(--fp-indigo)'
                              : 'var(--fp-accent)',
                      }}
                      title={
                        locale === 'en'
                          ? 'Click to switch state: Focusing → Waiting → Needs Review'
                          : '点击切换协同状态：专注中 → 等待回复/AI → 待确认'
                      }
                    >
                      {stateLabel}
                    </button>
                  )}
                  {hasSource && (
                    <button
                      type="button"
                      onClick={() => onJumpToSource(ft.id)}
                      className="p-1 rounded-lg hover:bg-[var(--fp-emerald-soft)]"
                      style={{ color: 'var(--fp-emerald)' }}
                      title={t.jumpSourceTitle(ft.sourceApp)}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleFocus(ft.id)}
                    className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text-2)' }}
                    title={running ? t.pause : t.resume}
                  >
                    {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleComplete(ft)}
                    className="p-1 rounded-lg hover:bg-[var(--fp-emerald-soft)]"
                    style={{ color: 'var(--fp-emerald)' }}
                    title={t.complete}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStopFocus(ft.id)}
                    className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text-3)' }}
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
