import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type { Priority, SortMode, Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import { useImeGuard } from '../../lib/ime';
import { formatDueTime } from '../../lib/sorting';
import {
  QUADRANT_SPECS,
  getQuadrantSpec,
  groupTasksByQuadrant,
  type EisenhowerScope,
  type QuadrantSpec,
} from '../../lib/eisenhower';

export interface EisenhowerMatrixViewProps {
  tasks: Task[];
  completedTasks?: Task[];
  scope: EisenhowerScope;
  sortMode: SortMode;
  locale: ResolvedLocale;
  logicalToday: string;
  onChangeScope: (next: EisenhowerScope) => void;
  onToggleComplete: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onChangePriority: (taskId: string, nextPriority: Priority) => Promise<void>;
  onQuickCreateInQuadrant: (priority: Priority, rawInput: string) => Promise<void>;
  onOpenEditTask?: (task: Task) => void;
  renderFullTaskCard: (task: Task) => React.ReactNode;
  isDemoFullscreen?: boolean;
  onToggleDemoFullscreen?: () => void;
}

interface MenuState {
  taskId: string;
  anchorLeft: number;
  anchorRight: number;
  anchorTop: number;
  anchorBottom: number;
}

const SCOPE_OPTIONS: ReadonlyArray<{ id: EisenhowerScope; labelZh: string; labelEn: string }> = [
  { id: 'today', labelZh: '今日', labelEn: 'Today' },
  { id: 'inbox', labelZh: '收集箱', labelEn: 'Inbox' },
  { id: 'all', labelZh: '全部', labelEn: 'All' },
];

const SHORT_MOVE_LABEL_ZH: Record<Priority, string> = {
  P0: '重要紧急',
  P1: '重要不紧急',
  P2: '紧急不重要',
  P3: '不重要不紧急',
};

const MENU_WIDTH_PX = 168;
const MENU_EDGE_PADDING_PX = 8;

function getMenuCoordinates(menu: MenuState, itemCount: number): { left: number; top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 420;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const estimatedHeight = itemCount * 28 + 38;

  const preferredLeft = menu.anchorRight - MENU_WIDTH_PX;
  const left = Math.max(
    MENU_EDGE_PADDING_PX,
    Math.min(preferredLeft, vw - MENU_WIDTH_PX - MENU_EDGE_PADDING_PX),
  );

  const openAbove =
    menu.anchorBottom + 4 + estimatedHeight > vh - MENU_EDGE_PADDING_PX &&
    menu.anchorTop - 4 - estimatedHeight >= MENU_EDGE_PADDING_PX;

  const top = openAbove
    ? Math.max(MENU_EDGE_PADDING_PX, menu.anchorTop - 4 - estimatedHeight)
    : Math.max(MENU_EDGE_PADDING_PX, Math.min(menu.anchorBottom + 4, vh - estimatedHeight - MENU_EDGE_PADDING_PX));

  return { left, top };
}

function getMoveMenuLabel(spec: QuadrantSpec, isZh: boolean): string {
  return isZh ? `移至 ${SHORT_MOVE_LABEL_ZH[spec.priority]}` : `Move to ${spec.actionEn}`;
}

export const EisenhowerMatrixView: React.FC<EisenhowerMatrixViewProps> = ({
  tasks,
  completedTasks = [],
  scope,
  sortMode,
  locale,
  logicalToday: _logicalToday,
  onChangeScope,
  onToggleComplete,
  onToggleFocus,
  onChangePriority,
  onQuickCreateInQuadrant,
  onOpenEditTask,
  renderFullTaskCard,
  isDemoFullscreen = false,
  onToggleDemoFullscreen,
}) => {
  const isZh = locale === 'zh-CN';
  const [zoomedPriority, setZoomedPriority] = useState<Priority | null>(null);
  const [quickAddPriority, setQuickAddPriority] = useState<Priority | null>(null);
  const [quickAddDraft, setQuickAddDraft] = useState('');
  const [quickAddSubmitting, setQuickAddSubmitting] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverPriority, setDragOverPriority] = useState<Priority | null>(null);
  const [menuState, setMenuState] = useState<MenuState | null>(null);
  const [completedExpanded, setCompletedExpanded] = useState(false);

  const quickAddInputRef = useRef<HTMLInputElement | null>(null);
  const { imeInputProps: quickAddImeProps, isImeEvent: isQuickAddImeEvent } = useImeGuard();

  const grouped = useMemo(() => groupTasksByQuadrant(tasks, sortMode), [tasks, sortMode]);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const task of tasks) {
      map.set(task.id, task);
    }
    return map;
  }, [tasks]);

  const totalCount =
    grouped.P0.length + grouped.P1.length + grouped.P2.length + grouped.P3.length;

  const activeMenuTask = menuState ? taskById.get(menuState.taskId) ?? null : null;

  useEffect(() => {
    if (!quickAddPriority) return;
    const raf = window.requestAnimationFrame(() => {
      quickAddInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [quickAddPriority, zoomedPriority]);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuState(null);
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuState]);

  const toggleQuickAdd = useCallback((priority: Priority) => {
    setMenuState(null);
    setQuickAddPriority((prev) => {
      if (prev === priority) {
        setQuickAddDraft('');
        return null;
      }
      setQuickAddDraft('');
      return priority;
    });
  }, []);

  const closeQuickAdd = useCallback(() => {
    setQuickAddPriority(null);
    setQuickAddDraft('');
  }, []);

  const handleQuickAddKeyDown = useCallback(
    async (e: React.KeyboardEvent<HTMLInputElement>, priority: Priority) => {
      if (isQuickAddImeEvent(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeQuickAdd();
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      const trimmed = quickAddDraft.trim();
      if (!trimmed || quickAddSubmitting) return;
      setQuickAddSubmitting(true);
      try {
        await onQuickCreateInQuadrant(priority, trimmed);
        setQuickAddDraft('');
      } finally {
        setQuickAddSubmitting(false);
        window.requestAnimationFrame(() => {
          quickAddInputRef.current?.focus();
        });
      }
    },
    [closeQuickAdd, isQuickAddImeEvent, onQuickCreateInQuadrant, quickAddDraft, quickAddSubmitting],
  );

  const openZoom = useCallback((priority: Priority) => {
    setMenuState(null);
    setQuickAddPriority((prev) => (prev === priority ? prev : null));
    setQuickAddDraft('');
    setZoomedPriority(priority);
  }, []);

  const closeZoom = useCallback(() => {
    setMenuState(null);
    setQuickAddPriority(null);
    setQuickAddDraft('');
    setZoomedPriority(null);
  }, []);

  const handleRowDragStart = useCallback((e: React.DragEvent<HTMLDivElement>, task: Task) => {
    setMenuState(null);
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedTaskId(task.id);
  }, []);

  const handleRowDragEnd = useCallback(() => {
    setDraggedTaskId(null);
    setDragOverPriority(null);
  }, []);

  const handleQuadrantDragOver = useCallback(
    (e: React.DragEvent<HTMLElement>, targetPriority: Priority) => {
      const source = draggedTaskId ? taskById.get(draggedTaskId) : undefined;
      if (!source || source.priority === targetPriority) {
        if (dragOverPriority !== null) setDragOverPriority(null);
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragOverPriority !== targetPriority) {
        setDragOverPriority(targetPriority);
      }
    },
    [dragOverPriority, draggedTaskId, taskById],
  );

  const handleQuadrantDragLeave = useCallback(
    (e: React.DragEvent<HTMLElement>, targetPriority: Priority) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDragOverPriority((prev) => (prev === targetPriority ? null : prev));
    },
    [],
  );

  const handleQuadrantDrop = useCallback(
    (e: React.DragEvent<HTMLElement>, targetPriority: Priority) => {
      e.preventDefault();
      const droppedId = draggedTaskId || e.dataTransfer.getData('text/plain');
      setDraggedTaskId(null);
      setDragOverPriority(null);
      if (!droppedId) return;
      const task = taskById.get(droppedId);
      if (!task || task.priority === targetPriority) return;
      void onChangePriority(droppedId, targetPriority);
    },
    [draggedTaskId, onChangePriority, taskById],
  );

  const handleOpenMenu = useCallback((e: React.MouseEvent<HTMLButtonElement>, taskId: string) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuState((prev) =>
      prev?.taskId === taskId
        ? null
        : {
            taskId,
            anchorLeft: rect.left,
            anchorRight: rect.right,
            anchorTop: rect.top,
            anchorBottom: rect.bottom,
          },
    );
  }, []);

  const renderQuickAddInput = (priority: Priority) => (
    <div className="shrink-0 flex items-center gap-1 mb-1.5">
      <input
        ref={quickAddInputRef}
        type="text"
        value={quickAddDraft}
        disabled={quickAddSubmitting}
        onChange={(e) => setQuickAddDraft(e.target.value)}
        onKeyDown={(e) => {
          void handleQuickAddKeyDown(e, priority);
        }}
        placeholder={isZh ? '添加至该象限…' : 'Add to quadrant…'}
        aria-label={isZh ? '快速添加任务至当前象限' : 'Quick add task to quadrant'}
        className="flex-1 min-w-0 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] leading-tight outline-none transition-colors focus:border-[var(--fp-border-focus)] disabled:opacity-60"
        style={{ color: 'var(--fp-text)' }}
        {...quickAddImeProps}
      />
      <button
        type="button"
        onClick={closeQuickAdd}
        className="shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-card-subtle)]"
        style={{ color: 'var(--fp-text-3)' }}
        aria-label={isZh ? '关闭快速添加' : 'Close quick add'}
        title={isZh ? '关闭 (Esc)' : 'Close (Esc)'}
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );

  const renderCompactTaskRow = (task: Task) => {
    const isRunning = task.isFocused && Boolean(task.focusStartedAt);
    const isDragging = draggedTaskId === task.id;
    const isMenuOpen = menuState?.taskId === task.id;
    const timeChip = formatDueTime(task.startAt ?? task.dueAt);
    const showInboxChip = scope === 'all' && task.scheduledDate === '';
    const metaChip = timeChip ?? (showInboxChip ? (isZh ? '收集箱' : 'Inbox') : null);

    return (
      <div
        key={task.id}
        draggable
        onDragStart={(e) => handleRowDragStart(e, task)}
        onDragEnd={handleRowDragEnd}
        data-task-id={task.id}
        className={`group/mrow relative flex items-start gap-1.5 rounded-xl px-2 py-1.5 cursor-grab active:cursor-grabbing transition-colors ${
          isRunning
            ? 'bg-[var(--fp-card)] ring-1 ring-[var(--fp-accent-border)]'
            : 'bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)]'
        } ${isDragging ? 'opacity-45' : ''}`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(task);
          }}
          className="group/check mt-[2px] w-3.5 h-3.5 rounded-full shrink-0 border border-[var(--fp-border-strong)] inline-flex items-center justify-center transition-colors hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] hover:text-[var(--fp-emerald)]"
          style={{ color: 'var(--fp-emerald)' }}
          aria-label={isZh ? `完成 ${task.title}` : `Complete ${task.title}`}
          title={isZh ? '完成任务' : 'Complete task'}
        >
          <Check className="w-2.5 h-2.5 opacity-0 transition-opacity group-hover/check:opacity-100" />
        </button>

        <div className="flex-1 min-w-0 flex items-start gap-1">
          {isRunning && (
            <span
              className="fp-slot-pip fp-slot-pip-running mt-[5px] shrink-0"
              aria-hidden="true"
              title={isZh ? '专注计时中' : 'Focus timer running'}
            />
          )}
          <span
            className="min-w-0 flex-1 line-clamp-2 break-words text-[12px] font-medium leading-[1.35]"
            style={{ color: 'var(--fp-text)' }}
            title={task.title}
          >
            {task.title}
          </span>
          {metaChip && (
            <span
              className="mt-[1px] shrink-0 rounded px-1 py-[1px] text-[9.5px] font-mono tabular-nums leading-none"
              style={{
                backgroundColor: isRunning ? 'var(--fp-card-subtle)' : 'var(--fp-card)',
                color: 'var(--fp-text-3)',
              }}
            >
              {metaChip}
            </span>
          )}
        </div>

        <div
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-0.5 py-0.5 shadow-sm transition-opacity ${
            isMenuOpen
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none group-hover/mrow:opacity-100 group-hover/mrow:pointer-events-auto group-focus-within/mrow:opacity-100 group-focus-within/mrow:pointer-events-auto'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFocus(task.id);
            }}
            className="w-5 h-5 inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-card)]"
            style={{ color: isRunning ? 'var(--fp-emerald)' : 'var(--fp-text-3)' }}
            aria-label={isRunning ? (isZh ? '暂停专注' : 'Pause focus') : (isZh ? '开始专注' : 'Start focus')}
            title={isRunning ? (isZh ? '暂停专注' : 'Pause focus') : (isZh ? '开始专注' : 'Start focus')}
          >
            {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={(e) => handleOpenMenu(e, task.id)}
            className="w-5 h-5 inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-card)] hover:text-[var(--fp-text)]"
            style={{ color: isMenuOpen ? 'var(--fp-text)' : 'var(--fp-text-3)' }}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            aria-label={isZh ? '更多操作' : 'More actions'}
            title={isZh ? '移至其他象限或编辑' : 'Move quadrant or edit'}
          >
            <MoreHorizontal className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  const renderMenuPortal = () => {
    if (!menuState || !activeMenuTask || typeof document === 'undefined') return null;
    const itemCount = QUADRANT_SPECS.length + (onOpenEditTask ? 1 : 0);
    const { left, top } = getMenuCoordinates(menuState, itemCount);

    return createPortal(
      <div
        role="menu"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="fixed z-[95] rounded-xl p-1 shadow-lg flex flex-col gap-0.5 text-[11px] fp-spring-enter"
        style={{
          left,
          top,
          width: MENU_WIDTH_PX,
          backgroundColor: 'var(--fp-card)',
          border: '1px solid var(--fp-border)',
        }}
      >
        <div
          className="px-2 py-0.5 text-[9.5px] font-medium select-none"
          style={{ color: 'var(--fp-text-3)' }}
        >
          {isZh ? '象限调整' : 'Move quadrant'}
        </div>
        {QUADRANT_SPECS.map((spec) => {
          const isCurrent = activeMenuTask.priority === spec.priority;
          return (
            <button
              key={spec.id}
              type="button"
              role="menuitem"
              disabled={isCurrent}
              onClick={() => {
                setMenuState(null);
                if (!isCurrent) {
                  void onChangePriority(activeMenuTask.id, spec.priority);
                }
              }}
              className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                isCurrent ? 'opacity-65 cursor-default' : 'hover:bg-[var(--fp-card-subtle)]'
              }`}
              style={{ color: isCurrent ? 'var(--fp-text-3)' : 'var(--fp-text-2)' }}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: spec.accentVar }}
                  aria-hidden="true"
                />
                <span className="truncate">{getMoveMenuLabel(spec, isZh)}</span>
              </span>
              {isCurrent && <Check className="w-3 h-3 shrink-0" style={{ color: spec.accentVar }} />}
            </button>
          );
        })}
        {onOpenEditTask && (
          <>
            <div className="my-0.5 h-px" style={{ backgroundColor: 'var(--fp-border)' }} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuState(null);
                onOpenEditTask(activeMenuTask);
              }}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <Pencil className="w-3 h-3 shrink-0" />
              <span>{isZh ? '编辑任务' : 'Edit task'}</span>
            </button>
          </>
        )}
      </div>,
      document.body,
    );
  };

  const renderZoomView = (priority: Priority) => {
    const spec = getQuadrantSpec(priority);
    const items = grouped[priority];
    const title = isZh ? spec.titleZh : spec.titleEn;
    const actionCue = isZh ? spec.actionZh : spec.actionEn;
    const isQuickAddOpen = quickAddPriority === priority;

    return (
      <section
        data-quadrant-zoom={spec.id}
        data-quadrant-priority={spec.priority}
        className="fp-bento-card rounded-2xl p-2.5 flex-1 min-h-0 flex flex-col gap-2"
        style={
          priority === 'P0' && items.length > 0
            ? {
                backgroundImage:
                  'radial-gradient(circle at 10% 8%, var(--prio-p0-bg), transparent 48%)',
              }
            : undefined
        }
      >
        <div className="shrink-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={closeZoom}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--fp-card-hover)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <ArrowLeft className="w-3 h-3" />
              <span>{isZh ? '返回四象限' : 'Back'}</span>
            </button>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: spec.accentVar }}
                aria-hidden="true"
              />
              <span
                className="text-[12px] font-semibold truncate"
                style={{ color: 'var(--fp-text)' }}
                title={`${title} · ${actionCue}`}
              >
                {title}
              </span>
              <span
                className="text-[10px] shrink-0 whitespace-nowrap"
                style={{ color: 'var(--fp-text-3)' }}
              >
                {actionCue}
              </span>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1">
            <span
              className="rounded-md px-1.5 py-[1px] font-mono tabular-nums text-[10px] font-medium"
              style={{
                backgroundColor: items.length > 0 ? spec.bgVar : 'var(--fp-card-subtle)',
                color: items.length > 0 ? spec.accentVar : 'var(--fp-text-3)',
              }}
            >
              {items.length}
            </span>
            <button
              type="button"
              onClick={() => toggleQuickAdd(priority)}
              className="w-6 h-6 inline-flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--fp-card-subtle)]"
              style={{
                color: isQuickAddOpen ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                backgroundColor: isQuickAddOpen ? 'var(--fp-accent-soft)' : undefined,
              }}
              aria-label={isZh ? '快速添加至该象限' : 'Quick add to quadrant'}
              title={isZh ? '快速添加' : 'Quick add'}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isQuickAddOpen && renderQuickAddInput(priority)}

        <div className="flex-1 min-h-0 overflow-y-auto fp-scroll space-y-2 pr-0.5">
          {items.length === 0 ? (
            <div
              className="py-10 text-center text-[11px]"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {isZh ? '该象限暂无事项' : 'No tasks in this quadrant'}
            </div>
          ) : (
            items.map((task) => (
              <React.Fragment key={task.id}>{renderFullTaskCard(task)}</React.Fragment>
            ))
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 fp-surface-enter">
      {/* Top Matrix Control Row */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-0.5 pt-0.5">
        <div
          className="inline-flex items-center rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5 shrink-0"
          role="tablist"
          aria-label={isZh ? '四象限范围' : 'Matrix scope'}
        >
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMenuState(null);
                  onChangeScope(opt.id);
                }}
                className={`rounded-md px-2 py-0.5 text-[11px] transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                    : 'font-medium text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)]'
                }`}
              >
                {isZh ? opt.labelZh : opt.labelEn}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 min-w-0">
          <div
            className="flex items-center gap-1 min-w-0 text-[10.5px] font-mono tabular-nums"
            style={{ color: 'var(--fp-text-3)' }}
          >
            <span className="whitespace-nowrap shrink-0">
              {isZh ? `共 ${totalCount} 项` : `${totalCount} ${totalCount === 1 ? 'task' : 'tasks'}`}
            </span>
            <span aria-hidden="true" className="opacity-50 shrink-0">
              ·
            </span>
            <span className="truncate font-sans text-[10px]">
              {isZh ? '拖拽换象限' : 'Drag to move'}
            </span>
          </div>
          {onToggleDemoFullscreen && (
            <button
              type="button"
              data-testid="matrix-demo-fullscreen-btn"
              aria-pressed={isDemoFullscreen}
              onClick={onToggleDemoFullscreen}
              title={
                isDemoFullscreen
                  ? isZh
                    ? '退出大屏四象限 (Esc)'
                    : 'Exit wide matrix (Esc)'
                  : isZh
                    ? '大屏展开四象限'
                    : 'Expand wide matrix'
              }
              className="ml-1 shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-0.5 text-[10.5px] font-medium transition-colors hover:bg-[var(--fp-card-hover)]"
              style={{ color: isDemoFullscreen ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
            >
              {isDemoFullscreen ? (
                <Minimize2 className="w-3 h-3 shrink-0" />
              ) : (
                <Maximize2 className="w-3 h-3 shrink-0" />
              )}
              <span>{isDemoFullscreen ? (isZh ? '还原' : 'Restore') : isZh ? '大屏' : 'Wide'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Zoomed Quadrant or 2x2 Matrix */}
      {zoomedPriority !== null ? (
        renderZoomView(zoomedPriority)
      ) : (
        <>
          <div className="grid grid-cols-2 grid-rows-2 gap-2.5 flex-1 min-h-0">
            {QUADRANT_SPECS.map((spec) => {
              const items = grouped[spec.priority];
              const isDropTarget = dragOverPriority === spec.priority;
              const isQuickAddOpen = quickAddPriority === spec.priority;
              const hasP0Tint = spec.priority === 'P0' && items.length > 0;
              const title = isZh ? spec.titleZh : spec.titleEn;
              const actionCue = isZh ? spec.actionZh : spec.actionEn;

              const cardStyle: React.CSSProperties | undefined = isDropTarget
                ? {
                    backgroundColor: 'var(--accent-wash)',
                    borderColor: 'var(--brand-primary)',
                  }
                : hasP0Tint
                  ? {
                      backgroundImage:
                        'radial-gradient(circle at 14% 12%, var(--prio-p0-bg), transparent 58%)',
                    }
                  : undefined;

              return (
                <section
                  key={spec.id}
                  data-quadrant-id={spec.id}
                  data-quadrant-priority={spec.priority}
                  onDragOver={(e) => handleQuadrantDragOver(e, spec.priority)}
                  onDragLeave={(e) => handleQuadrantDragLeave(e, spec.priority)}
                  onDrop={(e) => handleQuadrantDrop(e, spec.priority)}
                  className={`fp-bento-card rounded-2xl p-2.5 flex flex-col min-h-0 overflow-hidden ${
                    isDropTarget ? 'ring-1 ring-[var(--brand-primary)] bg-[var(--accent-wash)]' : ''
                  }`}
                  style={cardStyle}
                >
                  {/* Quadrant Header */}
                  <div className="shrink-0 flex items-center justify-between gap-1 mb-1.5">
                    <button
                      type="button"
                      onClick={() => openZoom(spec.priority)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 rounded-md px-0.5 py-0.5 -ml-0.5 text-left transition-colors hover:bg-[var(--fp-card-subtle)]"
                      title={
                        isZh
                          ? `${title} · ${actionCue}（点击放大）`
                          : `${title} · ${actionCue} (Click to expand)`
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: spec.accentVar }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex flex-col leading-tight">
                        <span
                          className="text-[12px] font-semibold truncate"
                          style={{ color: 'var(--fp-text)' }}
                        >
                          {title}
                        </span>
                        <span
                          className="text-[10px] truncate"
                          style={{ color: 'var(--fp-text-3)' }}
                        >
                          {actionCue}
                        </span>
                      </span>
                    </button>

                    <div className="shrink-0 flex items-center gap-0.5">
                      <span
                        className="rounded-md px-1.5 py-[1px] font-mono tabular-nums text-[9.5px] font-medium"
                        style={{
                          backgroundColor: items.length > 0 ? spec.bgVar : 'var(--fp-card-subtle)',
                          color: items.length > 0 ? spec.accentVar : 'var(--fp-text-3)',
                        }}
                      >
                        {items.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleQuickAdd(spec.priority)}
                        className="w-5 h-5 inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-card-subtle)]"
                        style={{
                          color: isQuickAddOpen ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                          backgroundColor: isQuickAddOpen ? 'var(--fp-accent-soft)' : undefined,
                        }}
                        aria-label={isZh ? `添加任务至${title}` : `Add task to ${title}`}
                        title={isZh ? '添加至该象限' : 'Add to quadrant'}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openZoom(spec.priority)}
                        className="w-5 h-5 inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--fp-card-subtle)] hover:text-[var(--fp-text)]"
                        style={{ color: 'var(--fp-text-3)' }}
                        aria-label={isZh ? `放大查看${title}` : `Expand ${title}`}
                        title={isZh ? '放大该象限' : 'Expand quadrant'}
                      >
                        <Maximize2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>

                  {isQuickAddOpen && renderQuickAddInput(spec.priority)}

                  {/* Scrollable Quadrant Task List */}
                  <div
                    className={`flex-1 min-h-0 overflow-y-auto fp-scroll pr-0.5 ${
                      items.length === 0 ? 'flex items-center justify-center' : 'space-y-1.5'
                    }`}
                  >
                    {items.length === 0 ? (
                      <div
                        className="py-3 text-center text-[11px] select-none"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        {isZh ? '暂无事项' : 'Empty'}
                      </div>
                    ) : (
                      items.map(renderCompactTaskRow)
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Optional Collapsible Completed Footer */}
          {completedTasks.length > 0 && (
            <div className="shrink-0 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card)] overflow-hidden">
              <button
                type="button"
                onClick={() => setCompletedExpanded((v) => !v)}
                aria-expanded={completedExpanded}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] transition-colors hover:bg-[var(--fp-card-hover)]"
              >
                <span
                  className="inline-flex items-center gap-1.5 font-medium tabular-nums"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <Check className="w-3 h-3" style={{ color: 'var(--fp-emerald)' }} />
                  <span>
                    {isZh
                      ? `已完成 ${completedTasks.length} 项`
                      : `Completed ${completedTasks.length}`}
                  </span>
                </span>
                {completedExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" style={{ color: 'var(--fp-text-3)' }} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--fp-text-3)' }} />
                )}
              </button>

              {completedExpanded && (
                <div className="border-t border-[var(--fp-border)] max-h-32 overflow-y-auto fp-scroll p-1.5 space-y-1">
                  {completedTasks.map((task) => {
                    const spec = getQuadrantSpec(task.priority);
                    return (
                      <div
                        key={task.id}
                        className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--fp-card-subtle)]"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleComplete(task)}
                          className="w-3.5 h-3.5 rounded-full shrink-0 inline-flex items-center justify-center transition-colors hover:opacity-80"
                          style={{
                            backgroundColor: 'var(--fp-emerald-soft)',
                            color: 'var(--fp-emerald)',
                          }}
                          aria-label={isZh ? `恢复 ${task.title}` : `Restore ${task.title}`}
                          title={isZh ? '恢复为待办' : 'Restore task'}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </button>
                        <span
                          className="flex-1 min-w-0 truncate text-[11px] line-through"
                          style={{ color: 'var(--fp-text-3)' }}
                          title={task.title}
                        >
                          {task.title}
                        </span>
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0 opacity-60"
                          style={{ backgroundColor: spec.accentVar }}
                          aria-hidden="true"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {renderMenuPortal()}
    </div>
  );
};
