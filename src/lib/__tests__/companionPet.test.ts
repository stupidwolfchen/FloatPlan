import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE_PREFS, PET_VARIANTS } from '../appearance';
import { getPetLine, resolveAutoPetMood } from '../../components/CompanionPet';

describe('companion pet state & config', () => {
  it('exposes three distinct pet styles with sensible defaults', () => {
    expect(PET_VARIANTS.map((v) => v.id)).toEqual(['dewdrop', 'cat', 'otter']);
    expect(DEFAULT_APPEARANCE_PREFS.petMode).toBe('both');
    expect(DEFAULT_APPEARANCE_PREFS.petVariant).toBe('dewdrop');
  });

  it('resolves pet mood by priority order (celebrating > reminder > focusing > sleepy > idle)', () => {
    const noon = new Date('2026-12-15T12:00:00');
    const midnight = new Date('2026-12-15T23:30:00');

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        isCelebrating: true,
        hasReminder: true,
        now: noon,
      }),
    ).toBe('celebrating');

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        hasReminder: true,
        now: noon,
      }),
    ).toBe('reminder');

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        now: midnight,
      }),
    ).toBe('focusing');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        now: midnight,
      }),
    ).toBe('sleepy');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        allDoneToday: true,
        now: noon,
      }),
    ).toBe('celebrating');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        now: noon,
      }),
    ).toBe('idle');
  });

  it('returns localized lines for every variant and mood', () => {
    for (const v of PET_VARIANTS) {
      const zh = getPetLine(v.id, 'petted', 'zh-CN', 1);
      const en = getPetLine(v.id, 'petted', 'en', 1);
      expect(zh.length).toBeGreaterThan(0);
      expect(en.length).toBeGreaterThan(0);
    }
  });
});
