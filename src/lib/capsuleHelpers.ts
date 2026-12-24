import type { Task } from '../types';

/**
 * Dual-hotspot gesture debounce thresholds for the floating capsule.
 * Pet hotspot events must stopPropagation so clicking the pet never triggers capsule/panel actions.
 */
export const CAPSULE_GESTURE = {
  PET_HOVER_DELAY_MS: 150,
  PET_LONG_PRESS_MS: 500,
  CAPSULE_HOVER_DELAY_MS: 250,
  DOUBLE_CLICK_MAX_MS: 280,
} as const;

/**
 * Resolves the edge-docked breathing light bar color strictly by task state (#44):
 * - Red (--fp-rose): needs_attention or overdue
 * - Amber (--fp-amber): waiting or paused
 * - Green (--fp-emerald): active focusing
 * - Muted (--fp-text-3): idle / no task
 */
export function resolveEdgeHandleColor(
  task: Task | null,
  isOverdue: boolean = false,
): string {
  if (!task) return 'var(--fp-text-3)';
  if (task.focusState === 'needs_attention' || isOverdue) return 'var(--fp-rose)';
  if (task.focusState === 'waiting' || task.focusStartedAt === null) return 'var(--fp-amber)';
  return 'var(--fp-emerald)';
}
