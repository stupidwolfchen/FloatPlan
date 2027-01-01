import type { RecurrenceRule, Task } from '../types';
import { isWorkday } from './cnWorkdays';
import type { ResolvedLocale } from './i18n';

export const RECURRENCE_OPTIONS: RecurrenceRule[] = [
  'daily',
  'weekdays',
  'weekly',
  'biweekly',
  'monthly',
];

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

export interface RecurrenceOptions {
  respectCnHolidays?: boolean;
}

export function parseCustomIntervalDays(rule?: string | null): number | null {
  if (!rule) return null;
  const m = rule.trim().toLowerCase().match(/^every:(\d{1,3})d$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n < 1 || n > 365) return null;
  return n;
}

export function formatCustomIntervalRule(days: number): RecurrenceRule {
  const clamped = Math.max(1, Math.min(365, Math.round(days)));
  if (clamped === 1) return 'daily';
  if (clamped === 7) return 'weekly';
  if (clamped === 14) return 'biweekly';
  return `every:${clamped}d`;
}

export function normalizeRecurrence(value?: string | null): RecurrenceRule | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === 'daily' || v === 'weekdays' || v === 'weekly' || v === 'biweekly' || v === 'monthly') {
    return v;
  }
  const n = parseCustomIntervalDays(v);
  if (n !== null) {
    return formatCustomIntervalRule(n);
  }
  return null;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  return {
    year: y || 1970,
    month: m || 1,
    day: d || 1,
  };
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0, 12, 0, 0, 0).getDate();
}

