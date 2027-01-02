import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  PanelLeftOpen,
  PanelRightOpen,
  Pause,
  Pin,
  Play,
  Plus,
  Send,
} from 'lucide-react';
import type { DrawerDockEdge, Task } from '../types';
import { api, isTauriEnv } from '../lib/api';
import {
  clampEarYRatio,
  resolveEarCardVerticalAlign,
  resolveEarContextMenuPosition,
  resolveEarDragState,
} from '../lib/earInteraction';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import { formatShortcutDisplay } from '../lib/shortcuts';
import { getTaskElapsedSec } from '../lib/sorting';
import { useAnimatedPresence } from '../lib/useAnimatedPresence';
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
  shortcutToggleMode?: string;
  shortcutQuickCapture?: string;
  hoverPreviewNonce?: number;
  onConsumeHoverPreview?: () => void;
  onOpenDrawer: () => void;
  onChangeYRatio?: (nextRatio: number) => void;
  onToggleDockEdge?: (nextEdge: DrawerDockEdge) => void;
  onToggleHoverOpen?: (next: boolean) => void;
  onOpenQuickCapture?: () => void;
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
const CARD_OPEN_W = 324;
const CARD_OPEN_H = 382;
const CARD_OPEN_QUICK_ADD_H = 408;

const HOVER_OPEN_DELAY_MS = 140;
const HOVER_CLOSE_GRACE_MS = 260;
const DRAG_THRESHOLD_PX = 5;
const CARD_EXIT_DURATION_MS = 140;
const CONTEXT_MENU_WIDTH = 224;
const CONTEXT_MENU_HEIGHT = 278;

type EarInteractionKind =
  | 'card-open'
  | 'card-close'
  | 'edge-switch'
  | 'quick-action'
  | 'context-menu'
  | 'quick-add-focus';

