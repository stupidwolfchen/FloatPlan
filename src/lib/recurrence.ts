import type { RecurrenceRule } from '../types';
import type { ResolvedLocale } from './i18n';

export const RECURRENCE_OPTIONS: RecurrenceRule[] = ['daily', 'weekdays', 'weekly'];

export function normalizeRecurrence(value?: string | null): RecurrenceRule | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === 'daily' || v === 'weekdays' || v === 'weekly') return v;
  return null;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the next scheduled YYYY-MM-DD date for a recurring task.
 * Uses max(scheduledDate, todayDate) so completing an overdue recurring task
 * schedules cleanly into the future instead of a past date.
 */
export function computeNextOccurrenceDate(
  scheduledDate: string,
  rule: RecurrenceRule,
  todayDate?: string,
): string {
  const baseYmd =
    todayDate && todayDate > scheduledDate ? todayDate : scheduledDate;
  const d = parseYmd(baseYmd);

  if (rule === 'daily') {
    d.setDate(d.getDate() + 1);
    return formatYmd(d);
  }

  if (rule === 'weekdays') {
    d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() + 1);
    }
    return formatYmd(d);
  }

  // weekly
  d.setDate(d.getDate() + 7);
  return formatYmd(d);
}

/**
 * Shifts an ISO timestamp (startAt / dueAt) onto targetDate while keeping its local HH:mm:ss.
 */
export function shiftIsoTimestampToDate(
  iso: string | null | undefined,
  targetDate: string,
): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const [y, m, day] = targetDate.split('-').map(Number);
  if (!y || !m || !day) return iso;
  const shifted = new Date(
    y,
    m - 1,
    day,
    parsed.getHours(),
    parsed.getMinutes(),
    parsed.getSeconds(),
    0,
  );
  return shifted.toISOString();
}

export function formatRecurrenceLabel(
  rule: RecurrenceRule | null | undefined,
  locale: ResolvedLocale = 'zh-CN',
): string {
  if (!rule) return '';
  if (locale === 'en') {
    if (rule === 'daily') return 'Daily';
    if (rule === 'weekdays') return 'Weekdays';
    return 'Weekly';
  }
  if (rule === 'daily') return '每日';
  if (rule === 'weekdays') return '工作日';
  return '每周';
}

export function formatNextDateFriendly(
  nextDate: string,
  todayDate: string,
  locale: ResolvedLocale = 'zh-CN',
): string {
  const d = parseYmd(nextDate);
  const t = parseYmd(todayDate);
  const diffDays = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (locale === 'en') {
    if (diffDays === 1) return 'tomorrow';
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${weekdays[d.getDay()]} (${nextDate.slice(5)})`;
  }
  if (diffDays === 1) return '明天';
  if (diffDays === 2) return '后天';
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${nextDate.slice(5)} ${weekdays[d.getDay()]}`;
}
