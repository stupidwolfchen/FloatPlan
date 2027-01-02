import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE_PREFS,
  getUnlockedPetAccessories,
  PET_ACCESSORIES,
  PET_VARIANTS,
  resolveActivePetVariant,
  resolvePetCustomName,
  resolvePetSizePx,
  saveAppearancePrefs,
  savePetCustomName,
} from '../appearance';
import {
  DewdropSvg,
  getPetDisplayName,
  getPetFarewellLine,
  getPetLine,
  getPetPosterQuote,
  getPetShiftGreeting,
  MochiCatSvg,
  PipOtterSvg,
  resolveAutoPetMood,
  resolvePetMilestone,
  resolvePetTimePhase,
  resolveStaticExpression,
} from '../../components/CompanionPet';
import {
  clampPetBubbleCoords,
  computePatrolStep,
  formatEdgeCapsuleStatusLabel,
  IDLE_MICRO_ACTIONS,
  isInsideAvoidZone,
  PANEL_HEADER_AVOID_ZONES,
  PET_LONG_PRESS_MOVE_TOLERANCE_PX,
  PET_LONG_PRESS_MS,
  pickNextPetAction,
  resolvePauseDurationMs,
  resolvePetBubblePlacement,
  resolveSafePatrolTarget,
  shouldCancelLongPressOnMove,
} from '../petMotion';

