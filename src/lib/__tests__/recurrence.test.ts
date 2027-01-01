import { describe, expect, it } from 'vitest';
import {
  computeNextOccurrenceDate,
  dateMatchesRecurrence,
  formatNextDateFriendly,
  formatRecurrenceLabel,
  formatRecurrenceWithWeekday,
  getWeekdayIndex,
  resolveDateForWeekday,
  getProjectedRecurringTasksForDate,
  shiftIsoTimestampToDate,
  shiftTaskTimestampsToDate,
} from '../recurrence';
import { parseQuickCaptureInput } from '../nlp';
import { getOnboardingSeeds } from '../onboarding';
import type { Task } from '../../types';

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'title' | 'scheduledDate'>): Task {
  return {
    id: partial.id,
    title: partial.title,
    priority: 'P2',
    estimatedMin: 30,
    startAt: partial.startAt ?? null,
    dueAt: partial.dueAt ?? null,
    notes: null,
    scheduledDate: partial.scheduledDate,
    recurrence: partial.recurrence ?? null,
    status: partial.status ?? 'pending',
    isFocused: false,
    focusStartedAt: null,
    focusState: 'focusing',
    actualSec: 0,
    manualOrder: 0,
    createdAt: '2026-12-11T08:00:00.000Z',
    updatedAt: '2026-12-11T08:00:00.000Z',
    completedAt: null,
    deletedAt: partial.deletedAt ?? null,
    subtasks: [],
  };
}

