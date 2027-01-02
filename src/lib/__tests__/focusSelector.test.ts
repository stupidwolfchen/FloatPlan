import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import {
  resolveActiveFocusedTask,
  resolveCollapseWindowMode,
  resolveEarTopTasks,
} from '../focusSelector';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Sample task',
    priority: 'P2',
    estimatedMin: 30,
    startAt: null,
    dueAt: null,
    scheduledDate: '2027-01-02',
    status: 'pending',
    isFocused: false,
    focusStartedAt: null,
    actualSec: 0,
    manualOrder: 0,
    createdAt: '2027-01-02T00:00:00.000Z',
    updatedAt: '2027-01-02T00:00:00.000Z',
    completedAt: null,
    deletedAt: null,
    subtasks: [],
    ...overrides,
  };
}

describe('focusSelector', () => {
  describe('resolveActiveFocusedTask', () => {
    it('returns null for missing snapshot or when no tasks are focused', () => {
      expect(resolveActiveFocusedTask(null)).toBeNull();
      expect(resolveActiveFocusedTask(undefined)).toBeNull();
      expect(
        resolveActiveFocusedTask({
          todayTasks: [makeTask({ id: 'a' })],
          inboxTasks: [makeTask({ id: 'b', scheduledDate: '' })],
          rolloverTasks: [makeTask({ id: 'c', scheduledDate: '2027-01-01' })],
        }),
      ).toBeNull();
    });

    it('finds focused tasks from Today, Inbox, and Rollover buckets', () => {
      const todayFocus = makeTask({
        id: 'today-f',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:00:00.000Z',
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [todayFocus],
          rolloverTasks: [],
        })?.id,
      ).toBe('today-f');

      const inboxFocus = makeTask({
        id: 'inbox-f',
        scheduledDate: '',
        isFocused: true,
        focusStartedAt: null,
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [makeTask({ id: 't1' })],
          inboxTasks: [inboxFocus],
          rolloverTasks: [],
        })?.id,
      ).toBe('inbox-f');

      const rolloverFocus = makeTask({
        id: 'rollover-f',
        scheduledDate: '2027-01-01',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:10:00.000Z',
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [],
          inboxTasks: undefined,
          rolloverTasks: [rolloverFocus],
        })?.id,
      ).toBe('rollover-f');
    });

    it('deduplicates tasks by id across buckets preserving first occurrence', () => {
      const first = makeTask({
        id: 'dup',
        title: 'Today copy',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:00:00.000Z',
        updatedAt: '2027-01-02T01:00:00.000Z',
      });
      const duplicate = makeTask({
        id: 'dup',
        title: 'Rollover copy',
        isFocused: true,
        focusStartedAt: null,
        updatedAt: '2027-01-02T02:00:00.000Z',
      });
      const result = resolveActiveFocusedTask({
        todayTasks: [first],
        inboxTasks: [duplicate],
        rolloverTasks: [duplicate],
      });
      expect(result?.title).toBe('Today copy');
      expect(result?.focusStartedAt).toBe('2027-01-02T01:00:00.000Z');
    });

    it('filters out deleted, completed, and abandoned focused tasks', () => {
      expect(
        resolveActiveFocusedTask({
          todayTasks: [
            makeTask({ id: 'del', isFocused: true, deletedAt: '2027-01-02T01:00:00.000Z' }),
            makeTask({ id: 'done', isFocused: true, status: 'completed' }),
            makeTask({ id: 'abandoned', isFocused: true, status: 'abandoned' }),
          ],
          inboxTasks: [],
          rolloverTasks: [],
        }),
      ).toBeNull();
    });

    it('prioritizes running focus tasks over paused tasks regardless of updatedAt', () => {
      const pausedNewer = makeTask({
        id: 'paused',
        isFocused: true,
        focusStartedAt: null,
        updatedAt: '2027-01-02T05:00:00.000Z',
      });
      const runningOlder = makeTask({
        id: 'running',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:00:00.000Z',
        updatedAt: '2027-01-02T01:00:00.000Z',
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [pausedNewer],
          inboxTasks: [runningOlder],
          rolloverTasks: [],
        })?.id,
      ).toBe('running');
    });

    it('breaks ties among same-state tasks by updatedAt descending', () => {
      const older = makeTask({
        id: 'older',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:00:00.000Z',
        updatedAt: '2027-01-02T01:00:00.000Z',
      });
      const newerWithOffset = makeTask({
        id: 'newer',
        isFocused: true,
        focusStartedAt: '2027-01-02T01:30:00.000Z',
        updatedAt: '2027-01-02T10:00:00.000+08:00',
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [older],
          inboxTasks: [],
          rolloverTasks: [newerWithOffset],
        })?.id,
      ).toBe('newer');

      const pausedA = makeTask({
        id: 'paused-a',
        isFocused: true,
        focusStartedAt: null,
        updatedAt: '2027-01-02T02:00:00.000Z',
      });
      const pausedB = makeTask({
        id: 'paused-b',
        isFocused: true,
        focusStartedAt: null,
        updatedAt: '2027-01-02T04:00:00.000Z',
      });
      expect(
        resolveActiveFocusedTask({
          todayTasks: [pausedA, pausedB],
          inboxTasks: [],
          rolloverTasks: [],
        })?.id,
      ).toBe('paused-b');
    });
  });

  describe('resolveCollapseWindowMode', () => {
    it('returns capsule when earFocusStripPinned is true and ear otherwise', () => {
      expect(resolveCollapseWindowMode({ earFocusStripPinned: true })).toBe('capsule');
      expect(resolveCollapseWindowMode({ earFocusStripPinned: false })).toBe('ear');
      expect(resolveCollapseWindowMode({})).toBe('ear');
      expect(resolveCollapseWindowMode(null)).toBe('ear');
      expect(resolveCollapseWindowMode(undefined)).toBe('ear');
    });
  });

  describe('resolveEarTopTasks', () => {
    it('excludes active, deleted, completed, and abandoned tasks and respects limit', () => {
      const tasks = [
        makeTask({ id: 'active', priority: 'P0', manualOrder: 0 }),
        makeTask({ id: 'deleted', priority: 'P0', deletedAt: '2027-01-02T01:00:00.000Z', manualOrder: 1 }),
        makeTask({ id: 'done', priority: 'P0', status: 'completed', manualOrder: 2 }),
        makeTask({ id: 'abandoned', priority: 'P0', status: 'abandoned', manualOrder: 3 }),
        makeTask({ id: 't1', priority: 'P3', manualOrder: 4 }),
        makeTask({ id: 't2', priority: 'P1', manualOrder: 5 }),
        makeTask({ id: 't3', priority: 'P0', manualOrder: 6 }),
        makeTask({ id: 't4', priority: 'P2', manualOrder: 7 }),
        makeTask({ id: 't5', priority: 'P2', manualOrder: 8 }),
        makeTask({ id: 't6', priority: 'P1', manualOrder: 9 }),
      ];

      const smartDefault = resolveEarTopTasks({ todayTasks: tasks }, 'active');
      expect(smartDefault).toHaveLength(5);
      expect(smartDefault.map((t) => t.id)).not.toContain('active');
      expect(smartDefault[0]?.id).toBe('t3');
      expect(smartDefault.map((t) => t.id)).not.toContain('t1');

      const manualTop3 = resolveEarTopTasks({ todayTasks: tasks }, 'active', 3, 'manual');
      expect(manualTop3.map((t) => t.id)).toEqual(['t1', 't2', 't3']);

      expect(resolveEarTopTasks({ todayTasks: tasks }, null, 0)).toEqual([]);
    });
  });
});
