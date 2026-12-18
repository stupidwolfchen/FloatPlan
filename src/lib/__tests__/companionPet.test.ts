import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE_PREFS,
  getUnlockedPetAccessories,
  PET_ACCESSORIES,
  PET_VARIANTS,
  resolveActivePetVariant,
  resolvePetSizePx,
} from '../appearance';
import {
  getPetDisplayName,
  getPetFarewellLine,
  getPetLine,
  getPetPosterQuote,
  getPetShiftGreeting,
  resolveAutoPetMood,
  resolvePetMilestone,
  resolvePetTimePhase,
} from '../../components/CompanionPet';
import {
  computePatrolStep,
  IDLE_MICRO_ACTIONS,
  pickNextPetAction,
  resolvePauseDurationMs,
} from '../petMotion';

describe('CompanionPet appearance & mood logic', () => {
  it('exposes three distinct character variants and defaults to both surfaces', () => {
    expect(PET_VARIANTS.map((v) => v.id)).toEqual(['dewdrop', 'cat', 'otter']);
    expect(DEFAULT_APPEARANCE_PREFS.petMode).toBe('both');
    expect(DEFAULT_APPEARANCE_PREFS.petVariant).toBe('dewdrop');
    expect(DEFAULT_APPEARANCE_PREFS.petSize).toBe('md');
    expect(DEFAULT_APPEARANCE_PREFS.petAutoRotate).toBe(false);
    expect(DEFAULT_APPEARANCE_PREFS.petRippleEnergy).toBe(0);
  });

  it('supports time-of-day auto-rotation across morning/afternoon/night (#61, #65)', () => {
    expect(
      resolveActivePetVariant({ petVariant: 'dewdrop', petAutoRotate: false }, new Date(2026, 3, 18, 23, 0)),
    ).toBe('dewdrop');
    expect(
      resolveActivePetVariant({ petVariant: 'dewdrop', petAutoRotate: true }, new Date(2026, 3, 18, 9, 0)),
    ).toBe('dewdrop');
    expect(
      resolveActivePetVariant({ petVariant: 'dewdrop', petAutoRotate: true }, new Date(2026, 3, 18, 16, 0)),
    ).toBe('cat');
    expect(
      resolveActivePetVariant({ petVariant: 'dewdrop', petAutoRotate: true }, new Date(2026, 3, 18, 23, 0)),
    ).toBe('otter');
  });

  it('maps 3-tier petSize cleanly for panel and capsule (#61)', () => {
    expect(resolvePetSizePx('sm', 'panel')).toBeLessThan(resolvePetSizePx('md', 'panel'));
    expect(resolvePetSizePx('md', 'panel')).toBeLessThan(resolvePetSizePx('lg', 'panel'));
    expect(resolvePetSizePx('sm', 'capsule')).toBeLessThan(resolvePetSizePx('lg', 'capsule'));
  });

  it('prioritizes celebrating > feeding > reminder > ai_waiting > focusing > paused > overdue > sleepy > idle (#69)', () => {
    const noon = new Date(2026, 3, 18, 13, 0, 0);
    const midnight = new Date(2026, 3, 18, 23, 30, 0);

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        hasReminder: true,
        allDoneToday: true,
        now: midnight,
      }),
    ).toBe('celebrating');

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        isFeeding: true,
        hasReminder: true,
        now: noon,
      }),
    ).toBe('feeding');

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
        hasAiWaiting: true,
        now: noon,
      }),
    ).toBe('ai_waiting');

    // Overdue must NOT override active focusing or paused states (#69)
    expect(
      resolveAutoPetMood({
        isFocusing: true,
        hasOverdue: true,
        now: noon,
      }),
    ).toBe('focusing');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        isPaused: true,
        hasOverdue: true,
        now: noon,
      }),
    ).toBe('paused');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        isPaused: false,
        hasOverdue: true,
        now: noon,
      }),
    ).toBe('overdue');

    expect(
      resolveAutoPetMood({
        isFocusing: true,
        now: midnight,
      }),
    ).toBe('focusing');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        isPaused: true,
        now: noon,
      }),
    ).toBe('paused');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        now: midnight,
      }),
    ).toBe('sleepy');

    expect(
      resolveAutoPetMood({
        isFocusing: false,
        now: noon,
      }),
    ).toBe('idle');
  });

  it('resolves time phases across the full 24h cycle', () => {
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 7, 30))).toBe('morning');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 10, 0))).toBe('day');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 12, 30))).toBe('noon');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 15, 0))).toBe('afternoon');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 19, 30))).toBe('evening');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 23, 0))).toBe('night');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 2, 0))).toBe('night');
  });

  it('triggers focus milestone cheers at 45m and 90m+', () => {
    expect(resolvePetMilestone(1200)).toBe('none');
    expect(resolvePetMilestone(45 * 60)).toBe('flow45');
    expect(resolvePetMilestone(90 * 60)).toBe('deep90');

    const zh45 = getPetLine('dewdrop', 'focusing', 'zh-CN', 0, { focusedSec: 45 * 60 });
    const en90 = getPetLine('cat', 'focusing', 'en', 0, { focusedSec: 95 * 60 });
    expect(zh45).toContain('45');
    expect(en90).toContain('90m+');
  });

  it('provides distinct 8-line persona pools per variant & mood (#62, #65)', () => {
    const moods = ['idle', 'focusing', 'paused', 'overdue', 'ai_waiting', 'celebrating', 'petted', 'feeding'] as const;
    for (const variant of ['dewdrop', 'cat', 'otter'] as const) {
      for (const mood of moods) {
        const uniqueZh = new Set(Array.from({ length: 8 }, (_, i) => getPetLine(variant, mood, 'zh-CN', i)));
        const uniqueEn = new Set(Array.from({ length: 8 }, (_, i) => getPetLine(variant, mood, 'en', i)));
        expect(uniqueZh.size).toBeGreaterThanOrEqual(8);
        expect(uniqueEn.size).toBeGreaterThanOrEqual(8);
      }
    }
    // Distinct voices across the 3 pets
    expect(getPetLine('dewdrop', 'petted', 'zh-CN', 0)).not.toBe(getPetLine('cat', 'petted', 'zh-CN', 0));
    expect(getPetLine('cat', 'petted', 'zh-CN', 0)).not.toBe(getPetLine('otter', 'petted', 'zh-CN', 0));
  });

  it('unlocks accessories monotonically from Ripple Energy with zero decay (#64)', () => {
    expect(PET_ACCESSORIES.length).toBe(4);
    expect(getUnlockedPetAccessories(0)).toEqual(['none']);
    expect(getUnlockedPetAccessories(5)).toEqual(['none', 'leaf_hat']);
    expect(getUnlockedPetAccessories(15)).toEqual(['none', 'leaf_hat', 'scarf']);
    expect(getUnlockedPetAccessories(30)).toEqual(['none', 'leaf_hat', 'scarf', 'night_lamp']);
  });

  it('generates personalized farewell & poster quotes respecting custom nickname (#65)', () => {
    expect(getPetDisplayName('cat', 'zh-CN', '橘子')).toBe('橘子');
    const farewell = getPetFarewellLine(
      'otter',
      { completedCount: 3, pendingCount: 0, todayFocusedSec: 3600, hour: 22, petName: '小獭' },
      'zh-CN',
    );
    expect(farewell).toContain('小獭');
    const poster = getPetPosterQuote(
      'cat',
      { totalCompleted: 7, totalFocusedSec: 7200, streakDays: 4, petName: '毛球' },
      'zh-CN',
    );
    expect(poster.speaker).toBe('毛球');
    expect(poster.quote).toContain('7');
  });

  it('aligns shift/switch greeting strictly to real time of day (#70)', () => {
    const evening9pm = new Date(2026, 3, 18, 21, 0);
    const catEvening = getPetShiftGreeting('cat', 'zh-CN', evening9pm);
    const dewEvening = getPetShiftGreeting('dewdrop', 'zh-CN', evening9pm);
    expect(catEvening).toContain('傍晚');
    expect(catEvening).not.toContain('午后');
    expect(dewEvening).toContain('傍晚');
    expect(dewEvening).not.toContain('清晨');

    const night11pm = new Date(2026, 3, 18, 23, 0);
    expect(getPetShiftGreeting('otter', 'zh-CN', night11pm)).toContain('夜深');
  });

  it('runs non-repeating micro-actions and slows down in deep focus (#72, #73)', () => {
    expect(IDLE_MICRO_ACTIONS.length).toBeGreaterThanOrEqual(8);
    const next = pickNextPetAction({
      prevAction: 'sit',
      mood: 'idle',
      activity: 'lively',
      rand: () => 0,
    });
    expect(next).not.toBe('sit');

    expect(
      pickNextPetAction({
        prevAction: 'walk',
        mood: 'ai_waiting',
        activity: 'lively',
      }),
    ).toBe('ai_flag');

    expect(
      pickNextPetAction({
        prevAction: 'sit',
        mood: 'paused',
        activity: 'lively',
      }),
    ).toBe('nap');

    // AI waiting sprints to right edge (88%)
    const aiStep = computePatrolStep({
      currentPct: 20,
      direction: -1,
      mood: 'ai_waiting',
      activity: 'lively',
    });
    expect(aiStep.targetPct).toBe(88);
    expect(aiStep.nextDirection).toBe(1);

    // Pause duration increases with deep focus (1.3s-3.0s idle vs longer in 45m focus)
    const idlePause = resolvePauseDurationMs({ mood: 'idle', activity: 'lively', rand: () => 0.5 });
    const deepPause = resolvePauseDurationMs({
      mood: 'focusing',
      activity: 'lively',
      focusedSec: 50 * 60,
      rand: () => 0.5,
    });
    expect(idlePause).toBeGreaterThanOrEqual(1300);
    expect(idlePause).toBeLessThanOrEqual(3000);
    expect(deepPause).toBeGreaterThan(idlePause);
  });
});
