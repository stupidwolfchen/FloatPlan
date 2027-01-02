import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  Pin,
  Play,
  Plus,
} from 'lucide-react';
import type { DrawerDockEdge, Task } from '../types';
import { api, isTauriEnv } from '../lib/api';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import { getTaskElapsedSec } from '../lib/sorting';
import { LiveTimerText } from './LiveTimerText';

export interface EarTabProps {
  dockEdge: DrawerDockEdge;
  yRatio: number;
  todayRemainingCount: number;
  hoverOpen?: boolean;
  locale: ResolvedLocale;
  embedded?: boolean;
  activeTask?: Task | null;
  todayPendingTasks?: Task[];
  logicalToday?: string;
  rolloverHour?: number;
  showTimer?: boolean;
  onOpenDrawer: () => void;
  onChangeYRatio?: (nextRatio: number) => void;
  onToggleDockEdge?: (nextEdge: DrawerDockEdge) => void;
  onCompleteTask?: (task: Task) => void;
  onToggleFocus?: (taskId: string) => void;
  onDeferTask?: (task: Task, mode: '+1h' | 'tomorrow') => void;
  onQuickCreateTask?: (rawInput: string) => Promise<void>;
  onPinFocusStrip?: () => void;
}

const COMPACT_IDLE_W = 28;
const COMPACT_IDLE_H = 84;
const COMPACT_FOCUS_W = 34;
const COMPACT_FOCUS_H = 116;
const CARD_OPEN_W = 316;
const CARD_OPEN_H = 368;
const CARD_OPEN_QUICK_ADD_H = 388;

const HOVER_OPEN_DELAY_MS = 180;
const HOVER_CLOSE_GRACE_MS = 220;
const DRAG_THRESHOLD_PX = 5;

function clampYRatio(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0.12, Math.min(0.88, value));
}

function getPriorityDotColor(priority: Task['priority']): string {
  switch (priority) {
    case 'P0':
      return 'var(--fp-rose)';
    case 'P1':
      return 'var(--fp-amber)';
    case 'P2':
      return 'var(--brand-primary)';
    case 'P3':
    default:
      return 'var(--fp-emerald)';
  }
}

function formatCompactMinutes(elapsedSec: number): string {
  if (elapsedSec < 60) return '<1m';
  return `${Math.floor(elapsedSec / 60)}m`;
}

