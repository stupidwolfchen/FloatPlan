import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { FocusState, Task } from '../../types';
import { shouldShowFocusState } from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import { useImeGuard } from '../../lib/ime';
import { FocusStatusGlyph } from '../VisualFeedback';

interface FocusedStripProps {
  focusedTasks: Task[];
  locale: ResolvedLocale;
  collapsed: boolean;
  showFocusStateBadges?: boolean;
  highlightedTaskIds?: Set<string>;
  onToggleCollapse: () => void;
  onToggleFocus: (taskId: string) => void;
  onToggleComplete: (task: Task) => void;
  onStopFocus: (taskId: string) => void;
  onDelete?: (task: Task) => void;
  onSetFocusState: (taskId: string, state: FocusState) => void;
  onJumpToSource: (taskId: string) => void;
  onToggleSubtask?: (subtaskId: string) => void;
  onAddSubtask?: (taskId: string, title: string) => Promise<void>;
}

const MAX_FOCUS_SLOTS = 4;

const NEXT_STATE: Record<FocusState, FocusState> = {
  focusing: 'waiting',
  waiting: 'needs_attention',
  needs_attention: 'focusing',
};

function computeFocusedSeconds(task: Task, nowMs: number): number {
  let totalSec = Math.max(0, Math.floor(task.actualSec ?? 0));
  if (task.focusStartedAt) {
    const startedMs = new Date(task.focusStartedAt).getTime();
    if (!Number.isNaN(startedMs) && nowMs > startedMs) {
      totalSec += Math.floor((nowMs - startedMs) / 1000);
    }
  }
  return Math.max(0, totalSec);
}

function formatCalmFocusDuration(totalSec: number, isZh: boolean): string {
  const mins = Math.floor(totalSec / 60);
  if (mins < 1) {
    return isZh ? '刚刚开始专注' : 'Just started';
  }
  if (mins < 60) {
    return isZh ? `已专注 ${mins} 分钟` : `Focused ${mins}m`;
  }
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) {
    return isZh ? `已专注 ${h} 小时` : `Focused ${h}h`;
  }
  return isZh ? `已专注 ${h}h ${rem}m` : `Focused ${h}h ${rem}m`;
}

