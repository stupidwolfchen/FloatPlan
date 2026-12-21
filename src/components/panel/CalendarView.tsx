import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import type { Settings, Task } from '../../types';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import {
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
  shiftTaskTimestampsToDate,
} from '../../lib/recurrence';
import { formatDueTime, formatMinutesCompact } from '../../lib/sorting';
import { buildWeeklyPlanDays, formatHoursCompact } from '../../lib/weeklyPlan';
import { FocusStatusGlyph, formatFocusedDuration } from '../VisualFeedback';
import { PRIORITY_BADGE } from './TaskCard';

interface CalendarViewProps {
  tasks: Task[];
  logicalToday: string;
  locale: ResolvedLocale;
  sortMode?: Settings['sortMode'];
  dailyCapacityMin?: number;
  onSelectedDateChange?: (date: string) => void;
  onToggleComplete: (task: Task) => void;
  onRestoreTask?: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
  onRefresh?: () => Promise<void>;
}

function buildDefaultScheduledStartIso(targetDate: string, logicalToday: string): string {
  const [y, m, d] = targetDate.split('-').map(Number);
  let hour = 9;
  if (targetDate === logicalToday) {
    hour = Math.min(22, Math.max(9, new Date().getHours() + 1));
  }
  return new Date(y, (m || 1) - 1, d || 1, hour, 0, 0, 0).toISOString();
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  return {
    year: Number.isFinite(y) ? y : new Date().getFullYear(),
    month: Number.isFinite(m) ? m - 1 : new Date().getMonth(),
    day: Number.isFinite(d) ? d : new Date().getDate(),
  };
}

function toYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractLocalDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.length >= 10 ? iso.slice(0, 10) : null;
  }
  return toYmd(d.getFullYear(), d.getMonth(), d.getDate());
}

