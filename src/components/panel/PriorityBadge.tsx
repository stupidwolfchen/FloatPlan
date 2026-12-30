import React from 'react';
import type { Priority } from '../../types';
import { formatPriorityBadge } from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';

/**
 * Borderless equal-weight pastel styles for P0-P3 priority indicators across all views.
 * Backed by WCAG-AA token pairs in src/styles/tokens.css across all 6 theme presets.
 */
export const PRIORITY_TONE_STYLES: Record<
  Priority,
  { backgroundColor: string; color: string }
> = {
  P0: { backgroundColor: 'var(--prio-p0-bg)', color: 'var(--prio-p0)' },
  P1: { backgroundColor: 'var(--prio-p1-bg)', color: 'var(--prio-p1)' },
  P2: { backgroundColor: 'var(--prio-p2-bg)', color: 'var(--prio-p2)' },
  P3: { backgroundColor: 'var(--prio-p3-bg)', color: 'var(--prio-p3)' },
};

/**
 * Backwards-compatible Tailwind class tokens for borderless pastel priority badges/pickers.
 */
export const PRIORITY_BADGE_CLASSES: Record<Priority, string> = {
  P0: 'bg-[var(--prio-p0-bg)] text-[var(--prio-p0)] border-transparent',
  P1: 'bg-[var(--prio-p1-bg)] text-[var(--prio-p1)] border-transparent',
  P2: 'bg-[var(--prio-p2-bg)] text-[var(--prio-p2)] border-transparent',
  P3: 'bg-[var(--prio-p3-bg)] text-[var(--prio-p3)] border-transparent',
};

/**
 * List surfaces render P0/P1/P2 only (hiding routine P3 for visual calm).
 * Pickers and editors can opt in with showP3=true.
 */
export function shouldRenderPriorityBadge(priority: Priority, showP3 = false): boolean {
  return showP3 || priority !== 'P3';
}

export interface PriorityBadgeProps {
  priority: Priority;
  locale?: ResolvedLocale;
  showP3?: boolean;
  className?: string;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({
  priority,
  locale = 'zh-CN',
  showP3 = false,
  className = '',
}) => {
  if (!shouldRenderPriorityBadge(priority, showP3)) {
    return null;
  }

  return (
    <span
      className={`fp-priority-badge shrink-0 px-1.5 py-[2px] text-[9.5px] font-medium tracking-[0.01em] ${className}`}
      style={PRIORITY_TONE_STYLES[priority]}
      title={formatPriorityBadge(priority, 'code', locale)}
      data-priority-badge={priority}
    >
      {priority}
    </span>
  );
};
