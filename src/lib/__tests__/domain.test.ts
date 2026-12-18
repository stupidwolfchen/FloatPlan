import { describe, expect, it } from 'vitest';
import type { AppSnapshot, PeriodicReminder, Settings, Task } from '../../types';
import { resolveLocale } from '../i18n';
import { detectClipboardSnippet, getLogicalDateString, parseQuickCaptureInput,
  replaceRecurrenceTokenInInput, removeTimeTokensFromInput, replacePriorityTokenInInput } from '../nlp';
import {
  evaluatePeriodicReminders,
  isWithinActiveWindow,
  isWithinQuietRanges,
  type PeriodicReminderState,
} from '../periodicReminders';
import { collectDueReminders, isRemindersMuted } from '../reminders';
import { eventToShortcutString, formatShortcutDisplay, isMacPlatform } from '../shortcuts';
import {
  computeCapacity,
  computeTaskProgress,
  computeTodayFocusedSec,
  formatMinutesCompact,
  formatMinutesToHoursInput,
  getTaskElapsedSec,
  getTaskSpanInfo,
  parseHoursToMinutes,
  sortTasks,
  stepEstimatedMinutes,
} from '../sorting';

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Task',
    priority: overrides.priority ?? 'P2',
    estimatedMin: 'estimatedMin' in overrides ? (overrides.estimatedMin ?? null) : 30,
    startAt: overrides.startAt ?? null,
    dueAt: overrides.dueAt ?? null,
    scheduledDate: overrides.scheduledDate ?? '2026-12-06',
    status: overrides.status ?? 'pending',
    isFocused: overrides.isFocused ?? false,
    focusStartedAt: overrides.focusStartedAt ?? null,
    actualSec: overrides.actualSec ?? 0,
    manualOrder: overrides.manualOrder ?? 0,
    createdAt: overrides.createdAt ?? '2026-12-06T09:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-06T09:00:00Z',
    completedAt: overrides.completedAt ?? null,
    deletedAt: overrides.deletedAt ?? null,
    subtasks: overrides.subtasks ?? [],
  };
}