function emitEarInteraction(kind: EarInteractionKind, interactive: boolean, detail?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent('floatplan-ear-interaction', {
        detail: { kind, interactive, detail },
      }),
    );
  } catch {
    // Ignore in non-DOM test environments.
  }
}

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
  shortcutToggleMode = 'Alt+M',
  shortcutQuickCapture = 'Alt+N',
  hoverPreviewNonce = 0,
  onConsumeHoverPreview,
  onOpenDrawer,
  onChangeYRatio,
  onToggleDockEdge,
  onToggleHoverOpen,
  onOpenQuickCapture,
  onCompleteTask,
  onToggleFocus,
  onDeferTask,
  onQuickCreateTask,
  onPinFocusStrip,
}) => {
  const isZh = locale === 'zh-CN';
  const isLeft = dockEdge === 'left';
  const safeYRatio = clampEarYRatio(yRatio);
  const quickInputId = useId();

  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const snapSettleTimerRef = useRef<number | null>(null);
  const badgeBumpTimerRef = useRef<number | null>(null);
  const prevCountRef = useRef<number>(todayRemainingCount);
  const previewPinnedRef = useRef(false);
  const lastPreviewNonceRef = useRef(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const earBtnRef = useRef<HTMLButtonElement | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);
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
    snappedToCenter: boolean;
  }>({ offsetX: 0, snapTargetEdge: null, snappedToCenter: false });
  const [snapSettling, setSnapSettling] = useState(false);
  const [badgeBump, setBadgeBump] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddFocused, setQuickAddFocused] = useState(false);
  const [quickAddValue, setQuickAddValue] = useState('');
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [cardFeedback, setCardFeedback] = useState<{
    text: string;
    tone: 'success' | 'info';
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const cardPresence = useAnimatedPresence(cardOpen, CARD_EXIT_DURATION_MS);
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
  const primaryIsRunning = Boolean(
    primaryTask && primaryTask.isFocused && primaryTask.focusStartedAt !== null,
  );
  const primaryIsPaused = Boolean(
    primaryTask && primaryTask.isFocused && primaryTask.focusStartedAt === null,
  );

  const secondaryTasks = useMemo(
    () => pendingList.filter((t) => t.id !== primaryTask?.id).slice(0, 5),
    [pendingList, primaryTask?.id],
  );

  const clearOpenTimer = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
  }, [clearCloseTimer, clearOpenTimer]);

  const showFeedback = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setCardFeedback({ text, tone });
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setCardFeedback(null);
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
      if (snapSettleTimerRef.current !== null) window.clearTimeout(snapSettleTimerRef.current);
      if (badgeBumpTimerRef.current !== null) window.clearTimeout(badgeBumpTimerRef.current);
    };
  }, [clearTimers]);

  // Brief tactile bump on count update after quick add / completion
  useEffect(() => {
    if (prevCountRef.current === todayRemainingCount) return;
    prevCountRef.current = todayRemainingCount;
    setBadgeBump(true);
    if (badgeBumpTimerRef.current !== null) {
      window.clearTimeout(badgeBumpTimerRef.current);
    }
    badgeBumpTimerRef.current = window.setTimeout(() => {
      badgeBumpTimerRef.current = null;
      setBadgeBump(false);
    }, 210);
  }, [todayRemainingCount]);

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

  // Keep native Tauri ear window size & activating mode synced with card/quick-add/menu state
  useEffect(() => {
    if (embedded || !isTauriEnv()) return;
    if (cardOpen || contextMenu !== null) {
      const quickActive = quickAddOpen || quickAddFocused || contextMenu !== null;
      const targetHeight = quickActive ? CARD_OPEN_QUICK_ADD_H : CARD_OPEN_H;
      void api.setEarSurfaceLayout(CARD_OPEN_W, targetHeight, quickActive).catch(() => {});
      return;
    }
    const compactW = isRunning ? COMPACT_FOCUS_W : COMPACT_IDLE_W;
    const compactH = isRunning ? COMPACT_FOCUS_H : COMPACT_IDLE_H;
    void api.setEarSurfaceLayout(compactW, compactH, false).catch(() => {});
  }, [cardOpen, contextMenu, quickAddOpen, quickAddFocused, isRunning, embedded]);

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

  // Emit interactive vs passive focus state to landing mock desktop
  useEffect(() => {
    if (!embedded) return;
    const interactive = quickAddOpen || quickAddFocused || contextMenu !== null;
    if (interactive) {
      emitEarInteraction(
        contextMenu !== null ? 'context-menu' : 'quick-add-focus',
        true,
      );
    } else if (cardOpen) {
      emitEarInteraction('card-open', false);
    } else {
      emitEarInteraction('card-close', false);
    }
  }, [cardOpen, contextMenu, embedded, quickAddFocused, quickAddOpen]);

  // Focus first item when context menu opens & handle menu keyboard navigation
  useEffect(() => {
    if (!contextMenu) return;
    const rafId = window.requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      first?.focus();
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
        earBtnRef.current?.focus();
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
        const next = activeIdx < 0 ? 0 : (activeIdx + 1) % items.length;
        items[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = activeIdx < 0 ? items.length - 1 : (activeIdx - 1 + items.length) % items.length;
        items[prev]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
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

  // Open quick card immediately and keep pinned when triggered from an external demo button
  useEffect(() => {
    if (!hoverPreviewNonce || hoverPreviewNonce <= 0) {
      lastPreviewNonceRef.current = 0;
      return;
    }
    if (hoverPreviewNonce === lastPreviewNonceRef.current) return;
    lastPreviewNonceRef.current = hoverPreviewNonce;
    clearTimers();
    setContextMenu(null);
    previewPinnedRef.current = true;
    setCardOpen(true);
    onConsumeHoverPreview?.();
  }, [clearTimers, hoverPreviewNonce, onConsumeHoverPreview]);

  // IME-guarded Escape handling while card is open (and menu is closed)
  useEffect(() => {
    if (!cardOpen || contextMenu !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isImeEvent(e)) return;
      if (document.querySelector('[role="dialog"]:not([aria-hidden="true"])')) return;
      e.preventDefault();
      if (quickAddOpen) {
        setQuickAddOpen(false);
        setQuickAddFocused(false);
      } else {
        previewPinnedRef.current = false;
        setCardOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cardOpen, contextMenu, quickAddOpen, isImeEvent]);

  // Collapse quick card when clicking outside in embedded mode
  useEffect(() => {
    if (!embedded || !cardOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (target.closest?.('[data-ear-hover-demo-trigger]')) return;
      if (menuRef.current?.contains(target)) return;
      if (rootRef.current && !rootRef.current.contains(target)) {
        if (quickAddOpen || quickAddFocused || contextMenu !== null) return;
        previewPinnedRef.current = false;
        clearTimers();
        setCardOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [embedded, cardOpen, quickAddOpen, quickAddFocused, contextMenu, clearTimers]);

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
    if (quickAddOpen || quickAddFocused || contextMenu !== null || dragging) return;
    clearCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null;
      setCardOpen(false);
    }, HOVER_CLOSE_GRACE_MS);
  };

  const handleContainerPointerEnter = () => {
    clearCloseTimer();
    previewPinnedRef.current = false;
  };

  const handleContainerPointerLeave = () => {
    clearOpenTimer();
    if (cardOpen && !previewPinnedRef.current) {
      scheduleCloseCard();
    }
  };

  const handleEarPointerEnter = () => {
    clearCloseTimer();
    if (!hoverOpen || dragging || cardOpen || contextMenu !== null) return;
    clearOpenTimer();
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      setCardOpen(true);
    }, HOVER_OPEN_DELAY_MS);
  };

  const openContextMenuAt = (clientX: number, clientY: number) => {
    clearTimers();
    const boundsEl = embedded ? getEmbeddedBoundsElement(rootRef.current) : null;
    const rect = boundsEl?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: typeof window !== 'undefined' ? window.innerWidth : 400,
      height: typeof window !== 'undefined' ? window.innerHeight : 600,
    };
    const pos = resolveEarContextMenuPosition({
      clientX,
      clientY,
      menuWidth: Math.min(CONTEXT_MENU_WIDTH, Math.max(180, rect.width - 16)),
      menuHeight: CONTEXT_MENU_HEIGHT,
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

  const handleEarContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenuAt(e.clientX, e.clientY);
  };

  const handleOpenDrawerClick = () => {
    previewPinnedRef.current = false;
    clearTimers();
    setContextMenu(null);
    onOpenDrawer();
  };

  const triggerEdgeSwitch = (nextEdge: DrawerDockEdge) => {
    if (nextEdge === dockEdge) return;
    clearTimers();
    setContextMenu(null);
    onToggleDockEdge?.(nextEdge);
    setSnapSettling(true);
    if (snapSettleTimerRef.current !== null) {
      window.clearTimeout(snapSettleTimerRef.current);
    }
    snapSettleTimerRef.current = window.setTimeout(() => {
      snapSettleTimerRef.current = null;
      setSnapSettling(false);
    }, 220);
    emitEarInteraction('edge-switch', false, nextEdge);
    showFeedback(
      isZh
        ? nextEdge === 'left'
          ? '已贴靠左侧边缘'
          : '已贴靠右侧边缘'
        : nextEdge === 'left'
          ? 'Docked to left edge'
          : 'Docked to right edge',
      'info',
    );
  };

  const handlePinClick = () => {
    clearTimers();
    setContextMenu(null);
    setQuickAddOpen(false);
    setQuickAddFocused(false);
    onPinFocusStrip?.();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    clearOpenTimer();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScreenY: e.screenY,
      startRatio: safeYRatio,
      moved: false,
      snapTargetEdge: null,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors in synthetic test events.
    }
  };

  const computeNativeDraggedRatio = (
    state: { startScreenY: number; startRatio: number },
    e: React.PointerEvent<HTMLButtonElement>,
  ): number => {
    const availHeight =
      typeof window !== 'undefined' && window.screen?.availHeight ? window.screen.availHeight : 900;
    return clampEarYRatio(
      state.startRatio + (e.screenY - state.startScreenY) / Math.max(availHeight, 320),
      { snapCenter: true },
    );
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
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
      const boundsEl = getEmbeddedBoundsElement(rootRef.current);
      const rect = boundsEl?.getBoundingClientRect() ?? {
        left: 0,
        width: typeof window !== 'undefined' ? window.innerWidth : 500,
        height: typeof window !== 'undefined' ? window.innerHeight : 760,
      };
      const drag = resolveEarDragState({
        dockEdge,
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
      setDragPreview({
        offsetX: drag.offsetX,
        snapTargetEdge: drag.snapTargetEdge,
        snappedToCenter: drag.snappedToCenter,
      });
      onChangeYRatio?.(drag.yRatio);
      return;
    }

    onChangeYRatio?.(computeNativeDraggedRatio(state, e));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    const snapTarget = state?.snapTargetEdge ?? null;
    setDragging(false);
    setDragPreview({ offsetX: 0, snapTargetEdge: null, snappedToCenter: false });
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
        const boundsEl = getEmbeddedBoundsElement(rootRef.current);
        const rect = boundsEl?.getBoundingClientRect() ?? {
          left: 0,
          width: typeof window !== 'undefined' ? window.innerWidth : 500,
          height: typeof window !== 'undefined' ? window.innerHeight : 760,
        };
        const drag = resolveEarDragState({
          dockEdge,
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
        if (snapTarget && snapTarget !== dockEdge) {
          triggerEdgeSwitch(snapTarget);
        }
      } else {
        onChangeYRatio?.(computeNativeDraggedRatio(state, e));
      }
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
      setCardOpen(true);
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
      emitEarInteraction('quick-action', false, 'quick-create');
      showFeedback(isZh ? '已加入今日待办' : 'Added to today', 'success');
    } finally {
      setQuickSubmitting(false);
    }
  };

  const handleCompleteAction = (task: Task) => {
    onCompleteTask?.(task);
    emitEarInteraction('quick-action', false, 'complete');
    showFeedback(isZh ? '已完成该任务' : 'Task completed', 'success');
  };

  const handleFocusAction = (task: Task) => {
    const wasRunning = task.isFocused && task.focusStartedAt !== null;
    onToggleFocus?.(task.id);
    emitEarInteraction('quick-action', false, wasRunning ? 'pause' : 'focus');
    showFeedback(
      wasRunning
        ? isZh
          ? '已暂停专注'
          : 'Focus paused'
        : isZh
          ? '已开始专注'
          : 'Focus started',
      'info',
    );
  };

  const handleDeferAction = (task: Task, mode: '+1h' | 'tomorrow') => {
    onDeferTask?.(task, mode);
    emitEarInteraction('quick-action', false, mode);
    showFeedback(
      mode === '+1h'
        ? isZh
          ? '已推迟 1 小时'
          : 'Deferred 1 hour'
        : isZh
          ? '已顺延至明天'
          : 'Moved to tomorrow',
      'info',
    );
  };

  const roundedClass = isLeft
    ? 'rounded-r-[14px] rounded-l-none border-l-0'
    : 'rounded-l-[14px] rounded-r-none border-r-0';

  const countLabel = todayRemainingCount > 99 ? '99+' : String(Math.max(0, todayRemainingCount));
  const toggleShortcutLabel = formatShortcutDisplay(shortcutToggleMode);
  const captureShortcutLabel = formatShortcutDisplay(shortcutQuickCapture);
  const ariaLabel = isZh
    ? isRunning && validActiveTask
      ? `专注中：${validActiveTask.title}，已 ${compactElapsedLabel}，今日剩余 ${todayRemainingCount} 项。悬停快操，拖动贴边或切换左右，右键菜单`
      : todayRemainingCount > 0
        ? `展开微澜待办抽屉，今日剩余 ${todayRemainingCount} 项。悬停快操，拖动贴边或切换左右，右键菜单`
        : '展开微澜待办抽屉，今日已清空。悬停快操，拖动贴边或切换左右，右键菜单'
    : isRunning && validActiveTask
      ? `Focusing: ${validActiveTask.title}, ${compactElapsedLabel} elapsed, ${todayRemainingCount} remaining today. Hover for quick actions, drag vertically or across edges, right-click for menu`
      : todayRemainingCount > 0
        ? `Open FloatPlan drawer, ${todayRemainingCount} tasks remaining today. Hover for quick actions, drag vertically or across edges, right-click for menu`
        : 'Open FloatPlan drawer, all done today. Hover for quick actions, drag vertically or across edges, right-click for menu';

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
      ref={earBtnRef}
      type="button"
      data-testid="ear-tab"
      data-dock-edge={dockEdge}
      onPointerEnter={handleEarPointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStateRef.current = null;
        setDragging(false);
        setDragPreview({ offsetX: 0, snapTargetEdge: null, snappedToCenter: false });
      }}
      onContextMenu={handleEarContextMenu}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpenDrawerClick();
        } else if (
          (dockEdge === 'right' && e.key === 'ArrowLeft') ||
          (dockEdge === 'left' && e.key === 'ArrowRight')
        ) {
          e.preventDefault();
          clearTimers();
          setCardOpen(true);
        } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          openContextMenuAt(isLeft ? rect.right + 4 : rect.left - 4, rect.top);
        }
      }}
      title={ariaLabel}
      aria-label={ariaLabel}
      aria-expanded={cardOpen}
      aria-haspopup="menu"
      className={`fp-ear-passive-tab group relative flex shrink-0 select-none flex-col items-center justify-center overflow-hidden border ${roundedClass} ${
        isRunning ? 'h-[116px] w-[34px] gap-1.5' : 'h-[84px] w-[28px] gap-2'
      } ${dragging ? 'cursor-grabbing' : 'cursor-pointer'} ${
        snapSettling ? 'fp-ear-snap-settle' : ''
      } ${
        dragging
          ? ''
          : isLeft
            ? 'hover:translate-x-[2px]'
            : 'hover:-translate-x-[2px]'
      }`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: dragPreview.snappedToCenter
          ? 'var(--brand-primary)'
          : 'var(--border-default)',
        boxShadow: 'var(--glass-shadow)',
        transform: dragging && dragPreview.offsetX !== 0
          ? `translateX(${dragPreview.offsetX}px)`
          : undefined,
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
            className="h-px w-3 transition-colors"
            style={{
              backgroundColor: dragPreview.snappedToCenter
                ? 'var(--brand-primary)'
                : 'var(--fp-border-strong)',
            }}
          />
          {todayRemainingCount > 0 ? (
            <span
              className={`font-mono text-[11px] font-semibold leading-none tabular-nums ${
                badgeBump ? 'fp-ear-badge-bump' : ''
              }`}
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
              opacity: dragPreview.snappedToCenter || todayRemainingCount > 0 ? 0.96 : 0.45,
            }}
          />
          {todayRemainingCount > 0 ? (
            <span
              className={`font-mono text-[11px] font-semibold leading-none tabular-nums ${
                badgeBump ? 'fp-ear-badge-bump' : ''
              }`}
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
  const verticalAlign = embedded ? resolveEarCardVerticalAlign(safeYRatio) : 'center';
  const cardPlacementStyle: React.CSSProperties | undefined = embedded
    ? {
        position: 'absolute',
        ...(isLeft
          ? { left: 'calc(100% + 8px)' }
          : { right: 'calc(100% + 8px)' }),
        ...(verticalAlign === 'start'
          ? { top: 0 }
          : verticalAlign === 'end'
            ? { bottom: 0 }
            : { top: '50%', transform: 'translateY(-50%)' }),
      }
    : undefined;

  const quickCard = cardPresence.mounted ? (
    <div style={cardPlacementStyle} className={embedded ? 'z-40' : ''}>
      <div
        data-testid="ear-quick-card"
        data-dock-edge={dockEdge}
        className={`fp-bento-card shrink-0 space-y-2 rounded-2xl p-2.5 overflow-hidden ${
          cardPresence.exiting ? 'fp-ear-card-exit' : 'fp-ear-card-enter'
        }`}
        style={{
          backgroundColor: 'var(--fp-card)',
          boxShadow: 'var(--glass-shadow)',
          width: embedded ? 'min(272px, calc(100vw - 116px))' : '272px',
          maxWidth: embedded ? 'min(272px, calc(100vw - 116px))' : '272px',
          maxHeight: quickAddOpen || quickAddFocused || cardFeedback ? '404px' : '364px',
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
              {onToggleDockEdge && (
                <button
                  type="button"
                  data-testid="ear-switch-edge-btn"
                  onClick={() => triggerEdgeSwitch(isLeft ? 'right' : 'left')}
                  aria-label={isZh ? (isLeft ? '贴靠到右侧' : '贴靠到左侧') : isLeft ? 'Dock right' : 'Dock left'}
                  title={isZh ? (isLeft ? '贴靠到右侧' : '贴靠到左侧') : isLeft ? 'Dock right' : 'Dock left'}
                  className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
              )}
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
                aria-label={
                  isZh
                    ? `展开主面板 (${toggleShortcutLabel})`
                    : `Expand main panel (${toggleShortcutLabel})`
                }
                title={
                  isZh
                    ? `展开主面板 (${toggleShortcutLabel})`
                    : `Expand main panel (${toggleShortcutLabel})`
                }
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                style={{ color: 'var(--fp-text-2)' }}
              >
                <ExpandIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Inline Quick-Add Form (IME-safe Enter submit + explicit submit button) */}
          {quickAddOpen && (
            <form
              className="fp-capture-input-shell flex items-center gap-1.5 rounded-xl px-2 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                void handleQuickAddSubmit();
              }}
            >
              <label htmlFor={quickInputId} className="sr-only">
                {isZh ? '快速添加今日待办' : 'Quick add today task'}
              </label>
              <input
                id={quickInputId}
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
                    e.preventDefault();
                    if (isImeEvent(e)) return;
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
                  isZh ? '快速记一条（15:00 / #标签）…' : 'Quick add (15:00 / #tag)…'
                }
                className="min-w-0 flex-1 select-text bg-transparent py-0.5 text-[12px] leading-tight outline-none"
                style={{ color: 'var(--fp-text)' }}
              />
              <button
                type="submit"
                disabled={quickSubmitting || !quickAddValue.trim()}
                aria-label={isZh ? '添加待办' : 'Add task'}
                title={isZh ? '添加待办' : 'Add task'}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-opacity disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--text-on-brand)',
                }}
              >
                <Send className="h-3 w-3" />
              </button>
            </form>
          )}

          {/* Inline Action Feedback */}
          {cardFeedback && (
            <div
              role="status"
              aria-live="polite"
              data-testid="ear-quick-feedback"
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium"
              style={{
                backgroundColor:
                  cardFeedback.tone === 'success'
                    ? 'var(--fp-emerald-soft)'
                    : 'var(--fp-accent-soft)',
                color:
                  cardFeedback.tone === 'success'
                    ? 'var(--fp-emerald)'
                    : 'var(--fp-accent)',
              }}
            >
              <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
              <span className="truncate">{cardFeedback.text}</span>
            </div>
          )}

          {/* Primary Task Block */}
          <div className="rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--fp-card)' }}>
            {primaryTask ? (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleOpenDrawerClick}
                    className="flex min-w-0 flex-1 items-start gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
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
                      onClick={() => handleCompleteAction(primaryTask)}
                      aria-label={isZh ? `完成：${primaryTask.title}` : `Complete: ${primaryTask.title}`}
                      title={isZh ? '完成' : 'Complete'}
                      className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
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
                      onClick={() => handleFocusAction(primaryTask)}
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
                      className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                      style={{
                        backgroundColor: 'var(--fp-accent-soft)',
                        color: 'var(--brand-text)',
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
                          <span>
                            {primaryIsPaused ? (isZh ? '继续' : 'Resume') : isZh ? '专注' : 'Focus'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDeferAction(primaryTask, '+1h')}
                      aria-label={isZh ? '推迟 1 小时' : 'Defer 1 hour'}
                      title={isZh ? '推迟 1 小时' : 'Defer 1 hour'}
                      className="inline-flex h-6 items-center rounded-lg px-1.5 font-mono text-[10.5px] font-medium tabular-nums transition-colors hover:bg-[var(--fp-card-hover)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                      style={{
                        backgroundColor: 'var(--fp-card-subtle)',
                        color: 'var(--fp-text-2)',
                      }}
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeferAction(primaryTask, 'tomorrow')}
                      aria-label={isZh ? '顺延到明天' : 'Defer to tomorrow'}
                      title={isZh ? '顺延到明天' : 'Defer to tomorrow'}
                      className="inline-flex h-6 items-center rounded-lg px-1.5 text-[10.5px] font-medium transition-colors hover:bg-[var(--fp-card-hover)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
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
          <div className="fp-scroll space-y-1 overflow-y-auto" style={{ maxHeight: '196px' }}>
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
                    onClick={() => handleCompleteAction(task)}
                    aria-label={isZh ? `完成：${task.title}` : `Complete: ${task.title}`}
                    title={isZh ? '完成' : 'Complete'}
                    className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-emerald-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                    style={{ color: 'var(--fp-text-2)' }}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFocusAction(task)}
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
    </div>
  ) : null;

  const hoverBridge = cardPresence.mounted && embedded ? (
    <span
      aria-hidden="true"
      className={`absolute inset-y-0 w-[12px] ${isLeft ? 'left-full' : 'right-full'}`}
    />
  ) : null;

  const contextMenuNode = contextMenu ? (
    <div
      ref={menuRef}
      role="menu"
      data-testid="ear-context-menu"
      data-dock-edge={dockEdge}
      aria-label={isZh ? '耳签操作菜单' : 'Ear tab menu'}
      className="fp-ear-menu-enter fp-bezel-surface fixed z-50 flex flex-col rounded-xl p-1.5"
      style={{
        left: `${contextMenu.x}px`,
        top: `${contextMenu.y}px`,
        width: `${CONTEXT_MENU_WIDTH}px`,
        backgroundColor: 'var(--bg-surface-elevated)',
        boxShadow: 'var(--glass-shadow)',
      }}
    >
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenDrawerClick}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '展开主面板' : 'Expand drawer'}</span>
        <kbd
          className="rounded px-1 py-0.5 font-mono text-[10px]"
          style={{ backgroundColor: 'var(--bg-surface-sunken)', color: 'var(--fp-text-2)' }}
        >
          {toggleShortcutLabel}
        </kbd>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          setCardOpen((prev) => !prev);
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{cardOpen ? (isZh ? '收起快捷卡' : 'Hide quick card') : isZh ? '打开快捷卡' : 'Open quick card'}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          if (onOpenQuickCapture) {
            onOpenQuickCapture();
          } else {
            handleQuickAddToggle();
          }
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '快速记一条' : 'Quick capture'}</span>
        <kbd
          className="rounded px-1 py-0.5 font-mono text-[10px]"
          style={{ backgroundColor: 'var(--bg-surface-sunken)', color: 'var(--fp-text-2)' }}
        >
          {captureShortcutLabel}
        </kbd>
      </button>

      <div className="my-1 h-px" style={{ backgroundColor: 'var(--border-subtle)' }} role="separator" />

      {onToggleDockEdge && (
        <button
          type="button"
          role="menuitem"
          onClick={() => triggerEdgeSwitch(isLeft ? 'right' : 'left')}
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
          style={{ color: 'var(--fp-text)' }}
        >
          <span>{isLeft ? (isZh ? '贴靠至右侧' : 'Dock to right') : isZh ? '贴靠至左侧' : 'Dock to left'}</span>
          <ArrowLeftRight className="h-3.5 w-3.5" style={{ color: 'var(--fp-text-3)' }} />
        </button>
      )}

      {onToggleHoverOpen && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setContextMenu(null);
            onToggleHoverOpen(!hoverOpen);
            showFeedback(
              !hoverOpen
                ? isZh
                  ? '已开启悬停自动展开'
                  : 'Hover expand enabled'
                : isZh
                  ? '已关闭悬停自动展开'
                  : 'Hover expand disabled',
              'info',
            );
          }}
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
          style={{ color: 'var(--fp-text)' }}
        >
          <span>{isZh ? '悬停自动展开快操卡' : 'Hover to expand card'}</span>
          {hoverOpen ? (
            <Check className="h-3.5 w-3.5" style={{ color: 'var(--brand-primary)' }} />
          ) : null}
        </button>
      )}

      {onPinFocusStrip && (
        <button
          type="button"
          role="menuitem"
          onClick={handlePinClick}
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
          style={{ color: 'var(--fp-text)' }}
        >
          <span>{isZh ? '钉住为贴边盯紧横条' : 'Pin as focus strip'}</span>
          <Pin className="h-3.5 w-3.5" style={{ color: 'var(--fp-text-3)' }} />
        </button>
      )}

      <div className="my-1 h-px" style={{ backgroundColor: 'var(--border-subtle)' }} role="separator" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setContextMenu(null);
          onChangeYRatio?.(0.5);
          showFeedback(isZh ? '已垂直居中耳签' : 'Centered vertically', 'info');
        }}
        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:bg-[var(--fp-card-subtle)] focus-visible:outline-none"
        style={{ color: 'var(--fp-text)' }}
      >
        <span>{isZh ? '垂直居中耳签' : 'Center vertically'}</span>
      </button>
    </div>
  ) : null;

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

  if (embedded) {
    return (
      <>
        {snapPreviewNode}
        <div
          ref={rootRef}
          onPointerEnter={handleContainerPointerEnter}
          onPointerLeave={handleContainerPointerLeave}
          className={`fixed z-40 flex items-center ${isLeft ? 'left-0' : 'right-0'}`}
          style={{
            top: `${Math.round(safeYRatio * 100)}%`,
            transform: 'translateY(-50%)',
          }}
        >
          {earButton}
          {hoverBridge}
          {quickCard}
        </div>
        {contextMenuNode}
      </>
    );
  }

  return (
    <>
      <div
        className={`flex h-screen w-screen items-center ${isLeft ? 'justify-start' : 'justify-end'} bg-transparent`}
      >
        <div
          ref={rootRef}
          onPointerEnter={handleContainerPointerEnter}
          onPointerLeave={handleContainerPointerLeave}
          className={`flex items-center gap-2 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}
        >
          {earButton}
          {quickCard}
        </div>
      </div>
      {contextMenuNode}
    </>
  );
};