describe('CompanionPet appearance & mood logic', () => {
  it('exposes three distinct character variants and defaults to minimal static mode', () => {
    expect(PET_VARIANTS.map((v) => v.id)).toEqual(['dewdrop', 'cat', 'otter']);
    expect(DEFAULT_APPEARANCE_PREFS.petMode).toBe('off');
    expect(DEFAULT_APPEARANCE_PREFS.petVariant).toBe('dewdrop');
    expect(DEFAULT_APPEARANCE_PREFS.petSize).toBe('md');
    expect(DEFAULT_APPEARANCE_PREFS.petActivity).toBe('quiet');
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

  it('maps 3-tier petSize to balanced full-body desktop sizes with 40px capsule / 44px panel defaults', () => {
    const pSm = resolvePetSizePx('sm', 'panel');
    const pMd = resolvePetSizePx('md', 'panel');
    const pLg = resolvePetSizePx('lg', 'panel');
    expect([pSm, pMd, pLg]).toEqual([36, 44, 54]);
    expect(pMd - pSm).toBeGreaterThanOrEqual(8);
    expect(pLg - pMd).toBeGreaterThanOrEqual(8);

    const cSm = resolvePetSizePx('sm', 'capsule');
    const cMd = resolvePetSizePx('md', 'capsule');
    const cLg = resolvePetSizePx('lg', 'capsule');
    expect([cSm, cMd, cLg]).toEqual([32, 40, 48]);
    expect(cMd - cSm).toBeGreaterThanOrEqual(8);
    expect(cLg - cMd).toBeGreaterThanOrEqual(8);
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
    const dusk630pm = new Date(2026, 3, 18, 18, 30, 0);
    const catEvening = getPetShiftGreeting('cat', 'zh-CN', evening9pm);
    const dewEvening = getPetShiftGreeting('dewdrop', 'zh-CN', evening9pm);
    const dewDusk = getPetShiftGreeting('dewdrop', 'zh-CN', dusk630pm);
    expect(catEvening).toContain('晚间');
    expect(catEvening).not.toContain('傍晚');
    expect(catEvening).not.toContain('午后');
    expect(dewEvening).toContain('晚间');
    expect(dewDusk).toContain('傍晚');
    expect(dewEvening).not.toContain('清晨');

    const night11pm = new Date(2026, 3, 18, 23, 0);
    const otterNight = getPetShiftGreeting('otter', 'zh-CN', night11pm);
    expect(otterNight).toContain('夜深');

    // Unify Chinese shift greeting to natural first person ("我") without awkward "我（名字）" (#89)
    for (const line of [catEvening, dewEvening, otterNight]) {
      expect(line).toContain('我');
      expect(line).not.toMatch(/我（[^）]+）/);
    }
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
    expect(idlePause).toBeGreaterThanOrEqual(2000);
    expect(idlePause).toBeLessThanOrEqual(3800);
    expect(deepPause).toBeGreaterThan(idlePause);

    // Paused state cycles gently (3.6s..5.2s) instead of freezing for 20s (#81)
    const pausedMs = resolvePauseDurationMs({ mood: 'paused', activity: 'lively', rand: () => 0.5 });
    expect(pausedMs).toBeGreaterThanOrEqual(3600);
    expect(pausedMs).toBeLessThanOrEqual(5200);
    expect(['yawn', 'stretch']).toContain(
      pickNextPetAction({ prevAction: 'nap', mood: 'paused', activity: 'lively', rand: () => 0.2 }),
    );
  });

  it('keeps patrol targets outside header button avoid zones (#77)', () => {
    expect(isInsideAvoidZone(10, PANEL_HEADER_AVOID_ZONES)).toBe(true);
    expect(isInsideAvoidZone(75, PANEL_HEADER_AVOID_ZONES)).toBe(true);
    expect(isInsideAvoidZone(42, PANEL_HEADER_AVOID_ZONES)).toBe(false);

    // Clamping raw targets from either side lands inside the safe middle corridor
    const clampedLeft = resolveSafePatrolTarget(8, 25, 58, PANEL_HEADER_AVOID_ZONES);
    const clampedRight = resolveSafePatrolTarget(88, 25, 58, PANEL_HEADER_AVOID_ZONES);
    expect(isInsideAvoidZone(clampedLeft, PANEL_HEADER_AVOID_ZONES)).toBe(false);
    expect(isInsideAvoidZone(clampedRight, PANEL_HEADER_AVOID_ZONES)).toBe(false);

    // Repeated patrol steps (including ai_waiting) never land inside PANEL_HEADER_AVOID_ZONES
    let cur = 42;
    let dir: 1 | -1 = 1;
    for (let i = 0; i < 20; i += 1) {
      const step = computePatrolStep({
        currentPct: cur,
        direction: dir,
        mood: i === 10 ? 'ai_waiting' : 'idle',
        activity: 'lively',
        minPct: 12,
        maxPct: 88,
        avoidZones: PANEL_HEADER_AVOID_ZONES,
        rand: () => (i % 5) / 5,
      });
      expect(isInsideAvoidZone(step.targetPct, PANEL_HEADER_AVOID_ZONES)).toBe(false);
      cur = step.targetPct;
      dir = step.nextDirection;
    }
  });

  it('formats edge capsule status copy consistently for focusing, paused, ai_waiting, and idle (#77)', () => {
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'paused', petName: '小水滴', showPetName: true, focusedMin: 18, locale: 'zh-CN' }),
    ).toBe('小水滴 · 已暂停');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'paused', showPetName: false, focusedMin: 18, locale: 'zh-CN' }),
    ).toBe('已暂停');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'focusing', petName: '小水滴', showPetName: true, focusedMin: 18, locale: 'zh-CN' }),
    ).toBe('小水滴 · 专注中 18m');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'ai_waiting', petName: '小水滴', showPetName: true, locale: 'zh-CN' }),
    ).toBe('小水滴 · AI 待确认');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'idle', petName: '小水滴', showPetName: true, locale: 'zh-CN' }),
    ).toBe('小水滴 · 待开始');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'paused', petName: 'Dewdrop', showPetName: true, locale: 'en-US' }),
    ).toBe('Dewdrop · Paused');
  });

  it('uses ~680ms hold threshold, clamps pet bubble within viewport edges & isolates per-pet nicknames (#78, #82, #84, #86)', () => {
    expect(PET_LONG_PRESS_MS).toBeGreaterThanOrEqual(600);
    expect(PET_LONG_PRESS_MS).toBeLessThanOrEqual(800);
    expect(PET_LONG_PRESS_MOVE_TOLERANCE_PX).toBeGreaterThanOrEqual(20);

    // Small breathing/walk jitter does not cancel long press
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 112, y: 110 })).toBe(false);
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 124, y: 100 })).toBe(false);

    // Real pointer drag beyond tolerance cancels long press
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 132, y: 100 })).toBe(true);
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 120, y: 120 })).toBe(true);

    // Pet-following bubble flips horizontally near right edge and opens above on viewport
    expect(resolvePetBubblePlacement({ petPct: 36, surface: 'panel' })).toEqual({ side: 'right', tail: 'left' });
    expect(resolvePetBubblePlacement({ petPct: 68, surface: 'panel' })).toEqual({ side: 'left', tail: 'right' });
    expect(resolvePetBubblePlacement({ petPct: 45, surface: 'viewport' })).toEqual({ side: 'above', tail: 'bottom' });

    // Viewport-clamped bubble never clips on left or right edges even when pet is near left/center (#84)
    const leftEdgeBubble = clampPetBubbleCoords({
      petLeft: 42,
      petRight: 94,
      petTop: 10,
      petBottom: 62,
      bubbleWidth: 200,
      bubbleHeight: 40,
      viewportWidth: 392,
      viewportHeight: 600,
      preferredSide: 'left',
    });
    expect(leftEdgeBubble.side).toBe('right');
    expect(leftEdgeBubble.left).toBeGreaterThanOrEqual(8);
    expect(leftEdgeBubble.left + Math.min(200, leftEdgeBubble.maxWidth)).toBeLessThanOrEqual(384);

    const centerBubble = clampPetBubbleCoords({
      petLeft: 170,
      petRight: 222,
      petTop: 10,
      petBottom: 62,
      bubbleWidth: 210,
      bubbleHeight: 40,
      viewportWidth: 392,
      viewportHeight: 600,
      preferredSide: 'left',
    });
    expect(centerBubble.left).toBeGreaterThanOrEqual(8);
    expect(centerBubble.left + Math.min(210, centerBubble.maxWidth)).toBeLessThanOrEqual(384);

    // Per-pet independent nicknames never leak across variants (#86)
    const store = new Map<string, string>();
    const origLocalStorage = globalThis.localStorage;
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
      configurable: true,
    });
    if (typeof globalThis.window === 'undefined') {
      Object.defineProperty(globalThis, 'window', {
        value: { dispatchEvent: () => true },
        configurable: true,
      });
    }
    try {
      saveAppearancePrefs({ petVariant: 'cat', petAutoRotate: false });
      const afterCat = savePetCustomName('cat', '小团团');
      expect(resolvePetCustomName(afterCat, 'cat')).toBe('小团团');
      expect(resolvePetCustomName(afterCat, 'otter')).toBe('');

      const afterSwitchOtter = saveAppearancePrefs({ petVariant: 'otter', petAutoRotate: false });
      expect(resolvePetCustomName(afterSwitchOtter, 'otter')).toBe('');
      expect(afterSwitchOtter.petName).toBe('');
      expect(getPetDisplayName('otter', 'zh-CN', resolvePetCustomName(afterSwitchOtter, 'otter'))).toBe('阿獭');

      const afterSwitchBackCat = saveAppearancePrefs({ petVariant: 'cat', petAutoRotate: false });
      expect(resolvePetCustomName(afterSwitchBackCat, 'cat')).toBe('小团团');
      expect(afterSwitchBackCat.petName).toBe('小团团');

      const capsuleOnly = saveAppearancePrefs({ petMode: 'capsule' });
      expect(capsuleOnly.petMode).toBe('capsule');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: origLocalStorage, configurable: true });
      if (origWindow === undefined) {
        Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true });
      }
    }
  });

  it('formats long durations >= 60m as Xh Ym instead of raw minutes (#97)', () => {
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'focusing', petName: '澜仔', showPetName: true, focusedMin: 1128, locale: 'zh-CN' }),
    ).toBe('澜仔 · 专注中 18h 48m');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'focusing', showPetName: false, focusedMin: 120, locale: 'en-US' }),
    ).toBe('Focusing · 2h');
  });

  it('maps moods to 5 distinct static kawaii expressions with token-only SVG markup', () => {
    expect(resolveStaticExpression('idle')).toBe('calm');
    expect(resolveStaticExpression('focusing')).toBe('focused');
    expect(resolveStaticExpression('celebrating')).toBe('happy');
    expect(resolveStaticExpression('petted')).toBe('happy');
    expect(resolveStaticExpression('feeding')).toBe('happy');
    expect(resolveStaticExpression('sleepy')).toBe('sleepy');
    expect(resolveStaticExpression('paused')).toBe('sleepy');
    expect(resolveStaticExpression('overdue')).toBe('gentle');
    expect(resolveStaticExpression('reminder')).toBe('gentle');
    expect(resolveStaticExpression('ai_waiting')).toBe('gentle');

    const expressionMoods = ['idle', 'focusing', 'petted', 'sleepy', 'reminder'] as const;
    const species = [
      { id: 'dewdrop', Comp: DewdropSvg, token: 'var(--fp-emerald)' },
      { id: 'cat', Comp: MochiCatSvg, token: 'var(--fp-rose)' },
      { id: 'otter', Comp: PipOtterSvg, token: 'var(--fp-amber)' },
    ] as const;

    for (const { Comp, token } of species) {
      const rendered = expressionMoods.map((mood) =>
        renderToStaticMarkup(React.createElement(Comp, { mood, quiet: true })),
      );
      expect(new Set(rendered).size).toBe(5);
      for (const markup of rendered) {
        expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(markup).not.toContain('<text');
        expect(markup).toContain(token);
        expect(markup).toContain('var(--fp-rose)');
      }
      // Happy adds two 4-point sparkles beside cheeks
      expect(rendered[2]).toContain('var(--fp-amber)');
      // Sleepy renders static vector zZ marks
      expect(rendered[3]).toContain('M51.2 13.5 H54.8 L51.2 17.2 H54.8');
      // Gentle renders top-right exclamation accent
      expect(rendered[4]).toContain('rect x="54.2" y="7.8"');
      // Focused renders sparkling 4-point star inside eyes without diagonal brows
      expect(rendered[1]).toContain('r="3.35"');
      expect(rendered[1]).toContain('fill="var(--fp-card)"');
    }
  });
});
