import { describe, expect, it } from 'vitest';
import { COMPOSITION_END_GUARD_MS, isImeKeyboardEvent } from '../ime';

describe('isImeKeyboardEvent (#57)', () => {
  it('blocks Enter while composition is active or native isComposing/Process/229 is set', () => {
    expect(isImeKeyboardEvent({ key: 'Enter' }, true, 0, 1000)).toBe(true);
    expect(isImeKeyboardEvent({ key: 'Enter', isComposing: true }, false, 0, 1000)).toBe(true);
    expect(isImeKeyboardEvent({ key: 'Process' }, false, 0, 1000)).toBe(true);
    expect(isImeKeyboardEvent({ key: 'Enter', keyCode: 229 }, false, 0, 1000)).toBe(true);
  });

  it('blocks WKWebView Enter firing immediately after compositionend within guard window', () => {
    expect(isImeKeyboardEvent({ key: 'Enter' }, false, 1000, 1000 + COMPOSITION_END_GUARD_MS - 1)).toBe(true);
    expect(isImeKeyboardEvent({ key: 'Enter' }, false, 1000, 1000 + COMPOSITION_END_GUARD_MS + 5)).toBe(false);
  });
});