describe('NLP quick capture parser', () => {
  it('parses title, priority, duration, and future due time', () => {
    const now = new Date(2026, 11, 6, 10, 0, 0);
    const parsed = parseQuickCaptureInput('修复登录态 BUG 45m !p0 17:30', now, 4);
    expect(parsed.title).toBe('修复登录态 BUG');
    expect(parsed.priority).toBe('P0');
    expect(parsed.estimatedMin).toBe(45);
    expect(parsed.isPastDueTime).toBe(false);
    expect(parsed.timeLabel).toBe('17:30');
    expect(parsed.scheduledDate).toBe('2026-12-06');
  });

  it('flags past time on same day and suggests tomorrow', () => {
    const now = new Date(2026, 11, 6, 15, 0, 0);
    const parsed = parseQuickCaptureInput('周会同步 1.5h 10:00 !高', now, 4);
    expect(parsed.priority).toBe('P1');
    expect(parsed.estimatedMin).toBe(90);
    expect(parsed.isPastDueTime).toBe(true);
    expect(parsed.suggestedTomorrowDueAt).not.toBeNull();
  });

  it('parses time ranges and auto-computes duration unless explicitly provided', () => {
    const now = new Date(2026, 11, 6, 10, 0, 0);
    const rangeParsed = parseQuickCaptureInput('接口联调 14:00-16:30 !p1', now, 4);
    expect(rangeParsed.title).toBe('接口联调');
    expect(rangeParsed.priority).toBe('P1');
    expect(rangeParsed.estimatedMin).toBe(150);
    expect(rangeParsed.startAt).not.toBeNull();
    expect(rangeParsed.dueAt).not.toBeNull();
    expect(rangeParsed.timeLabel).toBe('14:00-16:30');
    expect(rangeParsed.isPastDueTime).toBe(false);

    const tomorrowRange = parseQuickCaptureInput('明天 10:00～12:00 需求评审 45m', now, 4);
    expect(tomorrowRange.title).toBe('需求评审');
    expect(tomorrowRange.scheduledDate).toBe('2026-12-07');
    expect(tomorrowRange.estimatedMin).toBe(45);
    expect(tomorrowRange.timeLabel).toBe('明天 10:00-12:00');
    expect(tomorrowRange.isPastDueTime).toBe(false);

    const overnightRange = parseQuickCaptureInput('夜间发布 23:00-01:00', now, 4);
    expect(overnightRange.estimatedMin).toBe(120);
    expect(Date.parse(overnightRange.dueAt!)).toBeGreaterThan(Date.parse(overnightRange.startAt!));

    const enParsed = parseQuickCaptureInput('Review agent PR tomorrow 10:00-12:00 !urgent', now, 4, 'en');
    expect(enParsed.title).toBe('Review agent PR');
    expect(enParsed.priority).toBe('P0');
    expect(enParsed.estimatedMin).toBe(120);
    expect(enParsed.scheduledDate).toBe('2026-12-07');
    expect(enParsed.timeLabel).toBe('Tomorrow 10:00-12:00');
    expect(resolveLocale('en')).toBe('en');
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
  });

  it('parses Chinese colloquial tokens, supports ignoredTokens, and detects clipboard snippets', () => {
    const now = new Date(2026, 11, 6, 10, 0, 0);
    const parsed = parseQuickCaptureInput('明早 9点半 排查线上报错 半小时 紧急', now, 4);
    expect(parsed.title).toBe('排查线上报错');
    expect(parsed.priority).toBe('P0');
    expect(parsed.estimatedMin).toBe(30);
    expect(parsed.scheduledDate).toBe('2026-12-07');
    expect(parsed.timeLabel).toBe('明天 09:30');
    expect(parsed.tokens.length).toBe(4);

    // Canceling a single parsed token keeps its text in title
    const ignored = new Set<string>(['priority:紧急', 'duration:半小时']);
    const afterIgnore = parseQuickCaptureInput('明早 9点半 排查线上报错 半小时 紧急', now, 4, 'zh-CN', ignored);
    expect(afterIgnore.priority).toBe('P2');
    expect(afterIgnore.estimatedMin).toBeNull();
    expect(afterIgnore.title).toContain('半小时');
    expect(afterIgnore.title).toContain('紧急');

    // Does not strip mid-sentence "紧急"
    const midSentence = parseQuickCaptureInput('处理紧急问题 下班前', now, 4);
    expect(midSentence.title).toBe('处理紧急问题');
    expect(midSentence.priority).toBe('P2');
    expect(midSentence.timeLabel).toBe('18:00');

    expect(detectClipboardSnippet('https://github.com/stupidwolfchen/FloatPlan/issues/12')?.kind).toBe('url');
    expect(detectClipboardSnippet('TypeError: Cannot read properties of undefined\n  at App.tsx:12')?.kind).toBe('error');
    expect(detectClipboardSnippet('hi')).toBeNull();
  });

  it('parses bare P0-P3 tokens and syncs priority/time tokens bidirectionally', () => {
    const now = new Date(2026, 11, 6, 10, 0, 0);

    const p2Space = parseQuickCaptureInput('P2 hhe', now, 4);
    expect(p2Space.priority).toBe('P2');
    expect(p2Space.title).toBe('hhe');
    expect(p2Space.tokens.some((t) => t.kind === 'priority' && t.label === 'P2')).toBe(true);

    const p2Cjk = parseQuickCaptureInput('P2 验证', now, 4);
    expect(p2Cjk.priority).toBe('P2');
    expect(p2Cjk.title).toBe('验证');

    const p1Adjacent = parseQuickCaptureInput('P1整理周报 18:00 30m', now, 4);
    expect(p1Adjacent.priority).toBe('P1');
    expect(p1Adjacent.title).toBe('整理周报');
    expect(p1Adjacent.timeLabel).toBe('18:00');
    expect(p1Adjacent.estimatedMin).toBe(30);

    // Must not falsely match MP3 or p2p inside Latin words
    const mp3 = parseQuickCaptureInput('修复 MP3 播放与 p2p 传输', now, 4);
    expect(mp3.title).toBe('修复 MP3 播放与 p2p 传输');
    expect(mp3.tokens.some((t) => t.kind === 'priority')).toBe(false);

    // Bidirectional priority replacement in raw input
    const synced = replacePriorityTokenInInput('P2 验证', 'P0');
    expect(synced.replaced).toBe(true);
    expect(synced.text).toBe('P0 验证');

    const noToken = replacePriorityTokenInInput('写周报', 'P1');
    expect(noToken.replaced).toBe(false);
    expect(noToken.text).toBe('写周报');

    // Time token removal for quick-tag toggle sync
    expect(removeTimeTokensFromInput('写周报 18:00')).toBe('写周报');
    expect(removeTimeTokensFromInput('接口联调 14:00-16:00')).toBe('接口联调');
  });


  it('handles #51 weekday past-due postponement skipping weekends and #52 absolute/relative dates, tags, suffixes & hints', () => {
    // 2026-12-18 is Friday 14:00
    const friday = new Date(2026, 11, 18, 14, 0, 0);

    // #51: weekday recurrence past time skips Saturday/Sunday -> Monday 2026-12-21
    const standup = parseQuickCaptureInput('工作日早上9点站会', friday, 4, 'zh-CN');
    expect(standup.title).toBe('站会');
    expect(standup.recurrence).toBe('weekdays');
    expect(standup.isPastDueTime).toBe(true);
    expect(standup.suggestedPostponedDate).toBe('2026-12-21');
    expect(standup.suggestedPostponedLabel).toContain('12-21');

    // #52: absolute date
    const rent = parseQuickCaptureInput('12月25日交房租', friday, 4, 'zh-CN');
    expect(rent.title).toBe('交房租');
    expect(rent.scheduledDate).toBe('2026-12-25');
    expect(rent.tokens.some((t) => t.kind === 'date' && t.label.includes('12-25'))).toBe(true);

    // #52: relative time ("2小时后") should set dueAt +2h and NOT be misparsed as duration
    const water = parseQuickCaptureInput('2小时后提醒我喝水', friday, 4, 'zh-CN');
    expect(water.title).toBe('提醒我喝水');
    expect(water.estimatedMin).toBeNull();
    expect(water.timeLabel).toBe('16:00');
    expect(new Date(water.dueAt!).getHours()).toBe(16);

    // #52: #tag structured parsing + decimal hours
    const proposal = parseQuickCaptureInput('写方案 1.5h #工作', friday, 4, 'zh-CN');
    expect(proposal.title).toBe('写方案');
    expect(proposal.estimatedMin).toBe(90);
    expect(proposal.tags).toEqual(['#工作']);
    expect(proposal.tokens.some((t) => t.kind === 'tag' && t.label === '#工作')).toBe(true);

    // #52: clean stripping of 午休后
    const lunchAfter = parseQuickCaptureInput('午休后开会 P2', friday, 4, 'zh-CN');
    expect(lunchAfter.title).toBe('开会');
    expect(lunchAfter.timeLabel).toBe('13:30');

    // #52: ambiguous bare weekday on same day offers 2 choices
    const ambigFri = parseQuickCaptureInput('周五开会', friday, 4, 'zh-CN');
    expect(ambigFri.ambiguousDateOptions).toHaveLength(2);
    expect(ambigFri.ambiguousDateOptions?.[0].date).toBe('2026-12-18');
    expect(ambigFri.ambiguousDateOptions?.[1].date).toBe('2026-12-25');

    // #52: unrecognized time expressions surface hints instead of silent drop
    const unrec = parseQuickCaptureInput('月底整理发票', friday, 4, 'zh-CN');
    expect(unrec.unrecognizedHints).toContain('月底');
    const invalidDate = parseQuickCaptureInput('2月30日交房租', friday, 4, 'zh-CN');
    expect(invalidDate.unrecognizedHints).toContain('2月30日');
  });

  it('respects 04:00 logical rollover boundary', () => {
    const lateNight = new Date(2026, 11, 7, 2, 30, 0);
    expect(getLogicalDateString(lateNight, 4)).toBe('2026-12-06');
    const morning = new Date(2026, 11, 7, 5, 0, 0);
    expect(getLogicalDateString(morning, 4)).toBe('2026-12-07');
  });

  it('parses weekly weekdays, next-week dates, preserves mid-phrase words, and aligns post-midnight baseDate', () => {
    // 2026-12-13 is Sunday
    const sunday = new Date(2026, 11, 13, 10, 0, 0);
    const weeklyFri = parseQuickCaptureInput('每周五 14:00 评审需求 必做 30m', sunday, 4, 'zh-CN');
    expect(weeklyFri.title).toBe('评审需求');
    expect(weeklyFri.recurrence).toBe('weekly');
    expect(weeklyFri.scheduledDate).toBe('2026-12-18');
    expect(weeklyFri.priority).toBe('P0');
    expect(weeklyFri.estimatedMin).toBe(30);

    const nextMon = parseQuickCaptureInput('下周一 评审需求', sunday, 4, 'zh-CN');
    expect(nextMon.title).toBe('评审需求');
    expect(nextMon.scheduledDate).toBe('2026-12-14');

    const midPhrase = parseQuickCaptureInput('检查每周报表', sunday, 4, 'zh-CN');
    expect(midPhrase.recurrence).toBeNull();
    expect(midPhrase.title).toBe('检查每周报表');

    // Post-midnight rollover window (2026-12-07 01:30, logicalToday = 2026-12-06)
    const afterMidnight = new Date(2026, 11, 7, 1, 30, 0);
    const sameLogical = parseQuickCaptureInput('今天 18:00 开会', afterMidnight, 4, 'zh-CN');
    expect(sameLogical.scheduledDate).toBe('2026-12-06');
    expect(sameLogical.dueAt).not.toBeNull();
    const dueLocal = new Date(sameLogical.dueAt!);
    expect(dueLocal.getFullYear()).toBe(2026);
    expect(dueLocal.getMonth()).toBe(11);
    expect(dueLocal.getDate()).toBe(6);
    expect(dueLocal.getHours()).toBe(18);
  });

  it('parses natural Chinese date/time phrases without spaces and standalone weekday deadlines', () => {
    // 2026-12-14 is Monday 10:00
    const monday = new Date(2026, 11, 14, 10, 0, 0);

    const tomorrowPm = parseQuickCaptureInput('明天下午3点 交周报', monday, 4, 'zh-CN');
    expect(tomorrowPm.title).toBe('交周报');
    expect(tomorrowPm.scheduledDate).toBe('2026-12-15');
    expect(tomorrowPm.timeLabel).toBe('明天 15:00');
    expect(new Date(tomorrowPm.dueAt!).getHours()).toBe(15);
    expect(new Date(tomorrowPm.dueAt!).getMinutes()).toBe(0);

    const halfPast = parseQuickCaptureInput('下午3点半开会', monday, 4, 'zh-CN');
    expect(halfPast.title).toBe('开会');
    expect(halfPast.scheduledDate).toBe('2026-12-14');
    expect(halfPast.timeLabel).toBe('15:30');
    expect(new Date(halfPast.dueAt!).getHours()).toBe(15);
    expect(new Date(halfPast.dueAt!).getMinutes()).toBe(30);

    const byFriday = parseQuickCaptureInput('周五前提交报销', monday, 4, 'zh-CN');
    expect(byFriday.title).toBe('提交报销');
    expect(byFriday.scheduledDate).toBe('2026-12-18');

    const tomorrowIso = parseQuickCaptureInput('明天 15:00 交周报', monday, 4, 'zh-CN');
    expect(tomorrowIso.title).toBe('交周报');
    expect(tomorrowIso.scheduledDate).toBe('2026-12-15');
    expect(tomorrowIso.timeLabel).toBe('明天 15:00');

    // Guard against false positives on numbered items or compound words
    const numbered = parseQuickCaptureInput('整理第1点总结与周会纪要', monday, 4, 'zh-CN');
    expect(numbered.dueAt).toBeNull();
    expect(numbered.scheduledDate).toBe('2026-12-14');
    expect(numbered.title).toBe('整理第1点总结与周会纪要');

    // removeTimeTokensFromInput also strips spaceless Chinese time tokens cleanly
    expect(removeTimeTokensFromInput('下午3点半开会')).toBe('开会');
  });
});

