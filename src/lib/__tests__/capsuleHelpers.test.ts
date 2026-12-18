import { describe, expect, it } from 'vitest';
import { formatCapsuleRightDuration, resolveEdgeHandleColor } from '../capsuleHelpers';
import type { Task } from '../../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Sample task',
    priority: 'P2',
    estimatedMin: null,
    startAt: null,
    dueAt: null,
    scheduledDate: '2026-12-18',
    status: 'pending',
    isFocused: true,
    focusStartedAt: null,
    actualSec: 0,
    manualOrder: 0,
    createdAt: '2026-12-18T00:00:00Z',
    updatedAt: '2026-12-18T00:00:00Z',
    completedAt: null,
    deletedAt: null,
    subtasks: [],
    ...overrides,
  };
}

describe('capsuleHelpers (#44)', () => {
  it('shows remaining time when estimatedMin is set and not exceeded', () => {
    const now = Date.parse('2026-12-18T01:10:00Z');
    const task = makeTask({
      estimatedMin: 30,
      actualSec: 600,
      focusStartedAt: '2026-12-18T01:05:00Z', // +5m => 15m elapsed => 15m remaining
    });
    expect(formatCapsuleRightDuration(task, 'zh-CN', now)).toBe('剩15m');
    expect(formatCapsuleRightDuration(task, 'en', now)).toBe('15m left');
  });

  it('falls back to elapsed time once estimate is exceeded or absent', () => {
    const now = Date.parse('2026-12-18T02:00:00Z');
    const task = makeTask({
      estimatedMin: 25,
      actualSec: 3900, // 65m
      focusStartedAt: null,
    });
    expect(formatCapsuleRightDuration(task, 'zh-CN', now)).toBe('1h5m');

    const freshRunning = makeTask({
      actualSec: 12,
      focusStartedAt: '2026-12-18T01:59:50Z',
    });
    expect(formatCapsuleRightDuration(freshRunning, 'zh-CN', now)).toBe('<1m');

    const freshPaused = makeTask({ actualSec: 0, focusStartedAt: null });
    expect(formatCapsuleRightDuration(freshPaused, 'en', now)).toBe('0m');
  });

  it('maps edge handle light bar color strictly by task state', () => {
    expect(resolveEdgeHandleColor(null)).toBe('var(--fp-text-3)');
    expect(
      resolveEdgeHandleColor(makeTask({ focusStartedAt: '2026-12-18T01:00:00Z' })),
    ).toBe('var(--fp-emerald)');
    expect(
      resolveEdgeHandleColor(makeTask({ focusStartedAt: null })),
    ).toBe('var(--fp-amber)');
    expect(
      resolveEdgeHandleColor(
        makeTask({ focusStartedAt: '2026-12-18T01:00:00Z', focusState: 'waiting' }),
      ),
    ).toBe('var(--fp-amber)');
    expect(
      resolveEdgeHandleColor(
        makeTask({ focusStartedAt: '2026-12-18T01:00:00Z', focusState: 'needs_attention' }),
      ),
    ).toBe('var(--fp-rose)');
    expect(
      resolveEdgeHandleColor(makeTask({ focusStartedAt: '2026-12-18T01:00:00Z' }), true),
    ).toBe('var(--fp-rose)');
  });
});