describe('recurrence helpers', () => {
  it('advances daily by 1 day and respects overdue todayDate', () => {
    expect(computeNextOccurrenceDate('2026-12-11', 'daily', '2026-12-11')).toBe('2026-12-12');
    // Overdue task completed on Dec 15 schedules for Dec 16 (not Dec 12)
    expect(computeNextOccurrenceDate('2026-12-11', 'daily', '2026-12-15')).toBe('2026-12-16');
  });

  it('skips weekends for weekdays recurrence (Fri -> Mon, Sat -> Mon)', () => {
    // 2026-12-11 is Friday
    expect(computeNextOccurrenceDate('2026-12-11', 'weekdays', '2026-12-11')).toBe('2026-12-14');
    // 2026-12-12 is Saturday
    expect(computeNextOccurrenceDate('2026-12-12', 'weekdays', '2026-12-12')).toBe('2026-12-14');
    // 2026-12-14 is Monday -> Tuesday
    expect(computeNextOccurrenceDate('2026-12-14', 'weekdays', '2026-12-14')).toBe('2026-12-15');
  });

  it('advances weekly by 7 days and preserves original weekday when completed overdue', () => {
    // On-time: Friday 2026-12-11 -> Friday 2026-12-18
    expect(computeNextOccurrenceDate('2026-12-11', 'weekly', '2026-12-11')).toBe('2026-12-18');
    // Overdue 2 days: Monday 2026-12-14 completed on Wednesday 2026-12-16 -> next Monday 2026-12-21
    expect(computeNextOccurrenceDate('2026-12-14', 'weekly', '2026-12-16')).toBe('2026-12-21');
    // Overdue 7 days: Monday 2026-12-14 completed on Monday 2026-12-21 -> next Monday 2026-12-28
    expect(computeNextOccurrenceDate('2026-12-14', 'weekly', '2026-12-21')).toBe('2026-12-28');
  });

  it('matches future calendar dates for daily, weekdays, and weekly rules', () => {
    // 2026-12-11 is Friday
    expect(dateMatchesRecurrence('2026-12-11', 'daily', '2026-12-11')).toBe(false);
    expect(dateMatchesRecurrence('2026-12-11', 'daily', '2026-12-12')).toBe(true);
    expect(dateMatchesRecurrence('2026-12-11', 'weekdays', '2026-12-12')).toBe(false); // Sat
    expect(dateMatchesRecurrence('2026-12-11', 'weekdays', '2026-12-13')).toBe(false); // Sun
    expect(dateMatchesRecurrence('2026-12-11', 'weekdays', '2026-12-14')).toBe(true); // Mon
    expect(dateMatchesRecurrence('2026-12-11', 'weekly', '2026-12-17')).toBe(false);
    expect(dateMatchesRecurrence('2026-12-11', 'weekly', '2026-12-18')).toBe(true);
  });

  it('projects pending recurring tasks onto future calendar dates without duplicating real tasks', () => {
    const tasks: Task[] = [
      makeTask({ id: 't1', title: '每日复盘', scheduledDate: '2026-12-11', recurrence: 'daily' }),
      makeTask({ id: 't2', title: '站会同步', scheduledDate: '2026-12-11', recurrence: 'weekdays' }),
      makeTask({ id: 't3', title: '周报总结', scheduledDate: '2026-12-11', recurrence: 'weekly' }),
      // Real task already exists on 2026-12-14 for 每日复盘 -> should not be duplicated
      makeTask({ id: 't4', title: '每日复盘', scheduledDate: '2026-12-14', recurrence: 'daily' }),
      // Completed recurring task should not project
      makeTask({
        id: 't5',
        title: '已完成习惯',
        scheduledDate: '2026-12-11',
        recurrence: 'daily',
        status: 'completed',
      }),
    ];

    // Saturday 2026-12-12: only daily projects (weekdays skips Sat)
    const sat = getProjectedRecurringTasksForDate(tasks, '2026-12-12');
    expect(sat.map((t) => t.title)).toEqual(['每日复盘']);

    // Monday 2026-12-14: 每日复盘 already has a real instance, so only 站会同步 projects
    const mon = getProjectedRecurringTasksForDate(tasks, '2026-12-14');
    expect(mon.map((t) => t.title)).toEqual(['站会同步']);

    // Next Friday 2026-12-18: daily + weekdays + weekly all project
    const nextFri = getProjectedRecurringTasksForDate(tasks, '2026-12-18');
    expect(nextFri.map((t) => t.title)).toEqual(['每日复盘', '站会同步', '周报总结']);
  });

  it('resolves weekly reminder weekday dates and formats localized weekday badges', () => {
    // 2026-12-12 is Saturday (weekday 6)
    expect(getWeekdayIndex('2026-12-12')).toBe(6);
    expect(resolveDateForWeekday('2026-12-12', 6)).toBe('2026-12-12'); // same day
    expect(resolveDateForWeekday('2026-12-12', 1)).toBe('2026-12-14'); // next Monday
    expect(resolveDateForWeekday('2026-12-12', 5)).toBe('2026-12-18'); // next Friday
    expect(formatRecurrenceWithWeekday('weekly', '2026-12-18', 'zh-CN')).toBe('每周五');
    expect(formatRecurrenceWithWeekday('weekly', '2026-12-18', 'en')).toBe('Weekly · Fri');
    expect(formatRecurrenceWithWeekday('daily', '2026-12-18', 'zh-CN')).toBe('每日');
  });

  it('shifts ISO timestamps onto target date while preserving local HH:mm', () => {
    const orig = new Date(2026, 11, 11, 14, 30, 0, 0).toISOString();
    const shifted = shiftIsoTimestampToDate(orig, '2026-12-14');
    expect(shifted).not.toBeNull();
    const d = new Date(shifted!);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(14);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(30);
  });

  it('preserves cross-midnight span when shifting recurring task timestamps', () => {
    const startOrig = new Date(2026, 11, 11, 22, 0, 0, 0).toISOString();
    const dueOrig = new Date(2026, 11, 12, 1, 0, 0, 0).toISOString();
    const shifted = shiftTaskTimestampsToDate(startOrig, dueOrig, '2026-12-11', '2026-12-12');
    expect(shifted.startAt).not.toBeNull();
    expect(shifted.dueAt).not.toBeNull();
    const s = new Date(shifted.startAt!);
    const e = new Date(shifted.dueAt!);
    expect(s.getDate()).toBe(12);
    expect(s.getHours()).toBe(22);
    expect(e.getDate()).toBe(13);
    expect(e.getHours()).toBe(1);
    expect(e.getTime() - s.getTime()).toBe(3 * 3600 * 1000);
  });

  it('formats localized labels and next-date hints', () => {
    expect(formatRecurrenceLabel('weekdays', 'zh-CN')).toBe('工作日');
    expect(formatRecurrenceLabel('weekly', 'en')).toBe('Weekly');
    expect(formatNextDateFriendly('2026-12-12', '2026-12-11', 'zh-CN')).toBe('明天');
    expect(formatNextDateFriendly('2026-12-12', '2026-12-11', 'en')).toBe('tomorrow');
  });
});

describe('NLP recurrence parsing', () => {
  const fixedNow = new Date(2026, 11, 11, 10, 0, 0);

  it('parses Chinese recurrence tokens alongside priority and time', () => {
    const parsed = parseQuickCaptureInput('明早9点 必做 写周报 工作日', fixedNow, 4, 'zh-CN');
    expect(parsed.recurrence).toBe('weekdays');
    expect(parsed.priority).toBe('P0');
    expect(parsed.title).toBe('写周报');
  });

  it('parses English daily and weekly recurrence tokens', () => {
    const d1 = parseQuickCaptureInput('Standup meeting daily 15m', fixedNow, 4, 'en');
    expect(d1.recurrence).toBe('daily');
    expect(d1.estimatedMin).toBe(15);
    expect(d1.title).toBe('Standup meeting');

    const d2 = parseQuickCaptureInput('Weekly review weekly', fixedNow, 4, 'en');
    expect(d2.recurrence).toBe('weekly');
  });
});