describe('Smart sorting and capacity', () => {
  it('pins overdue tasks above non-overdue tasks', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const overdueP2 = makeTask({
      id: 'over',
      priority: 'P2',
      dueAt: '2026-12-06T11:30:00Z',
    });
    const urgentP0 = makeTask({
      id: 'p0',
      priority: 'P0',
      dueAt: '2026-12-06T13:00:00Z',
    });
    const sorted = sortTasks([urgentP0, overdueP2], 'smart', now);
    expect(sorted.map((t) => t.id)).toEqual(['over', 'p0']);
  });

  it('computes capacity overload and unestimated count', () => {
    const tasks = [
      makeTask({ id: '1', estimatedMin: 240 }),
      makeTask({ id: '2', estimatedMin: 180 }),
      makeTask({ id: '3', estimatedMin: null }),
    ];
    const cap = computeCapacity(tasks, 360);
    expect(cap.totalPlannedMin).toBe(420);
    expect(cap.spentMin).toBe(0);
    expect(cap.remainingMin).toBe(420);
    expect(cap.overloadMin).toBe(60);
    expect(cap.availableMin).toBe(0);
    expect(cap.unestimatedCount).toBe(1);
  });

  it('computes dynamic workload from actual focus time, overruns, and same-day time ranges', () => {
    const now = new Date('2026-12-06T12:30:00+08:00');
    const tasks = [
      // Completed with actual focus time (prefers 45m actual over 60m estimate)
      makeTask({ id: 'done-timed', status: 'completed', estimatedMin: 60, actualSec: 45 * 60 }),
      // Completed without focus timer (falls back to 30m estimate)
      makeTask({ id: 'done-est', status: 'completed', estimatedMin: 30, actualSec: 0 }),
      // Pending overrun: 60m estimate, already focused 80m (60m saved + 20m live) -> 80m spent, 0m remaining
      makeTask({
        id: 'overrun',
        status: 'pending',
        estimatedMin: 60,
        actualSec: 60 * 60,
        isFocused: true,
        focusStartedAt: '2026-12-06T12:10:00+08:00',
      }),
      // Pending with no estimate but same-day startAt~dueAt (14:00-15:30 -> 90m inferred)
      makeTask({
        id: 'range-inferred',
        status: 'pending',
        estimatedMin: null,
        startAt: '2026-12-06T14:00:00+08:00',
        dueAt: '2026-12-06T15:30:00+08:00',
      }),
      // Pending unestimated but already focused 25m -> counts 25m spent, NOT unestimatedCount
      makeTask({
        id: 'unest-focused',
        status: 'pending',
        estimatedMin: null,
        actualSec: 25 * 60,
      }),
      // Truly unestimated & unstarted cross-day task -> does not inflate to 24h/day
      makeTask({
        id: 'unest-cross',
        status: 'pending',
        estimatedMin: null,
        startAt: '2026-12-06T09:00:00+08:00',
        dueAt: '2026-12-08T18:00:00+08:00',
      }),
    ];

    const cap = computeCapacity(tasks, 480, now);
    // spent = 45 + 30 + 80 + 25 = 180m
    expect(cap.spentMin).toBe(180);
    // actualFocused = 45 + 80 + 25 = 150m
    expect(cap.actualFocusedMin).toBe(150);
    // completed = 45 + 30 = 75m
    expect(cap.completedMin).toBe(75);
    // remaining = 0 + 90 + 0 + 0 = 90m
    expect(cap.remainingMin).toBe(90);
    // total = 180 + 90 = 270m, available = 480 - 270 = 210m
    expect(cap.totalPlannedMin).toBe(270);
    expect(cap.availableMin).toBe(210);
    expect(cap.overloadMin).toBe(0);
    expect(cap.inferredCount).toBe(1);
    expect(cap.unestimatedCount).toBe(1);
    expect(cap.crossDayCount).toBe(1);
  });

  it('computes live elapsed seconds from wall-clock focusStartedAt', () => {
    const now = new Date('2026-12-06T12:05:00Z');
    const t = makeTask({
      isFocused: true,
      actualSec: 120,
      focusStartedAt: '2026-12-06T12:00:00Z',
    });
    expect(getTaskElapsedSec(t, now)).toBe(420);
  });
});

