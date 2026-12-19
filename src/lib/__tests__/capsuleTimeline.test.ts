import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import {
  DEFAULT_TIMELINE_END_MIN,
  DEFAULT_TIMELINE_START_MIN,
  computeDayTimeline,
  formatDndSummaryText,
} from '../capsuleTimeline';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Sample task',
    priority: overrides.priority ?? 'P2',
    estimatedMin: overrides.estimatedMin ?? 30,
    startAt: overrides.startAt ?? null,
    dueAt: overrides.dueAt ?? null,
    scheduledDate: overrides.scheduledDate ?? '2026-12-19',
    status: overrides.status ?? 'pending',
    isFocused: overrides.isFocused ?? false,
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

describe('computeDayTimeline', () => {
  it('uses default 08:00-22:00 span and maps nowPct & petTimelinePct cleanly', () => {
    const now = new Date(2026, 11, 19, 15, 0, 0); // 15:00 = midpoint of 08:00-22:00
    const model = computeDayTimeline([], now, '2026-12-19');
    expect(model.startMin).toBe(DEFAULT_TIMELINE_START_MIN);
    expect(model.endMin).toBe(DEFAULT_TIMELINE_END_MIN);
    expect(model.nowPct).toBe(50);
    expect(model.petTimelinePct).toBe(50);
    expect(model.ticks).toEqual([]);
    expect(model.miniSchedule).toEqual([]);
  });

  it('auto-expands span for tasks outside 08:00-22:00 and builds ticks/miniSchedule', () => {
    const now = new Date(2026, 11, 19, 12, 0, 0);
    const early = makeTask({
      id: 'early',
      title: 'Morning run',
      status: 'completed',
      startAt: new Date(2026, 11, 19, 6, 30, 0).toISOString(),
    });
    const current = makeTask({
      id: 'cur',
      title: 'Deep work',
      priority: 'P0',
      isFocused: true,
      startAt: new Date(2026, 11, 19, 11, 0, 0).toISOString(),
    });
    const late = makeTask({
      id: 'late',
      title: 'Night sync',
      priority: 'P1',
      dueAt: new Date(2026, 11, 19, 23, 15, 0).toISOString(),
    });
    const deleted = makeTask({
      id: 'del',
      title: 'Ignored',
      deletedAt: '2026-12-19T01:00:00Z',
      startAt: new Date(2026, 11, 19, 5, 0, 0).toISOString(),
    });

    const model = computeDayTimeline([late, deleted, current, early], now, '2026-12-19');
    expect(model.startMin).toBe(6 * 60);
    expect(model.endMin).toBe(24 * 60);
    expect(model.ticks.map((t) => t.taskId)).toEqual(['early', 'cur', 'late']);
    expect(model.ticks[2].isFuture).toBe(true);
    expect(model.ticks[0].isFuture).toBe(false);
    expect(model.miniSchedule.map((i) => i.taskId)).toEqual(['early', 'cur', 'late']);
    expect(model.miniSchedule[0].status).toBe('completed');
    expect(model.miniSchedule[1].isFocused).toBe(true);
    expect(model.miniSchedule[2].priority).toBe('P1');
  });

  it('clamps nowPct and petTimelinePct when current time is before or after span', () => {
    const before = computeDayTimeline([], new Date(2026, 11, 19, 3, 0, 0), '2026-12-19');
    expect(before.nowPct).toBe(0);
    expect(before.petTimelinePct).toBe(14);

    const after = computeDayTimeline([], new Date(2026, 11, 19, 23, 50, 0), '2026-12-19');
    expect(after.nowPct).toBe(100);
    expect(after.petTimelinePct).toBe(86);
  });
});

describe('formatDndSummaryText', () => {
  it('returns null when no events happened during DND', () => {
    expect(
      formatDndSummaryText(
        { aiCompleted: 0, aiNeedsApproval: 0, aiFailed: 0, taskReminders: 0 },
        'zh-CN',
      ),
    ).toBeNull();
  });

  it('formats Chinese and English restrained summaries', () => {
    expect(
      formatDndSummaryText(
        { aiCompleted: 1, aiNeedsApproval: 2, aiFailed: 0, taskReminders: 1 },
        'zh-CN',
      ),
    ).toBe('期间 1 个 AI 完成，2 个等你确认，1 条任务提醒');

    expect(
      formatDndSummaryText(
        { aiCompleted: 1, aiNeedsApproval: 1, aiFailed: 1, taskReminders: 0 },
        'en',
      ),
    ).toBe('During DND: 1 AI done, 1 awaiting approval, 1 AI failed');
  });
});
