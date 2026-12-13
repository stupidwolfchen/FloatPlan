import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pause, Play, Plus, Repeat } from 'lucide-react';
import type { Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import { useImeGuard } from '../../lib/ime';
import {
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
} from '../../lib/recurrence';
import { FocusStatusGlyph } from '../VisualFeedback';

interface CalendarViewProps {
  tasks: Task[];
  logicalToday: string;
  locale: ResolvedLocale;
  onToggleComplete: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onQuickAddForDate: (dateStr: string, title: string, kind: 'start' | 'due') => Promise<void>;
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
  onToggleComplete,
  onToggleFocus,
  onQuickAddForDate,
}) => {
  const isZh = locale === 'zh-CN';
  const todayParts = useMemo(() => parseYmd(logicalToday), [logicalToday]);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [selectedDate, setSelectedDate] = useState(logicalToday);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftKind, setDraftKind] = useState<'start' | 'due'>('start');
  const { imeInputProps, isImeEvent } = useImeGuard();

  // Map date -> { startTasks, dueTasks }
  const dateIndex = useMemo(() => {
    const map = new Map<string, { start: Task[]; due: Task[] }>();
    const ensure = (d: string) => {
      let bucket = map.get(d);
      if (!bucket) {
        bucket = { start: [], due: [] };
        map.set(d, bucket);
      }
      return bucket;
    };

    for (const task of tasks) {
      if (task.deletedAt || task.status === 'abandoned') continue;
      const startDate = extractLocalDate(task.startAt) ?? task.scheduledDate;
      const dueDate = extractLocalDate(task.dueAt);

      if (startDate) {
        ensure(startDate).start.push(task);
      }
      if (dueDate) {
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

  const selectedBucket = dateIndex.get(selectedDate) ?? { start: [], due: [] };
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

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    await onQuickAddForDate(selectedDate, trimmed, draftKind);
    setDraftTitle('');
  };

  const monthTitle = isZh
    ? `${viewYear}年 ${viewMonth + 1}月`
    : new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
      });

  const renderTaskRow = (task: Task, accentType: 'start' | 'due') => {
    const isCompleted = task.status === 'completed';
    const isRunning = task.isFocused && task.focusStartedAt !== null;
    const fState = task.focusState ?? 'focusing';
    return (
      <div
        key={`${accentType}-${task.id}`}
        className="fp-bento-card rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggleComplete(task)}
            className="w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors"
            style={{
              borderColor: isCompleted ? 'var(--fp-emerald)' : 'var(--fp-border-strong)',
              backgroundColor: isCompleted ? 'var(--fp-emerald-soft)' : 'transparent',
            }}
            title={isZh ? '切换完成状态' : 'Toggle complete'}
          >
            {isCompleted && <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-emerald)' }} />}
          </button>
          <span
            className={`truncate ${isCompleted ? 'line-through opacity-55' : ''}`}
            style={{ color: 'var(--fp-text)' }}
          >
            {task.title}
          </span>
          {task.recurrence && (
            <span
              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[9.5px] font-medium shrink-0"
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

        <div className="flex items-center gap-1 shrink-0">
          {!isCompleted && (
            <button
              type="button"
              onClick={() => onToggleFocus(task.id)}
              className="inline-flex items-center justify-center w-6 h-6 rounded-lg transition-colors"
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
                    ? '开始专注（自动暂停其他任务）'
                    : 'Start focus'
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
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-medium shrink-0"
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
    <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto fp-scroll pr-0.5 fp-surface-enter">
      {/* Month Grid Bento Tile */}
      <div className="fp-bento-card rounded-2xl p-2.5 shrink-0">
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
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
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
              className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-2)' }}
              aria-label="Previous month"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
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
              className="text-[10px] font-medium py-0.5"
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
            const hasStart = Boolean(bucket && bucket.start.some((t) => t.status === 'pending'));
            const hasDue = Boolean(bucket && bucket.due.some((t) => t.status === 'pending'));
            const hasRecurring =
              (projectedByDate.get(cell.dateStr)?.length ?? 0) > 0 ||
              Boolean(bucket && bucket.start.some((t) => t.status === 'pending' && t.recurrence));
            const isSelected = cell.dateStr === selectedDate;
            const isToday = cell.dateStr === logicalToday;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr!)}
                className="h-7 rounded-lg flex flex-col items-center justify-center relative transition-all text-[11px] tabular-nums"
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
                {(hasStart || hasDue || hasRecurring) && (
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
                    {hasRecurring && (
                      <span
                        className="w-1 h-1 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--fp-on-accent)' : 'var(--fp-amber)' }}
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
          className="mt-2 pt-1.5 flex items-center justify-between text-[10px]"
          style={{ borderTop: '1px solid var(--fp-border)', color: 'var(--fp-text-3)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-accent)' }} />
              {isZh ? '计划开始' : 'Planned'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-rose)' }} />
              {isZh ? '当天截止' : 'Due'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-amber)' }} />
              {isZh ? '周期预计' : 'Recurring'}
            </span>
          </div>
          <span className="font-mono tabular-nums">{selectedDate}</span>
        </div>
      </div>

      {/* Inline Add for Selected Date */}
      <form
        onSubmit={(e) => {
          if (isImeEvent()) {
            e.preventDefault();
            return;
          }
          void handleAdd(e);
        }}
        className="flex items-center gap-1.5 shrink-0"
      >
        <div
          className="flex-1 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5"
          style={{
            backgroundColor: 'var(--fp-input-bg)',
            border: '1px solid var(--fp-border-strong)',
          }}
        >
          <button
            type="button"
            onClick={() => setDraftKind((k) => (k === 'start' ? 'due' : 'start'))}
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
            style={{
              backgroundColor:
                draftKind === 'start' ? 'var(--fp-accent-soft)' : 'var(--fp-rose-soft)',
              color: draftKind === 'start' ? 'var(--fp-accent)' : 'var(--fp-rose)',
            }}
            title={isZh ? '点击切换为计划开始或当天截止' : 'Switch between start or due'}
          >
            {draftKind === 'start'
              ? isZh
                ? '开始'
                : 'Start'
              : isZh
                ? '截止'
                : 'Due'}
          </button>
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isImeEvent(e)) {
                e.preventDefault();
              }
            }}
            {...imeInputProps}
            placeholder={
              isZh ? `为 ${selectedDate.slice(5)} 添加事项...` : `Add task for ${selectedDate.slice(5)}...`
            }
            className="flex-1 bg-transparent text-xs focus:outline-none"
            style={{ color: 'var(--fp-text)' }}
          />
        </div>
        <button
          type="submit"
          disabled={!draftTitle.trim()}
          className="shrink-0 rounded-xl p-2 disabled:opacity-40 transition-colors"
          style={{
            backgroundColor: 'var(--fp-accent-soft)',
            border: '1px solid var(--fp-accent-border)',
            color: 'var(--fp-accent)',
          }}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </form>

      {/* Selected Day Split View: Planned Start + Recurring Preview + Due Today */}
      <div className="space-y-2.5 pb-1">
        <section className="space-y-1">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-accent)' }} />
              {isZh ? '计划开始' : 'Planned to Start'}
            </span>
            <span className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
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
              <span className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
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
            <span className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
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
      </div>
    </div>
  );
};
