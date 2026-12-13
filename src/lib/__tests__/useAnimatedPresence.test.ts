import { describe, expect, it } from 'vitest';
import { prefersReducedMotion } from '../useAnimatedPresence';

describe('useAnimatedPresence helpers', () => {
  it('returns false safely in non-browser test environment', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});
