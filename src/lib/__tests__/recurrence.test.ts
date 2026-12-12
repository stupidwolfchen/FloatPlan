import { describe, expect, it } from 'vitest';
import {
  computeNextOccurrenceDate,
  formatNextDateFriendly,
  formatRecurrenceLabel,
  shiftIsoTimestampToDate,
} from '../recurrence';
import { parseQuickCaptureInput } from '../nlp';
import { getOnboardingSeeds } from '../onboarding';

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

  it('advances weekly by 7 days', () => {
    expect(computeNextOccurrenceDate('2026-12-11', 'weekly', '2026-12-11')).toBe('2026-12-18');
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
  it('provides 3 starter tasks in zh-CN and en with subtasks on the first item', () => {
    const zh = getOnboardingSeeds('zh-CN');
    expect(zh).toHaveLength(3);
    expect(zh[0].subtasks.length).toBeGreaterThanOrEqual(2);
    expect(zh[2].recurrence).toBe('daily');

    const en = getOnboardingSeeds('en');
    expect(en).toHaveLength(3);
    expect(en[0].subtasks.length).toBeGreaterThanOrEqual(2);
  });
});