export const EarTab: React.FC<EarTabProps> = ({
  dockEdge,
  yRatio,
  todayRemainingCount,
  hoverOpen = false,
  locale,
  embedded = false,
  activeTask = null,
  todayPendingTasks = [],
  showTimer = true,
  onOpenDrawer,
  onChangeYRatio,
  onCompleteTask,
  onToggleFocus,
  onDeferTask,
  onQuickCreateTask,
  onPinFocusStrip,
}) => {
  const isZh = locale === 'zh-CN';
  const isLeft = dockEdge === 'left';
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startScreenY: number;
    startRatio: number;
    moved: boolean;
  } | null>(null);

  const [dragging, setDragging] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddFocused, setQuickAddFocused] = useState(false);
  const [quickAddValue, setQuickAddValue] = useState('');
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const { imeInputProps, isImeEvent } = useImeGuard();

  const validActiveTask =
    activeTask && !activeTask.deletedAt && activeTask.status === 'pending' ? activeTask : null;
  const isRunning = Boolean(validActiveTask && validActiveTask.focusStartedAt !== null);
  const isPaused = Boolean(validActiveTask && validActiveTask.focusStartedAt === null);

  const pendingList = useMemo(
    () => todayPendingTasks.filter((t) => !t.deletedAt && t.status === 'pending'),
    [todayPendingTasks],
  );

  const primaryTask = validActiveTask ?? pendingList[0] ?? null;
  const primaryIsRunning = Boolean(primaryTask && primaryTask.isFocused && primaryTask.focusStartedAt !== null);
  const primaryIsPaused = Boolean(primaryTask && primaryTask.isFocused && primaryTask.focusStartedAt === null);

  const secondaryTasks = useMemo(
    () => pendingList.filter((t) => t.id !== primaryTask?.id).slice(0, 5),
    [pendingList, primaryTask?.id],
  );

  const clearOpenTimer = () => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
  };

  const clearCloseTimer = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const clearTimers = () => {
    clearOpenTimer();
    clearCloseTimer();
  };

  useEffect(() => clearTimers, []);

  // Refresh compact elapsed minutes every 15s while actively focusing
  useEffect(() => {
    setNowTick(new Date());
    if (!isRunning) return;
    const id = window.setInterval(() => setNowTick(new Date()), 15_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNowTick(new Date());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, validActiveTask?.focusStartedAt, validActiveTask?.actualSec]);

  // Keep native Tauri ear window size & activating mode synced with card/quick-add state
  useEffect(() => {
    if (embedded || !isTauriEnv()) return;
    if (cardOpen) {
      const quickActive = quickAddOpen || quickAddFocused;
      const targetHeight = quickActive ? CARD_OPEN_QUICK_ADD_H : CARD_OPEN_H;
      void api.setEarSurfaceLayout(CARD_OPEN_W, targetHeight, quickActive).catch(() => {});
      return;
    }
    const compactW = isRunning ? COMPACT_FOCUS_W : COMPACT_IDLE_W;
    const compactH = isRunning ? COMPACT_FOCUS_H : COMPACT_IDLE_H;
    void api.setEarSurfaceLayout(compactW, compactH, false).catch(() => {});
  }, [cardOpen, quickAddOpen, quickAddFocused, isRunning, embedded]);

  // Focus inline quick-add input after switching the surface interactive
  useEffect(() => {
    if (!quickAddOpen || !cardOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      quickInputRef.current?.focus();
    });
    const retryId =
      !embedded && isTauriEnv()
        ? window.setTimeout(() => {
            quickInputRef.current?.focus();
          }, 60)
        : null;
    return () => {
      window.cancelAnimationFrame(rafId);
      if (retryId !== null) window.clearTimeout(retryId);
    };
  }, [quickAddOpen, cardOpen, embedded]);

  // IME-guarded Escape handling while card is open
  useEffect(() => {
    if (!cardOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isImeEvent(e)) return;
      e.preventDefault();
      if (quickAddOpen) {
        setQuickAddOpen(false);
        setQuickAddFocused(false);
      } else {
        setCardOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cardOpen, quickAddOpen, isImeEvent]);

  // Collapse quick card when clicking outside in embedded mode
  useEffect(() => {
    if (!embedded || !cardOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        if (quickAddOpen || quickAddFocused) return;
        clearTimers();
        setCardOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [embedded, cardOpen, quickAddOpen, quickAddFocused]);

  const elapsedSec = validActiveTask ? getTaskElapsedSec(validActiveTask, nowTick) : 0;
  const compactElapsedLabel = formatCompactMinutes(elapsedSec);

  const progressRatio = useMemo(() => {
    if (!validActiveTask) return 0;
    if (validActiveTask.subtasks.length > 0) {
      const done = validActiveTask.subtasks.filter((s) => s.completed).length;
      return Math.min(1, done / validActiveTask.subtasks.length);
    }
    if (validActiveTask.estimatedMin && validActiveTask.estimatedMin > 0) {
      return Math.min(1, elapsedSec / (validActiveTask.estimatedMin * 60));
    }
    return isRunning ? 0.35 : 0;
  }, [validActiveTask, elapsedSec, isRunning]);

  const scheduleCloseCard = () => {
    if (quickAddOpen || quickAddFocused || dragging) return;
    clearCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null;
      setCardOpen(false);
    }, HOVER_CLOSE_GRACE_MS);
  };

  const handleContainerPointerEnter = () => {
    clearCloseTimer();
  };

  const handleContainerPointerLeave = () => {
    clearOpenTimer();
    if (cardOpen) {
      scheduleCloseCard();
    }
  };

  const handleEarPointerEnter = () => {
    clearCloseTimer();
    if (!hoverOpen || dragging || cardOpen) return;
    clearOpenTimer();
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      setCardOpen(true);
    }, HOVER_OPEN_DELAY_MS);
  };

  const handleEarContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    clearTimers();
    setCardOpen(true);
  };

  const handleOpenDrawerClick = () => {
    clearTimers();
    onOpenDrawer();
  };

  const handlePinClick = () => {
    clearTimers();
    setQuickAddOpen(false);
    setQuickAddFocused(false);
    onPinFocusStrip?.();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    clearOpenTimer();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startScreenY: e.screenY,
      startRatio: yRatio,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors in synthetic test events.
    }
  };

  const computeDraggedRatio = (
    state: { startY: number; startScreenY: number; startRatio: number },
    e: React.PointerEvent<HTMLButtonElement>,
  ): number => {
    if (embedded) {
      return clampYRatio(
        state.startRatio + (e.clientY - state.startY) / Math.max(window.innerHeight, 320),
      );
    }
    const availHeight =
      typeof window !== 'undefined' && window.screen?.availHeight ? window.screen.availHeight : 900;
    return clampYRatio(
      state.startRatio + (e.screenY - state.startScreenY) / Math.max(availHeight, 320),
    );
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dy = embedded ? e.clientY - state.startY : e.screenY - state.startScreenY;
    if (!state.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
    if (!state.moved) {
      state.moved = true;
      setDragging(true);
    }
    onChangeYRatio?.(computeDraggedRatio(state, e));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore.
    }
    if (!state) return;
    if (state.moved) {
      onChangeYRatio?.(computeDraggedRatio(state, e));
      return;
    }
    handleOpenDrawerClick();
  };

  const handleQuickAddToggle = () => {
    if (quickAddOpen) {
      setQuickAddOpen(false);
      setQuickAddFocused(false);
    } else {
      clearCloseTimer();
      setQuickAddOpen(true);
    }
  };

  const handleQuickAddSubmit = async () => {
    const trimmed = quickAddValue.trim();
    if (!trimmed || quickSubmitting || !onQuickCreateTask) return;
    setQuickSubmitting(true);
    try {
      await onQuickCreateTask(trimmed);
      setQuickAddValue('');
      setQuickAddOpen(false);
      setQuickAddFocused(false);
    } finally {
      setQuickSubmitting(false);
    }
  };

  const roundedClass = isLeft
    ? 'rounded-r-[14px] rounded-l-none border-l-0'
    : 'rounded-l-[14px] rounded-r-none border-r-0';

  const countLabel = todayRemainingCount > 99 ? '99+' : String(Math.max(0, todayRemainingCount));
  const ariaLabel = isZh
    ? isRunning && validActiveTask
      ? `专注中：${validActiveTask.title}，已 ${compactElapsedLabel}，今日剩余 ${todayRemainingCount} 项`
      : todayRemainingCount > 0
        ? `展开微澜待办抽屉，今日剩余 ${todayRemainingCount} 项`
        : '展开微澜待办抽屉，今日已清空'
    : isRunning && validActiveTask
      ? `Focusing: ${validActiveTask.title}, ${compactElapsedLabel} elapsed, ${todayRemainingCount} remaining today`
      : todayRemainingCount > 0
        ? `Open FloatPlan drawer, ${todayRemainingCount} tasks remaining today`
        : 'Open FloatPlan drawer, all done today';

  const statusLabel = primaryIsRunning
    ? isZh
      ? '专注中'
      : 'Focusing'
    : primaryIsPaused
      ? isZh
        ? '已暂停'
        : 'Paused'
      : primaryTask
        ? isZh
          ? '下一条待办'
          : 'Up next'
        : isZh
          ? '今日已清空'
          : 'All clear';

  const statusDotColor = primaryIsRunning
    ? 'var(--fp-emerald)'
    : primaryIsPaused
      ? 'var(--fp-amber)'
      : primaryTask
        ? 'var(--brand-primary)'
        : 'var(--fp-emerald)';

  const earButton = (
    <button
      type="button"
      data-testid="ear-tab"
      onPointerEnter={handleEarPointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStateRef.current = null;
        setDragging(false);
      }}
      onContextMenu={handleEarContextMenu}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpenDrawerClick();
        }
      }}
      title={ariaLabel}
      aria-label={ariaLabel}
      className={`group relative flex shrink-0 select-none flex-col items-center justify-center overflow-hidden border ${roundedClass} transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] ${
        isRunning ? 'h-[116px] w-[34px] gap-1.5' : 'h-[84px] w-[28px] gap-2'
      } ${dragging ? 'cursor-grabbing' : 'cursor-pointer'} ${
        isLeft ? 'hover:translate-x-[2px]' : 'hover:-translate-x-[2px]'
      }`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
        boxShadow: 'var(--glass-shadow)',
      }}
    >
      {isRunning ? (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-2 w-[2px] overflow-hidden rounded-full ${
              isLeft ? 'right-0' : 'left-0'
            }`}
            style={{ backgroundColor: 'var(--fp-border)' }}
          >
            <span
              className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-700"
              style={{
                height: `${Math.max(8, Math.round(progressRatio * 100))}%`,
                backgroundColor: 'var(--fp-emerald)',
              }}
            />
          </span>

          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full animate-pulse motion-reduce:animate-none"
            style={{ backgroundColor: 'var(--fp-emerald)' }}
          />
          <span
            className="font-mono text-[9.5px] font-semibold leading-none tracking-tight tabular-nums"
            style={{ color: 'var(--fp-emerald)' }}
          >
            {compactElapsedLabel}
          </span>
          <span
            aria-hidden="true"
            className="h-px w-3"
            style={{ backgroundColor: 'var(--fp-border-strong)' }}
          />
          {todayRemainingCount > 0 ? (
            <span
              className="font-mono text-[11px] font-semibold leading-none tabular-nums"
              style={{ color: 'var(--fp-text)' }}
            >
              {countLabel}
            </span>
          ) : (
            <Check
              className="h-3.5 w-3.5"
              style={{ color: 'var(--fp-emerald)' }}
              strokeWidth={2.2}
              aria-hidden="true"
            />
          )}
        </>
      ) : (
        <>
          {isPaused && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'var(--fp-amber)' }}
            />
          )}
          <span
            aria-hidden="true"
            className={`${isPaused ? 'h-5' : 'h-6'} w-[3px] rounded-full transition-opacity duration-150 group-hover:opacity-100`}
            style={{
              backgroundColor: 'var(--brand-primary)',
              opacity: todayRemainingCount > 0 ? 0.92 : 0.45,
            }}
          />
          {todayRemainingCount > 0 ? (
            <span
              className="font-mono text-[11px] font-semibold leading-none tabular-nums"
              style={{ color: 'var(--fp-text)' }}
            >
              {countLabel}
            </span>
          ) : (
            <Check
              className="h-3.5 w-3.5"
              style={{ color: 'var(--fp-emerald)' }}
              strokeWidth={2.2}
              aria-hidden="true"
            />
          )}
        </>
      )}
    </button>
  );

  const ExpandIcon = isLeft ? PanelLeftOpen : PanelRightOpen;

  const quickCard = cardOpen ? (
    <div
      data-testid="ear-quick-card"
      className="fp-bento-card w-[272px] max-w-[272px] shrink-0 space-y-2 rounded-2xl p-2.5 shadow-lg overflow-hidden"
      style={{
        backgroundColor: 'var(--fp-card)',
        boxShadow: 'var(--glass-shadow)',
        maxHeight: quickAddOpen || quickAddFocused ? '380px' : '360px',
      }}
      role="region"
      aria-label={isZh ? '耳签快捷操作卡' : 'Ear tab quick actions'}
    >
      {/* Top Focus Hero Sub-block */}
      <div
        className="space-y-1.5 rounded-xl p-2"
        style={{
          backgroundColor: 'var(--fp-card-subtle)',
          backgroundImage:
            'radial-gradient(circle at 12% 14%, var(--fp-accent-soft), transparent 55%), radial-gradient(circle at 88% 86%, var(--fp-emerald-soft), transparent 55%)',
        }}
      >
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                primaryIsRunning ? 'animate-pulse motion-reduce:animate-none' : ''
              }`}
              style={{ backgroundColor: statusDotColor }}
            />
            <span
              className="truncate text-[12px] font-semibold tracking-tight"
              style={{ color: 'var(--fp-text)' }}
            >
              {statusLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={handleQuickAddToggle}
              aria-label={isZh ? '快速记一条' : 'Quick add task'}
              title={isZh ? '快速记一条' : 'Quick add task'}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{
                color: quickAddOpen ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                backgroundColor: quickAddOpen ? 'var(--fp-card)' : undefined,
              }}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handlePinClick}
              aria-label={isZh ? '钉住当前任务横条' : 'Pin focus strip'}
              title={isZh ? '钉住当前任务横条' : 'Pin focus strip'}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenDrawerClick}
              aria-label={isZh ? '展开主面板' : 'Expand main panel'}
              title={isZh ? '展开主面板' : 'Expand main panel'}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <ExpandIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Quick-Add Input */}
        {quickAddOpen && (
          <input
            ref={quickInputRef}
            data-testid="ear-quick-add-input"
            type="text"
            value={quickAddValue}
            disabled={quickSubmitting}
            onChange={(e) => setQuickAddValue(e.target.value)}
            onFocus={() => setQuickAddFocused(true)}
            onBlur={() => setQuickAddFocused(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (isImeEvent(e)) return;
                e.preventDefault();
                void handleQuickAddSubmit();
              } else if (e.key === 'Escape') {
                if (isImeEvent(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setQuickAddOpen(false);
                setQuickAddFocused(false);
              }
            }}
            {...imeInputProps}
            placeholder={
              isZh ? '快速记一条（支持 15:00 / #标签）…' : 'Quick add (supports 15:00 / #tag)…'
            }
            className="w-full select-text rounded-xl border px-2.5 py-1.5 text-[12px] leading-tight outline-none transition-colors focus:border-[var(--fp-border-focus)]"
            style={{
              backgroundColor: 'var(--fp-input-bg)',
              borderColor: 'var(--fp-border)',
              color: 'var(--fp-text)',
            }}
          />
        )}

        {/* Primary Task Block */}
        <div
          className="rounded-xl px-2.5 py-2"
          style={{ backgroundColor: 'var(--fp-card)' }}
        >
          {primaryTask ? (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenDrawerClick}
                  className="flex min-w-0 flex-1 items-start gap-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] rounded-md"
                  title={primaryTask.title}
                >
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: getPriorityDotColor(primaryTask.priority) }}
                  />
                  <span
                    className="line-clamp-2 min-w-0 flex-1 text-[12.5px] font-medium leading-snug"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {primaryTask.title}
                  </span>
                </button>

                {primaryIsRunning && showTimer ? (
                  <LiveTimerText
                    task={primaryTask}
                    mode="elapsed"
                    className="shrink-0 text-[11px] font-semibold"
                    title={isZh ? '已专注时长' : 'Elapsed focus time'}
                  />
                ) : primaryIsPaused ? (
                  <span
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-none"
                    style={{
                      backgroundColor: 'var(--fp-amber-soft)',
                      color: 'var(--fp-amber)',
                    }}
                  >
                    {isZh ? '已暂停' : 'Paused'}
                  </span>
                ) : null}
              </div>

              {/* 1-Click Primary Actions */}
              <div className="flex items-center justify-between gap-1 pt-0.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onCompleteTask?.(primaryTask)}
                    aria-label={isZh ? `完成：${primaryTask.title}` : `Complete: ${primaryTask.title}`}
                    title={isZh ? '完成' : 'Complete'}
                    className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                    style={{
                      backgroundColor: 'var(--fp-emerald-soft)',
                      color: 'var(--fp-emerald)',
                    }}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.4} />
                    <span>{isZh ? '完成' : 'Done'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFocus?.(primaryTask.id)}
                    aria-label={
                      primaryIsRunning
                        ? isZh
                          ? '暂停专注'
                          : 'Pause focus'
                        : isZh
                          ? '开始专注'
                          : 'Start focus'
                    }
                    title={
                      primaryIsRunning
                        ? isZh
                          ? '暂停'
                          : 'Pause'
                        : primaryIsPaused
                          ? isZh
                            ? '继续'
                            : 'Resume'
                          : isZh
                            ? '专注'
                            : 'Focus'
                    }
                    className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                    style={{
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    {primaryIsRunning ? (
                      <>
                        <Pause className="h-3 w-3" />
                        <span>{isZh ? '暂停' : 'Pause'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        <span>{primaryIsPaused ? (isZh ? '继续' : 'Resume') : isZh ? '专注' : 'Focus'}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onDeferTask?.(primaryTask, '+1h')}
                    aria-label={isZh ? '推迟 1 小时' : 'Defer 1 hour'}
                    title={isZh ? '推迟 1 小时' : 'Defer 1 hour'}
                    className="inline-flex h-6 items-center rounded-lg px-1.5 font-mono text-[10.5px] font-medium tabular-nums transition-colors hover:bg-[var(--fp-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                      color: 'var(--fp-text-2)',
                    }}
                  >
                    +1h
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeferTask?.(primaryTask, 'tomorrow')}
                    aria-label={isZh ? '顺延到明天' : 'Defer to tomorrow'}
                    title={isZh ? '顺延到明天' : 'Defer to tomorrow'}
                    className="inline-flex h-6 items-center rounded-lg px-1.5 text-[10.5px] font-medium transition-colors hover:bg-[var(--fp-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                      color: 'var(--fp-text-2)',
                    }}
                  >
                    {isZh ? '明天' : 'Tmrw'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 py-1">
              <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--fp-emerald)' }} strokeWidth={2.2} />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium leading-tight" style={{ color: 'var(--fp-text)' }}>
                  {isZh ? '今日已清空' : 'All clear today'}
                </div>
                <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                  {isZh ? '点右上角 + 随时记一条' : 'Use + above to add a task'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Quick Task List */}
      {secondaryTasks.length > 0 && (
        <div className="space-y-1 overflow-y-auto fp-scroll" style={{ maxHeight: '196px' }}>
          {secondaryTasks.map((task) => (
            <div
              key={task.id}
              className="group/row flex items-center gap-2 rounded-xl bg-[var(--fp-card-subtle)] px-2 py-1.5 transition-colors hover:bg-[var(--fp-card-hover)]"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: getPriorityDotColor(task.priority) }}
              />
              <span
                className="min-w-0 flex-1 truncate text-[12px] font-medium"
                style={{ color: 'var(--fp-text)' }}
                title={task.title}
              >
                {task.title}
              </span>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onCompleteTask?.(task)}
                  aria-label={isZh ? `完成：${task.title}` : `Complete: ${task.title}`}
                  title={isZh ? '完成' : 'Complete'}
                  className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-emerald-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <Check className="h-3 w-3" strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFocus?.(task.id)}
                  aria-label={isZh ? `专注：${task.title}` : `Focus: ${task.title}`}
                  title={isZh ? '开始专注' : 'Start focus'}
                  className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <Play className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  ) : null;

  const dockContent = (
    <div
      ref={rootRef}
      onPointerEnter={handleContainerPointerEnter}
      onPointerLeave={handleContainerPointerLeave}
      className={`flex items-center gap-2 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}
    >
      {earButton}
      {quickCard}
    </div>
  );

  if (embedded) {
    return (
      <div
        className={`fixed z-40 ${isLeft ? 'left-0' : 'right-0'}`}
        style={{
          top: `${Math.round(clampYRatio(yRatio) * 100)}%`,
          transform: 'translateY(-50%)',
        }}
      >
        {dockContent}
      </div>
    );
  }

  return (
    <div
      className={`flex h-screen w-screen items-center ${isLeft ? 'justify-start' : 'justify-end'} bg-transparent`}
    >
      {dockContent}
    </div>
  );
};
