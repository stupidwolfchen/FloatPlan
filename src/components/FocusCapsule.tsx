import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  PinOff,
  Play,
} from 'lucide-react';
import type {
  DrawerDockEdge,
  FocusState,
  InlineTaskAlert,
  PeriodicReminder,
  Settings,
  Task,
} from '../types';
import {
  clampEarYRatio,
  resolveEarContextMenuPosition,
  resolveEarDragState,
} from '../lib/earInteraction';
import { useImeGuard } from '../lib/ime';
import type { UnifiedCapturePayload } from './TaskCaptureBar';
import { LiveProgressBar, LiveTimerText } from './LiveTimerText';
import type { ResolvedLocale } from '../lib/i18n';

export interface FocusCapsuleProps {
  focusedTasks: Task[];
  todayPendingTasks?: Task[];
  todayAllTasks?: Task[];
  todayCompletedCount?: number;
  todayFocusedSec: number;
  presentationDnd?: boolean;
  dndExitSummary?: string | null;
  onDismissDndSummary?: () => void;
  onTogglePresentationDnd?: () => void;
  settings: Settings;
  locale: ResolvedLocale;
  activePeriodicReminder: PeriodicReminder | null;
  activeTaskAlert: InlineTaskAlert | null;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onDismissTaskAlert: () => void;
  onFocusAlertTask: (taskId: string) => void;
  onDeferAlertTask: (taskId: string) => void;
  onExpandPanel: () => void;
  onOpenCapsuleSettings?: () => void;
  onToggleFocus: (id: string) => void;
  onStopFocus: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onUndoComplete?: (id: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onUpdateEstimate?: (taskId: string, nextMin: number) => void;
  onSetFocusState: (id: string, state: FocusState) => void;
  onJumpToSource: (id: string) => void;
  rolloverHour?: number;
  logicalToday?: string;
  onQuickCreateAndFocus?: (payload: UnifiedCapturePayload) => Promise<void>;
  onTaskCompletedInCapsule?: () => void;
  embedded?: boolean;
  dockEdge?: DrawerDockEdge;
  yRatio?: number;
  onChangeYRatio?: (nextRatio: number) => void;
  onToggleDockEdge?: (nextEdge: DrawerDockEdge) => void;
  onUnpinToEar?: () => void;
}

const DRAG_THRESHOLD_PX = 5;
const STRIP_MENU_WIDTH = 188;
const STRIP_MENU_HEIGHT = 166;

function getEmbeddedBoundsElement(node: HTMLElement | null): HTMLElement | null {
  if (!node || typeof document === 'undefined') return null;
  return (
    (node.closest('.lp-desk-stage') as HTMLElement | null) ??
    (node.offsetParent as HTMLElement | null) ??
    document.documentElement
  );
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

export const FocusCapsule: React.FC<FocusCapsuleProps> = ({
  focusedTasks,
  todayPendingTasks = [],
  settings,
  locale,
  onExpandPanel,
  onToggleFocus,
  onToggleComplete,
  onTaskCompletedInCapsule,
  embedded = false,
  dockEdge,
  yRatio,
  onChangeYRatio,
  onToggleDockEdge,
  onUnpinToEar,
}) => {
  const isZh = locale === 'zh-CN';
  const resolvedDockEdge: DrawerDockEdge = dockEdge ?? settings.drawerDockEdge ?? 'right';
  const isLeft = resolvedDockEdge === 'left';
  const resolvedYRatio = clampEarYRatio(yRatio ?? settings.drawerYRatio ?? 0.42);
  const { isImeEvent } = useImeGuard();

  const activeTask = focusedTasks[0] ?? null;
  const isRunning = Boolean(activeTask && activeTask.focusStartedAt !== null);
  const nextPendingTask = useMemo(
    () =>
      activeTask
        ? null
        : (todayPendingTasks.find((t) => !t.deletedAt && t.status === 'pending') ?? null),
    [activeTask, todayPendingTasks],
  );

  const pillRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScreenY: number;
    startRatio: number;
    moved: boolean;
    snapTargetEdge: DrawerDockEdge | null;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPreview, setDragPreview] = useState<{
    offsetX: number;
    snapTargetEdge: DrawerDockEdge | null;
  }>({ offsetX: 0, snapTargetEdge: null });
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const rafId = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    });
    const onPointerDownOutside = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isImeEvent(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu(null);
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
      );
      if (items.length === 0) return;
      const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(activeIdx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(activeIdx - 1 + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', onPointerDownOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu, isImeEvent]);

  const stripOpacity = useMemo(() => {
    const raw = Number.isFinite(settings.capsuleOpacity) ? settings.capsuleOpacity : 0.96;
    return Math.max(0.55, Math.min(1, raw));
  }, [settings.capsuleOpacity]);

  const computeNativeDraggedRatio = (
    state: { startScreenY: number; startRatio: number },
    e: React.PointerEvent<HTMLDivElement>,
  ): number => {
    const availHeight =
      typeof window !== 'undefined' && window.screen?.availHeight ? window.screen.availHeight : 900;
    return clampEarYRatio(
      state.startRatio + (e.screenY - state.startScreenY) / Math.max(availHeight, 320),
      { snapCenter: true },
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScreenY: e.screenY,
      startRatio: resolvedYRatio,
      moved: false,
      snapTargetEdge: null,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors in synthetic events.
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = embedded ? e.clientY - state.startY : e.screenY - state.startScreenY;
    const dist = embedded ? Math.hypot(dx, dy) : Math.abs(dy);
    if (!state.moved && dist < DRAG_THRESHOLD_PX) return;
    if (!state.moved) {
      state.moved = true;
      setContextMenu(null);
      setDragging(true);
    }
    if (embedded) {
      const boundsEl = getEmbeddedBoundsElement(pillRef.current);
      const rect = boundsEl?.getBoundingClientRect() ?? {
        left: 0,
        width: typeof window !== 'undefined' ? window.innerWidth : 500,
        height: typeof window !== 'undefined' ? window.innerHeight : 760,
      };
      const drag = resolveEarDragState({
        dockEdge: resolvedDockEdge,
        startX: state.startX,
        startY: state.startY,
        startRatio: state.startRatio,
        clientX: e.clientX,
        clientY: e.clientY,
        stageRect: {
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
      });
      state.snapTargetEdge = drag.snapTargetEdge;
      setDragPreview({ offsetX: drag.offsetX, snapTargetEdge: drag.snapTargetEdge });
      onChangeYRatio?.(drag.yRatio);
      return;
    }
    onChangeYRatio?.(computeNativeDraggedRatio(state, e));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    const snapTarget = state?.snapTargetEdge ?? null;
    setDragging(false);
    setDragPreview({ offsetX: 0, snapTargetEdge: null });
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore.
    }
    if (!state) return;
    if (state.moved) {
      if (embedded) {
        const boundsEl = getEmbeddedBoundsElement(pillRef.current);
        const rect = boundsEl?.getBoundingClientRect() ?? {
          left: 0,
          width: typeof window !== 'undefined' ? window.innerWidth : 500,
          height: typeof window !== 'undefined' ? window.innerHeight : 760,
        };
        const drag = resolveEarDragState({
          dockEdge: resolvedDockEdge,
          startX: state.startX,
          startY: state.startY,
          startRatio: state.startRatio,
          clientX: e.clientX,
          clientY: e.clientY,
          stageRect: {
            left: rect.left,
            width: rect.width,
            height: rect.height,
          },
        });
        onChangeYRatio?.(drag.yRatio);
        if (snapTarget && snapTarget !== resolvedDockEdge) {
          onToggleDockEdge?.(snapTarget);
        }
      } else {
        onChangeYRatio?.(computeNativeDraggedRatio(state, e));
      }
      return;
    }
    if ((e.target as HTMLElement).closest('button')) return;
    onExpandPanel();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const boundsEl = embedded ? getEmbeddedBoundsElement(pillRef.current) : null;
    const rect = boundsEl?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: typeof window !== 'undefined' ? window.innerWidth : 400,
      height: typeof window !== 'undefined' ? window.innerHeight : 600,
    };
    const pos = resolveEarContextMenuPosition({
      clientX: e.clientX,
      clientY: e.clientY,
      menuWidth: STRIP_MENU_WIDTH,
      menuHeight: STRIP_MENU_HEIGHT,
      bounds: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      padding: 8,
    });
    setContextMenu(pos);
  };

  const handleComplete = (target: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleComplete(target.id);
    onTaskCompletedInCapsule?.();
  };

  const handleToggleFocus = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleFocus(taskId);
  };

  const handleUnpin = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUnpinToEar?.();
  };

  const handleExpand = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    onExpandPanel();
  };

  const edgeRoundClass = isLeft
    ? 'rounded-r-2xl rounded-l-none border-l-0'
    : 'rounded-l-2xl rounded-r-none border-r-0';

  const displayTask = activeTask ?? nextPendingTask;
  const isAllClear = !displayTask;
  const ExpandIcon = isLeft ? PanelLeftOpen : PanelRightOpen;

  const pillNode = (
    <div
      ref={pillRef}
      data-testid="pure-focus-capsule"
      data-dock-edge={resolvedDockEdge}
      className={`fp-bento-card group relative flex h-[38px] shrink-0 select-none items-center overflow-hidden ${edgeRoundClass} shadow-md ${
        dragging ? 'cursor-grabbing' : 'cursor-pointer'
      }`}
      style={{
        width: embedded ? 'min(288px, calc(100% - 8px))' : '288px',
        backgroundImage: isRunning
          ? 'radial-gradient(circle at 12% 14%, var(--fp-accent-soft), transparent 55%), radial-gradient(circle at 88% 86%, var(--fp-emerald-soft), transparent 55%)'
          : undefined,
        boxShadow: 'var(--glass-shadow)',
        opacity: stripOpacity,
        transform: dragging && dragPreview.offsetX !== 0
          ? `translateX(${dragPreview.offsetX}px)`
          : undefined,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStateRef.current = null;
        setDragging(false);
        setDragPreview({ offsetX: 0, snapTargetEdge: null });
      }}
      onContextMenu={handleContextMenu}
      role="region"
      aria-label={isZh ? '贴边盯紧横条' : 'Pinned edge focus strip'}
    >
      <div className="relative z-10 flex h-full w-full items-center gap-2 px-2.5">
        {/* Left Completion / Status Control */}
        {activeTask ? (
          <button
            type="button"
            onClick={(e) => handleComplete(activeTask, e)}
            aria-label={isZh ? `完成任务：${activeTask.title}` : `Complete task: ${activeTask.title}`}
            title={isZh ? '完成当前任务' : 'Complete current task'}
            className="group/chk relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{
              borderColor: 'var(--fp-border-strong)',
              backgroundColor: 'var(--fp-card-subtle)',
            }}
          >
            <span
              className="h-2 w-2 rounded-full transition-opacity group-hover/chk:opacity-0"
              style={{
                backgroundColor: isRunning
                  ? getPriorityDotColor(activeTask.priority)
                  : 'var(--fp-text-3)',
              }}
              aria-hidden="true"
            />
            <Check
              className="absolute h-3 w-3 opacity-0 transition-opacity group-hover/chk:opacity-100 group-focus-visible/chk:opacity-100"
              style={{ color: 'var(--fp-emerald)' }}
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </button>
        ) : nextPendingTask ? (
          <button
            type="button"
            onClick={(e) => handleComplete(nextPendingTask, e)}
            aria-label={
              isZh ? `完成任务：${nextPendingTask.title}` : `Complete task: ${nextPendingTask.title}`
            }
            title={isZh ? '完成任务' : 'Complete task'}
            className="group/chk relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{
              borderColor: 'var(--fp-border-strong)',
              backgroundColor: 'var(--fp-card-subtle)',
            }}
          >
            <span
              className="h-2 w-2 rounded-full transition-opacity group-hover/chk:opacity-0"
              style={{ backgroundColor: getPriorityDotColor(nextPendingTask.priority) }}
              aria-hidden="true"
            />
            <Check
              className="absolute h-3 w-3 opacity-0 transition-opacity group-hover/chk:opacity-100 group-focus-visible/chk:opacity-100"
              style={{ color: 'var(--fp-emerald)' }}
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </button>
        ) : (
          <Check
            className="ml-0.5 h-3.5 w-3.5 shrink-0"
            style={{ color: 'var(--fp-emerald)' }}
            strokeWidth={2.3}
            aria-hidden="true"
          />
        )}

        {/* Title & Status Region */}
        <div
          role="button"
          tabIndex={0}
          onClick={handleExpand}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleExpand();
            }
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
          title={displayTask ? displayTask.title : isZh ? '今日已清空' : 'All clear today'}
        >
          <span
            className="min-w-0 flex-1 truncate text-[12.5px] font-medium leading-none tracking-[-0.01em]"
            style={{ color: isAllClear ? 'var(--fp-text-2)' : 'var(--fp-text)' }}
          >
            {displayTask ? displayTask.title : isZh ? '今日已清空' : 'All clear today'}
          </span>

          {activeTask && isRunning && settings.showCapsuleTimer && (
            <LiveTimerText
              task={activeTask}
              mode="elapsed"
              className="shrink-0 text-[11px] font-semibold"
              title={isZh ? '已专注时长' : 'Elapsed focus time'}
            />
          )}

          {activeTask && !isRunning && (
            <span
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-none"
              style={{
                backgroundColor: 'var(--fp-amber-soft)',
                color: 'var(--fp-amber)',
              }}
            >
              {isZh ? '已暂停' : 'Paused'}
            </span>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-0.5">
          {activeTask && isRunning && (
            <button
              type="button"
              onClick={(e) => handleToggleFocus(activeTask.id, e)}
              aria-label={isZh ? '暂停专注' : 'Pause focus'}
              title={isZh ? '暂停' : 'Pause'}
              className="flex h-6 w-6 items-center justify-center rounded-lg opacity-0 transition-opacity duration-150 hover:bg-[var(--fp-card-subtle)] group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          )}

          {activeTask && !isRunning && (
            <button
              type="button"
              onClick={(e) => handleToggleFocus(activeTask.id, e)}
              aria-label={isZh ? '继续专注' : 'Resume focus'}
              title={isZh ? '继续专注' : 'Resume focus'}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
            >
              <Play className="h-3 w-3" />
            </button>
          )}

          {!activeTask && nextPendingTask && (
            <button
              type="button"
              onClick={(e) => handleToggleFocus(nextPendingTask.id, e)}
              aria-label={isZh ? '开始专注' : 'Start focus'}
              title={isZh ? '开始专注' : 'Start focus'}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
            >
              <Play className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            onClick={handleUnpin}
            aria-label={isZh ? '取消钉住，回到耳签' : 'Unpin to ear tab'}
            title={isZh ? '取消钉住，回到耳签' : 'Unpin to ear tab'}
            className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{ color: 'var(--fp-text-3)' }}
          >
            <PinOff className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleExpand}
            aria-label={isZh ? '展开抽屉' : 'Expand drawer'}
            title={isZh ? '展开抽屉' : 'Expand drawer'}
            className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <ExpandIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 2px Bottom Progress Rail */}
      {activeTask && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden">
          <LiveProgressBar
            task={activeTask}
            isUrgent={activeTask.priority === 'P0'}
            accentColor={isRunning ? 'var(--brand-primary)' : 'var(--fp-text-3)'}
            suppressAmbientShimmer={!isRunning}
          />
        </div>
      )}
    </div>
  );

  const snapPreviewNode =
    embedded && dragging && dragPreview.snapTargetEdge ? (
      <div
        data-testid="ear-snap-preview"
        aria-hidden="true"
        className={`pointer-events-none fixed inset-y-3 z-30 flex items-center ${
          dragPreview.snapTargetEdge === 'left' ? 'left-0 justify-start' : 'right-0 justify-end'
        }`}
      >
        <div
          className={`h-full w-[3px] ${
            dragPreview.snapTargetEdge === 'left' ? 'rounded-r-full' : 'rounded-l-full'
          }`}
          style={{ backgroundColor: 'var(--brand-primary)', opacity: 0.72 }}
        />
        <span
          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
            dragPreview.snapTargetEdge === 'left' ? 'ml-2' : 'mr-2'
          }`}
          style={{
            backgroundColor: 'var(--bg-surface-elevated)',
            borderColor: 'var(--border-focus)',
            color: 'var(--brand-text)',
            boxShadow: 'var(--glass-shadow)',
          }}
        >
          {dragPreview.snapTargetEdge === 'left'
            ? isZh
              ? '松开吸附左侧'
              : 'Release to dock left'
            : isZh
              ? '松开吸附右侧'
              : 'Release to dock right'}
        </span>
      </div>
    ) : null;

  const contextMenuNode = contextMenu ? (
    <div
      ref={menuRef}
      role="menu"
      data-testid="strip-context-menu"
      data-dock-edge={resolvedDockEdge}
      aria-label={isZh ? '盯紧横条菜单' : 'Focus strip menu'}
      className="fp-ear-menu-enter fp-bezel-surface fixed z-50 flex flex-col rounded-xl p-1.5"
      style={{
        left: `${contextMenu.x}px`,
        top: `${contextMenu.y}px`,
        width: `${STRIP_MENU_WIDTH}px`,
        backgroundColor: 'var(--bg-surface-elevated)',
        boxShadow: 'var(--glass-shadow)',
      }}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          onExpandPanel();
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '展开抽屉' : 'Expand drawer'}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          onUnpinToEar?.();
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '退回边缘耳签' : 'Unpin to ear tab'}</span>
        <PinOff className="h-3.5 w-3.5" style={{ color: 'var(--fp-text-3)' }} />
      </button>
      {onToggleDockEdge && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setContextMenu(null);
            onToggleDockEdge(isLeft ? 'right' : 'left');
          }}
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
          style={{ color: 'var(--fp-text)' }}
        >
          <span>{isLeft ? (isZh ? '贴靠至右侧' : 'Dock to right') : isZh ? '贴靠至左侧' : 'Dock to left'}</span>
          <ArrowLeftRight className="h-3.5 w-3.5" style={{ color: 'var(--fp-text-3)' }} />
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          onChangeYRatio?.(0.5);
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '垂直居中' : 'Center vertically'}</span>
      </button>
    </div>
  ) : null;

  if (embedded) {
    return (
      <>
        {snapPreviewNode}
        <div
          className={`fixed z-40 flex h-[48px] w-[min(296px,calc(100%-8px))] items-center ${
            isLeft ? 'left-0 justify-start' : 'right-0 justify-end'
          }`}
          style={{
            top: `${Math.round(resolvedYRatio * 100)}%`,
            transform: 'translateY(-50%)',
          }}
        >
          {pillNode}
        </div>
        {contextMenuNode}
      </>
    );
  }

  return (
    <>
      <div
        className={`flex h-screen w-screen items-center bg-transparent ${
          isLeft ? 'justify-start' : 'justify-end'
        }`}
      >
        {pillNode}
      </div>
      {contextMenuNode}
    </>
  );
};
