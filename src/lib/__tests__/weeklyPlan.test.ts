import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import {
  buildWeeklyPlanDays,
  formatHoursCompact,
  getMondayOfWeek,
} from '../weeklyPlan';

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'title'>): Task {
  return {
    notes: null,
    priority: 'P2',
    status: 'pending',
    estimatedMin: null,
    actualSec: 0,
    startAt: null,
    dueAt: null,
    scheduledDate: '2026-12-19',
    recurrence: null,
    isFocused: false,
    focusState: 'focusing',
    focusStartedAt: null,
    attentionMessage: null,
    manualOrder: 0,
    sourceApp: null,
    sourceBundleId: null,
    sourceWindowTitle: null,
    sourcePid: null,
    sourceCwd: null,
    subtasks: [],
    createdAt: '2026-12-19T08:00:00Z',
    updatedAt: '2026-12-19T08:00:00Z',
    completedAt: null,
    deletedAt: null,
    ...partial,
  };
}

describe('weeklyPlan helpers', () => {
  it('computes Monday anchor across week offsets (-1, 0, +1)', () => {
    // 2026-12-19 is Saturday -> Monday is 2026-12-14
    expect(getMondayOfWeek('2026-12-19', 0)).toBe('2026-12-14');
    expect(getMondayOfWeek('2026-12-19', -1)).toBe('2026-12-07');
    expect(getMondayOfWeek('2026-12-19', 1)).toBe('2026-12-21');
    // Sunday maps back to same week's Monday
    expect(getMondayOfWeek('2026-12-20', 0)).toBe('2026-12-14');
  });

  it('calculates daily load using pending tasks only and separates completed tasks', () => {
    const tasks: Task[] = [
      makeTask({
        id: 't-done-1',
        title: 'Finished task',
        scheduledDate: '2026-12-15',
        status: 'completed',
        estimatedMin: 120,
      }),
      makeTask({
        id: 't-pending-1',
        title: 'Write spec',
        scheduledDate: '2026-12-19',
        status: 'pending',
        estimatedMin: 90,
        priority: 'P0',
        startAt: '2026-12-19T10:00:00.000Z',
      }),
      makeTask({
        id: 't-pending-2',
        title: 'Quick review',
        scheduledDate: '2026-12-19',
        status: 'pending',
        estimatedMin: null, // defaults to 30m
        startAt: '2026-12-19T14:00:00.000Z',
      }),
    ];

    const model = buildWeeklyPlanDays({
      logicalToday: '2026-12-19',
      weekOffset: 0,
      tasks,
      sortMode: 'smart',
      dailyCapacityMin: 240,
      locale: 'zh-CN',
    });

    expect(model.rangeLabel).toBe('12/14 – 12/20');
    expect(model.nextMondayDateStr).toBe('2026-12-21');

    const mon = model.days[0];
    expect(mon.isEmptyDay).toBe(true);
    expect(mon.pendingMin).toBe(0);

    const tue = model.days[1];
    expect(tue.isEmptyDay).toBe(false);
    expect(tue.pendingTasks).toHaveLength(0);
    expect(tue.completedTasks).toHaveLength(1);
    expect(tue.pendingMin).toBe(0);
    expect(tue.loadRatio).toBe(0);

    const sat = model.days[5];
    expect(sat.isToday).toBe(true);
    expect(sat.pendingTasks).toHaveLength(2);
    expect(sat.pendingMin).toBe(120);
    expect(sat.loadRatio).toBeCloseTo(0.5);

    expect(model.totalPendingCount).toBe(2);
    expect(model.totalPendingMin).toBe(120);
    expect(formatHoursCompact(0)).toBe('0h');
    expect(formatHoursCompact(45)).toBe('45m');
    expect(formatHoursCompact(120)).toBe('2h');
    expect(formatHoursCompact(90)).toBe('1.5h');
  });

  it('collects untimed pending tasks into flexibleTasks and deduplicates completed onboarding seeds (#105)', () => {
    const model = buildWeeklyPlanDays({
      logicalToday: '2026-12-20',
      weekOffset: 0,
      tasks: [
        makeTask({
          id: 't-flex',
          title: 'Flexible untimed task',
          scheduledDate: '2026-12-20',
          startAt: null,
          dueAt: null,
        }),
        makeTask({
          id: 't-timed',
          title: 'Timed task',
          scheduledDate: '2026-12-20',
          startAt: '2026-12-20T10:00:00.000Z',
        }),
        makeTask({
          id: 'seed-active',
          title: 'Starter seed',
          scheduledDate: '2026-12-20',
          status: 'pending',
          sourceApp: 'onboarding',
        }),
        makeTask({
          id: 'seed-old-done',
          title: 'Starter seed',
          scheduledDate: '2026-12-18',
          status: 'completed',
          sourceApp: 'onboarding',
        }),
      ],
      sortMode: 'manual',
      dailyCapacityMin: 360,
      locale: 'zh-CN',
    });

    expect(model.dailyCapacityMin).toBe(360);
    expect(model.flexibleTasks.map((t) => t.id)).toContain('t-flex');
    expect(model.flexibleTasks.map((t) => t.id)).not.toContain('t-timed');
    const sun = model.days.find((d) => d.dateStr === '2026-12-20');
    expect(sun?.pendingTasks.map((t) => t.id)).toContain('t-timed');
    expect(sun?.pendingTasks.map((t) => t.id)).not.toContain('t-flex');
    expect(model.totalPendingCount).toBe(3);
    const fri = model.days.find((d) => d.dateStr === '2026-12-18');
    expect(fri?.completedTasks.map((t) => t.id)).not.toContain('seed-old-done');
  });
});