describe('playable onboarding seeds', () => {
  it('provides 3 concise v0.3 starter tasks in zh-CN and en referencing Alt+N and #tags', () => {
    const zh = getOnboardingSeeds('zh-CN');
    expect(zh).toHaveLength(3);
    expect(zh.some((s) => /Alt\s*\+\s*N/.test(s.title) || /Alt\s*\+\s*N/.test(s.notes))).toBe(true);
    expect(zh.some((s) => s.tags.length > 0)).toBe(true);

    const en = getOnboardingSeeds('en');
    expect(en).toHaveLength(3);
    expect(en.some((s) => /Alt\s*\+\s*N/.test(s.title) || /Alt\s*\+\s*N/.test(s.notes))).toBe(true);
    expect(en.some((s) => s.tags.length > 0)).toBe(true);
  });
});

describe('P1 high-frequency recurrence & CN statutory workdays', () => {
  it('clamps monthly recurrence cleanly on 28/29/30-day months', () => {
    expect(computeNextOccurrenceDate('2026-01-31', 'monthly', '2026-01-31')).toBe('2026-02-28');
    expect(computeNextOccurrenceDate('2028-01-31', 'monthly', '2028-01-31')).toBe('2028-02-29');
    expect(computeNextOccurrenceDate('2026-03-31', 'monthly', '2026-03-31')).toBe('2026-04-30');
    expect(dateMatchesRecurrence('2026-01-31', 'monthly', '2026-02-28')).toBe(true);
    expect(dateMatchesRecurrence('2026-01-31', 'monthly', '2026-02-27')).toBe(false);
    expect(dateMatchesRecurrence('2026-01-31', 'monthly', '2026-04-30')).toBe(true);
  });

  it('supports biweekly cadence and custom every:Nd intervals', () => {
    expect(computeNextOccurrenceDate('2026-12-01', 'biweekly', '2026-12-04')).toBe('2026-12-15');
    expect(computeNextOccurrenceDate('2026-12-01', 'biweekly', '2026-12-16')).toBe('2026-12-29');
    expect(dateMatchesRecurrence('2026-12-01', 'biweekly', '2026-12-15')).toBe(true);
    expect(dateMatchesRecurrence('2026-12-01', 'biweekly', '2026-12-08')).toBe(false);

    expect(computeNextOccurrenceDate('2026-12-10', 'every:3d', '2026-12-10')).toBe('2026-12-13');
    expect(dateMatchesRecurrence('2026-12-10', 'every:3d', '2026-12-13')).toBe(true);
    expect(dateMatchesRecurrence('2026-12-10', 'every:3d', '2026-12-12')).toBe(false);
  });

  it('respects China statutory holidays and makeup weekend workdays when opted in', () => {
    // 2026-01-01..03 holiday; 2026-01-04 Sunday is a makeup workday
    expect(computeNextOccurrenceDate('2025-12-31', 'weekdays', '2025-12-31', { respectCnHolidays: true })).toBe('2026-01-04');
    expect(computeNextOccurrenceDate('2025-12-31', 'weekdays', '2025-12-31', { respectCnHolidays: false })).toBe('2026-01-01');
  });

  it('parses monthly day, biweekly, and custom day intervals in NLP', () => {
    const fixedNow = new Date(2026, 11, 10, 10, 0, 0);
    const zhMonthly = parseQuickCaptureInput('每月31日 交房租', fixedNow, 4, 'zh-CN');
    expect(zhMonthly.recurrence).toBe('monthly');
    expect(zhMonthly.scheduledDate).toBe('2026-12-31');

    const zhBiweekly = parseQuickCaptureInput('每两周 团队同步', fixedNow, 4, 'zh-CN');
    expect(zhBiweekly.recurrence).toBe('biweekly');

    const zhCustom = parseQuickCaptureInput('每3天 浇花', fixedNow, 4, 'zh-CN');
    expect(zhCustom.recurrence).toBe('every:3d');

    const enMonthly = parseQuickCaptureInput('Pay rent monthly', fixedNow, 4, 'en');
    expect(enMonthly.recurrence).toBe('monthly');

    const enBiweekly = parseQuickCaptureInput('Team sync biweekly', fixedNow, 4, 'en');
    expect(enBiweekly.recurrence).toBe('biweekly');

    const enCustom = parseQuickCaptureInput('Water plants every 3 days', fixedNow, 4, 'en');
    expect(enCustom.recurrence).toBe('every:3d');
  });
});