function addMonthsClamped(year: number, month1Based: number, anchorDay: number, deltaMonths: number): Date {
  const zeroIdx = year * 12 + (month1Based - 1) + deltaMonths;
  const targetYear = Math.floor(zeroIdx / 12);
  const targetMonth = (zeroIdx % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(Math.max(1, anchorDay), maxDay);
  return new Date(targetYear, targetMonth - 1, clampedDay, 12, 0, 0, 0);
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

/**
 * Resolves the nearest anchor date on `targetDay` of month (clamped to month length).
 * If that day already passed relative to `anchorDate`, advances to next month.
 */
export function resolveDateForMonthDay(anchorDate: string, targetDay: number): string {
  const { year, month } = parseYmdParts(anchorDate);
  const clampedTarget = Math.max(1, Math.min(31, Math.round(targetDay)));
  const thisMonthCandidate = formatYmd(addMonthsClamped(year, month, clampedTarget, 0));
  if (thisMonthCandidate >= anchorDate) {
    return thisMonthCandidate;
  }
  return formatYmd(addMonthsClamped(year, month, clampedTarget, 1));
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
  opts?: RecurrenceOptions,
): string {
  const baseYmd =
    todayDate && todayDate > scheduledDate ? todayDate : scheduledDate;
  const d = parseYmd(baseYmd);

  if (rule === 'daily') {
    d.setDate(d.getDate() + 1);
    return formatYmd(d);
  }

  if (rule === 'weekdays') {
    const respectCn = Boolean(opts?.respectCnHolidays);
    do {
      d.setDate(d.getDate() + 1);
    } while (!isWorkday(formatYmd(d), respectCn));
    return formatYmd(d);
  }

  if (rule === 'weekly') {
    const scheduledWeekday = parseYmd(scheduledDate).getDay();
    const rawDelta = (scheduledWeekday - d.getDay() + 7) % 7;
    const delta = rawDelta === 0 ? 7 : rawDelta;
    d.setDate(d.getDate() + delta);
    return formatYmd(d);
  }

  if (rule === 'biweekly') {
    const next = parseYmd(scheduledDate);
    do {
      next.setDate(next.getDate() + 14);
    } while (formatYmd(next) <= baseYmd);
    return formatYmd(next);
  }

  if (rule === 'monthly') {
    const { year, month, day: anchorDay } = parseYmdParts(scheduledDate);
    let offset = 1;
    let candidate = formatYmd(addMonthsClamped(year, month, anchorDay, offset));
    while (candidate <= baseYmd && offset < 240) {
      offset += 1;
      candidate = formatYmd(addMonthsClamped(year, month, anchorDay, offset));
    }
    return candidate;
  }

  const customDays = parseCustomIntervalDays(rule);
  if (customDays !== null) {
    d.setDate(d.getDate() + customDays);
    return formatYmd(d);
  }

  d.setDate(d.getDate() + 1);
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
  opts?: RecurrenceOptions,
): boolean {
  if (!baseDate || !targetDate || targetDate <= baseDate) return false;
  if (rule === 'daily') return true;

  if (rule === 'weekdays') {
    return isWorkday(targetDate, Boolean(opts?.respectCnHolidays));
  }

  const base = parseYmd(baseDate);
  const target = parseYmd(targetDate);
  const diffDays = Math.round((target.getTime() - base.getTime()) / 86_400_000);

  if (rule === 'weekly') {
    return diffDays > 0 && diffDays % 7 === 0;
  }

  if (rule === 'biweekly') {
    return diffDays > 0 && diffDays % 14 === 0;
  }

  if (rule === 'monthly') {
    const baseParts = parseYmdParts(baseDate);
    const targetParts = parseYmdParts(targetDate);
    const expectedDay = Math.min(baseParts.day, daysInMonth(targetParts.year, targetParts.month));
    return targetParts.day === expectedDay;
  }

  const customDays = parseCustomIntervalDays(rule);
  if (customDays !== null) {
    return diffDays > 0 && diffDays % customDays === 0;
  }

  return false;
}

/**
 * Projects future recurring occurrences onto `targetDate` from pending recurring
 * tasks, deduplicating against real tasks already scheduled on `targetDate`.
 */
export function getProjectedRecurringTasksForDate(
  tasks: Task[],
  targetDate: string,
  opts?: RecurrenceOptions,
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
    if (!dateMatchesRecurrence(baseDate, task.recurrence, targetDate, opts)) continue;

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
  const customDays = parseCustomIntervalDays(rule);
  if (customDays !== null) {
    return locale === 'en' ? `Every ${customDays}d` : `每 ${customDays} 天`;
  }
  if (locale === 'en') {
    if (rule === 'daily') return 'Daily';
    if (rule === 'weekdays') return 'Weekdays';
    if (rule === 'weekly') return 'Weekly';
    if (rule === 'biweekly') return 'Biweekly';
    if (rule === 'monthly') return 'Monthly';
    return 'Repeat';
  }
  if (rule === 'daily') return '每日';
  if (rule === 'weekdays') return '工作日';
  if (rule === 'weekly') return '每周';
  if (rule === 'biweekly') return '每两周';
  if (rule === 'monthly') return '每月';
  return '重复';
}

export function formatRecurrenceWithWeekday(
  rule: RecurrenceRule | null | undefined,
  scheduledDate?: string | null,
  locale: ResolvedLocale = 'zh-CN',
): string {
  if (!rule) return '';
  if ((rule === 'weekly' || rule === 'biweekly') && scheduledDate) {
    const wd = getWeekdayIndex(scheduledDate);
    const opt = WEEKDAY_OPTIONS.find((o) => o.value === wd);
    if (opt) {
      if (rule === 'biweekly') {
        return locale === 'en' ? `Biweekly · ${opt.en}` : `每两周 · 周${opt.zh}`;
      }
      return locale === 'en' ? `Weekly · ${opt.en}` : `每周${opt.zh}`;
    }
  }
  if (rule === 'monthly' && scheduledDate) {
    const { day } = parseYmdParts(scheduledDate);
    return locale === 'en' ? `Monthly · Day ${day}` : `每月 ${day} 日`;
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
  const customDays = parseCustomIntervalDays(rule);
  if (customDays !== null) {
    return locale === 'en' ? `${customDays}d` : `每${customDays}天`;
  }
  if (rule === 'weekly' && scheduledDate) {
    const wd = getWeekdayIndex(scheduledDate);
    const opt = WEEKDAY_OPTIONS.find((o) => o.value === wd);
    if (opt) {
      return locale === 'en' ? opt.en : `周${opt.zh}`;
    }
  }
  if (rule === 'biweekly') {
    return locale === 'en' ? '2wk' : '双周';
  }
  if (rule === 'monthly') {
    return locale === 'en' ? 'Mo' : '每月';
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
