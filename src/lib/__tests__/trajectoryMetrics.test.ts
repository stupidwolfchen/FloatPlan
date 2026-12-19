import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import { computeTrajectoryMetrics } from '../../components/panel/TrajectoryView';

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

describe('computeTrajectoryMetrics', () => {
  it('computes P0 completion rate excluding onboarding/deleted/abandoned and counts sprouts accurately', () => {
    const dateSet = new Set(['2026-12-18', '2026-12-19']);
    const tasks: Task[] = [
      makeTask({
        id: 'p0-done',
        title: 'Core release',
        priority: 'P0',
        status: 'completed',
        completedAt: '2026-12-19T10:00:00',
        subtasks: [
          { id: 's1', taskId: 'p0-done', title: 'Step 1', completed: true, sortOrder: 0, createdAt: '2026-12-19T08:00:00Z' },
          { id: 's2', taskId: 'p0-done', title: 'Step 2', completed: true, sortOrder: 1, createdAt: '2026-12-19T08:00:00Z' },
        ],
      }),
      makeTask({
        id: 'p0-pending',
        title: 'Fix bug',
        priority: 'P0',
        status: 'pending',
        scheduledDate: '2026-12-19',
      }),
      makeTask({
        id: 'p0-onboarding',
        title: 'Starter P0',
        priority: 'P0',
        status: 'pending',
        sourceApp: 'onboarding',
      }),
      makeTask({
        id: 'p0-deleted',
        title: 'Deleted P0',
        priority: 'P0',
        status: 'pending',
        deletedAt: '2026-12-19T09:00:00Z',
      }),
      makeTask({
        id: 'p2-done',
        title: 'Read doc',
        priority: 'P2',
        status: 'completed',
        completedAt: '2026-12-18T15:00:00',
        subtasks: [
          { id: 's3', taskId: 'p2-done', title: 'Notes', completed: true, sortOrder: 0, createdAt: '2026-12-18T12:00:00Z' },
          { id: 's4', taskId: 'p2-done', title: 'Pending note', completed: false, sortOrder: 1, createdAt: '2026-12-18T12:00:00Z' },
        ],
      }),
    ];

    const metrics = computeTrajectoryMetrics(tasks, dateSet, 4);
    expect(metrics.p0Total).toBe(2);
    expect(metrics.p0Done).toBe(1);
    expect(metrics.p0CompletionRate).toBe(50);
    // 2 completed tasks + 3 completed subtasks = 5 sprouts
    expect(metrics.sproutCount).toBe(5);
  });

  it('returns null p0CompletionRate when no P0 tasks exist in window', () => {
    const metrics = computeTrajectoryMetrics(
      [makeTask({ id: 't1', title: 'Simple task', priority: 'P2', status: 'completed' })],
      new Set(['2026-12-19']),
      4,
    );
    expect(metrics.p0Total).toBe(0);
    expect(metrics.p0CompletionRate).toBeNull();
    expect(metrics.sproutCount).toBe(1);
  });
});
