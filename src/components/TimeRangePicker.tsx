import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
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

export function isValidHHmm(timeStr: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

export function buildIsoFromLocalDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr || !isValidHHmm(timeStr)) return null;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function offsetDaysDate(baseDateStr: string, deltaDays: number): string {
  const d = new Date(`${baseDateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

export function offsetMonthsDate(baseDateStr: string, deltaMonths: number): string {
  const d = new Date(`${baseDateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return baseDateStr;
  const origDay = d.getDate();
  const targetMonthStart = new Date(d.getFullYear(), d.getMonth() + deltaMonths, 1);
  const lastDayOfTargetMonth = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth() + 1,
    0,
  ).getDate();
  targetMonthStart.setDate(Math.min(origDay, lastDayOfTargetMonth));
  return toLocalDateStr(targetMonthStart);
}

export interface MonthCalendarCell {
  dateStr: string;
  day: number;
  inCurrentMonth: boolean;
}

export function buildMonthCalendarCells(year: number, monthIndex: number): MonthCalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const firstWeekdayMon0 = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = firstWeekdayMon0 + daysInMonth > 35 ? 42 : 35;
  const startDate = new Date(year, monthIndex, 1 - firstWeekdayMon0);

  const cells: MonthCalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cur = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    cells.push({
      dateStr: toLocalDateStr(cur),
      day: cur.getDate(),
      inCurrentMonth: cur.getMonth() === monthIndex && cur.getFullYear() === year,
    });
  }
  return cells;
}