function formatCompactDuration(totalSec: number, running: boolean): string | null {
  const mins = Math.floor(totalSec / 60);
  if (mins < 1) return running ? '<1m' : null;
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h${rem}m`;
}

export const FocusedStrip: React.FC<FocusedStripProps> = ({
  focusedTasks,
  locale,
  collapsed,
  showFocusStateBadges = false,
  highlightedTaskIds,
  onToggleCollapse,
  onToggleFocus,
  onToggleComplete,
  onStopFocus,
  onDelete,
  onSetFocusState,
  onJumpToSource,
  onToggleSubtask,
  onAddSubtask,
}) => {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [menuState, setMenuState] = useState<{
    taskId: string;
    x: number;
    y: number;
    alignRight: boolean;
  } | null>(null);
  const [subDraft, setSubDraft] = useState('');
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const { imeInputProps, isImeEvent } = useImeGuard();

  const hasRunning = focusedTasks.some((tk) => tk.focusStartedAt !== null);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuState(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuState]);

  useEffect(() => {
    if (!hasRunning) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  if (focusedTasks.length === 0) return null;
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';

  // Keep running tasks at the top of the clean unified focus group
  const orderedFocused = [...focusedTasks].sort((a, b) => {
    const aRun = a.focusStartedAt !== null ? 1 : 0;
    const bRun = b.focusStartedAt !== null ? 1 : 0;
    return bRun - aRun;
  });

  const openMenuAt = (taskId: string, x: number, y: number, alignRight: boolean) => {
    setMenuState({ taskId, x, y, alignRight });
  };

  const activeMenuTask = menuState
    ? orderedFocused.find((tk) => tk.id === menuState.taskId) ?? null
    : null;

  const menuWidth = 144;
  const menuHeight = onDelete ? 76 : 42;
  const menuLeft = menuState
    ? Math.max(
        8,
        Math.min(
          menuState.alignRight ? menuState.x - menuWidth : menuState.x,
          window.innerWidth - menuWidth - 8,
        ),
      )
    : 0;
  const menuTop = menuState
    ? menuState.y + menuHeight > window.innerHeight - 8
      ? Math.max(8, menuState.y - menuHeight - 8)
      : menuState.y
    : 0;

  return (
    <div className="space-y-1.5 shrink-0">
      {/* Borderless Section Header */}
      <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1 font-medium hover:opacity-85 min-w-0 flex-1 text-left transition-opacity"
          style={{ color: 'var(--fp-text-2)' }}
          title={collapsed ? t.focusStripExpand : t.focusStripCollapse}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
          )}
          <span className="fp-section-label">{isZh ? '专注中' : 'Focus'}</span>
          {collapsed && orderedFocused[0] && (
            <span className="truncate font-normal opacity-75" style={{ color: 'var(--fp-text-3)' }}>
              · {orderedFocused[0].title}
            </span>
          )}
        </button>

        <span
          className="text-[11px] font-mono tabular-nums shrink-0"
          style={{ color: 'var(--fp-text-3)' }}
          title={
            isZh
              ? `专注列表 ${focusedTasks.length} / ${MAX_FOCUS_SLOTS}`
              : `Focus queue ${focusedTasks.length} of ${MAX_FOCUS_SLOTS}`
          }
        >
          {focusedTasks.length}/{MAX_FOCUS_SLOTS}
        </span>
      </div>

      {/* Unified Pure-White Grouped Focus List (no outer gray box, no Hero Card) */}
      {!collapsed && (
        <div className="fp-list-group !rounded-[16px] overflow-hidden divide-y divide-[var(--fp-border)] max-h-[320px] overflow-y-auto fp-scroll">
          {orderedFocused.map((ft) => {
            const running = ft.focusStartedAt !== null;
            const fState: FocusState = ft.focusState ?? 'focusing';
            const externalSourceApp =
              ft.sourceApp && ft.sourceApp !== 'onboarding' ? ft.sourceApp : null;
            const hasSource = Boolean(
              externalSourceApp || ft.sourceBundleId || ft.sourceWindowTitle || ft.sourcePid,
            );

            // Show badge ONLY for AI collaborative states (waiting / needs_attention), never redundant "专注"
            const showAiStateBadge =
              (fState === 'needs_attention' || fState === 'waiting') &&
              shouldShowFocusState(ft, showFocusStateBadges);
            const stateLabel =
              fState === 'needs_attention'
                ? locale === 'en'
                  ? 'Review'
                  : '待确认'
                : externalSourceApp
                  ? locale === 'en'
                    ? `Waiting · ${externalSourceApp}`
                    : 'AI 处理中'
                  : locale === 'en'
                    ? 'Waiting'
                    : '等待回复';

            const isExpanded = expandedTaskId === ft.id;
            const doneSubs = ft.subtasks.filter((s) => s.completed).length;
            const totalSubs = ft.subtasks.length;
            const isHighlighted = highlightedTaskIds?.has(ft.id) ?? false;

            const focusedSec = computeFocusedSeconds(ft, nowMs);
            const focusedMins = Math.floor(focusedSec / 60);
            const compactDuration = formatCompactDuration(focusedSec, running);
            const estMin = ft.estimatedMin && ft.estimatedMin > 0 ? ft.estimatedMin : null;
            const estProgressPct = estMin
              ? Math.min(100, Math.max(focusedSec > 0 ? 4 : 0, Math.round((focusedSec / (estMin * 60)) * 100)))
              : 0;
            const overtimeMins = estMin && focusedMins > estMin ? focusedMins - estMin : 0;

            return (
              <div
                key={ft.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openMenuAt(ft.id, e.clientX, e.clientY, false);
                }}
                className={`group/frow relative px-3 py-2.5 transition-colors hover:bg-[var(--fp-card-subtle)] ${
                  fState === 'waiting' && !running ? 'opacity-75' : ''
                } ${isHighlighted ? 'fp-ai-ripple' : ''}`}
                style={
                  fState === 'needs_attention'
                    ? { backgroundColor: 'var(--fp-emerald-soft)' }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  {/* Left: Pulse dot (running) or quiet status glyph + Title */}
                  <button
                    type="button"
                    onClick={() => onToggleFocus(ft.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left group/ftitle cursor-pointer"
                    title={
                      running
                        ? isZh
                          ? `${ft.title}\n点击暂停专注`
                          : `${ft.title}\nClick to pause focus`
                        : isZh
                          ? `${ft.title}\n点击开始专注`
                          : `${ft.title}\nClick to start focus`
                    }
                  >
                    {running ? (
                      <span
                        className="fp-ripple-dot w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            overtimeMins > 0 ? 'var(--fp-amber)' : 'var(--fp-emerald)',
                        }}
                      />
                    ) : (
                      <FocusStatusGlyph focusState={fState} isRunning={false} size="sm" />
                    )}

                    <span
                      className={`${
                        isExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
                      } text-[13px] ${
                        running ? 'font-semibold' : 'font-medium'
                      } transition-colors group-hover/ftitle:opacity-75`}
                      style={{ color: running ? 'var(--fp-text)' : 'var(--fp-text-2)' }}
                    >
                      {ft.title}
                    </span>

                    {ft.attentionMessage && (
                      <span
                        className="truncate text-[11px] max-w-[110px]"
                        style={{ color: 'var(--fp-emerald)' }}
                      >
                        · {ft.attentionMessage}
                      </span>
                    )}
                  </button>

                  {/* Right: Quiet mono duration + hover-only secondary actions + flush-right primary icons */}
                  <div className="flex items-center gap-1 shrink-0">
                    {showAiStateBadge && (
                      <button
                        type="button"
                        onClick={() => onSetFocusState(ft.id, NEXT_STATE[fState])}
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-80"
                        style={{
                          backgroundColor:
                            fState === 'needs_attention'
                              ? 'var(--fp-emerald-soft)'
                              : 'var(--fp-card-subtle)',
                          color:
                            fState === 'needs_attention'
                              ? 'var(--fp-emerald)'
                              : 'var(--fp-indigo)',
                        }}
                        title={
                          locale === 'en'
                            ? 'Click to switch state'
                            : '点击切换协同状态'
                        }
                      >
                        {stateLabel}
                      </button>
                    )}

                    {totalSubs > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id));
                        }}
                        className="px-1 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors hover:bg-[var(--fp-card-subtle)]"
                        style={{
                          color: isExpanded ? 'var(--fp-text)' : 'var(--fp-text-3)',
                        }}
                        title={locale === 'en' ? 'Toggle subtasks' : '展开/收起子步骤'}
                      >
                        {doneSubs}/{totalSubs}
                      </button>
                    )}

                    {!running && !showAiStateBadge && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-medium shrink-0"
                        style={{
                          backgroundColor: 'var(--fp-card-subtle)',
                          color: 'var(--fp-text-3)',
                        }}
                      >
                        {isZh ? '已暂停' : 'Paused'}
                      </span>
                    )}

                    {compactDuration && (
                      <span
                        className="text-[11.5px] font-mono tabular-nums px-1"
                        style={{
                          color: overtimeMins > 0 ? 'var(--fp-amber)' : 'var(--fp-text-3)',
                        }}
                        title={formatCalmFocusDuration(focusedSec, isZh)}
                      >
                        {compactDuration}
                        {estMin ? `/${estMin}m` : ''}
                      </span>
                    )}

                    {hasSource && (
                      <button
                        type="button"
                        onClick={() => onJumpToSource(ft.id)}
                        className="hidden group-hover/frow:inline-flex group-focus-within/frow:inline-flex fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm fp-btn-icon-hover-emerald"
                        title={t.jumpSourceTitle(ft.sourceApp)}
                        aria-label={t.jumpSourceTitle(ft.sourceApp)}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* More menu houses secondary & destructive actions away from Play (#33) */}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (menuState?.taskId === ft.id) {
                          setMenuState(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        openMenuAt(ft.id, rect.right, rect.bottom + 4, true);
                      }}
                      className="fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm opacity-60 group-hover/frow:opacity-100 focus-visible:opacity-100"
                      title={isZh ? '更多操作' : 'More actions'}
                      aria-label={isZh ? '更多操作' : 'More actions'}
                      aria-haspopup="menu"
                      aria-expanded={menuState?.taskId === ft.id}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>

                    {running ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleComplete(ft)}
                          className="fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm fp-btn-icon-hover-emerald"
                          title={t.complete}
                          aria-label={t.complete}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFocus(ft.id)}
                          className="fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm"
                          title={t.pause}
                          aria-label={t.pause}
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleFocus(ft.id)}
                        className="fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm fp-btn-icon-hover-emerald"
                        title={isZh ? '开始专注' : 'Start focus'}
                        aria-label={isZh ? '开始专注' : 'Start focus'}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Ultra-thin 2px bottom progress hairline ONLY when running & estimatedMin is set */}
                {running && estMin && estProgressPct > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 bottom-0 h-[2px] transition-[width] duration-700"
                    style={{
                      width: `${estProgressPct}%`,
                      backgroundColor:
                        overtimeMins > 0 ? 'var(--fp-amber)' : 'var(--fp-emerald)',
                      opacity: 0.75,
                    }}
                  />
                )}

                {/* Expandable Subtasks Drawer */}
                {isExpanded && (
                  <div
                    className="mt-2 pt-2 space-y-1"
                    style={{ borderTop: '1px solid var(--fp-border)' }}
                  >
                    {ft.subtasks.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          if (!sub.completed) {
                            setPoppedSubId(sub.id);
                            window.setTimeout(
                              () => setPoppedSubId((c) => (c === sub.id ? null : c)),
                              480,
                            );
                          }
                          onToggleSubtask?.(sub.id);
                        }}
                        className={`w-full flex items-start gap-1.5 rounded-lg px-1 py-0.5 text-[11px] text-left hover:bg-[var(--fp-card-subtle)] transition-colors ${
                          poppedSubId === sub.id ? 'fp-subtask-done-wash' : ''
                        }`}
                      >
                        <span
                          className={`fp-hit-target mt-[2px] w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,transform] ${
                            poppedSubId === sub.id ? 'fp-check-pop' : ''
                          }`}
                          style={
                            sub.completed
                              ? {
                                  backgroundColor: 'var(--fp-emerald)',
                                  borderColor: 'var(--fp-emerald)',
                                }
                              : {
                                  backgroundColor: 'var(--fp-card)',
                                  borderColor: 'var(--fp-border-strong)',
                                }
                          }
                        >
                          {sub.completed && (
                            <Check className="w-2.5 h-2.5 text-white" strokeWidth={2.6} />
                          )}
                        </span>
                        <span
                          className={`break-words leading-snug ${
                            sub.completed ? 'line-through opacity-50' : ''
                          }`}
                          style={{ color: 'var(--fp-text)' }}
                        >
                          {sub.title}
                        </span>
                      </button>
                    ))}
                    {onAddSubtask && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (isImeEvent()) return;
                          const val = subDraft.trim();
                          if (!val) return;
                          setSubDraft('');
                          void onAddSubtask(ft.id, val);
                        }}
                        className="flex items-center gap-1 px-1 pt-0.5"
                      >
                        <Plus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
                        <input
                          type="text"
                          value={subDraft}
                          onChange={(e) => setSubDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && isImeEvent(e)) {
                              e.preventDefault();
                            }
                          }}
                          {...imeInputProps}
                          placeholder={locale === 'en' ? 'Add step...' : '添加子步骤（回车）...'}
                          className="flex-1 bg-transparent text-[11px] focus:outline-none"
                          style={{ color: 'var(--fp-text)' }}
                        />
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {menuState &&
        activeMenuTask &&
        createPortal(
          <div
            role="menu"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[95] w-36 rounded-xl p-1 shadow-xl flex flex-col gap-0.5 text-[11px] fp-spring-enter"
            style={{
              left: menuLeft,
              top: menuTop,
              backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
              border: '1px solid var(--fp-border)',
              backdropFilter: 'blur(14px)',
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuState(null);
                onStopFocus(activeMenuTask.id);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <ArrowDownToLine className="w-3 h-3" />
              <span>{isZh ? '退回待办队列' : 'Return to queue'}</span>
            </button>
            {onDelete && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuState(null);
                  onDelete(activeMenuTask);
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-rose-soft)]"
                style={{ color: 'var(--fp-rose)' }}
              >
                <Trash2 className="w-3 h-3" />
                <span>{isZh ? '删除任务' : 'Delete task'}</span>
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
};
