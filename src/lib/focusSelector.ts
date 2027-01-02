import type { AppSnapshot, Settings, SortMode, Task } from '../types';
import { sortTasks } from './sorting';

/**
 * Resolves the single active focused task across Today, Inbox, and Rollover buckets.
 * Running tasks (`focusStartedAt !== null`) always win over paused tasks, breaking ties
 * by most recent `updatedAt`.
 */
export function resolveActiveFocusedTask(
  snapshot: Pick<AppSnapshot, 'todayTasks' | 'inboxTasks' | 'rolloverTasks'> | null | undefined,
): Task | null {
  if (!snapshot) return null;

  const deduped = new Map<string, Task>();
  const combined = [
    ...snapshot.todayTasks,
    ...(snapshot.inboxTasks ?? []),
    ...snapshot.rolloverTasks,
  ];
  for (const task of combined) {
    if (!deduped.has(task.id)) {
      deduped.set(task.id, task);
    }
  }

  const focused = Array.from(deduped.values()).filter(
    (t) => !t.deletedAt && t.status === 'pending' && t.isFocused,
  );
  if (focused.length === 0) return null;

  focused.sort((a, b) => {
    const aRunning = a.focusStartedAt !== null && a.focusStartedAt !== undefined;
    const bRunning = b.focusStartedAt !== null && b.focusStartedAt !== undefined;
    if (aRunning !== bRunning) return aRunning ? -1 : 1;

    const aUpdated = a.updatedAt ?? '';
    const bUpdated = b.updatedAt ?? '';
    const aMs = Date.parse(aUpdated);
    const bMs = Date.parse(bUpdated);
    if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && aMs !== bMs) {
      return bMs - aMs;
    }
    return bUpdated.localeCompare(aUpdated);
  });

  return focused[0] ?? null;
}

/**
 * Determines which collapsed companion surface the drawer collapses into:
 * the pinned edge focus strip (`'capsule'`) or the compact edge ear tab (`'ear'`).
 */
export function resolveCollapseWindowMode(
  settings: Pick<Settings, 'earFocusStripPinned'> | null | undefined,
): 'ear' | 'capsule' {
  return settings?.earFocusStripPinned ? 'capsule' : 'ear';
}

/**
 * Returns the top pending Today tasks excluding the active task, ordered by `sortTasks`.
 */
export function resolveEarTopTasks(
  snapshot: Pick<AppSnapshot, 'todayTasks'>,
  activeTaskId: string | null | undefined,
  limit = 5,
  sortMode: SortMode = 'smart',
): Task[] {
  const maxItems = Math.max(0, limit);
  if (maxItems === 0) return [];
  const eligible = snapshot.todayTasks.filter(
    (t) => !t.deletedAt && t.status === 'pending' && t.id !== activeTaskId,
  );
  return sortTasks(eligible, sortMode).slice(0, maxItems);
}
