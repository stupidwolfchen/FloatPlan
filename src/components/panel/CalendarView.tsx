import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pause, Pencil, Play, Repeat, RotateCcw } from 'lucide-react';
import type { Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import {
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
} from '../../lib/recurrence';
import { formatDueTime, formatMinutesCompact } from '../../lib/sorting';
import { FocusStatusGlyph, formatFocusedDuration } from '../VisualFeedback';
import { PRIORITY_BADGE } from './TaskCard';

interface CalendarViewProps {
  tasks: Task[];
  logicalToday: string;
  locale: ResolvedLocale;
  onSelectedDateChange?: (date: string) => void;
  onToggleComplete: (task: Task) => void;
  onRestoreTask?: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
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
  onSelectedDateChange,
  onToggleComplete,
  onRestoreTask,
  onToggleFocus,
  onEditTask,
}) => {
  const isZh = locale === 'zh-CN';
  const todayParts = useMemo(() => parseYmd(logicalToday), [logicalToday]);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [selectedDate, setSelectedDate] = useState(logicalToday);

  useEffect(() => {
    onSelectedDateChange?.(selectedDate);
  }, [selectedDate, onSelectedDateChange]);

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

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto fp-scroll pr-0.5 pb-3 fp-surface-enter">
      {/* Month Grid Bento Tile */}
      <div className="fp-bento-card rounded-[16px] p-3 shrink-0">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--fp-text)' }}>
              {monthTitle}
            </span>
            {(viewYear !== todayParts.year ||
              viewMonth !== todayParts.month ||
              selectedDate !== logicalToday) && (
              <button
                type="button"
                onClick={handleJumpToday}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }}
              >
                {isZh ? '今天' : 'Today'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-2)' }}
              aria-label="Previous month"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-2)' }}
              aria-label="Next month"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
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
    </div>
  );
};
