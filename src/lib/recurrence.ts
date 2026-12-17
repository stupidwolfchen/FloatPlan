import type { RecurrenceRule, Task } from '../types';
import type { ResolvedLocale } from './i18n';

export const RECURRENCE_OPTIONS: RecurrenceRule[] = ['daily', 'weekdays', 'weekly'];

export interface WeekdayOption {
  value: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  zh: string;
  en: string;
}

export const WEEKDAY_OPTIONS: WeekdayOption[] = [
  { value: 1, zh: '一', en: 'Mon' },
  { value: 2, zh: '二', en: 'Tue' },
  { value: 3, zh: '三', en: 'Wed' },
  { value: 4, zh: '四', en: 'Thu' },
  { value: 5, zh: '五', en: 'Fri' },
  { value: 6, zh: '六', en: 'Sat' },
  { value: 0, zh: '日', en: 'Sun' },
];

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

export function getWeekdayIndex(ymd: string): number {
  return parseYmd(ymd).getDay();
}

/**
 * Given an anchor date (YYYY-MM-DD) and a target JS weekday (0=Sun..6=Sat),
 * returns `anchorDate` if it already falls on `targetWeekday`, otherwise the
 * nearest upcoming date with that weekday (1..6 days ahead).
 */
export function resolveDateForWeekday(anchorDate: string, targetWeekday: number): string {
  const d = parseYmd(anchorDate);
  const current = d.getDay();
  const normalizedTarget = ((targetWeekday % 7) + 7) % 7;
  const delta = (normalizedTarget - current + 7) % 7;
  d.setDate(d.getDate() + delta);
  return formatYmd(d);
}

function extractTaskLocalDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.length >= 10 ? iso.slice(0, 10) : null;
  }
  return formatYmd(d);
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

  // weekly: preserve original scheduled weekday, strictly after baseYmd
  const scheduledWeekday = parseYmd(scheduledDate).getDay();
  const rawDelta = (scheduledWeekday - d.getDay() + 7) % 7;
  const delta = rawDelta === 0 ? 7 : rawDelta;
  d.setDate(d.getDate() + delta);
  return formatYmd(d);
}

/**
 * Returns true if `targetDate` (YYYY-MM-DD) is a strictly future projected
 * occurrence for a recurring task anchored on `baseDate`.
 */
export function dateMatchesRecurrence(
  baseDate: string,
  rule: RecurrenceRule,
  targetDate: string,
): boolean {
  if (!baseDate || !targetDate || targetDate <= baseDate) return false;
  if (rule === 'daily') return true;

  const target = parseYmd(targetDate);
  if (rule === 'weekdays') {
    const day = target.getDay();
    return day !== 0 && day !== 6;
  }

  // weekly: same weekday every 7 days after baseDate
  const base = parseYmd(baseDate);
  const diffDays = Math.round((target.getTime() - base.getTime()) / 86_400_000);
  return diffDays > 0 && diffDays % 7 === 0;
}

/**
 * Projects future recurring occurrences onto `targetDate` from pending recurring
 * tasks, deduplicating against real tasks already scheduled on `targetDate`.
 */
export function getProjectedRecurringTasksForDate(
  tasks: Task[],
  targetDate: string,
): Task[] {
  if (!targetDate) return [];

  const existingTitlesOnTarget = new Set<string>();
  for (const task of tasks) {
    if (task.deletedAt || task.status === 'abandoned') continue;
    const startDate = extractTaskLocalDate(task.startAt) ?? task.scheduledDate;
    if (startDate === targetDate) {
      existingTitlesOnTarget.add(task.title.trim().toLowerCase());
    }
  }

  const projected: Task[] = [];
  const seenKeys = new Set<string>();

  for (const task of tasks) {
    if (task.deletedAt || task.status !== 'pending' || !task.recurrence) continue;
    const baseDate = extractTaskLocalDate(task.startAt) ?? task.scheduledDate;
    if (!baseDate) continue;
    if (!dateMatchesRecurrence(baseDate, task.recurrence, targetDate)) continue;

    const normalizedTitle = task.title.trim().toLowerCase();
    if (existingTitlesOnTarget.has(normalizedTitle)) continue;

    const dedupKey = `${normalizedTitle}::${task.recurrence}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    projected.push(task);
  }

  return projected;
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

/**
 * Shifts a task's startAt and dueAt together onto `targetDate` while preserving
 * any multi-day / cross-midnight span between `startAt` and `dueAt`.
 */
export function shiftTaskTimestampsToDate(
  startAt: string | null | undefined,
  dueAt: string | null | undefined,
  baseScheduledDate: string,
  targetDate: string,
): { startAt: string | null; dueAt: string | null } {
  const anchorYmd = extractTaskLocalDate(startAt) ?? baseScheduledDate;
  const anchor = parseYmd(anchorYmd);
  const target = parseYmd(targetDate);
  const deltaDays = Math.round((target.getTime() - anchor.getTime()) / 86_400_000);

  const shiftByDays = (iso: string | null | undefined): string | null => {
    if (!iso) return null;
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return null;
    const shifted = new Date(
      parsed.getFullYear(),
      parsed.getMonth(),
      parsed.getDate() + deltaDays,
      parsed.getHours(),
      parsed.getMinutes(),
      parsed.getSeconds(),
      0,
    );
    return shifted.toISOString();
  };

  return {
    startAt: shiftByDays(startAt),
    dueAt: shiftByDays(dueAt),
  };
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

export function formatRecurrenceWithWeekday(
  rule: RecurrenceRule | null | undefined,
  scheduledDate?: string | null,
  locale: ResolvedLocale = 'zh-CN',
): string {
  if (!rule) return '';
  if (rule === 'weekly' && scheduledDate) {
    const wd = getWeekdayIndex(scheduledDate);
    const opt = WEEKDAY_OPTIONS.find((o) => o.value === wd);
    if (opt) {
      return locale === 'en' ? `Weekly · ${opt.en}` : `每周${opt.zh}`;
    }
  }
  return formatRecurrenceLabel(rule, locale);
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


export function formatRecurrenceCompact(
  rule: RecurrenceRule | null | undefined,
  scheduledDate?: string | null,
  locale: ResolvedLocale = 'zh-CN',
): string {
  if (!rule) return '';
  if (rule === 'weekly' && scheduledDate) {
    const wd = getWeekdayIndex(scheduledDate);
    const opt = WEEKDAY_OPTIONS.find((o) => o.value === wd);
    if (opt) {
      return locale === 'en' ? opt.en : `周${opt.zh}`;
    }
  }
  if (locale === 'en') {
    if (rule === 'daily') return 'Daily';
    if (rule === 'weekdays') return 'Wkdy';
    return 'Wkly';
  }
  if (rule === 'daily') return '每日';
  if (rule === 'weekdays') return '工作日';
  return '每周';
}
