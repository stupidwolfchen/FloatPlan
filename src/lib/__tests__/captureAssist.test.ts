import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import {
  analyzeScheduleConflictAndLoad,
  buildPlacementSummary,
} from '../captureAssist';
import { parseQuickCaptureInput } from '../nlp';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Existing task',
    priority: overrides.priority ?? 'P2',
    estimatedMin: overrides.estimatedMin ?? 60,
    startAt: overrides.startAt ?? null,
    dueAt: overrides.dueAt ?? null,
    scheduledDate: overrides.scheduledDate ?? '2026-12-19',
    status: overrides.status ?? 'pending',
    isFocused: false,
    focusStartedAt: null,
    actualSec: 0,
    manualOrder: 0,
    createdAt: '2026-12-19T00:00:00Z',
    updatedAt: '2026-12-19T00:00:00Z',
    completedAt: null,
    deletedAt: null,
    subtasks: [],
    ...overrides,
  };
}

describe('fuzzy time-of-day disambiguation (#58)', () => {
  const anchor = new Date(2026, 11, 19, 10, 0, 0);

  it('offers 19:00 / 20:00 / 21:00 for standalone "晚上"', () => {
    const parsed = parseQuickCaptureInput('晚上开会', anchor, 4, 'zh-CN');
    expect(parsed.ambiguousTimeRaw).toBe('晚上');
    expect(parsed.ambiguousTimeOptions?.map((o) => o.time)).toEqual(['19:00', '20:00', '21:00']);
  });

  it('does NOT offer fuzzy chips when an explicit time is provided', () => {
    const parsed = parseQuickCaptureInput('晚上8点开会', anchor, 4, 'zh-CN');
    expect(parsed.ambiguousTimeOptions).toBeUndefined();
    expect(parsed.timeLabel).toContain('20:00');
  });

  it('handles English fuzzy time words', () => {
    const parsed = parseQuickCaptureInput('Review PR afternoon', anchor, 4, 'en');
    expect(parsed.ambiguousTimeOptions?.map((o) => o.time)).toEqual(['14:00', '15:00', '16:00']);
  });
});

describe('buildPlacementSummary (#58)', () => {
  it('returns calm fallback for plain title without parsed signals', () => {
    const summary = buildPlacementSummary(
      { tokens: [], estimatedMin: null },
      {
        title: '买牛奶',
        scheduledDate: '2026-12-19',
        priority: 'P2',
        estimatedMin: null,
        recurrence: null,
        timeDisplay: null,
        hasExplicitDate: false,
        hasExplicitTime: false,
        hasExplicitPriority: false,
      },
      '2026-12-19',
      'zh-CN',
    );
    expect(summary).toBe('将记到今天 · 做「买牛奶」');
  });

  it('formats full one-sentence summary with date, time, title, duration, and priority', () => {
    const summary = buildPlacementSummary(
      {
        tokens: [{ id: 'priority:P0', kind: 'priority', raw: 'P0', label: 'P0' }],
        estimatedMin: 45,
      },
      {
        title: '准备评审材料',
        scheduledDate: '2026-12-20',
        priority: 'P0',
        estimatedMin: 45,
        recurrence: null,
        timeDisplay: '15:00',
        hasExplicitDate: true,
        hasExplicitTime: true,
        hasExplicitPriority: true,
      },
      '2026-12-19',
      'zh-CN',
    );
    expect(summary).toBe('明天周日 · 15:00 · 做「准备评审材料」 · 约 45 分钟 · P0');
  });
});

describe('analyzeScheduleConflictAndLoad (#58)', () => {
  const targetDate = '2026-12-19';
  const now = new Date(2026, 11, 19, 10, 0, 0);

  it('detects overlap and proposes the next free slot', () => {
    const existing = [
      makeTask({
        id: 'meet',
        title: '评审会',
        estimatedMin: 60,
        startAt: new Date(2026, 11, 19, 16, 30, 0).toISOString(),
        dueAt: new Date(2026, 11, 19, 17, 30, 0).toISOString(),
      }),
      makeTask({
        id: 'work',
        title: '方案整理',
        estimatedMin: 270,
        startAt: new Date(2026, 11, 19, 11, 0, 0).toISOString(),
        dueAt: new Date(2026, 11, 19, 15, 30, 0).toISOString(),
      }),
    ];

    const res = analyzeScheduleConflictAndLoad({
      targetDate,
      startTime: '16:30',
      estimatedMin: 45,
      existingTasks: existing,
      dailyCapacityMin: 480,
      logicalToday: targetDate,
      now,
      locale: 'zh-CN',
    });

    expect(res.conflict).not.toBeNull();
    expect(res.conflict?.taskTitle).toBe('评审会');
    expect(res.conflict?.suggestedSlotStart).toBe('17:30');
    expect(res.conflict?.message).toContain('5.5 小时');
    expect(res.conflict?.buttonLabel).toBe('挪到 17:30 空档');
  });

  it('suppresses free-slot suggestion on an empty day without explicit time', () => {
    const res = analyzeScheduleConflictAndLoad({
      targetDate,
      existingTasks: [],
      dailyCapacityMin: 480,
      logicalToday: targetDate,
      now,
      locale: 'zh-CN',
    });
    expect(res.conflict).toBeNull();
    expect(res.freeSlotSuggestion).toBeNull();
  });

  it('offers a gentle free-slot suggestion when the day already has scheduled tasks', () => {
    const existing = [
      makeTask({
        id: 'morning',
        title: '站会',
        estimatedMin: 60,
        startAt: new Date(2026, 11, 19, 10, 0, 0).toISOString(),
        dueAt: new Date(2026, 11, 19, 11, 0, 0).toISOString(),
      }),
    ];
    const res = analyzeScheduleConflictAndLoad({
      targetDate,
      estimatedMin: 30,
      existingTasks: existing,
      dailyCapacityMin: 480,
      logicalToday: targetDate,
      now,
      locale: 'zh-CN',
    });
    expect(res.conflict).toBeNull();
    expect(res.freeSlotSuggestion).not.toBeNull();
    expect(res.freeSlotSuggestion?.startTime).toBe('11:00');
  });
});
