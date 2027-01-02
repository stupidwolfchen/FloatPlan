import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { hudStore } from '../../stores/hudStore';
import type { ResolvedLocale } from '../../lib/i18n';
import {
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
  shiftTaskTimestampsToDate,
} from '../../lib/recurrence';
import { formatDueTime, formatMinutesCompact, sortTasks } from '../../lib/sorting';
import { formatHoursCompact, getMondayOfWeek } from '../../lib/weeklyPlan';
import { FocusStatusGlyph, formatFocusedDuration } from '../VisualFeedback';
import { PriorityBadge } from './PriorityBadge';
import { TaskDurationText } from './TaskMeta';

interface CalendarViewProps {
  tasks: Task[];
  logicalToday: string;
  locale: ResolvedLocale;
  sortMode?: Settings['sortMode'];
  dailyCapacityMin?: number;
  respectCnHolidays?: boolean;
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

function addYmdDays(ymd: string, delta: number): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(year, month, day + delta);
  return toYmd(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function buildMonthGridCells(
  year: number,
  month: number,
): Array<{ dateStr: string | null; day: number | null }> {
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ dateStr: string | null; day: number | null }> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push({ dateStr: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ dateStr: toYmd(year, month, d), day: d });
  }
  return cells;
}

function buildWeekStripForDate(ymd: string): Array<{ dateStr: string; day: number }> {
  const { year, month, day } = parseYmd(ymd);
  const base = new Date(year, month, day);
  const mondayOffset = (base.getDay() + 6) % 7;
  const cells: Array<{ dateStr: string; day: number }> = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(year, month, day - mondayOffset + i);
    cells.push({
      dateStr: toYmd(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      day: dt.getDate(),
    });
  }
  return cells;
}

function extractLocalDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.length >= 10 ? iso.slice(0, 10) : null;
  }
  return toYmd(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatSelectedDateCaption(ymd: string, isZh: boolean): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(year, month, day);
  if (isZh) {
    const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()] ?? '';
    return `${month + 1}月${day}日 ${wd}`;
  }
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' });
}

