import { describe, expect, it } from 'vitest';
import {
  PRIORITY_BADGE_CLASSES,
  PRIORITY_TONE_STYLES,
  shouldRenderPriorityBadge,
} from '../../components/panel/PriorityBadge';

describe('PriorityBadge unified pastel token & visibility helpers', () => {
  it('shows P0/P1/P2 in list surfaces and hides routine P3 unless explicitly opted in', () => {
    expect(shouldRenderPriorityBadge('P0')).toBe(true);
    expect(shouldRenderPriorityBadge('P1')).toBe(true);
    expect(shouldRenderPriorityBadge('P2')).toBe(true);
    expect(shouldRenderPriorityBadge('P3')).toBe(false);
    expect(shouldRenderPriorityBadge('P3', true)).toBe(true);
  });

  it('uses borderless semantic pastel CSS tokens for all four priority levels', () => {
    for (const p of ['P0', 'P1', 'P2', 'P3'] as const) {
      const lower = p.toLowerCase();
      expect(PRIORITY_TONE_STYLES[p].backgroundColor).toBe(`var(--prio-${lower}-bg)`);
      expect(PRIORITY_TONE_STYLES[p].color).toBe(`var(--prio-${lower})`);
      expect(PRIORITY_BADGE_CLASSES[p]).toContain('border-transparent');
      expect(PRIORITY_BADGE_CLASSES[p]).toContain(`bg-[var(--prio-${lower}-bg)]`);
      expect(PRIORITY_BADGE_CLASSES[p]).toContain(`text-[var(--prio-${lower})]`);
    }
  });
});