describe('Reminder deduplication and merging', () => {
  it('merges same-minute due alerts and deduplicates repeat checks', () => {
    const now = new Date('2026-12-06T10:00:00Z');
    const notified = new Set<string>();
    const tasks = [
      makeTask({ id: 'a', title: 'Task A', priority: 'P0', dueAt: '2026-12-06T10:05:00Z' }),
      makeTask({ id: 'b', title: 'Task B', priority: 'P1', dueAt: '2026-12-06T10:10:00Z' }),
    ];
    const first = collectDueReminders(tasks, notified, now);
    expect(first).toHaveLength(1);
    expect(first[0].taskIds).toEqual(['a', 'b']);

    const second = collectDueReminders(tasks, notified, now);
    expect(second).toHaveLength(0);
  });
});

describe('Periodic reminders and menu bar title', () => {
  const restRule: PeriodicReminder = {
    id: 'rest',
    title: '久坐休息，起来活动一下',
    intervalMin: 60,
    startTime: '09:00',
    endTime: '18:00',
    weekdaysOnly: true,
    enabled: true,
  };

  it('checks active time window and weekdays_only flag', () => {
    // 2026-12-07 is Monday
    expect(isWithinActiveWindow(restRule, new Date(2026, 11, 7, 10, 30, 0))).toBe(true);
    expect(isWithinActiveWindow(restRule, new Date(2026, 11, 7, 19, 0, 0))).toBe(false);
    // 2026-12-06 is Sunday
    expect(isWithinActiveWindow(restRule, new Date(2026, 11, 6, 10, 30, 0))).toBe(false);

    const overnightRule: PeriodicReminder = {
      ...restRule,
      startTime: '22:00',
      endTime: '02:00',
      weekdaysOnly: false,
    };
    expect(isWithinActiveWindow(overnightRule, new Date(2026, 11, 6, 23, 15, 0))).toBe(true);
    expect(isWithinActiveWindow(overnightRule, new Date(2026, 11, 7, 1, 0, 0))).toBe(true);
    expect(isWithinActiveWindow(overnightRule, new Date(2026, 11, 7, 15, 0, 0))).toBe(false);
  });

  it('evaluates periodic interval and snooze state without triggering on startup', () => {
    const stateMap = new Map<string, PeriodicReminderState>();
    const t0 = new Date(2026, 11, 7, 10, 0, 0);
    expect(evaluatePeriodicReminders([restRule], stateMap, t0)).toBeNull();

    const t30 = new Date(2026, 11, 7, 10, 30, 0);
    expect(evaluatePeriodicReminders([restRule], stateMap, t30)).toBeNull();

    const t60 = new Date(2026, 11, 7, 11, 0, 0);
    expect(evaluatePeriodicReminders([restRule], stateMap, t60)?.id).toBe('rest');

    // Snooze for 10m
    stateMap.set('rest', { lastResetAt: t60.getTime(), snoozedUntil: t60.getTime() + 10 * 60_000 });
    expect(
      evaluatePeriodicReminders([restRule], stateMap, new Date(2026, 11, 7, 11, 5, 0)),
    ).toBeNull();
    expect(
      evaluatePeriodicReminders([restRule], stateMap, new Date(2026, 11, 7, 11, 10, 0))?.id,
    ).toBe('rest');
  });

  it('excludes quiet ranges (e.g. lunch break) and restarts interval timer afterward', () => {
    const ruleWithQuiet: PeriodicReminder = {
      ...restRule,
      intervalMin: 30,
      quietRanges: [
        { startTime: '12:00', endTime: '13:30' },
        { startTime: '15:30', endTime: '15:45' },
      ],
    };

    // Monday 2026-12-07
    expect(isWithinQuietRanges(ruleWithQuiet, new Date(2026, 11, 7, 11, 59, 0))).toBe(false);
    expect(isWithinQuietRanges(ruleWithQuiet, new Date(2026, 11, 7, 12, 0, 0))).toBe(true);
    expect(isWithinQuietRanges(ruleWithQuiet, new Date(2026, 11, 7, 12, 45, 0))).toBe(true);
    // Right at 13:30 end boundary, quiet range ends and reminders resume
    expect(isWithinQuietRanges(ruleWithQuiet, new Date(2026, 11, 7, 13, 30, 0))).toBe(false);
    // Second quiet range
    expect(isWithinQuietRanges(ruleWithQuiet, new Date(2026, 11, 7, 15, 35, 0))).toBe(true);

    expect(isWithinActiveWindow(ruleWithQuiet, new Date(2026, 11, 7, 12, 30, 0))).toBe(false);
    expect(isWithinActiveWindow(ruleWithQuiet, new Date(2026, 11, 7, 13, 30, 0))).toBe(true);

    // Evaluate across lunch break: timer starts at 11:40, would fire at 12:10 normally, but suppressed in 12:00-13:30 and reset
    const stateMap = new Map<string, PeriodicReminderState>();
    expect(evaluatePeriodicReminders([ruleWithQuiet], stateMap, new Date(2026, 11, 7, 11, 40, 0))).toBeNull();
    expect(evaluatePeriodicReminders([ruleWithQuiet], stateMap, new Date(2026, 11, 7, 12, 15, 0))).toBeNull();
    // Exiting lunch break at 13:30 resets interval clock rather than firing immediately
    expect(evaluatePeriodicReminders([ruleWithQuiet], stateMap, new Date(2026, 11, 7, 13, 30, 0))).toBeNull();
    // Fires 30m after resuming at 14:00
    expect(evaluatePeriodicReminders([ruleWithQuiet], stateMap, new Date(2026, 11, 7, 14, 0, 0))?.id).toBe('rest');
  });

  it('computes task progress preferring subtasks over estimated duration', () => {
    const now = new Date('2026-12-07T10:15:00Z');
    const withSubs = makeTask({
      estimatedMin: 60,
      subtasks: [
        { id: 's1', taskId: 't1', title: 'A', completed: true, sortOrder: 0, createdAt: '' },
        { id: 's2', taskId: 't1', title: 'B', completed: false, sortOrder: 1, createdAt: '' },
        { id: 's3', taskId: 't1', title: 'C', completed: true, sortOrder: 2, createdAt: '' },
      ],
    });
    expect(computeTaskProgress(withSubs, now)).toEqual({
      ratio: 2 / 3,
      label: '2/3',
    });

    const withEstimate = makeTask({
      estimatedMin: 30,
      isFocused: true,
      actualSec: 0,
      focusStartedAt: '2026-12-07T10:00:00Z',
    });
    expect(computeTaskProgress(withEstimate, now)).toEqual({
      ratio: 0.5,
      label: '50%',
    });

    const unestimated = makeTask({ estimatedMin: null, subtasks: [] });
    expect(computeTaskProgress(unestimated, now)).toBeNull();
  });

  it('maps keyboard events to Tauri shortcut strings and formats display labels', () => {
    expect(
      eventToShortcutString({
        code: 'KeyL',
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBeNull();

    expect(
      eventToShortcutString({
        code: 'ShiftLeft',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
      }),
    ).toBeNull();

    expect(
      eventToShortcutString({
        code: 'KeyL',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBe('Alt+KeyL');

    expect(
      eventToShortcutString({
        code: 'Space',
        altKey: false,
        ctrlKey: false,
        metaKey: true,
        shiftKey: true,
      }),
    ).toBe('Super+Shift+Space');

    const expectMac = isMacPlatform();
    expect(formatShortcutDisplay('Alt+KeyM')).toBe(expectMac ? '⌥M' : 'Alt + M');
    expect(formatShortcutDisplay('Control+Alt+Digit1')).toBe(
      expectMac ? '⌃⌥1' : 'Ctrl + Alt + 1',
    );
  });

  it('parses and formats decimal hours cleanly', () => {
    expect(parseHoursToMinutes('0.5')).toBe(30);
    expect(parseHoursToMinutes('1.5')).toBe(90);
    expect(parseHoursToMinutes('0.25')).toBe(15);
    expect(parseHoursToMinutes('0')).toBeNull();
    expect(parseHoursToMinutes('')).toBeNull();

    expect(formatMinutesToHoursInput(30)).toBe('0.5');
    expect(formatMinutesToHoursInput(90)).toBe('1.5');
    expect(formatMinutesToHoursInput(60)).toBe('1');
    expect(formatMinutesToHoursInput(null)).toBe('');

    expect(formatMinutesCompact(15)).toBe('0.25h');
    expect(formatMinutesCompact(30)).toBe('0.5h');
    expect(formatMinutesCompact(60)).toBe('1h');
    expect(formatMinutesCompact(90)).toBe('1.5h');
  });

  it('prorates cross-day task capacity across span days', () => {
    const crossTask = makeTask({
      id: 'c1',
      estimatedMin: 720,
      startAt: '2026-12-06T09:00:00+08:00',
      dueAt: '2026-12-08T18:00:00+08:00',
      scheduledDate: '2026-12-06',
    });
    const span = getTaskSpanInfo(crossTask);
    expect(span).toEqual({ isCrossDay: true, spanDays: 3, todayShareMin: 240 });

    const cap = computeCapacity([crossTask], 480);
    expect(cap.totalPlannedMin).toBe(240);
    expect(cap.crossDayCount).toBe(1);
    expect(cap.overloadMin).toBe(0);
  });

  it('checks reminder mute state and collects start-time alerts', () => {
    const baseSettings = {
      remindersMuted: false,
      remindersMutedUntil: null,
    } as Settings;
    const now = new Date('2026-12-07T09:57:00Z');
    expect(isRemindersMuted(baseSettings, now)).toBe(false);

    expect(
      isRemindersMuted({ ...baseSettings, remindersMuted: true }, now),
    ).toBe(true);
    expect(
      isRemindersMuted({ ...baseSettings, remindersMutedUntil: '2026-12-07T10:30:00Z' }, now),
    ).toBe(true);
    expect(
      isRemindersMuted({ ...baseSettings, remindersMutedUntil: '2026-12-07T09:30:00Z' }, now),
    ).toBe(false);

    const startTask = makeTask({
      id: 'st1',
      title: '开始原型评审',
      startAt: '2026-12-07T10:00:00Z',
    });
    const alerts = collectDueReminders([startTask], new Set(), now);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe('微澜待办 开始提醒');
    expect(alerts[0].body).toContain('3 分钟后开始');
  });

  it('steps estimated minutes by 5m increments on wheel scroll', () => {
    expect(stepEstimatedMinutes(null, -12)).toBe(15);
    expect(stepEstimatedMinutes(null, 12)).toBe(15);
    expect(stepEstimatedMinutes(30, -10)).toBe(35);
    expect(stepEstimatedMinutes(30, 10)).toBe(25);
    expect(stepEstimatedMinutes(5, 10)).toBe(5);
    expect(stepEstimatedMinutes(1440, -10)).toBe(1440);
    expect(stepEstimatedMinutes(22, -10)).toBe(25);
  });

  it('computes today focused seconds from daily log + clipped active timer, ignoring prior actualSec', () => {
    const overnightTask = makeTask({
      id: 'overnight',
      status: 'pending',
      actualSec: 7200, // 2h accumulated on previous days — must not leak into today
      isFocused: true,
      focusStartedAt: new Date('2026-12-14T03:30:00').toISOString(),
    });
    const snapshot = {
      logicalToday: '2026-12-14',
      todayTasks: [overnightTask],
      rolloverTasks: [],
      upcomingTasks: [],
      todayFocusedSec: 300, // 5m already settled today
      settings: { rolloverHour: 4 } as Settings,
      backupStatus: { dbOk: true, dbPath: '', lastBackupAt: null, backupCount: 0 },
    } as AppSnapshot;

    // At 04:20 local time, active segment since 04:00 rollover boundary is 20m = 1200s
    const now = new Date('2026-12-14T04:20:00');
    expect(computeTodayFocusedSec(snapshot, now)).toBe(300 + 1200);
  });
});

describe('regression fixes: reminders & NLP edge cases', () => {
  it('does not fire duplicate overdue alerts within 30s before dueAt', () => {
    const due = new Date('2026-12-17T14:00:00.000Z');
    const task: Task = {
      id: 'rem-30s',
      title: '交周报',
      priority: 'P0',
      estimatedMin: 30,
      startAt: null,
      dueAt: due.toISOString(),
      notes: null,
      scheduledDate: '2026-12-17',
      recurrence: null,
      status: 'pending',
      isFocused: false,
      focusStartedAt: null,
      actualSec: 0,
      manualOrder: 0,
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
      completedAt: null,
      deletedAt: null,
      subtasks: [],
    };
    const notified = new Set<string>();
    const t1 = collectDueReminders([task], notified, new Date(due.getTime() - 25_000), 'zh-CN');
    const t2 = collectDueReminders([task], notified, new Date(due.getTime() - 15_000), 'zh-CN');
    const t3 = collectDueReminders([task], notified, new Date(due.getTime() - 5_000), 'zh-CN');
    expect(t1).toHaveLength(1);
    expect(t1[0].body).toContain('将在 1 分钟后到期');
    expect(t2).toHaveLength(0);
    expect(t3).toHaveLength(0);

    // Once actually overdue, overdue alert fires once
    const tOver = collectDueReminders([task], notified, new Date(due.getTime() + 10_000), 'zh-CN');
    expect(tOver).toHaveLength(1);
    expect(tOver[0].body).toContain('已到达或超过截止时间');
  });

  it('parses Chinese meridiem + colon time (下午3:30 / 明天晚上8:30) as PM and strips meridiem', () => {
    const now = new Date('2026-12-17T10:00:00');
    const p1 = parseQuickCaptureInput('下午3:30 需求评审', now, 4, 'zh-CN');
    expect(p1.title).toBe('需求评审');
    expect(p1.timeLabel).toBe('15:30');

    const p2 = parseQuickCaptureInput('明天晚上8:30 上线', now, 4, 'zh-CN');
    expect(p2.title).toBe('上线');
    expect(p2.timeLabel).toBe('明天 20:30');
  });

  it('cleanly replaces or removes weekly-with-weekday recurrence tokens (每周三 / every monday)', () => {
    expect(replaceRecurrenceTokenInInput('每周三 架构评审', 'daily', 'zh-CN')).toEqual({
      text: '每日 架构评审',
      replaced: true,
    });
    expect(replaceRecurrenceTokenInInput('每周三 架构评审', null, 'zh-CN')).toEqual({
      text: '架构评审',
      replaced: true,
    });
    expect(replaceRecurrenceTokenInInput('every monday standup', 'daily', 'en')).toEqual({
      text: 'Daily standup',
      replaced: true,
    });
  });
});
