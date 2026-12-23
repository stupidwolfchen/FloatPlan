import type { Task } from '../types';
import type { ResolvedLocale } from './i18n';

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

function formatCompactMinutes(totalMin: number): string {
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
}

/**
 * Computes calm, minute-level right-side duration text for the resting capsule pill (#44).
 * Shows remaining time when an estimate is active and not yet exceeded; otherwise elapsed time.
 */
export function formatCapsuleRightDuration(
  task: Task,
  locale: ResolvedLocale,
  nowMs: number = Date.now(),
): string {
  const isZh = locale === 'zh-CN';
  const startedMs = task.focusStartedAt ? Date.parse(task.focusStartedAt) : NaN;
  const liveDeltaSec = Number.isFinite(startedMs)
    ? Math.max(0, Math.floor((nowMs - startedMs) / 1000))
    : 0;
  const elapsedSec = Math.max(0, (task.actualSec || 0) + liveDeltaSec);

  if (task.estimatedMin && task.estimatedMin > 0) {
    const estSec = task.estimatedMin * 60;
    if (elapsedSec < estSec) {
      const remMin = Math.max(1, Math.ceil((estSec - elapsedSec) / 60));
      return isZh ? `剩${formatCompactMinutes(remMin)}` : `${formatCompactMinutes(remMin)} left`;
    }
  }

  const elapsedMin = Math.floor(elapsedSec / 60);
  if (elapsedMin <= 0) {
    return task.focusStartedAt ? '<1m' : '0m';
  }
  return formatCompactMinutes(elapsedMin);
}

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
