import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { formatMinutesCompact } from '../lib/sorting';

export function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function buildIsoFromLocalDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function offsetDaysDate(baseDateStr: string, deltaDays: number): string {
  const d = new Date(`${baseDateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

export function computeRangeMinutes(
  startDate: string,
  startTime: string,
  dueDate: string,
  dueTime: string,
): number | null {
  const sIso = buildIsoFromLocalDateTime(startDate, startTime);
  const eIso = buildIsoFromLocalDateTime(dueDate, dueTime);
  if (!sIso || !eIso) return null;
  const diffMin = Math.round((Date.parse(eIso) - Date.parse(sIso)) / 60_000);
  return diffMin > 0 ? diffMin : null;
}

export function addMinutesToDateTime(
  dateStr: string,
  timeStr: string,
  addMin: number,
): { date: string; time: string } | null {
  const iso = buildIsoFromLocalDateTime(dateStr, timeStr);
  if (!iso || addMin <= 0) return null;
  const next = new Date(Date.parse(iso) + addMin * 60_000);
  return { date: toLocalDateStr(next), time: toLocalTimeStr(next) };
}

function formatDateChipLabel(
  dateStr: string,
  logicalToday: string,
  t: ReturnType<typeof getMessages>['timeRange'],
): string {
  if (!dateStr || dateStr === logicalToday) return t.today;
  if (dateStr === offsetDaysDate(logicalToday, 1)) return t.tomorrow;
  if (dateStr === offsetDaysDate(logicalToday, 2)) return t.dayAfter;
  return dateStr.slice(5);
}

const TIME_SLOTS: string[] = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
  '21:30',
  '22:00',
  '22:30',
  '23:00',
  '23:30',
  '00:00',
];

export interface TimeRangeValue {
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
  estimatedMin?: number | null;
}

interface TimeRangePickerProps {
  logicalToday: string;
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
  estimatedMin: number | null;
  locale?: ResolvedLocale;
  compact?: boolean;
  onChangeRange: (next: TimeRangeValue) => void;
}

type ActivePopover = 'startDate' | 'startTime' | 'dueDate' | 'dueTime' | null;

export const TimeRangePicker: React.FC<TimeRangePickerProps> = ({
  logicalToday,
  startDate,
  startTime,
  dueDate,
  dueTime,
  estimatedMin,
  locale = 'zh-CN',
  compact = false,
  onChangeRange,
}) => {
  const t = getMessages(locale).timeRange;
  const [popover, setPopover] = useState<ActivePopover>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popover) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [popover]);

  const effectiveStartDate = startDate || logicalToday;
  const effectiveDueDate = dueDate || startDate || logicalToday;
  const hasAnyTime = startTime.trim() !== '' || dueTime.trim() !== '';
  const isCrossDay =
    Boolean(startDate && dueDate && dueDate !== startDate) ||
    (!startTime && Boolean(dueDate && dueDate !== logicalToday));

  const rangeMin =
    startTime && dueTime
      ? computeRangeMinutes(effectiveStartDate, startTime, effectiveDueDate, dueTime)
      : null;

  const spanDays =
    startDate && dueDate && dueDate > startDate
      ? Math.round(
          (Date.parse(`${dueDate}T00:00:00`) - Date.parse(`${startDate}T00:00:00`)) / 86_400_000,
        ) + 1
      : 1;

  const emitWithLinkedEstimate = (
    nextStartDate: string,
    nextStartTime: string,
    nextDueDate: string,
    nextDueTime: string,
    forceEst?: number | null,
  ) => {
    if (forceEst !== undefined) {
      onChangeRange({
        startDate: nextStartDate,
        startTime: nextStartTime,
        dueDate: nextDueDate,
        dueTime: nextDueTime,
        estimatedMin: forceEst,
      });
      return;
    }

    const diff =
      nextStartTime && nextDueTime
        ? computeRangeMinutes(
            nextStartDate || logicalToday,
            nextStartTime,
            nextDueDate || nextStartDate || logicalToday,
            nextDueTime,
          )
        : null;

    if (diff !== null && diff <= 720) {
      onChangeRange({
        startDate: nextStartDate,
        startTime: nextStartTime,
        dueDate: nextDueDate,
        dueTime: nextDueTime,
        estimatedMin: diff,
      });
    } else {
      onChangeRange({
        startDate: nextStartDate,
        startTime: nextStartTime,
        dueDate: nextDueDate,
        dueTime: nextDueTime,
      });
    }
  };

  const applyPreset = (preset: 'now1h' | 'morning' | 'afternoon' | 'evening' | 'tomorrow') => {
    setPopover(null);
    if (preset === 'now1h') {
      const now = new Date();
      const dur = estimatedMin && estimatedMin > 0 && estimatedMin <= 480 ? estimatedMin : 60;
      const end = new Date(now.getTime() + dur * 60_000);
      emitWithLinkedEstimate(
        toLocalDateStr(now),
        toLocalTimeStr(now),
        toLocalDateStr(end),
        toLocalTimeStr(end),
        dur,
      );
      return;
    }
    if (preset === 'morning') {
      emitWithLinkedEstimate(logicalToday, '09:30', logicalToday, '12:00', 150);
      return;
    }
    if (preset === 'afternoon') {
      emitWithLinkedEstimate(logicalToday, '14:00', logicalToday, '18:00', 240);
      return;
    }
    if (preset === 'evening') {
      emitWithLinkedEstimate(logicalToday, '19:30', logicalToday, '21:30', 120);
      return;
    }
    const tomorrow = offsetDaysDate(logicalToday, 1);
    if (startTime || dueTime) {
      emitWithLinkedEstimate(
        tomorrow,
        startTime || '09:30',
        tomorrow,
        dueTime || '12:00',
      );
    } else {
      emitWithLinkedEstimate(tomorrow, '09:30', tomorrow, '12:00', 150);
    }
  };

  const handleSelectStartTime = (timeStr: string) => {
    const sDate = startDate || logicalToday;
    let nextDueDate = dueDate;
    let nextDueTime = dueTime;

    if (!nextDueTime && estimatedMin && estimatedMin > 0) {
      const computed = addMinutesToDateTime(sDate, timeStr, estimatedMin);
      if (computed) {
        nextDueDate = computed.date;
        nextDueTime = computed.time;
      }
    } else if (nextDueTime) {
      const dDate = nextDueDate || sDate;
      const sIso = buildIsoFromLocalDateTime(sDate, timeStr);
      const eIso = buildIsoFromLocalDateTime(dDate, nextDueTime);
      if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
        nextDueDate = offsetDaysDate(sDate, 1);
      }
    }

    setPopover(null);
    emitWithLinkedEstimate(sDate, timeStr, nextDueDate, nextDueTime);
  };

  const handleSelectDueTime = (timeStr: string) => {
    const baseDate = startTime ? effectiveStartDate : dueDate || logicalToday;
    let nextDueDate = dueDate || baseDate;
    if (startTime) {
      const sIso = buildIsoFromLocalDateTime(effectiveStartDate, startTime);
      const eSameIso = buildIsoFromLocalDateTime(effectiveStartDate, timeStr);
      if (sIso && eSameIso) {
        nextDueDate =
          Date.parse(eSameIso) <= Date.parse(sIso)
            ? offsetDaysDate(effectiveStartDate, 1)
            : effectiveStartDate;
      }
    }
    setPopover(null);
    emitWithLinkedEstimate(startDate, startTime, nextDueDate, timeStr);
  };

  const handleTimeInputChange = (which: 'start' | 'due', raw: string) => {
    const cleaned = raw.replace(/[^0-9:]/g, '').slice(0, 5);
    if (which === 'start') {
      const sDate = startDate || logicalToday;
      if (/^\d{2}:\d{2}$/.test(cleaned)) {
        emitWithLinkedEstimate(sDate, cleaned, dueDate, dueTime);
      } else {
        onChangeRange({
          startDate: sDate,
          startTime: cleaned,
          dueDate,
          dueTime,
        });
      }
    } else {
      const dDate = dueDate || startDate || logicalToday;
      if (/^\d{2}:\d{2}$/.test(cleaned)) {
        emitWithLinkedEstimate(startDate, startTime, dDate, cleaned);
      } else {
        onChangeRange({
          startDate,
          startTime,
          dueDate: dDate,
          dueTime: cleaned,
        });
      }
    }
  };

  const handleSetDate = (which: 'start' | 'due', nextDate: string) => {
    if (which === 'start') {
      const nextDueDate = !dueDate || dueDate < nextDate ? nextDate : dueDate;
      emitWithLinkedEstimate(nextDate, startTime, nextDueDate, dueTime);
    } else {
      emitWithLinkedEstimate(startDate, startTime, nextDate, dueTime);
    }
    setPopover(null);
  };

  const clearRange = () => {
    setPopover(null);
    onChangeRange({
      startDate: '',
      startTime: '',
      dueDate: '',
      dueTime: '',
    });
  };

  const pyPreset = compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[10.5px]';

  return (
    <div
      ref={rootRef}
      className="relative space-y-1.5 pt-1.5"
      style={{ borderTop: '1px solid var(--fp-border)' }}
    >
      {/* Row 1: Quick Time Range Presets */}
      <div className="flex items-center justify-between gap-1 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
            {t.rangeLabel}
          </span>
          <button
            type="button"
            onClick={() => applyPreset('now1h')}
            className={`rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text)] hover:bg-[var(--fp-accent-soft)] hover:border-[var(--fp-accent-border)] hover:text-[var(--fp-accent)] transition-colors ${pyPreset}`}
          >
            {t.now1h}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('morning')}
            className={`rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-accent-soft)] hover:border-[var(--fp-accent-border)] hover:text-[var(--fp-accent)] transition-colors ${pyPreset}`}
            title="09:30 - 12:00"
          >
            {t.morning}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('afternoon')}
            className={`rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-accent-soft)] hover:border-[var(--fp-accent-border)] hover:text-[var(--fp-accent)] transition-colors ${pyPreset}`}
            title="14:00 - 18:00"
          >
            {t.afternoon}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('evening')}
            className={`rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-accent-soft)] hover:border-[var(--fp-accent-border)] hover:text-[var(--fp-accent)] transition-colors ${pyPreset}`}
            title="19:30 - 21:30"
          >
            {t.evening}
          </button>
          <button
            type="button"
            onClick={() => applyPreset('tomorrow')}
            className={`rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-accent-soft)] hover:border-[var(--fp-accent-border)] hover:text-[var(--fp-accent)] transition-colors ${pyPreset}`}
          >
            {t.tomorrow}
          </button>
        </div>

        {hasAnyTime && (
          <button
            type="button"
            onClick={clearRange}
            className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] text-[var(--fp-text-3)] hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-colors"
            title={t.clearTitle}
          >
            <X className="w-3 h-3" />
            {t.clear}
          </button>
        )}
      </div>

      {/* Row 2: Unified Single-line Start → End Capsule */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <div
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition-colors"
          style={{
            backgroundColor: 'var(--fp-input-bg)',
            border: '1px solid var(--fp-border-strong)',
          }}
        >
          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'startDate' ? null : 'startDate'))}
            className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)] transition-colors"
            title={t.pickStartDateTitle}
          >
            <Calendar className="w-3 h-3 text-[var(--fp-accent)] opacity-80" />
            <span>{formatDateChipLabel(effectiveStartDate, logicalToday, t)}</span>
          </button>

          <input
            type="text"
            inputMode="numeric"
            placeholder={t.startPlaceholder}
            value={startTime}
            onFocus={() => setPopover('startTime')}
            onChange={(e) => handleTimeInputChange('start', e.target.value)}
            className="w-11 bg-transparent text-center font-mono text-[11px] text-[var(--fp-accent)] placeholder:text-[var(--fp-text-3)] focus:outline-none"
          />

          <span className="text-[var(--fp-text-3)] text-[11px] select-none">→</span>

          {(isCrossDay || dueTime === '') && (
            <button
              type="button"
              onClick={() => setPopover((p) => (p === 'dueDate' ? null : 'dueDate'))}
              className="rounded px-1 py-0.5 text-[10.5px] transition-colors"
              style={
                effectiveDueDate !== effectiveStartDate
                  ? {
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }
                  : { color: 'var(--fp-text-3)' }
              }
              title={t.pickEndDateTitle}
            >
              {formatDateChipLabel(effectiveDueDate, logicalToday, t)}
            </button>
          )}

          <input
            type="text"
            inputMode="numeric"
            placeholder={t.endPlaceholder}
            value={dueTime}
            onFocus={() => setPopover('dueTime')}
            onChange={(e) => handleTimeInputChange('due', e.target.value)}
            className="w-11 bg-transparent text-center font-mono text-[11px] text-[var(--fp-accent)] placeholder:text-[var(--fp-text-3)] focus:outline-none"
          />

          {!isCrossDay && dueTime !== '' && (
            <button
              type="button"
              onClick={() => setPopover((p) => (p === 'dueDate' ? null : 'dueDate'))}
              className="rounded px-1 py-0.5 text-[10px] text-[var(--fp-text-3)] hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)] transition-colors"
              title={t.crossDayTitle}
            >
              {t.crossDayBtn}
            </button>
          )}
        </div>

        {(rangeMin !== null || spanDays > 1) && (
          <span
            className="rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
            style={{
              backgroundColor: 'var(--fp-accent-soft)',
              border: '1px solid var(--fp-accent-border)',
              color: 'var(--fp-accent)',
            }}
          >
            {t.spanBadge(spanDays, rangeMin !== null ? formatMinutesCompact(rangeMin) : null)}
          </span>
        )}
      </div>

      {/* Inline Date Popover (stays inside DOM so QuickCapture never loses focus) */}
      {(popover === 'startDate' || popover === 'dueDate') && (
        <div
          className="absolute left-0 top-full mt-1 z-30 w-56 rounded-xl glass-surface p-2 shadow-xl space-y-1.5 fp-surface-enter"
          style={{
            backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
            borderColor: 'var(--fp-border-strong)',
          }}
        >
          <div className="text-[10.5px] px-0.5" style={{ color: 'var(--fp-text-3)' }}>
            {popover === 'startDate' ? t.startDateHeader : t.endDateHeader}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {[
              { label: t.today, val: logicalToday },
              { label: t.tomorrow, val: offsetDaysDate(logicalToday, 1) },
              { label: t.dayAfter, val: offsetDaysDate(logicalToday, 2) },
            ].map((opt) => {
              const current =
                popover === 'startDate' ? effectiveStartDate : effectiveDueDate;
              const active = current === opt.val;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() =>
                    handleSetDate(popover === 'startDate' ? 'start' : 'due', opt.val)
                  }
                  className="rounded-lg border py-1 text-[10.5px] transition-colors"
                  style={
                    active
                      ? {
                          borderColor: 'var(--fp-accent-border)',
                          backgroundColor: 'var(--fp-accent-soft)',
                          color: 'var(--fp-accent)',
                          fontWeight: 500,
                        }
                      : {
                          borderColor: 'var(--fp-border)',
                          backgroundColor: 'var(--fp-card-subtle)',
                          color: 'var(--fp-text-2)',
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div
            className="flex items-center justify-between gap-1 pt-1"
            style={{ borderTop: '1px solid var(--fp-border)' }}
          >
            <button
              type="button"
              onClick={() => {
                const base =
                  popover === 'startDate' ? effectiveStartDate : effectiveDueDate;
                handleSetDate(
                  popover === 'startDate' ? 'start' : 'due',
                  offsetDaysDate(base, -1),
                );
              }}
              className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)] transition-colors"
              title={t.prevDayTitle}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span className="font-mono text-[11px] font-medium" style={{ color: 'var(--fp-accent)' }}>
              {popover === 'startDate' ? effectiveStartDate : effectiveDueDate}
            </span>
            <button
              type="button"
              onClick={() => {
                const base =
                  popover === 'startDate' ? effectiveStartDate : effectiveDueDate;
                handleSetDate(
                  popover === 'startDate' ? 'start' : 'due',
                  offsetDaysDate(base, 1),
                );
              }}
              className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)] transition-colors"
              title={t.nextDayTitle}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Inline 30-min Time Slot Grid Popover */}
      {(popover === 'startTime' || popover === 'dueTime') && (
        <div
          className="absolute left-0 top-full mt-1 z-30 w-64 rounded-xl glass-surface p-2 shadow-xl space-y-1.5 fp-surface-enter"
          style={{
            backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
            borderColor: 'var(--fp-border-strong)',
          }}
        >
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
              {popover === 'startTime' ? t.pickStartTimeHeader : t.pickEndTimeHeader}
            </span>
            <button
              type="button"
              onClick={() => {
                const nowTime = toLocalTimeStr(new Date());
                if (popover === 'startTime') handleSelectStartTime(nowTime);
                else handleSelectDueTime(nowTime);
              }}
              className="rounded px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                border: '1px solid var(--fp-accent-border)',
                color: 'var(--fp-accent)',
              }}
            >
              {t.nowBtn}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto fp-scroll pr-0.5">
            {TIME_SLOTS.map((slot) => {
              const active =
                (popover === 'startTime' ? startTime : dueTime) === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    if (popover === 'startTime') handleSelectStartTime(slot);
                    else handleSelectDueTime(slot);
                  }}
                  className="rounded-md border py-1 font-mono text-[10.5px] transition-colors"
                  style={
                    active
                      ? {
                          borderColor: 'var(--fp-accent-border)',
                          backgroundColor: 'var(--fp-accent-soft)',
                          color: 'var(--fp-accent)',
                          fontWeight: 600,
                        }
                      : {
                          borderColor: 'var(--fp-border)',
                          backgroundColor: 'var(--fp-card-subtle)',
                          color: 'var(--fp-text-2)',
                        }
                  }
                >
                  {slot}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