const WEEKDAYS_ZH = ['一', '二', '三', '四', '五', '六', '日'];
const WEEKDAYS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  logicalToday,
  locale,
  sortMode = 'smart',
  dailyCapacityMin = 480,
  onSelectedDateChange,
  onToggleComplete,
  onRestoreTask,
  onToggleFocus,
  onEditTask,
  onRefresh,
}) => {
  const isZh = locale === 'zh-CN';
  const todayParts = useMemo(() => parseYmd(logicalToday), [logicalToday]);
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekOverview, setWeekOverview] = useState(false);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [selectedDate, setSelectedDate] = useState(logicalToday);

  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const [dropToFlex, setDropToFlex] = useState(false);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(null);
  const [expandedDoneDates, setExpandedDoneDates] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'warn' } | null>(null);

  useEffect(() => {
    onSelectedDateChange?.(selectedDate);
  }, [selectedDate, onSelectedDateChange]);

  useEffect(() => {
    if (!rescheduleTaskId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-reschedule-popover]')) return;
      setRescheduleTaskId(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [rescheduleTaskId]);

  const weeklyModel = useMemo(
    () =>
      buildWeeklyPlanDays({
        logicalToday,
        weekOffset,
        tasks: tasks.filter((t) => !t.deletedAt && t.status !== 'abandoned'),
        sortMode,
        dailyCapacityMin,
        locale,
      }),
    [logicalToday, weekOffset, tasks, sortMode, dailyCapacityMin, locale],
  );

  // Keep selectedDate synced inside the active week when shifting weeks in week mode
  useEffect(() => {
    if (viewMode !== 'week') return;
    if (weeklyModel.days.some((d) => d.dateStr === selectedDate)) return;
    const nextDate =
      weekOffset === 0 ? logicalToday : (weeklyModel.days[0]?.dateStr ?? logicalToday);
    setSelectedDate(nextDate);
    const parts = parseYmd(nextDate);
    setViewYear(parts.year);
    setViewMonth(parts.month);
  }, [viewMode, weekOffset, weeklyModel.days, selectedDate, logicalToday]);

  const selectedDayCol =
    weeklyModel.days.find((d) => d.dateStr === selectedDate) ??
    weeklyModel.days.find((d) => d.isToday) ??
    weeklyModel.days[0];

  const showToast = (msg: string, tone: 'success' | 'warn' = 'success') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 2400);
  };

  const selectDateAndSyncMonth = (dateStr: string) => {
    setSelectedDate(dateStr);
    const parts = parseYmd(dateStr);
    setViewYear(parts.year);
    setViewMonth(parts.month);
  };

  const handleMoveTaskToDate = async (task: Task, targetDate: string) => {
    if (targetDate < logicalToday) {
      setRescheduleTaskId(null);
      showToast(
        isZh ? '过去日期不可排期，请选择今天或未来日期' : 'Cannot reschedule to a past date',
        'warn',
      );
      return;
    }
    const isFlexible = !task.startAt && !task.dueAt;
    if (!isFlexible && task.scheduledDate === targetDate) {
      setRescheduleTaskId(null);
      return;
    }
    try {
      const shifted = isFlexible
        ? { startAt: buildDefaultScheduledStartIso(targetDate, logicalToday) }
        : shiftTaskTimestampsToDate(task.startAt, task.dueAt, task.scheduledDate, targetDate);
      await api.updateTask({
        id: task.id,
        scheduledDate: targetDate,
        ...shifted,
      });
      setRescheduleTaskId(null);
      await onRefresh?.();
      showToast(
        isZh
          ? `已将「${task.title}」移至 ${targetDate.slice(5)}`
          : `Moved "${task.title}" to ${targetDate.slice(5)}`,
      );
    } catch {
      // ignore
    }
  };

  const handleDropToDate = async (targetDate: string) => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    await handleMoveTaskToDate(task, targetDate);
  };

  const handleClearTaskTime = async (task: Task) => {
    if (!task.startAt && !task.dueAt) {
      setRescheduleTaskId(null);
      showToast(
        isZh ? `「${task.title}」已在随时待安排中` : `"${task.title}" is already flexible`,
        'success',
      );
      return;
    }
    try {
      await api.updateTask({
        id: task.id,
        startAt: null,
        dueAt: null,
      });
      setRescheduleTaskId(null);
      await onRefresh?.();
      showToast(
        isZh ? `已将「${task.title}」移入随时 · 待安排` : `Moved "${task.title}" to Anytime · Flexible`,
      );
    } catch {
      // ignore
    }
  };

  const handleDropToFlexibleTray = async () => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    await handleClearTaskTime(task);
  };

  const toggleExpandedDone = (dateStr: string) => {
    setExpandedDoneDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateStr)) next.delete(dateStr);
      else next.add(dateStr);
      return next;
    });
  };

  // Map date -> { start, due, completed, abandoned }
  const dateIndex = useMemo(() => {
    const map = new Map<
      string,
      { start: Task[]; due: Task[]; completed: Task[]; abandoned: Task[] }
    >();
    const ensure = (d: string) => {
      let bucket = map.get(d);
      if (!bucket) {
        bucket = { start: [], due: [], completed: [], abandoned: [] };
        map.set(d, bucket);
      }
      return bucket;
    };

    for (const task of tasks) {
      if (task.deletedAt) continue;
      if (task.status === 'completed') {
        const completedDate =
          extractLocalDate(task.completedAt) ??
          extractLocalDate(task.startAt) ??
          task.scheduledDate;
        if (completedDate) {
          ensure(completedDate).completed.push(task);
        }
        continue;
      }
      if (task.status === 'abandoned') {
        const abandonedDate = extractLocalDate(task.startAt) ?? task.scheduledDate;
        if (abandonedDate) {
          ensure(abandonedDate).abandoned.push(task);
        }
        continue;
      }
      const startDate = extractLocalDate(task.startAt) ?? task.scheduledDate;
      const dueDate = extractLocalDate(task.dueAt);

      if (startDate) {
        ensure(startDate).start.push(task);
      }
      // Deduplicate same-day start === due so a task never appears twice on the same date (#26)
      if (dueDate && dueDate !== startDate) {
        ensure(dueDate).due.push(task);
      }
    }
    return map;
  }, [tasks]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateStr: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ dateStr: toYmd(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  // Project pending recurring tasks onto future dates in the visible month
  const projectedByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const cell of calendarCells) {
      if (!cell.dateStr) continue;
      const projected = getProjectedRecurringTasksForDate(tasks, cell.dateStr);
      if (projected.length > 0) {
        map.set(cell.dateStr, projected);
      }
    }
    return map;
  }, [calendarCells, tasks]);

  const selectedBucket = dateIndex.get(selectedDate) ?? {
    start: [],
    due: [],
    completed: [],
    abandoned: [],
  };
  const isPastDate = selectedDate < logicalToday;
  const pastUnfinishedAndAbandoned = useMemo(() => {
    const seen = new Set<string>();
    const list: Task[] = [];
    for (const tk of selectedBucket.start) {
      if (!seen.has(tk.id)) {
        seen.add(tk.id);
        list.push(tk);
      }
    }
    for (const tk of selectedBucket.due) {
      if (!seen.has(tk.id)) {
        seen.add(tk.id);
        list.push(tk);
      }
    }
    for (const tk of selectedBucket.abandoned) {
      if (!seen.has(tk.id)) {
        seen.add(tk.id);
        list.push(tk);
      }
    }
    return list;
  }, [selectedBucket]);
  const selectedProjectedRecurring = useMemo(
    () =>
      projectedByDate.get(selectedDate) ??
      getProjectedRecurringTasksForDate(tasks, selectedDate),
    [projectedByDate, selectedDate, tasks],
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleJumpToday = () => {
    setViewYear(todayParts.year);
    setViewMonth(todayParts.month);
    setSelectedDate(logicalToday);
  };

  const monthTitle = isZh
    ? `${viewYear}年 ${viewMonth + 1}月`
    : new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
      });

  const renderTaskRow = (
    task: Task,
    accentType: 'start' | 'due' | 'completed' | 'history',
  ) => {
    const isCompleted = task.status === 'completed';
    const isAbandoned = task.status === 'abandoned';
    const isRunning = task.isFocused && task.focusStartedAt !== null;
    const fState = task.focusState ?? 'focusing';
    const durationText =
      task.actualSec > 0 ? formatFocusedDuration(task.actualSec, locale) : null;
    const startTimeStr = formatDueTime(task.startAt);
    const dueTimeStr = formatDueTime(task.dueAt);
    const dueDateStr = extractLocalDate(task.dueAt);
    const isSameDayStartAndDue =
      accentType === 'start' && dueDateStr === selectedDate;
    const scheduleMeta = isSameDayStartAndDue
      ? startTimeStr
        ? isZh
          ? `${startTimeStr} 开始 · 当天截止${dueTimeStr && dueTimeStr !== startTimeStr ? ` (${dueTimeStr})` : ''}`
          : `${startTimeStr} start · Due today${dueTimeStr && dueTimeStr !== startTimeStr ? ` (${dueTimeStr})` : ''}`
        : isZh
          ? `当天截止${dueTimeStr ? ` ${dueTimeStr}` : ''}`
          : `Due today${dueTimeStr ? ` ${dueTimeStr}` : ''}`
      : accentType === 'due'
        ? dueTimeStr
          ? isZh
            ? `${dueTimeStr} 截止`
            : `Due ${dueTimeStr}`
          : isZh
            ? '当天截止'
            : 'Due today'
        : startTimeStr
          ? isZh
            ? `${startTimeStr} 开始`
            : `Starts ${startTimeStr}`
          : null;
    const estText =
      task.estimatedMin && task.estimatedMin > 0
        ? formatMinutesCompact(task.estimatedMin)
        : null;
    const handleRestore = () => {
      if (isAbandoned && onRestoreTask) {
        onRestoreTask(task);
      } else {
        onToggleComplete(task);
      }
    };
    return (
      <div
        key={`${accentType}-${task.id}`}
        className="fp-bento-card rounded-xl px-2.5 py-2 flex items-start justify-between gap-2 text-xs"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          {isAbandoned ? (
            <span
              className="mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 text-[11px]"
              style={{
                borderColor: 'var(--fp-border-strong)',
                color: 'var(--fp-text-3)',
              }}
              title={isZh ? '已放弃' : 'Abandoned'}
            >
              ×
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete(task);
              }}
              className="fp-hit-target mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors hover:border-[var(--fp-emerald)]"
              style={{
                borderColor: isCompleted ? 'var(--fp-emerald)' : 'var(--fp-border-strong)',
                backgroundColor: isCompleted ? 'var(--fp-emerald-soft)' : 'transparent',
              }}
              title={isZh ? '切换完成状态' : 'Toggle complete'}
              aria-label={isZh ? `切换完成：${task.title}` : `Toggle complete: ${task.title}`}
            >
              {isCompleted && (
                <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-emerald)' }} />
              )}
            </button>
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`shrink-0 rounded border px-1 py-0.5 text-[10px] font-mono font-semibold leading-none ${PRIORITY_BADGE[task.priority]}`}
              >
                {task.priority}
              </span>
              {onEditTask && !isCompleted && !isAbandoned ? (
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="truncate text-left hover:underline hover:text-[var(--fp-accent)] transition-colors"
                  style={{ color: 'var(--fp-text)' }}
                  title={isZh ? `${task.title}（点击编辑）` : `${task.title} (click to edit)`}
                >
                  {task.title}
                </button>
              ) : (
                <span
                  className={`truncate ${isCompleted || isAbandoned ? 'line-through opacity-55' : ''}`}
                  style={{ color: 'var(--fp-text)' }}
                  title={task.title}
                >
                  {task.title}
                </span>
              )}
            </div>
            {(scheduleMeta || estText || task.recurrence || accentType === 'history') && (
              <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {scheduleMeta && (
                  <span
                    className="font-mono tabular-nums"
                    style={{ color: isSameDayStartAndDue || accentType === 'due' ? 'var(--fp-rose)' : 'var(--fp-text-2)' }}
                  >
                    {scheduleMeta}
                  </span>
                )}
                {estText && (
                  <span
                    className="rounded px-1 py-0.5 font-mono tabular-nums"
                    style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
                  >
                    {estText}
                  </span>
                )}
                {accentType === 'history' && (
                  <span
                    className="shrink-0 rounded px-1 py-0.5"
                    style={{
                      backgroundColor: isAbandoned
                        ? 'var(--fp-card-subtle)'
                        : 'var(--fp-rose-soft)',
                      color: isAbandoned ? 'var(--fp-text-3)' : 'var(--fp-rose)',
                    }}
                  >
                    {isAbandoned
                      ? isZh
                        ? '已放弃'
                        : 'Abandoned'
                      : isZh
                        ? '未完成'
                        : 'Unfinished'}
                  </span>
                )}
                {task.recurrence && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-medium shrink-0"
                    style={{
                      backgroundColor: 'var(--fp-amber-soft)',
                      color: 'var(--fp-amber)',
                    }}
                  >
                    <Repeat className="w-2.5 h-2.5" />
                    {formatRecurrenceWithWeekday(task.recurrence, task.scheduledDate, locale)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {durationText && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[11px] font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                color: 'var(--fp-text-3)',
              }}
            >
              {durationText}
            </span>
          )}
          {(isCompleted || isAbandoned) ? (
            <button
              type="button"
              onClick={handleRestore}
              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium transition-opacity opacity-80 hover:opacity-100"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                color: 'var(--fp-text-2)',
              }}
              title={isZh ? '恢复为待办' : 'Restore to pending'}
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>{isZh ? '恢复' : 'Restore'}</span>
            </button>
          ) : (
            <>
              {onEditTask && (
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors hover:bg-[var(--fp-accent-soft)]"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-2)',
                  }}
                  title={isZh ? '编辑任务' : 'Edit task'}
                  aria-label={isZh ? `编辑任务：${task.title}` : `Edit task: ${task.title}`}
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleFocus(task.id)}
                className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors"
                style={{
                  backgroundColor: task.isFocused ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                  color: task.isFocused ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                }}
                title={
                  isRunning
                    ? isZh
                      ? '暂停专注'
                      : 'Pause focus'
                    : isZh
                      ? '开始专注'
                      : 'Start focus'
                }
                aria-label={
                  isRunning
                    ? isZh
                      ? `暂停专注：${task.title}`
                      : `Pause focus: ${task.title}`
                    : isZh
                      ? `开始专注：${task.title}`
                      : `Start focus: ${task.title}`
                }
              >
                {task.isFocused ? (
                  <FocusStatusGlyph focusState={fState} isRunning={isRunning} size="sm" />
                ) : isRunning ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderProjectedRow = (task: Task) => (
    <div
      key={`projected-${task.id}-${selectedDate}`}
      className="rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
      style={{
        backgroundColor: 'var(--fp-card-subtle)',
        border: '1px dashed var(--fp-border-strong)',
      }}
      title={
        isZh
          ? '周期任务预计排期：完成当前周期后将自动生成该日待办'
          : 'Projected recurring task: automatically generated once the current occurrence is completed'
      }
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span
          className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--fp-amber-soft)',
            color: 'var(--fp-amber)',
          }}
        >
          <Repeat className="w-2.5 h-2.5" />
        </span>
        <span className="truncate" style={{ color: 'var(--fp-text-2)' }}>
          {task.title}
        </span>
      </div>
      <span
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium shrink-0"
        style={{
          backgroundColor: 'var(--fp-amber-soft)',
          color: 'var(--fp-amber)',
        }}
      >
        {formatRecurrenceWithWeekday(task.recurrence, task.scheduledDate, locale)}
      </span>
    </div>
  );

  const getLoadColor = (ratio: number) =>
    ratio >= 1
      ? 'var(--fp-rose)'
      : ratio >= 0.75
        ? 'var(--fp-amber)'
        : 'var(--fp-emerald)';

  const renderWeekTaskCard = (task: Task, colDateStr: string) => {
    const timeText = formatDueTime(task.startAt ?? task.dueAt);
    const isPopoverOpen = rescheduleTaskId === task.id;
    const isDragging = dragTaskId === task.id;
    const isRunning = task.isFocused && task.focusStartedAt !== null;
    const fState = task.focusState ?? 'focusing';
    const subtasksDone = task.subtasks.filter((s) => s.completed).length;

    return (
      <div
        key={`wk-${task.id}`}
        draggable
        onDragStart={(e) => {
          setDragTaskId(task.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragTaskId(null);
          setDropDate(null);
          setDropToFlex(false);
        }}
        className={`fp-bento-card rounded-xl px-2.5 py-2 text-xs transition-[transform,opacity,box-shadow,border-color] duration-200 cursor-grab active:cursor-grabbing ${
          isDragging ? 'opacity-60 fp-weekly-card-dragging' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete(task);
              }}
              className="fp-hit-target mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors hover:border-[var(--fp-emerald)]"
              style={{ borderColor: 'var(--fp-border-strong)' }}
              title={isZh ? '标记完成' : 'Complete'}
              aria-label={isZh ? `完成：${task.title}` : `Complete: ${task.title}`}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-start gap-1.5 min-w-0">
                <span
                  className={`shrink-0 mt-[1px] rounded border px-1 py-0.5 text-[9.5px] font-mono font-semibold leading-none ${PRIORITY_BADGE[task.priority]}`}
                >
                  {task.priority}
                </span>
                {onEditTask ? (
                  <button
                    type="button"
                    onClick={() => onEditTask(task)}
                    className="text-left font-medium leading-snug break-words hover:text-[var(--fp-accent)] hover:underline transition-colors"
                    style={{ color: 'var(--fp-text)' }}
                    title={isZh ? `${task.title}（点击编辑）` : `${task.title} (click to edit)`}
                  >
                    {task.title}
                  </button>
                ) : (
                  <span
                    className="font-medium leading-snug break-words"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {task.title}
                  </span>
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono"
                style={{ color: 'var(--fp-text-3)' }}
              >
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                  {timeText ?? (isZh ? '随时' : 'Anytime')}
                </span>
                <span
                  className="rounded px-1 py-[1px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color:
                      task.estimatedMin && task.estimatedMin > 0
                        ? 'var(--fp-text-2)'
                        : 'var(--fp-text-3)',
                  }}
                >
                  {task.estimatedMin && task.estimatedMin > 0
                    ? formatMinutesCompact(task.estimatedMin)
                    : isZh
                      ? '待估时'
                      : 'Est?'}
                </span>
                {task.subtasks.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <ListChecks className="w-2.5 h-2.5 shrink-0 opacity-75" />
                    {subtasksDone}/{task.subtasks.length}
                  </span>
                )}
                {task.recurrence && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded px-1 py-[1px] font-sans font-medium"
                    style={{
                      backgroundColor: 'var(--fp-amber-soft)',
                      color: 'var(--fp-amber)',
                    }}
                  >
                    <Repeat className="w-2.5 h-2.5 shrink-0" />
                    {isZh ? '重复' : 'Repeat'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-reschedule-popover
              onClick={(e) => {
                e.stopPropagation();
                setRescheduleTaskId((prev) => (prev === task.id ? null : task.id));
              }}
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors hover:bg-[var(--fp-accent-soft)]"
              style={{
                backgroundColor: isPopoverOpen ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                color: isPopoverOpen ? 'var(--fp-accent)' : 'var(--fp-text-2)',
              }}
              title={isZh ? '改期' : 'Reschedule'}
              aria-label={isZh ? `改期：${task.title}` : `Reschedule: ${task.title}`}
            >
              <CalendarDays className="w-3 h-3" />
            </button>
            {onEditTask && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTask(task);
                }}
                className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors hover:bg-[var(--fp-accent-soft)]"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  color: 'var(--fp-text-2)',
                }}
                title={isZh ? '编辑任务' : 'Edit task'}
                aria-label={isZh ? `编辑任务：${task.title}` : `Edit task: ${task.title}`}
              >
                <Pencil className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFocus(task.id);
              }}
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors"
              style={{
                backgroundColor: task.isFocused ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                color: task.isFocused ? 'var(--fp-accent)' : 'var(--fp-text-2)',
              }}
              title={
                isRunning
                  ? isZh
                    ? '暂停专注'
                    : 'Pause focus'
                  : isZh
                    ? '开始专注'
                    : 'Start focus'
              }
              aria-label={
                isRunning
                  ? isZh
                    ? `暂停专注：${task.title}`
                    : `Pause focus: ${task.title}`
                  : isZh
                    ? `开始专注：${task.title}`
                    : `Start focus: ${task.title}`
              }
            >
              {task.isFocused ? (
                <FocusStatusGlyph focusState={fState} isRunning={isRunning} size="sm" />
              ) : isRunning ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {isPopoverOpen && (
          <div
            data-reschedule-popover
            onClick={(e) => e.stopPropagation()}
            className="mt-2 pt-2 border-t flex flex-wrap items-center gap-1"
            style={{ borderColor: 'var(--fp-border)' }}
          >
            <span className="text-[10.5px] mr-0.5" style={{ color: 'var(--fp-text-3)' }}>
              {isZh ? '移至' : 'Move:'}
            </span>
            {weeklyModel.days.map((d) => {
              const isCurrent = d.dateStr === colDateStr;
              return (
                <button
                  key={`mv-${task.id}-${d.dateStr}`}
                  type="button"
                  disabled={isCurrent || d.isPast}
                  onClick={() => void handleMoveTaskToDate(task, d.dateStr)}
                  className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border transition-colors disabled:opacity-35"
                  style={{
                    backgroundColor: isCurrent ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                    borderColor: isCurrent ? 'var(--fp-accent-border)' : 'var(--fp-border)',
                    color: isCurrent ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                  }}
                >
                  {d.weekdayShort}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void handleMoveTaskToDate(task, weeklyModel.nextMondayDateStr)}
              className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border hover:bg-[var(--fp-card-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                borderColor: 'var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
            >
              {isZh ? '下周一' : 'Next Mon'}
            </button>
            <button
              type="button"
              onClick={() => void handleClearTaskTime(task)}
              className="ml-auto rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border hover:bg-[var(--fp-card-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                borderColor: 'var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
            >
              {isZh ? '移入随时' : 'Unschedule'}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderWeekDaySection = (
    col: (typeof weeklyModel.days)[number],
    isOverviewMode: boolean,
  ) => {
    const loadColor = getLoadColor(col.loadRatio);
    const isDoneExpanded = expandedDoneDates.has(col.dateStr);
    const isDropTarget = dropDate === col.dateStr && !col.isPast;
    const isPastDropAttempt = dropDate === col.dateStr && col.isPast;

    return (
      <section
        key={`wk-sec-${col.dateStr}`}
        onDragOver={(e) => {
          if (!dragTaskId) return;
          e.preventDefault();
          if (dropDate !== col.dateStr) setDropDate(col.dateStr);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (dropDate === col.dateStr) setDropDate(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          void handleDropToDate(col.dateStr);
        }}
        className={`space-y-1.5 rounded-xl transition-[background-color,border-color,box-shadow,padding] duration-150 ${
          isDropTarget
            ? 'p-2 fp-weekly-drop-target'
            : isPastDropAttempt
              ? 'p-2 border border-dashed'
              : ''
        }`}
        style={
          isDropTarget
            ? { backgroundColor: 'var(--fp-accent-soft)', borderColor: 'var(--fp-accent)' }
            : isPastDropAttempt
              ? { backgroundColor: 'var(--fp-amber-soft)', borderColor: 'var(--fp-amber)' }
              : undefined
        }
      >
        {/* Day Header + Load Bar */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {isOverviewMode ? (
              <button
                type="button"
                onClick={() => {
                  selectDateAndSyncMonth(col.dateStr);
                  setWeekOverview(false);
                }}
                className="text-[12px] font-semibold whitespace-nowrap hover:underline"
                style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
              >
                {col.weekdayLabel} {col.mmdd}
              </button>
            ) : (
              <span
                className="text-[12px] font-semibold whitespace-nowrap"
                style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
              >
                {col.weekdayLabel} {col.mmdd}
              </span>
            )}
            {col.isToday && (
              <span
                className="rounded-full px-1.5 py-[1px] text-[9.5px] font-medium whitespace-nowrap"
                style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
              >
                {isZh ? '今天' : 'Today'}
              </span>
            )}
            {col.isPast && !col.isToday && (
              <span
                className="rounded-full px-1.5 py-[1px] text-[9.5px] font-medium whitespace-nowrap"
                style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-3)' }}
              >
                {isZh ? '已过去' : 'Past'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="text-[10.5px] font-mono tabular-nums whitespace-nowrap"
              style={{ color: col.loadRatio >= 0.75 ? loadColor : 'var(--fp-text-3)' }}
            >
              {formatHoursCompact(col.pendingMin)}/{formatHoursCompact(weeklyModel.dailyCapacityMin)}
            </span>
            <div
              className="w-12 h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--fp-border)' }}
            >
              <div
                className="h-full rounded-full transition-[width,background-color] duration-300"
                style={{
                  width: `${Math.round(col.loadRatio * 100)}%`,
                  backgroundColor: loadColor,
                }}
              />
            </div>
            <span
              className="text-[10.5px] font-mono tabular-nums whitespace-nowrap"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {col.pendingTasks.length}
            </span>
          </div>
        </div>

        {isDropTarget && (
          <div className="text-[10.5px] font-medium text-center py-0.5" style={{ color: 'var(--fp-accent)' }}>
            {isZh
              ? `松开排期到 ${col.weekdayLabel} ${col.mmdd}`
              : `Drop to schedule on ${col.weekdayLabel} ${col.mmdd}`}
          </div>
        )}
        {isPastDropAttempt && (
          <div className="text-[10.5px] font-medium text-center py-0.5" style={{ color: 'var(--fp-amber)' }}>
            {isZh ? '过去日期不可排期' : 'Cannot schedule on a past date'}
          </div>
        )}

        {col.pendingTasks.length > 0 ? (
          <div className="space-y-1.5">
            {col.pendingTasks.map((tk) => renderWeekTaskCard(tk, col.dateStr))}
          </div>
        ) : (
          col.projectedTasks.length === 0 && (
            <div
              className="rounded-xl border border-dashed px-3 py-3 text-center text-[11px]"
              style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-3)' }}
            >
              {col.isPast
                ? isZh
                  ? '当日无待办事项'
                  : 'No pending tasks'
                : isZh
                  ? '空档日 · 可在底部记下任务或从下方「随时」拖入排期'
                  : 'Open day · capture below or drag from Anytime'}
            </div>
          )
        )}

        {col.projectedTasks.length > 0 && (
          <div className="space-y-1">
            {col.projectedTasks.map((pt) => renderProjectedRow(pt))}
          </div>
        )}

        {col.completedTasks.length > 0 && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => toggleExpandedDone(col.dateStr)}
              className="inline-flex items-center gap-1 text-[11px] hover:opacity-80 transition-opacity"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <ChevronDown
                className={`w-3 h-3 transition-transform ${isDoneExpanded ? 'rotate-180' : ''}`}
              />
              <span>
                {isZh
                  ? `已完成 ${col.completedTasks.length} 项`
                  : `${col.completedTasks.length} completed`}
              </span>
            </button>
            {isDoneExpanded && (
              <div className="mt-1 space-y-1">
                {col.completedTasks.map((tk) => renderTaskRow(tk, 'completed'))}
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  const overviewDays = weeklyModel.days.filter(
    (col) => !col.isEmptyDay || col.isToday,
  );

  const viewSwitcher = (
    <div
      className="inline-flex items-center rounded-lg p-0.5 shrink-0"
      style={{
        backgroundColor: 'var(--fp-card-subtle)',
        border: '1px solid var(--fp-border)',
      }}
      role="tablist"
      aria-label={isZh ? '日历视图模式' : 'Calendar view mode'}
    >
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'week'}
        onClick={() => setViewMode('week')}
        className="px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap transition-colors"
        style={
          viewMode === 'week'
            ? { backgroundColor: 'var(--fp-card)', color: 'var(--fp-accent)' }
            : { color: 'var(--fp-text-3)' }
        }
      >
        {isZh ? '周规划' : 'Week'}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'month'}
        onClick={() => setViewMode('month')}
        className="px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap transition-colors"
        style={
          viewMode === 'month'
            ? { backgroundColor: 'var(--fp-card)', color: 'var(--fp-accent)' }
            : { color: 'var(--fp-text-3)' }
        }
      >
        {isZh ? '月历' : 'Month'}
      </button>
    </div>
  );

  const weekLabelSuffix =
    weekOffset === 0
      ? isZh
        ? '· 本周'
        : '· This week'
      : weekOffset === 1
        ? isZh
          ? '· 下周'
          : '· Next week'
        : weekOffset === -1
          ? isZh
            ? '· 上周'
            : '· Last week'
          : '';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto fp-scroll pr-0.5 pb-3 fp-surface-enter">
      {viewMode === 'week' ? (
        <>
          {/* Week Switcher + 7-Day Load Strip Card */}
          <div className="fp-bento-card rounded-[16px] p-3 shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w - 1)}
                  className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label={isZh ? '上一周' : 'Previous week'}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span
                  className="text-[12px] font-semibold font-mono whitespace-nowrap"
                  style={{ color: 'var(--fp-text)' }}
                >
                  {weeklyModel.rangeLabel}
                </span>
                {weekLabelSuffix && (
                  <span
                    className="text-[10.5px] whitespace-nowrap hidden sm:inline"
                    style={{ color: 'var(--fp-text-3)' }}
                  >
                    {weekLabelSuffix}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w + 1)}
                  className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label={isZh ? '下一周' : 'Next week'}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {weekOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setWeekOffset(0);
                      setWeekOverview(false);
                      selectDateAndSyncMonth(logicalToday);
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    {isZh ? '本周' : 'Today'}
                  </button>
                )}
              </div>

              {viewSwitcher}
            </div>

            {/* 7-Day Load Strip (Click to select day, drop to reschedule) */}
            <div className="grid grid-cols-7 gap-1">
              {weeklyModel.days.map((col) => {
                const isSelected = !weekOverview && col.dateStr === selectedDate;
                const isDropTarget = dropDate === col.dateStr && !col.isPast;
                const isPastDrop = dropDate === col.dateStr && col.isPast;
                return (
                  <button
                    key={`wk-strip-${col.dateStr}`}
                    type="button"
                    onClick={() => {
                      selectDateAndSyncMonth(col.dateStr);
                      setWeekOverview(false);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropDate !== col.dateStr) setDropDate(col.dateStr);
                    }}
                    onDragLeave={() => {
                      if (dropDate === col.dateStr) setDropDate(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropToDate(col.dateStr);
                    }}
                    className={`flex flex-col items-center rounded-xl px-1 py-1.5 transition-[background-color,border-color,box-shadow,transform] duration-150 ${
                      isDropTarget
                        ? 'fp-weekly-drop-target'
                        : isPastDrop
                          ? 'border border-dashed'
                          : 'border'
                    }`}
                    style={{
                      backgroundColor: isPastDrop
                        ? 'var(--fp-amber-soft)'
                        : isDropTarget || isSelected
                          ? 'var(--fp-accent-soft)'
                          : col.isToday
                            ? 'var(--fp-card)'
                            : 'var(--fp-card-subtle)',
                      borderColor: isPastDrop
                        ? 'var(--fp-amber)'
                        : isDropTarget
                          ? 'var(--fp-accent)'
                          : isSelected || col.isToday
                            ? 'var(--fp-accent-border)'
                            : 'var(--fp-border)',
                      opacity: col.isPast && !isSelected && !col.isToday ? 0.72 : 1,
                    }}
                    title={`${col.weekdayLabel} ${col.mmdd} · ${col.pendingTasks.length} ${isZh ? '待办' : 'pending'} (${formatHoursCompact(col.pendingMin)})`}
                  >
                    <span
                      className="text-[9.5px] font-medium leading-none"
                      style={{
                        color: isSelected || col.isToday ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                      }}
                    >
                      {col.weekdayShort}
                    </span>
                    <span
                      className="mt-1 text-[11px] font-mono font-semibold leading-none"
                      style={{
                        color: isSelected || col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)',
                      }}
                    >
                      {col.dayNum}
                    </span>
                    <div
                      className="mt-1.5 h-1 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--fp-border)' }}
                    >
                      <div
                        className="h-full rounded-full transition-[width,background-color] duration-300"
                        style={{
                          width: `${Math.round(col.loadRatio * 100)}%`,
                          backgroundColor: getLoadColor(col.loadRatio),
                        }}
                      />
                    </div>
                    <span
                      className="mt-1 text-[9px] font-mono leading-none"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      {col.pendingTasks.length > 0 ? col.pendingTasks.length : '·'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Summary & Week Overview Toggle */}
            <div
              className="flex items-center justify-between pt-1.5 text-[10.5px]"
              style={{ borderTop: '1px solid var(--fp-border)', color: 'var(--fp-text-3)' }}
            >
              <span className="font-mono tabular-nums">
                {isZh
                  ? `本周待办 ${weeklyModel.totalPendingCount} · ${formatHoursCompact(weeklyModel.totalPendingMin)}`
                  : `${weeklyModel.totalPendingCount} pending · ${formatHoursCompact(weeklyModel.totalPendingMin)}`}
              </span>
              <button
                type="button"
                onClick={() => setWeekOverview((v) => !v)}
                className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors"
                style={{
                  backgroundColor: weekOverview ? 'var(--fp-accent-soft)' : 'transparent',
                  color: weekOverview ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                }}
              >
                {weekOverview
                  ? isZh
                    ? '返回单日'
                    : 'Single day'
                  : isZh
                    ? '查看全周'
                    : 'Full week'}
              </button>
            </div>
          </div>

          {toast && (
            <div
              className="self-start inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium fp-surface-enter shrink-0"
              style={
                toast.tone === 'warn'
                  ? { backgroundColor: 'var(--fp-amber-soft)', color: 'var(--fp-amber)' }
                  : { backgroundColor: 'var(--fp-emerald-soft)', color: 'var(--fp-emerald)' }
              }
            >
              <Check className="w-3 h-3" />
              <span>{toast.msg}</span>
            </div>
          )}

          {/* Selected Day or Full Week Overview Task Area */}
          <div className="space-y-3 shrink-0">
            {weekOverview ? (
              overviewDays.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed px-3 py-5 text-center text-[11px]"
                  style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-3)' }}
                >
                  {isZh ? '本周暂无已排期任务' : 'No scheduled tasks this week'}
                </div>
              ) : (
                overviewDays.map((col) => renderWeekDaySection(col, true))
              )
            ) : (
              renderWeekDaySection(selectedDayCol, false)
            )}
          </div>

          {/* Persistent Anytime · Flexible Tray */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!dropToFlex) setDropToFlex(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDropToFlex(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              void handleDropToFlexibleTray();
            }}
            className={`rounded-2xl p-2.5 space-y-2 transition-[background-color,border-color,box-shadow] duration-150 shrink-0 ${
              dropToFlex ? 'fp-weekly-drop-target' : 'border'
            }`}
            style={{
              backgroundColor: dropToFlex ? 'var(--fp-accent-soft)' : 'var(--fp-card)',
              borderColor: dropToFlex ? 'var(--fp-accent)' : 'var(--fp-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Inbox className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-2)' }} />
                <span className="text-[11.5px] font-semibold" style={{ color: 'var(--fp-text)' }}>
                  {isZh ? '随时 · 待安排' : 'Anytime · Flexible'}
                </span>
                <span
                  className="rounded-full px-1.5 py-[1px] text-[10px] font-mono"
                  style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
                >
                  {weeklyModel.flexibleTasks.length}
                </span>
              </div>
              <span className="text-[10px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                {dropToFlex
                  ? isZh
                    ? '松开清除具体时间'
                    : 'Drop to clear time'
                  : isZh
                    ? '拖入上方排期 / 拖回清时间'
                    : 'Drag up to schedule / here to clear'}
              </span>
            </div>

            {weeklyModel.flexibleTasks.length === 0 ? (
              <div className="text-[11px] py-1" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '本周所有待办均已安排具体时间。' : 'All pending tasks have scheduled times.'}
              </div>
            ) : (
              <div className="space-y-1">
                {weeklyModel.flexibleTasks.map((task) => (
                  <div
                    key={`wk-flex-${task.id}`}
                    draggable
                    onDragStart={(e) => {
                      setDragTaskId(task.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDragTaskId(null);
                      setDropDate(null);
                      setDropToFlex(false);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11.5px] cursor-grab active:cursor-grabbing hover:border-[var(--fp-accent-border)] transition-[transform,opacity,box-shadow,border-color] duration-200 ${
                      dragTaskId === task.id ? 'opacity-60 fp-weekly-card-dragging' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                      borderColor: 'var(--fp-border)',
                      color: 'var(--fp-text)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`rounded px-1 py-[0.5px] text-[9.5px] font-mono font-semibold border shrink-0 ${PRIORITY_BADGE[task.priority]}`}
                      >
                        {task.priority}
                      </span>
                      {onEditTask ? (
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="truncate font-medium text-left hover:text-[var(--fp-accent)] hover:underline"
                          title={task.title}
                        >
                          {task.title}
                        </button>
                      ) : (
                        <span className="truncate font-medium" title={task.title}>
                          {task.title}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="text-[10px] font-mono tabular-nums"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        {task.estimatedMin && task.estimatedMin > 0
                          ? formatMinutesCompact(task.estimatedMin)
                          : task.scheduledDate.slice(5)}
                      </span>
                      {!weekOverview && !selectedDayCol.isPast && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveTaskToDate(task, selectedDayCol.dateStr);
                          }}
                          className="fp-hit-target p-1 rounded-md hover:bg-[var(--fp-accent-soft)] transition-colors"
                          style={{ color: 'var(--fp-accent)' }}
                          title={
                            isZh
                              ? `排期到 ${selectedDayCol.weekdayLabel} ${selectedDayCol.mmdd}`
                              : `Schedule on ${selectedDayCol.weekdayLabel} ${selectedDayCol.mmdd}`
                          }
                          aria-label={
                            isZh
                              ? `排期到 ${selectedDayCol.weekdayLabel}：${task.title}`
                              : `Schedule ${task.title}`
                          }
                        >
                          <CalendarDays className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Month Grid Bento Tile */}
          <div className="fp-bento-card rounded-[16px] p-3 shrink-0">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--fp-text)' }}>
                  {monthTitle}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label="Next month"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {(viewYear !== todayParts.year ||
                  viewMonth !== todayParts.month ||
                  selectedDate !== logicalToday) && (
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    {isZh ? '今天' : 'Today'}
                  </button>
                )}
              </div>
              {viewSwitcher}
            </div>

        <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
          {(isZh ? WEEKDAYS_ZH : WEEKDAYS_EN).map((w, i) => (
            <div
              key={`${w}-${i}`}
              className="text-[11px] font-medium py-0.5"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateStr || !cell.day) {
              return <div key={`empty-${idx}`} className="h-7" />;
            }
            const bucket = dateIndex.get(cell.dateStr);
            const hasStart = Boolean(bucket && bucket.start.length > 0);
            const hasDue = Boolean(
              bucket &&
                (bucket.due.length > 0 ||
                  bucket.start.some((t) => extractLocalDate(t.dueAt) === cell.dateStr)),
            );
            const hasCompleted = Boolean(bucket && bucket.completed.length > 0);
            const hasRecurring =
              (projectedByDate.get(cell.dateStr)?.length ?? 0) > 0 ||
              Boolean(bucket && bucket.start.some((t) => t.recurrence));
            const hasAbandonedOnly = Boolean(
              bucket &&
                bucket.abandoned.length > 0 &&
                !hasStart &&
                !hasDue &&
                !hasCompleted &&
                !hasRecurring,
            );
            const isSelected = cell.dateStr === selectedDate;
            const isToday = cell.dateStr === logicalToday;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr!)}
                className="h-7 rounded-lg flex flex-col items-center justify-center relative transition-[background-color,border-color,color] text-[11px] tabular-nums"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--fp-accent)'
                    : isToday
                      ? 'var(--fp-accent-soft)'
                      : 'transparent',
                  color: isSelected
                    ? 'var(--fp-on-accent)'
                    : isToday
                      ? 'var(--fp-accent)'
                      : 'var(--fp-text)',
                  fontWeight: isSelected || isToday ? 600 : 400,
                }}
              >
                <span className="leading-none">{cell.day}</span>
                {(hasStart || hasDue || hasCompleted || hasRecurring || hasAbandonedOnly) && (
                  <span className="flex items-center gap-0.5 mt-0.5">
                    {hasStart && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-accent)' }}
                      />
                    )}
                    {hasDue && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-rose)' }}
                      />
                    )}
                    {hasCompleted && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-emerald)' }}
                      />
                    )}
                    {hasRecurring && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-amber)' }}
                      />
                    )}
                    {hasAbandonedOnly && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-text-3)' }}
                      />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div
          className="mt-2 pt-1.5 flex items-center justify-between text-[11px]"
          style={{ borderTop: '1px solid var(--fp-border)', color: 'var(--fp-text-3)' }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-accent)' }} />
              {isZh ? '计划开始' : 'Planned'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
              {isZh ? '当天截止' : 'Due'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />
              {isZh ? '已完成' : 'Done'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-amber)' }} />
              {isZh ? '周期预计' : 'Recurring'}
            </span>
          </div>
          <span className="font-mono tabular-nums">{selectedDate}</span>
        </div>
      </div>

      {/* Selected Day View: Past History vs Today/Future Planning */}
      <div className="space-y-2.5 pb-1">
        {isPastDate ? (
          <>
            <section className="space-y-1">
              <div className="flex items-center justify-between px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />
                  {isZh ? '已完成' : 'Completed'}
                </span>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                  {selectedBucket.completed.length}
                </span>
              </div>
              {selectedBucket.completed.length === 0 ? (
                <div
                  className="rounded-xl px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-3)',
                  }}
                >
                  {isZh ? '当日暂无已完成事项' : 'No completed tasks'}
                </div>
              ) : (
                <div className="space-y-1">
                  {selectedBucket.completed.map((tk) => renderTaskRow(tk, 'completed'))}
                </div>
              )}
            </section>

            <section className="space-y-1">
              <div className="flex items-center justify-between px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
                  {isZh ? '未完成 / 已放弃' : 'Unfinished / Abandoned'}
                </span>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                  {pastUnfinishedAndAbandoned.length}
                </span>
              </div>
              {pastUnfinishedAndAbandoned.length === 0 ? (
                <div
                  className="rounded-xl px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-3)',
                  }}
                >
                  {isZh ? '当日无未完成或已放弃事项' : 'No unfinished or abandoned tasks'}
                </div>
              ) : (
                <div className="space-y-1">
                  {pastUnfinishedAndAbandoned.map((tk) => renderTaskRow(tk, 'history'))}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            <section className="space-y-1">
              <div className="flex items-center justify-between px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-accent)' }} />
                  {isZh ? '计划开始' : 'Planned to Start'}
                </span>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                  {selectedBucket.start.length}
                </span>
              </div>
              {selectedBucket.start.length === 0 ? (
                <div
                  className="rounded-xl px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-3)',
                  }}
                >
                  {isZh ? '当日暂无计划开始事项' : 'No planned tasks'}
                </div>
              ) : (
                <div className="space-y-1">
                  {selectedBucket.start.map((tk) => renderTaskRow(tk, 'start'))}
                </div>
              )}
            </section>

            {selectedProjectedRecurring.length > 0 && (
              <section className="space-y-1">
                <div className="flex items-center justify-between px-0.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-amber)' }} />
                    {isZh ? '周期预计' : 'Recurring Preview'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                    {selectedProjectedRecurring.length}
                  </span>
                </div>
                <div className="space-y-1">
                  {selectedProjectedRecurring.map((tk) => renderProjectedRow(tk))}
                </div>
              </section>
            )}

            <section className="space-y-1">
              <div className="flex items-center justify-between px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
                  {isZh ? '当天截止' : 'Due on This Day'}
                </span>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                  {selectedBucket.due.length}
                </span>
              </div>
              {selectedBucket.due.length === 0 ? (
                <div
                  className="rounded-xl px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-3)',
                  }}
                >
                  {isZh ? '当日暂无截止事项' : 'No tasks due'}
                </div>
              ) : (
                <div className="space-y-1">
                  {selectedBucket.due.map((tk) => renderTaskRow(tk, 'due'))}
                </div>
              )}
            </section>

            {selectedBucket.completed.length > 0 && (
              <section className="space-y-1">
                <div className="flex items-center justify-between px-0.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />
                    {isZh ? '已完成' : 'Completed'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                    {selectedBucket.completed.length}
                  </span>
                </div>
                <div className="space-y-1">
                  {selectedBucket.completed.map((tk) => renderTaskRow(tk, 'completed'))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
        </>
      )}
    </div>
  );
};
