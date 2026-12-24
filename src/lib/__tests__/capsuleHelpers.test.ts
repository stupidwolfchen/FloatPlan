import { describe, expect, it } from 'vitest';
import { resolveEdgeHandleColor } from '../capsuleHelpers';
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

describe('capsuleHelpers', () => {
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
