import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE_PREFS, PET_VARIANTS } from '../appearance';
import {
  getPetLine,
  resolveAutoPetMood,
  resolvePetMilestone,
  resolvePetTimePhase,
} from '../../components/CompanionPet';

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

  it('resolves time-of-day phases, focus milestones, and contextual lines', () => {
    expect(resolvePetTimePhase(new Date('2026-12-15T07:30:00'))).toBe('morning');
    expect(resolvePetTimePhase(new Date('2026-12-15T10:30:00'))).toBe('day');
    expect(resolvePetTimePhase(new Date('2026-12-15T12:30:00'))).toBe('noon');
    expect(resolvePetTimePhase(new Date('2026-12-15T15:30:00'))).toBe('afternoon');
    expect(resolvePetTimePhase(new Date('2026-12-15T19:30:00'))).toBe('evening');
    expect(resolvePetTimePhase(new Date('2026-12-15T23:30:00'))).toBe('night');
    expect(resolvePetTimePhase(new Date('2026-12-15T03:00:00'))).toBe('night');

    expect(resolvePetMilestone(0)).toBe('none');
    expect(resolvePetMilestone(44 * 60)).toBe('none');
    expect(resolvePetMilestone(45 * 60)).toBe('flow45');
    expect(resolvePetMilestone(90 * 60)).toBe('deep90');

    expect(
      getPetLine('dewdrop', 'focusing', 'zh-CN', 0, {
        timePhase: 'afternoon',
        milestone: 'flow45',
      }),
    ).toContain('45');
    expect(
      getPetLine('cat', 'focusing', 'en', 0, {
        timePhase: 'evening',
        milestone: 'deep90',
      }),
    ).toContain('90m+');
    expect(
      getPetLine('otter', 'idle', 'zh-CN', 0, {
        timePhase: 'noon',
        milestone: 'none',
      }).length,
    ).toBeGreaterThan(0);
  });
});