function parseYearMonth(dateStr: string): { year: number; month: number } {
  const d = new Date(`${dateStr}T00:00:00`);
  if (!Number.isNaN(d.getTime())) {
    return { year: d.getFullYear(), month: d.getMonth() };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function formatMonthTitle(year: number, monthIndex: number, locale: ResolvedLocale): string {
  if (locale === 'zh-CN') {
    return `${year}年${monthIndex + 1}月`;
  }
  const enMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${enMonths[monthIndex] ?? ''} ${year}`;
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

function getWeekdayShort(dateStr: string, locale: ResolvedLocale): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const zh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return locale === 'zh-CN' ? zh[d.getDay()] : en[d.getDay()];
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

// Complete 24-hour 30-min slots (ordered from 07:00 daytime first, with early morning at end)
const TIME_SLOTS: string[] = [
  '07:00', '07:30', '08:00', '08:30',
  '09:00', '09:30', '10:00', '10:30',
  '11:00', '11:30', '12:00', '12:30',
  '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30',
  '17:00', '17:30', '18:00', '18:30',
  '19:00', '19:30', '20:00', '20:30',
  '21:00', '21:30', '22:00', '22:30',
  '23:00', '23:30', '00:00', '00:30',
  '01:00', '01:30', '02:00', '02:30',
  '03:00', '03:30', '04:00', '04:30',
  '05:00', '05:30', '06:00', '06:30',
];

const QUICK_DURATION_OPTIONS: Array<{ min: number; label: string }> = [
  { min: 15, label: '+15m' },
  { min: 30, label: '+30m' },
  { min: 45, label: '+45m' },
  { min: 60, label: '+1h' },
  { min: 120, label: '+2h' },
];

function getNearestHalfHourSlot(): string {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes() >= 30 ? 30 : 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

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
  const isZh = locale === 'zh-CN';
  const [popover, setPopover] = useState<ActivePopover>(null);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() =>
    parseYearMonth(startDate || logicalToday),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const activeSlotRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!popover) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [popover]);

  // Smoothly scroll the selected or nearest-current time slot into view when opening time grid
  useEffect(() => {
    if (popover === 'startTime' || popover === 'dueTime') {
      requestAnimationFrame(() => {
        activeSlotRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
    } else if (popover === 'startDate') {
      setViewMonth(parseYearMonth(startDate || logicalToday));
    } else if (popover === 'dueDate') {
      setViewMonth(parseYearMonth(dueDate || startDate || logicalToday));
    }
  }, [popover, startDate, dueDate, logicalToday]);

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
      const spanDays =
        startDate && dueDate && dueDate > startDate
          ? Math.max(
              0,
              Math.round(
                (new Date(`${dueDate}T00:00:00`).getTime() -
                  new Date(`${startDate}T00:00:00`).getTime()) /
                  86_400_000,
              ),
            )
          : startTime && dueTime && dueTime <= startTime
            ? 1
            : 0;
      emitWithLinkedEstimate(
        tomorrow,
        startTime || '09:30',
        offsetDaysDate(tomorrow, spanDays),
        dueTime || '12:00',
      );
    } else {
      emitWithLinkedEstimate(tomorrow, '09:30', tomorrow, '12:00', 150);
    }
  };

  const handleApplyQuickDuration = (addMin: number) => {
    const baseDate = startTime ? effectiveStartDate : logicalToday;
    const baseTime = startTime || toLocalTimeStr(new Date());
    const computed = addMinutesToDateTime(baseDate, baseTime, addMin);
    if (!computed) return;
    setPopover(null);
    emitWithLinkedEstimate(baseDate, baseTime, computed.date, computed.time, addMin);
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
        const computed = addMinutesToDateTime(sDate, timeStr, estimatedMin && estimatedMin > 0 ? estimatedMin : 60);
        if (computed) {
          nextDueDate = computed.date;
          nextDueTime = computed.time;
        }
      }
    }

    emitWithLinkedEstimate(sDate, timeStr, nextDueDate, nextDueTime);
    // Seamless 2-step flow: advance to end time picker so user can confirm or pick duration in 1 click
    setPopover('dueTime');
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
    if (cleaned.length === 5 && !isValidHHmm(cleaned)) {
      return;
    }
    if (which === 'start') {
      const sDate = startDate || logicalToday;
      if (isValidHHmm(cleaned)) {
        let nextDueDate = dueDate;
        let nextDueTime = dueTime;
        if (nextDueTime && isValidHHmm(nextDueTime)) {
          const dDate = nextDueDate || sDate;
          const sIso = buildIsoFromLocalDateTime(sDate, cleaned);
          const eIso = buildIsoFromLocalDateTime(dDate, nextDueTime);
          if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
            const computed = addMinutesToDateTime(sDate, cleaned, estimatedMin && estimatedMin > 0 ? estimatedMin : 60);
            if (computed) {
              nextDueDate = computed.date;
              nextDueTime = computed.time;
            }
          }
        }
        emitWithLinkedEstimate(sDate, cleaned, nextDueDate, nextDueTime);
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
      if (isValidHHmm(cleaned)) {
        let nextDueDate = dDate;
        if (startTime && isValidHHmm(startTime)) {
          const sDate = effectiveStartDate;
          const sIso = buildIsoFromLocalDateTime(sDate, startTime);
          const eIso = buildIsoFromLocalDateTime(dDate < sDate ? sDate : dDate, cleaned);
          if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
            nextDueDate = offsetDaysDate(sDate, 1);
          } else if (dDate < sDate) {
            nextDueDate = sDate;
          }
        }
        emitWithLinkedEstimate(startDate, startTime, nextDueDate, cleaned);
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
      let nextDueDate = !dueDate || dueDate < nextDate ? nextDate : dueDate;
      let nextDueTime = dueTime;
      if (nextDueDate === nextDate && startTime && dueTime && isValidHHmm(startTime) && isValidHHmm(dueTime)) {
        const sIso = buildIsoFromLocalDateTime(nextDate, startTime);
        const eIso = buildIsoFromLocalDateTime(nextDueDate, dueTime);
        if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
          const computed = addMinutesToDateTime(nextDate, startTime, estimatedMin && estimatedMin > 0 ? estimatedMin : 60);
          if (computed) {
            nextDueDate = computed.date;
            nextDueTime = computed.time;
          }
        }
      }
      emitWithLinkedEstimate(nextDate, startTime, nextDueDate, nextDueTime);
    } else {
      const minDate = startTime ? effectiveStartDate : '';
      let targetDate = minDate && nextDate < minDate ? minDate : nextDate;
      let nextDueTime = dueTime;
      if (minDate && targetDate === minDate && startTime && dueTime && isValidHHmm(startTime) && isValidHHmm(dueTime)) {
        const sIso = buildIsoFromLocalDateTime(minDate, startTime);
        const eIso = buildIsoFromLocalDateTime(targetDate, dueTime);
        if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
          const computed = addMinutesToDateTime(minDate, startTime, estimatedMin && estimatedMin > 0 ? estimatedMin : 60);
          if (computed) {
            targetDate = computed.date;
            nextDueTime = computed.time;
          }
        }
      }
      emitWithLinkedEstimate(startDate, startTime, targetDate, nextDueTime);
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
  const nearestNowSlot = getNearestHalfHourSlot();

  // Check which preset is currently matched for subtle active highlight
  const isPresetActive = (preset: 'morning' | 'afternoon' | 'evening' | 'tomorrow') => {
    if (preset === 'morning') return startDate === logicalToday && startTime === '09:30' && dueTime === '12:00';
    if (preset === 'afternoon') return startDate === logicalToday && startTime === '14:00' && dueTime === '18:00';
    if (preset === 'evening') return startDate === logicalToday && startTime === '19:30' && dueTime === '21:30';
    if (preset === 'tomorrow') return startDate === offsetDaysDate(logicalToday, 1);
    return false;
  };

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
          {(
            [
              { id: 'morning' as const, label: t.morning, title: '09:30 - 12:00' },
              { id: 'afternoon' as const, label: t.afternoon, title: '14:00 - 18:00' },
              { id: 'evening' as const, label: t.evening, title: '19:30 - 21:30' },
              { id: 'tomorrow' as const, label: t.tomorrow, title: offsetDaysDate(logicalToday, 1) },
            ] as const
          ).map((p) => {
            const active = isPresetActive(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                title={p.title}
                className={`rounded-md border transition-colors ${pyPreset}`}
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
                {p.label}
              </button>
            );
          })}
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
            border: `1px solid ${popover ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)'}`,
          }}
        >
          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'startDate' ? null : 'startDate'))}
            className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10.5px] transition-colors"
            style={
              popover === 'startDate'
                ? { backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }
                : { color: 'var(--fp-text-2)' }
            }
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
            onClick={() => setPopover('startTime')}
            onChange={(e) => handleTimeInputChange('start', e.target.value)}
            className="w-11 rounded px-0.5 text-center font-mono text-[11px] text-[var(--fp-accent)] placeholder:text-[var(--fp-text-3)] focus:outline-none transition-colors"
            style={{
              backgroundColor: popover === 'startTime' ? 'var(--fp-accent-soft)' : 'transparent',
            }}
          />

          <span className="text-[var(--fp-text-3)] text-[11px] select-none">→</span>

          {(isCrossDay || dueTime === '') && (
            <button
              type="button"
              onClick={() => setPopover((p) => (p === 'dueDate' ? null : 'dueDate'))}
              className="rounded px-1 py-0.5 text-[10.5px] transition-colors"
              style={
                popover === 'dueDate' || effectiveDueDate !== effectiveStartDate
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
            onClick={() => setPopover('dueTime')}
            onChange={(e) => handleTimeInputChange('due', e.target.value)}
            className="w-11 rounded px-0.5 text-center font-mono text-[11px] text-[var(--fp-accent)] placeholder:text-[var(--fp-text-3)] focus:outline-none transition-colors"
            style={{
              backgroundColor: popover === 'dueTime' ? 'var(--fp-accent-soft)' : 'transparent',
            }}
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

      {/* Inline Date Popover with Monthly Calendar Grid (stays inside DOM so QuickCapture never loses focus) */}
      {(popover === 'startDate' || popover === 'dueDate') && (() => {
        const isStart = popover === 'startDate';
        const activeDate = isStart ? effectiveStartDate : effectiveDueDate;
        const minDueDate = !isStart && startTime ? effectiveStartDate : '';
        const calendarCells = buildMonthCalendarCells(viewMonth.year, viewMonth.month);
        const weekdayLabels = isZh
          ? ['一', '二', '三', '四', '五', '六', '日']
          : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
        const quickDateOptions = [
          { label: t.today, val: logicalToday },
          { label: isZh ? '明天' : 'Tmrw', val: offsetDaysDate(logicalToday, 1) },
          { label: t.dayAfter, val: offsetDaysDate(logicalToday, 2) },
          { label: isZh ? '+1周' : '+1w', val: offsetDaysDate(logicalToday, 7) },
          { label: isZh ? '+1月' : '+1m', val: offsetMonthsDate(logicalToday, 1) },
        ];

        const shiftMonth = (delta: number) => {
          setViewMonth((prev) => {
            const next = new Date(prev.year, prev.month + delta, 1);
            return { year: next.getFullYear(), month: next.getMonth() };
          });
        };

        return (
          <div
            className="absolute left-0 top-full mt-1 z-30 w-[264px] max-w-[calc(100vw-2rem)] rounded-xl glass-surface p-2.5 shadow-xl space-y-2 fp-surface-enter"
            style={{
              backgroundColor: 'rgba(var(--fp-surface-rgb), 0.97)',
              borderColor: 'var(--fp-border-strong)',
            }}
          >
            <div className="flex items-center justify-between text-[10.5px] px-0.5" style={{ color: 'var(--fp-text-3)' }}>
              <span>{isStart ? t.startDateHeader : t.endDateHeader}</span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--fp-accent)' }}>
                {activeDate} · {getWeekdayShort(activeDate, locale)}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {quickDateOptions.map((opt) => {
                const active = activeDate === opt.val;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleSetDate(isStart ? 'start' : 'due', opt.val)}
                    className="rounded-lg border py-1 text-[10px] whitespace-nowrap transition-colors"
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
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Month Header */}
            <div
              className="flex items-center justify-between gap-1 pt-1.5"
              style={{ borderTop: '1px solid var(--fp-border)' }}
            >
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)] transition-colors"
                title={isZh ? '上个月' : 'Previous month'}
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span className="text-[11.5px] font-semibold select-none" style={{ color: 'var(--fp-text)' }}>
                {formatMonthTitle(viewMonth.year, viewMonth.month, locale)}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)] transition-colors"
                title={isZh ? '下个月' : 'Next month'}
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {weekdayLabels.map((wd) => (
                <span
                  key={wd}
                  className="text-[9.5px] font-medium py-0.5 select-none"
                  style={{ color: 'var(--fp-text-3)' }}
                >
                  {wd}
                </span>
              ))}
            </div>

            {/* Monthly Calendar Grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {calendarCells.map((cell) => {
                const isSelected = cell.dateStr === activeDate;
                const isToday = cell.dateStr === logicalToday;
                const isRangeEdge =
                  effectiveDueDate > effectiveStartDate &&
                  (cell.dateStr === effectiveStartDate || cell.dateStr === effectiveDueDate);
                const isInRange =
                  effectiveDueDate > effectiveStartDate &&
                  cell.dateStr > effectiveStartDate &&
                  cell.dateStr < effectiveDueDate;
                const isBeforeMin = Boolean(minDueDate && cell.dateStr < minDueDate);

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    disabled={isBeforeMin}
                    onClick={() => handleSetDate(isStart ? 'start' : 'due', cell.dateStr)}
                    className="relative h-7 rounded-md text-[11px] font-mono tabular-nums transition-colors flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[var(--fp-card-hover)]"
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--fp-accent)',
                            color: 'var(--fp-on-accent, #ffffff)',
                            fontWeight: 600,
                          }
                        : isRangeEdge
                          ? {
                              backgroundColor: 'var(--fp-accent-soft)',
                              border: '1px solid var(--fp-accent-border)',
                              color: 'var(--fp-accent)',
                              fontWeight: 600,
                            }
                          : isInRange
                            ? {
                                backgroundColor: 'var(--fp-accent-soft)',
                                color: 'var(--fp-accent)',
                              }
                            : {
                                color: cell.inCurrentMonth ? 'var(--fp-text)' : 'var(--fp-text-3)',
                                opacity: cell.inCurrentMonth ? 1 : 0.45,
                              }
                    }
                    title={cell.dateStr}
                  >
                    <span>{cell.day}</span>
                    {isToday && !isSelected && (
                      <span
                        className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                        style={{ backgroundColor: 'var(--fp-accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Inline 2-Step Time Slot Grid + Quick Duration Popover */}
      {(popover === 'startTime' || popover === 'dueTime') && (
        <div
          className="absolute left-0 top-full mt-1 z-30 w-64 max-w-full rounded-xl glass-surface p-2 shadow-xl space-y-1.5 fp-surface-enter"
          style={{
            backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
            borderColor: 'var(--fp-border-strong)',
          }}
        >
          {/* Step Tabs: Start ↔ End + Now Button */}
          <div className="flex items-center justify-between gap-1">
            <div
              className="inline-flex items-center rounded-lg p-0.5 text-[10px]"
              style={{ backgroundColor: 'var(--fp-card-subtle)', border: '1px solid var(--fp-border)' }}
            >
              <button
                type="button"
                onClick={() => setPopover('startTime')}
                className="rounded-md px-2 py-0.5 transition-colors"
                style={
                  popover === 'startTime'
                    ? { backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)', fontWeight: 600 }
                    : { color: 'var(--fp-text-2)' }
                }
              >
                {isZh ? '开始' : 'Start'} {startTime || '--:--'}
              </button>
              <button
                type="button"
                onClick={() => setPopover('dueTime')}
                className="rounded-md px-2 py-0.5 transition-colors"
                style={
                  popover === 'dueTime'
                    ? { backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)', fontWeight: 600 }
                    : { color: 'var(--fp-text-2)' }
                }
              >
                {isZh ? '结束' : 'End'} {dueTime || '--:--'}
              </button>
            </div>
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

          {/* Quick Duration Chips (1-click end time calculation) */}
          {popover === 'dueTime' && (
            <div className="flex items-center gap-1 flex-wrap pt-0.5">
              {QUICK_DURATION_OPTIONS.map((opt) => {
                const active = rangeMin === opt.min;
                return (
                  <button
                    key={opt.min}
                    type="button"
                    onClick={() => handleApplyQuickDuration(opt.min)}
                    className="flex-1 rounded-md border py-0.5 font-mono text-[10px] transition-colors"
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
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* 30-min Slot Grid (full 24h, auto-scrolled to active or current time) */}
          <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto fp-scroll pr-0.5">
            {TIME_SLOTS.map((slot) => {
              const selectedVal = popover === 'startTime' ? startTime : dueTime;
              const active = selectedVal === slot;
              const isScrollTarget = selectedVal ? active : slot === nearestNowSlot;
              return (
                <button
                  key={slot}
                  ref={isScrollTarget ? activeSlotRef : undefined}
                  type="button"
                  onClick={() => {
                    if (popover === 'startTime') handleSelectStartTime(slot);
                    else handleSelectDueTime(slot);
                  }}
                  className="rounded-md border py-1 font-mono text-[10.5px] transition-colors hover:border-[var(--fp-accent-border)]"
                  style={
                    active
                      ? {
                          borderColor: 'var(--fp-accent-border)',
                          backgroundColor: 'var(--fp-accent-soft)',
                          color: 'var(--fp-accent)',
                          fontWeight: 600,
                        }
                      : slot === nearestNowSlot
                        ? {
                            borderColor: 'var(--fp-accent-border)',
                            backgroundColor: 'var(--fp-card-subtle)',
                            color: 'var(--fp-text)',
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

// ==================== COMPACT GLASS TIME SELECT (Replaces native <input type="time">) ====================
interface CompactTimeSelectProps {
  value: string;
  onChange: (next: string) => void;
  ariaLabel?: string;
}

export const CompactTimeSelect: React.FC<CompactTimeSelectProps> = ({
  value,
  onChange,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        activeRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
    }
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors"
        style={{
          backgroundColor: 'var(--fp-input-bg)',
          border: `1px solid ${open ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)'}`,
          color: open ? 'var(--fp-accent)' : 'var(--fp-text)',
        }}
      >
        <Clock className="w-2.5 h-2.5 opacity-65" />
        <span>{value || '09:00'}</span>
      </button>

      {open && (
        <div
          className="absolute left-0 top-full mt-1 z-40 w-48 rounded-xl glass-surface p-1.5 shadow-xl fp-surface-enter"
          style={{
            backgroundColor: 'rgba(var(--fp-surface-rgb), 0.97)',
            borderColor: 'var(--fp-border-strong)',
          }}
        >
          <div className="grid grid-cols-3 gap-1 max-h-36 overflow-y-auto fp-scroll pr-0.5">
            {TIME_SLOTS.map((slot) => {
              const active = slot === value;
              return (
                <button
                  key={slot}
                  ref={active ? activeRef : undefined}
                  type="button"
                  onClick={() => {
                    onChange(slot);
                    setOpen(false);
                  }}
                  className="rounded-md border py-1 font-mono text-[10.5px] transition-colors hover:border-[var(--fp-accent-border)]"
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