const WEEKDAYS_ZH = ['一', '二', '三', '四', '五', '六', '日'];
const WEEKDAYS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  logicalToday,
  locale,
  sortMode = 'smart',
  dailyCapacityMin = 480,
  respectCnHolidays = false,
  onSelectedDateChange,
  onToggleComplete,
  onRestoreTask,
  onToggleFocus,
  onEditTask,
  onRefresh,
}) => {
  const isZh = locale === 'zh-CN';
  const todayParts = useMemo(() => parseYmd(logicalToday), [logicalToday]);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [selectedDate, setSelectedDate] = useState(logicalToday);

  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const [dropToFlex, setDropToFlex] = useState(false);
  const [flexTrayOpen, setFlexTrayOpen] = useState(false);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(null);
  const [inspectedCompletedId, setInspectedCompletedId] = useState<string | null>(null);
  const [monthCollapsed, setMonthCollapsed] = useState(false);
  const [rescheduleCalMonth, setRescheduleCalMonth] = useState<{ year: number; month: number }>(() => ({
    year: todayParts.year,
    month: todayParts.month,
  }));
  const [dragNavEdge, setDragNavEdge] = useState<'prev-month' | 'next-month' | null>(null);
  const dragNavTimerRef = useRef<number | null>(null);

  const clearDragNavTimer = () => {
    if (dragNavTimerRef.current !== null) {
      window.clearTimeout(dragNavTimerRef.current);
      dragNavTimerRef.current = null;
    }
    setDragNavEdge(null);
  };

  useEffect(() => {
    return () => {
      if (dragNavTimerRef.current !== null) {
        window.clearTimeout(dragNavTimerRef.current);
      }
    };
  }, []);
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

  const handleDropToDate = async (targetDate: string, e?: React.DragEvent) => {
    const taskId = dragTaskId || e?.dataTransfer?.getData('text/plain') || null;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    clearDragNavTimer();
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    hudStore.triggerSurge(0.85, 'reschedule');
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

  const handleDropToFlexibleTray = async (e?: React.DragEvent) => {
    const taskId = dragTaskId || e?.dataTransfer?.getData('text/plain') || null;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    clearDragNavTimer();
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    hudStore.triggerSurge(0.65, 'reschedule');
    await handleClearTaskTime(task);
  };

  // All untimed pending tasks across all dates for the Anytime · Flexible tray
  const flexibleTasks = useMemo(
    () =>
      sortTasks(
        tasks.filter(
          (t) =>
            !t.deletedAt &&
            t.status === 'pending' &&
            !t.startAt &&
            !t.dueAt &&
            t.scheduledDate !== selectedDate,
        ),
        sortMode,
      ),
    [tasks, sortMode, selectedDate],
  );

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

  const projectedByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const cell of calendarCells) {
      if (!cell.dateStr) continue;
      const projected = getProjectedRecurringTasksForDate(tasks, cell.dateStr, { respectCnHolidays });
      if (projected.length > 0) {
        map.set(cell.dateStr, projected);
      }
    }
    return map;
  }, [calendarCells, tasks, respectCnHolidays]);

  const selectedBucket = dateIndex.get(selectedDate) ?? {
    start: [],
    due: [],
    completed: [],
    abandoned: [],
  };
  const isPastDate = selectedDate < logicalToday;
  const safeCapacityMin = Math.max(60, dailyCapacityMin || 480);
  const selectedPendingMin = useMemo(
    () =>
      selectedBucket.start.reduce(
        (sum, t) => sum + (t.estimatedMin && t.estimatedMin > 0 ? t.estimatedMin : 30),
        0,
      ),
    [selectedBucket.start],
  );
  const selectedLoadRatio = Math.min(1, selectedPendingMin / safeCapacityMin);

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
      getProjectedRecurringTasksForDate(tasks, selectedDate, { respectCnHolidays }),
    [projectedByDate, selectedDate, tasks, respectCnHolidays],
  );

  const nextMondayDateStr = useMemo(() => getMondayOfWeek(logicalToday, 1), [logicalToday]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleDragOverNavEdge = (
    e: React.DragEvent,
    edge: 'prev-month' | 'next-month',
  ) => {
    if (!dragTaskId && !e.dataTransfer.types.includes('text/plain')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragNavEdge === edge && dragNavTimerRef.current !== null) return;
    clearDragNavTimer();
    setDragNavEdge(edge);
    dragNavTimerRef.current = window.setTimeout(() => {
      dragNavTimerRef.current = null;
      if (edge === 'prev-month') {
        setViewMonth((m) => {
          if (m === 0) {
            setViewYear((y) => y - 1);
            return 11;
          }
          return m - 1;
        });
      } else if (edge === 'next-month') {
        setViewMonth((m) => {
          if (m === 11) {
            setViewYear((y) => y + 1);
            return 0;
          }
          return m + 1;
        });
      }
      setDragNavEdge(null);
    }, 480);
  };

  const openRescheduleDrawer = (task: Task, colDateStr: string) => {
    setRescheduleTaskId((prev) => {
      if (prev === task.id) return null;
      const anchor = colDateStr >= logicalToday ? colDateStr : logicalToday;
      const parts = parseYmd(anchor);
      setRescheduleCalMonth({ year: parts.year, month: parts.month });
      return task.id;
    });
  };

  const rescheduleMiniCells = useMemo(
    () => buildMonthGridCells(rescheduleCalMonth.year, rescheduleCalMonth.month),
    [rescheduleCalMonth.year, rescheduleCalMonth.month],
  );

  const canShiftReschedulePrevMonth =
    rescheduleCalMonth.year > todayParts.year ||
    (rescheduleCalMonth.year === todayParts.year && rescheduleCalMonth.month > todayParts.month);

  const shiftRescheduleMonth = (delta: number) => {
    const d = new Date(rescheduleCalMonth.year, rescheduleCalMonth.month + delta, 1);
    const nextY = d.getFullYear();
    const nextM = d.getMonth();
    if (nextY < todayParts.year || (nextY === todayParts.year && nextM < todayParts.month)) return;
    setRescheduleCalMonth({ year: nextY, month: nextM });
  };

  const compactMonthWeekCells = useMemo(() => buildWeekStripForDate(selectedDate), [selectedDate]);
  const isMonthCompact = monthCollapsed && !dragTaskId;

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

  const getLoadColor = (ratio: number) =>
    ratio >= 1
      ? 'var(--fp-rose)'
      : ratio >= 0.75
        ? 'var(--fp-amber)'
        : 'var(--fp-emerald)';

  const renderProjectedRow = (task: Task, dateKey: string) => (
    <div
      key={`projected-${task.id}-${dateKey}`}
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
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium shrink-0"
        style={{
          backgroundColor: 'var(--fp-amber-soft)',
          color: 'var(--fp-amber)',
        }}
      >
        {formatRecurrenceWithWeekday(task.recurrence, task.scheduledDate, locale)}
      </span>
    </div>
  );

  // Unified task card for both Week & Month views with hover-revealed secondary actions
  const renderUnifiedTaskCard = (
    task: Task,
    colDateStr: string,
    accentType: 'start' | 'due' | 'completed' | 'history' = 'start',
  ) => {
    const isCompleted = task.status === 'completed';
    const isAbandoned = task.status === 'abandoned';
    const isInteractive = !isCompleted && !isAbandoned;
    const isPopoverOpen = isInteractive && rescheduleTaskId === task.id;
    const isDragging = dragTaskId === task.id;
    const isRunning = task.isFocused && task.focusStartedAt !== null;
    const fState = task.focusState ?? 'focusing';
    const subtasksDone = task.subtasks.filter((s) => s.completed).length;

    const startTimeStr = formatDueTime(task.startAt);
    const dueTimeStr = formatDueTime(task.dueAt);
    const dueDateStr = extractLocalDate(task.dueAt);
    const isSameDayStartAndDue = accentType === 'start' && dueDateStr === colDateStr;
    const timeLabel = isSameDayStartAndDue
      ? startTimeStr
        ? isZh
          ? `${startTimeStr} · 当天截止${dueTimeStr && dueTimeStr !== startTimeStr ? ` ${dueTimeStr}` : ''}`
          : `${startTimeStr} · Due${dueTimeStr && dueTimeStr !== startTimeStr ? ` ${dueTimeStr}` : ''}`
        : isZh
          ? `当天截止${dueTimeStr ? ` ${dueTimeStr}` : ''}`
          : `Due${dueTimeStr ? ` ${dueTimeStr}` : ''}`
      : accentType === 'due'
        ? dueTimeStr
          ? isZh
            ? `${dueTimeStr} 截止`
            : `Due ${dueTimeStr}`
          : isZh
            ? '当天截止'
            : 'Due today'
        : startTimeStr ?? (isZh ? '随时' : 'Anytime');

    const estText =
      task.estimatedMin && task.estimatedMin > 0
        ? formatMinutesCompact(task.estimatedMin)
        : null;
    const durationText =
      task.actualSec > 0 ? formatFocusedDuration(task.actualSec, locale) : null;

    const isCompletedExpanded = isCompleted && inspectedCompletedId === task.id;
    const completedTimeStr =
      isCompleted && task.completedAt && !Number.isNaN(Date.parse(task.completedAt))
        ? new Date(task.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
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
        key={`${accentType}-${colDateStr}-${task.id}`}
        draggable={isInteractive}
        onDragStart={(e) => {
          if (!isInteractive) return;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', task.id);
          setDragTaskId(task.id);
        }}
        onDragEnd={() => {
          setDragTaskId(null);
          setDropDate(null);
          setDropToFlex(false);
          clearDragNavTimer();
        }}
        onClick={
          isCompleted
            ? () => setInspectedCompletedId((prev) => (prev === task.id ? null : task.id))
            : undefined
        }
        role={isCompleted ? 'button' : undefined}
        tabIndex={isCompleted ? 0 : undefined}
        aria-expanded={isCompleted ? isCompletedExpanded : undefined}
        onKeyDown={
          isCompleted
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setInspectedCompletedId((prev) => (prev === task.id ? null : task.id));
                }
              }
            : undefined
        }
        className={`group relative rounded-xl px-2.5 py-2 text-[12.5px] transition-colors ${
          isInteractive
            ? 'cursor-grab active:cursor-grabbing'
            : isCompleted
              ? 'cursor-pointer'
              : ''
        } ${
          isDragging
            ? 'bg-[var(--fp-card)] opacity-45 ring-2 ring-[var(--fp-accent)]'
            : isPopoverOpen
              ? 'bg-[var(--fp-card)] ring-1 ring-[var(--fp-accent-border)]'
              : 'bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)]'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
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
          ) : isCompleted ? (
            <span
              className="mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center"
              style={{
                borderColor: 'var(--fp-emerald)',
                backgroundColor: 'var(--fp-emerald-soft)',
              }}
              title={isZh ? '已完成（仅查看）' : 'Completed (read-only)'}
              aria-hidden="true"
            >
              <Check className="w-2.5 h-2.5 fp-check-icon" style={{ color: 'var(--fp-emerald)' }} />
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete(task);
              }}
              className="fp-hit-target mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors hover:border-[var(--fp-emerald)]"
              style={{
                borderColor: 'var(--fp-border-strong)',
                backgroundColor: 'var(--fp-card)',
              }}
              title={isZh ? '切换完成状态' : 'Toggle complete'}
              aria-label={isZh ? `完成：${task.title}` : `Complete: ${task.title}`}
            />
          )}

          <div className={`min-w-0 flex-1 space-y-1 ${isInteractive && colDateStr < logicalToday && !isPopoverOpen ? 'pr-12' : task.isFocused && isInteractive ? 'pr-7' : ''}`}>
            <div className="flex items-start gap-1.5 min-w-0">
              {onEditTask && isInteractive ? (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={() => onEditTask(task)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEditTask(task);
                    }
                  }}
                  className="text-left text-[12.5px] font-medium leading-snug break-words cursor-pointer hover:text-[var(--fp-accent)] hover:underline transition-colors"
                  style={{ color: 'var(--fp-text)' }}
                  title={isZh ? `${task.title}（点击编辑，拖拽改期）` : `${task.title} (click to edit, drag to reschedule)`}
                >
                  {task.title}
                </span>
              ) : (
                <span
                  className={`text-[12.5px] font-medium leading-snug break-words ${
                    isCompleted || isAbandoned ? 'line-through opacity-55' : ''
                  }`}
                  style={{ color: 'var(--fp-text)' }}
                >
                  {task.title}
                </span>
              )}
              <PriorityBadge priority={task.priority} locale={locale} className="mt-[2px]" />
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono tabular-nums"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {isInteractive && (
                <span
                  className="inline-flex items-center gap-0.5 tabular-nums"
                  style={{
                    color:
                      isSameDayStartAndDue || accentType === 'due'
                        ? 'var(--fp-rose)'
                        : 'var(--fp-text-3)',
                  }}
                >
                  <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                  {timeLabel}
                </span>
              )}
              {estText && isInteractive && task.estimatedMin && (
                <TaskDurationText
                  minutes={task.estimatedMin}
                  title={isZh ? `预估时长 ${estText}` : `Estimated ${estText}`}
                />
              )}
              {durationText && (
                <span
                  className="rounded px-1 py-[1px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-3)',
                  }}
                >
                  {durationText}
                </span>
              )}
              {isCompleted && completedTimeStr && (
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                  {isZh ? `${completedTimeStr} 完成` : `Done ${completedTimeStr}`}
                </span>
              )}
              {task.subtasks.length > 0 && (isInteractive || isCompleted) && (
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <ListChecks className="w-2.5 h-2.5 shrink-0 opacity-75" />
                  {subtasksDone}/{task.subtasks.length}
                </span>
              )}
              {accentType === 'history' && (
                <span
                  className="rounded px-1 py-[1px] font-sans"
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
                  className="inline-flex items-center gap-0.5 rounded px-1 py-[1px] font-sans font-medium"
                  style={{
                    backgroundColor: 'var(--fp-amber-soft)',
                    color: 'var(--fp-amber)',
                  }}
                >
                  <Repeat className="w-2.5 h-2.5 shrink-0" />
                  {formatRecurrenceWithWeekday(task.recurrence, task.scheduledDate, locale)}
                </span>
              )}
            </div>
          </div>

          {/* Abandoned tasks keep hover restore; completed tasks are strictly read-only with expandable details */}
          {isAbandoned && (
            <button
              type="button"
              onClick={handleRestore}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10.5px] font-medium opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                color: 'var(--fp-text-2)',
              }}
              title={isZh ? '恢复为待办' : 'Restore to pending'}
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>{isZh ? '恢复' : 'Restore'}</span>
            </button>
          )}
          {isCompleted && (
            <span
              className="shrink-0 mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-md opacity-55 group-hover:opacity-100 transition-opacity"
              style={{ color: 'var(--fp-text-3)' }}
              aria-hidden="true"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${isCompletedExpanded ? 'rotate-180' : ''}`}
              />
            </span>
          )}
        </div>

        {/* Read-only details drawer for completed tasks */}
        {isCompletedExpanded && (
          <div
            className="mt-2 pt-2 pl-6 space-y-1.5 text-[11px]"
            style={{ borderTop: '1px solid var(--fp-border)', color: 'var(--fp-text-2)' }}
          >
            {task.notes && task.notes.trim().length > 0 && (
              <p className="whitespace-pre-wrap break-words leading-relaxed" style={{ color: 'var(--fp-text-2)' }}>
                {task.notes}
              </p>
            )}
            {task.subtasks.length > 0 && (
              <div className="space-y-1">
                {task.subtasks.map((st) => (
                  <div key={st.id} className="flex items-start gap-1.5 text-[10.5px]">
                    <span
                      className="mt-[2px] w-3 h-3 rounded-full border shrink-0 flex items-center justify-center"
                      style={{
                        borderColor: st.completed ? 'var(--fp-emerald)' : 'var(--fp-border-strong)',
                        backgroundColor: st.completed ? 'var(--fp-emerald-soft)' : 'transparent',
                      }}
                    >
                      {st.completed && <Check className="w-2 h-2 fp-check-icon" style={{ color: 'var(--fp-emerald)' }} />}
                    </span>
                    <span
                      className={`break-words ${st.completed ? 'line-through opacity-65' : ''}`}
                      style={{ color: 'var(--fp-text-2)' }}
                    >
                      {st.title}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {(!task.notes || task.notes.trim().length === 0) && task.subtasks.length === 0 && (
              <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {isZh
                  ? `已完成归档（仅查看）${durationText ? ` · 累计专注 ${durationText}` : ''}`
                  : `Completed archive (read-only)${durationText ? ` · Focused ${durationText}` : ''}`}
              </div>
            )}
          </div>
        )}

        {/* Subtle always-visible reschedule pill for past-date unfinished tasks */}
        {isInteractive && colDateStr < logicalToday && !isPopoverOpen && (
          <div className="absolute right-2 top-1.5 group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity">
            <button
              type="button"
              data-reschedule-popover
              onClick={(e) => {
                e.stopPropagation();
                openRescheduleDrawer(task, colDateStr);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
              title={isZh ? '挪到未来日期' : 'Move to a future date'}
            >
              <CalendarDays className="w-2.5 h-2.5" />
              <span>{isZh ? '挪期' : 'Move'}</span>
            </button>
          </div>
        )}

        {/* Always-visible running focus glyph when active (compact indicator) */}
        {isInteractive && task.isFocused && colDateStr >= logicalToday && !isPopoverOpen && (
          <div className="absolute right-2 top-2 group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity pointer-events-none">
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-lg"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
            >
              <FocusStatusGlyph focusState={fState} isRunning={isRunning} size="sm" />
            </span>
          </div>
        )}

        {/* Hover-revealed Action Pill (keeps full title width at rest) */}
        {isInteractive && (
          <div
            className={`absolute right-1.5 top-1.5 flex items-center gap-1 rounded-lg px-1 py-0.5 border transition-opacity ${
              isPopoverOpen
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
            }`}
            style={{
              backgroundColor: 'var(--fp-card)',
              borderColor: 'var(--fp-border)',
            }}
          >
            <button
              type="button"
              data-reschedule-popover
              onClick={(e) => {
                e.stopPropagation();
                openRescheduleDrawer(task, colDateStr);
              }}
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors hover:bg-[var(--fp-accent-soft)]"
              style={{
                backgroundColor: isPopoverOpen ? 'var(--fp-accent-soft)' : 'transparent',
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
                className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors hover:bg-[var(--fp-accent-soft)]"
                style={{ color: 'var(--fp-text-2)' }}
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
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors hover:bg-[var(--fp-accent-soft)]"
              style={{
                backgroundColor: task.isFocused ? 'var(--fp-accent-soft)' : 'transparent',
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
        )}

        {/* Inline Built-in Mini Calendar Reschedule Drawer (Week & Month views) */}
        {isPopoverOpen && (
          <div
            data-reschedule-popover
            onClick={(e) => e.stopPropagation()}
            className="mt-2 pt-2 border-t space-y-2"
            style={{ borderColor: 'var(--fp-border)' }}
          >
            {/* Quick Target Pills */}
            <div className="flex flex-wrap items-center gap-1">
              {[
                { label: isZh ? '今天' : 'Today', dateStr: logicalToday },
                { label: isZh ? '明天' : 'Tomorrow', dateStr: addYmdDays(logicalToday, 1) },
                { label: isZh ? '后天' : '+2d', dateStr: addYmdDays(logicalToday, 2) },
                { label: isZh ? '下周一' : 'Next Mon', dateStr: nextMondayDateStr },
              ].map((opt) => {
                const isSame = opt.dateStr === colDateStr && (Boolean(task.startAt) || Boolean(task.dueAt));
                return (
                  <button
                    key={`qmv-${task.id}-${opt.dateStr}`}
                    type="button"
                    disabled={isSame}
                    onClick={() => void handleMoveTaskToDate(task, opt.dateStr)}
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border transition-colors hover:bg-[var(--fp-accent-soft)] disabled:opacity-40"
                    style={{
                      backgroundColor: isSame ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                      borderColor: isSame ? 'var(--fp-accent-border)' : 'var(--fp-border)',
                      color: isSame ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => void handleClearTaskTime(task)}
                className="ml-auto rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border hover:bg-[var(--fp-card-hover)] transition-colors"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text-3)',
                }}
              >
                {isZh ? '移入随时' : 'Anytime'}
              </button>
            </div>

            {/* Built-in Mini Month Grid */}
            <div
              className="rounded-xl p-2 space-y-1"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
              }}
            >
              <div className="flex items-center justify-between px-0.5">
                <button
                  type="button"
                  disabled={!canShiftReschedulePrevMonth}
                  onClick={() => shiftRescheduleMonth(-1)}
                  className="p-0.5 rounded hover:bg-[var(--fp-card)] transition-colors disabled:opacity-30"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label={isZh ? '上个月' : 'Previous month'}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-semibold font-mono" style={{ color: 'var(--fp-text)' }}>
                  {isZh
                    ? `${rescheduleCalMonth.year}年${rescheduleCalMonth.month + 1}月`
                    : `${rescheduleCalMonth.year}-${String(rescheduleCalMonth.month + 1).padStart(2, '0')}`}
                </span>
                <button
                  type="button"
                  onClick={() => shiftRescheduleMonth(1)}
                  className="p-0.5 rounded hover:bg-[var(--fp-card)] transition-colors"
                  style={{ color: 'var(--fp-text-2)' }}
                  aria-label={isZh ? '下个月' : 'Next month'}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-0.5 text-center">
                {(isZh ? WEEKDAYS_ZH : WEEKDAYS_EN).map((w, idx) => (
                  <span
                    key={`mini-wd-${idx}`}
                    className="text-[9.5px] font-medium"
                    style={{ color: 'var(--fp-text-3)' }}
                  >
                    {w}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {rescheduleMiniCells.map((mc, idx) => {
                  if (!mc.dateStr || !mc.day) {
                    return <div key={`mini-empty-${idx}`} className="h-6" />;
                  }
                  const isPastCell = mc.dateStr < logicalToday;
                  const isTodayCell = mc.dateStr === logicalToday;
                  const isCurrentTaskDate = mc.dateStr === colDateStr;
                  return (
                    <button
                      key={`mini-day-${mc.dateStr}`}
                      type="button"
                      disabled={isPastCell}
                      onClick={() => void handleMoveTaskToDate(task, mc.dateStr!)}
                      className="h-6 rounded-md text-[10.5px] font-mono tabular-nums transition-colors hover:bg-[var(--fp-accent-soft)] disabled:opacity-30 disabled:hover:bg-transparent"
                      style={{
                        backgroundColor: isCurrentTaskDate
                          ? 'var(--fp-accent)'
                          : isTodayCell
                            ? 'var(--fp-accent-soft)'
                            : undefined,
                        color: isCurrentTaskDate
                          ? 'var(--fp-on-accent)'
                          : isTodayCell
                            ? 'var(--fp-accent)'
                            : 'var(--fp-text)',
                        fontWeight: isCurrentTaskDate || isTodayCell ? 600 : 400,
                      }}
                    >
                      {mc.day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const monthSelectedTotalActive =
    selectedBucket.start.length + selectedBucket.due.length + selectedProjectedRecurring.length;
  const monthSelectedEmpty = isPastDate
    ? selectedBucket.completed.length === 0 && pastUnfinishedAndAbandoned.length === 0
    : monthSelectedTotalActive === 0 && selectedBucket.completed.length === 0;

  const showFlexibleTray = flexibleTasks.length > 0 || Boolean(dragTaskId);
  const selectedLoadColor = getLoadColor(selectedLoadRatio);
  const isDropDatePast = Boolean(dropDate && dropDate < logicalToday);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 fp-surface-enter">
      {/* Sticky Top Calendar Card (never scrolls away while browsing/dragging tasks) */}
      <div className="fp-bento-card rounded-2xl p-2.5 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              onDragOver={(e) => handleDragOverNavEdge(e, 'prev-month')}
              onDragLeave={clearDragNavTimer}
              onDrop={(e) => {
                e.preventDefault();
                clearDragNavTimer();
              }}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
              style={{
                color: dragNavEdge === 'prev-month' ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                backgroundColor: dragNavEdge === 'prev-month' ? 'var(--fp-accent-soft)' : undefined,
              }}
              title={dragTaskId ? (isZh ? '悬停翻到上个月' : 'Hover to jump to previous month') : undefined}
              aria-label={isZh ? '上个月' : 'Previous month'}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--fp-text)' }}>
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              onDragOver={(e) => handleDragOverNavEdge(e, 'next-month')}
              onDragLeave={clearDragNavTimer}
              onDrop={(e) => {
                e.preventDefault();
                clearDragNavTimer();
              }}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
              style={{
                color: dragNavEdge === 'next-month' ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                backgroundColor: dragNavEdge === 'next-month' ? 'var(--fp-accent-soft)' : undefined,
              }}
              title={dragTaskId ? (isZh ? '悬停翻到下个月' : 'Hover to jump to next month') : undefined}
              aria-label={isZh ? '下个月' : 'Next month'}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {dragTaskId && (
              <span
                className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap"
                style={
                  isDropDatePast
                    ? { backgroundColor: 'var(--fp-amber-soft)', color: 'var(--fp-amber)' }
                    : { backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }
                }
              >
                {dropDate
                  ? isDropDatePast
                    ? isZh
                      ? '过去日期不可排期'
                      : 'Past date unavailable'
                    : isZh
                      ? `松开排期到 ${formatSelectedDateCaption(dropDate, true)}`
                      : `Drop on ${formatSelectedDateCaption(dropDate, false)}`
                  : isZh
                    ? '拖到日期格排期'
                    : 'Drop on a date'}
              </span>
            )}
            {!dragTaskId &&
              (viewYear !== todayParts.year ||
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
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center">
          {(isZh ? WEEKDAYS_ZH : WEEKDAYS_EN).map((w, i) => (
            <div
              key={`${w}-${i}`}
              className="text-[9.5px] font-medium py-0.5 leading-none"
              style={{ color: i >= 5 ? 'var(--fp-text-3)' : 'var(--fp-text-2)' }}
            >
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {(isMonthCompact
            ? compactMonthWeekCells.map((c) => ({ dateStr: c.dateStr as string | null, day: c.day as number | null }))
            : calendarCells
          ).map((cell, idx) => {
            if (!cell.dateStr || !cell.day) {
              return <div key={`empty-${idx}`} className="h-[26px]" />;
            }
            const bucket = dateIndex.get(cell.dateStr);
            const hasPlanned =
              Boolean(bucket && bucket.start.length > 0) ||
              (projectedByDate.get(cell.dateStr)?.length ?? 0) > 0;
            const hasDue = Boolean(
              bucket &&
                (bucket.due.length > 0 ||
                  bucket.start.some((t) => extractLocalDate(t.dueAt) === cell.dateStr)),
            );
            const hasCompleted = Boolean(bucket && bucket.completed.length > 0);
            const isSelected = cell.dateStr === selectedDate;
            const isToday = cell.dateStr === logicalToday;
            const isPastCell = cell.dateStr < logicalToday;
            const isDropTarget = dropDate === cell.dateStr && !isPastCell;
            const isPastDrop = dropDate === cell.dateStr && isPastCell;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => selectDateAndSyncMonth(cell.dateStr!)}
                onDragOver={(e) => {
                  if (!dragTaskId && !e.dataTransfer.types.includes('text/plain')) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropDate !== cell.dateStr) setDropDate(cell.dateStr!);
                }}
                onDragLeave={() => {
                  if (dropDate === cell.dateStr) setDropDate(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropToDate(cell.dateStr!, e);
                }}
                className={`h-[26px] rounded-md flex flex-col items-center justify-center relative transition-colors text-[11px] tabular-nums ${
                  isDropTarget || isPastDrop
                    ? 'border border-dashed'
                    : isSelected
                      ? ''
                      : 'hover:bg-[var(--fp-card-subtle)]'
                }`}
                style={{
                  backgroundColor: isPastDrop
                    ? 'var(--fp-amber-soft)'
                    : isDropTarget
                      ? 'var(--fp-accent-soft)'
                      : isSelected
                        ? 'var(--fp-accent)'
                        : isToday
                          ? 'var(--fp-accent-soft)'
                          : undefined,
                  borderColor: isPastDrop
                    ? 'var(--fp-amber)'
                    : isDropTarget
                      ? 'var(--fp-accent)'
                      : undefined,
                  color: isSelected
                    ? 'var(--fp-on-accent)'
                    : isToday
                      ? 'var(--fp-accent)'
                      : 'var(--fp-text)',
                  fontWeight: isSelected || isToday ? 600 : 400,
                  opacity: dragTaskId && isPastCell ? 0.35 : isPastCell && !isSelected && !isToday ? 0.68 : 1,
                }}
              >
                <span className="leading-none">{cell.day}</span>
                {(hasPlanned || hasDue || hasCompleted) && (
                  <span className="flex items-center gap-0.5 mt-0.5">
                    {hasPlanned && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{
                          backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-accent)',
                        }}
                      />
                    )}
                    {hasDue && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{
                          backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-rose)',
                        }}
                      />
                    )}
                    {hasCompleted && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{
                          backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-emerald)',
                        }}
                      />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Collapse / Expand Month Handle */}
        <button
          type="button"
          onClick={() => setMonthCollapsed((v) => !v)}
          className="w-full pt-1 flex items-center justify-center gap-1 text-[10px] font-medium transition-opacity hover:opacity-85"
          style={{ borderTop: '1px solid var(--fp-border)', color: 'var(--fp-text-3)' }}
        >
          <ChevronDown
            className={`w-3 h-3 transition-transform ${isMonthCompact ? '' : 'rotate-180'}`}
          />
          <span>
            {isMonthCompact
              ? isZh
                ? '展开月历'
                : 'Expand month'
              : isZh
                ? '收起月历'
                : 'Compact to week'}
          </span>
        </button>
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

      {/* Independently Scrollable Task List Area with soft bottom paper fade */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto fp-scroll pr-0.5 space-y-2.5 pb-6">
        {/* Selected-Day Summary Header Card (focal dual-radial glow) */}
        <section
          className="fp-bento-card rounded-2xl p-2.5 space-y-2 overflow-hidden"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 14%, var(--fp-accent-soft), transparent 55%), radial-gradient(circle at 88% 86%, var(--fp-emerald-soft), transparent 55%)',
          }}
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="text-[12px] font-semibold tracking-tight whitespace-nowrap"
                style={{ color: selectedDate === logicalToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
              >
                {formatSelectedDateCaption(selectedDate, isZh)}
              </span>
              {selectedDate === logicalToday && (
                <span
                  className="rounded-md px-1.5 py-[1px] text-[10px] font-medium whitespace-nowrap"
                  style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-accent)' }}
                >
                  {isZh ? '今天' : 'Today'}
                </span>
              )}
              {isPastDate && (
                <span
                  className="rounded-md px-1.5 py-[1px] text-[10px] font-medium whitespace-nowrap"
                  style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-text-3)' }}
                >
                  {isZh ? '已过去' : 'Past'}
                </span>
              )}
            </div>

            {isPastDate ? (
              <span className="font-mono text-[10.5px] tabular-nums shrink-0" style={{ color: 'var(--fp-text-3)' }}>
                {isZh
                  ? `完成 ${selectedBucket.completed.length}${pastUnfinishedAndAbandoned.length > 0 ? ` · 未完 ${pastUnfinishedAndAbandoned.length}` : ''}`
                  : `${selectedBucket.completed.length} done`}
              </span>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className="text-[10.5px] font-mono tabular-nums whitespace-nowrap"
                  style={{ color: selectedLoadRatio >= 0.75 ? selectedLoadColor : 'var(--fp-text-3)' }}
                >
                  {formatHoursCompact(selectedPendingMin)}/{formatHoursCompact(safeCapacityMin)}
                </span>
                <div
                  className="w-12 h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--fp-card)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width,background-color] duration-200 ease-out"
                    style={{
                      width: `${Math.round(selectedLoadRatio * 100)}%`,
                      backgroundColor: selectedLoadColor,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Selected-Day Task Panel */}
        <section className="fp-bento-card rounded-2xl p-2.5 space-y-2">
          {monthSelectedEmpty ? (
            <div
              className="rounded-xl px-3 py-4 text-center text-[11px]"
              style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-3)' }}
            >
              {isPastDate
                ? isZh
                  ? '当日暂无任务记录'
                  : 'No records on this day'
                : isZh
                  ? '空档日 · 在底部直接记下任务，或拖拽任务到上方日期格排期'
                  : 'Open day · capture below or drag a task onto a date above'}
            </div>
          ) : isPastDate ? (
            <>
              {selectedBucket.completed.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />
                      {isZh ? '已完成' : 'Completed'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {selectedBucket.completed.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedBucket.completed.map((tk) =>
                      renderUnifiedTaskCard(tk, selectedDate, 'completed'),
                    )}
                  </div>
                </div>
              )}

              {pastUnfinishedAndAbandoned.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
                      {isZh ? '未完成 / 已放弃' : 'Unfinished / Abandoned'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {pastUnfinishedAndAbandoned.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {pastUnfinishedAndAbandoned.map((tk) =>
                      renderUnifiedTaskCard(tk, selectedDate, 'history'),
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {selectedBucket.start.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-accent)' }} />
                      {isZh ? '计划开始' : 'Planned'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {selectedBucket.start.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedBucket.start.map((tk) =>
                      renderUnifiedTaskCard(tk, selectedDate, 'start'),
                    )}
                  </div>
                </div>
              )}

              {selectedProjectedRecurring.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-amber)' }} />
                      {isZh ? '周期预计' : 'Recurring'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {selectedProjectedRecurring.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedProjectedRecurring.map((tk) => renderProjectedRow(tk, selectedDate))}
                  </div>
                </div>
              )}

              {selectedBucket.due.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
                      {isZh ? '当天截止' : 'Due'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {selectedBucket.due.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedBucket.due.map((tk) => renderUnifiedTaskCard(tk, selectedDate, 'due'))}
                  </div>
                </div>
              )}

              {selectedBucket.completed.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--fp-text-2)' }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />
                      {isZh ? '已完成' : 'Completed'}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                      {selectedBucket.completed.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedBucket.completed.map((tk) =>
                      renderUnifiedTaskCard(tk, selectedDate, 'completed'),
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6"
        style={{
          background:
            'linear-gradient(to bottom, rgba(var(--fp-surface-rgb), 0), rgba(var(--fp-surface-rgb), 0.96))',
        }}
      />
      </div>

      {/* Compact Collapsible Anytime · Flexible Tray (hidden when empty & idle; always drop-ready while dragging) */}
      {showFlexibleTray && (
        <div
          onDragOver={(e) => {
            if (!dragTaskId && !e.dataTransfer.types.includes('text/plain')) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (!dropToFlex) setDropToFlex(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropToFlex(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            void handleDropToFlexibleTray(e);
          }}
          className={`fp-bento-card rounded-2xl mb-1.5 transition-[background-color,border-color,box-shadow] shrink-0 overflow-hidden ${
            dropToFlex ? 'ring-2 ring-dashed ring-[var(--fp-accent)]' : ''
          }`}
          style={{
            backgroundImage: dropToFlex
              ? 'linear-gradient(var(--accent-wash), var(--accent-wash))'
              : undefined,
          }}
        >
          <button
            type="button"
            aria-expanded={flexTrayOpen}
            onClick={() => setFlexTrayOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Inbox className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-2)' }} />
              <span className="text-[12px] font-semibold truncate" style={{ color: 'var(--fp-text)' }}>
                {dropToFlex
                  ? isZh
                    ? '松开移入「随时 · 待安排」'
                    : 'Drop to clear scheduled time'
                  : isZh
                    ? '随时 · 待安排'
                    : 'Anytime · Flexible'}
              </span>
              {flexibleTasks.length > 0 && (
                <span
                  className="rounded-md px-1.5 py-[1px] text-[10.5px] font-mono tabular-nums shrink-0"
                  style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
                >
                  {flexibleTasks.length}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0 text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
              {!dropToFlex && flexibleTasks.length > 0 && (
                <span>{flexTrayOpen ? (isZh ? '收起' : 'Hide') : isZh ? '展开排期' : 'Expand'}</span>
              )}
              {flexibleTasks.length > 0 && (
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${flexTrayOpen ? 'rotate-180' : ''}`}
                />
              )}
            </div>
          </button>

          {flexTrayOpen && flexibleTasks.length > 0 && (
            <div
              className="px-2.5 pb-2.5 pt-2 space-y-1.5 max-h-[160px] overflow-y-auto fp-scroll"
              style={{ borderTop: '1px solid var(--fp-border)' }}
            >
              {flexibleTasks.map((task) => {
                const targetDate = selectedDate;
                const canQuickSchedule = targetDate >= logicalToday;
                return (
                  <div
                    key={`flex-${task.id}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', task.id);
                      setDragTaskId(task.id);
                    }}
                    onDragEnd={() => {
                      setDragTaskId(null);
                      setDropDate(null);
                      setDropToFlex(false);
                      clearDragNavTimer();
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[12px] cursor-grab active:cursor-grabbing transition-colors ${
                      dragTaskId === task.id
                        ? 'bg-[var(--fp-card)] opacity-45 ring-2 ring-[var(--fp-accent)]'
                        : 'bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)]'
                    }`}
                    style={{
                      color: 'var(--fp-text)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {onEditTask ? (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={() => onEditTask(task)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onEditTask(task);
                            }
                          }}
                          className="truncate text-[12.5px] font-medium text-left cursor-pointer hover:text-[var(--fp-accent)] hover:underline"
                          title={task.title}
                        >
                          {task.title}
                        </span>
                      ) : (
                        <span className="truncate text-[12.5px] font-medium" title={task.title}>
                          {task.title}
                        </span>
                      )}
                      <PriorityBadge priority={task.priority} locale={locale} />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="text-[10.5px] font-mono tabular-nums"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        {task.estimatedMin && task.estimatedMin > 0
                          ? formatMinutesCompact(task.estimatedMin)
                          : task.scheduledDate.slice(5)}
                      </span>
                      {canQuickSchedule && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveTaskToDate(task, targetDate);
                          }}
                          className="fp-hit-target p-1 rounded-md hover:bg-[var(--fp-accent-soft)] transition-colors"
                          style={{ color: 'var(--fp-accent)' }}
                          title={
                            isZh
                              ? `排期到 ${targetDate.slice(5)}`
                              : `Schedule on ${targetDate.slice(5)}`
                          }
                          aria-label={
                            isZh
                              ? `排期到 ${targetDate.slice(5)}：${task.title}`
                              : `Schedule ${task.title}`
                          }
                        >
                          <CalendarDays className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
