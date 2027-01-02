import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  applyImportedAppearancePrefs,
  DEFAULT_APPEARANCE_PREFS,
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  PET_ACCESSORIES,
  PET_DAILY_GOAL_OPTIONS,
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
  computePetRingProgress,
  evaluatePetCareState,
  formatRestCountdown,
  getPetGrowthMeta,
  getPetSceneMeta,
  getQingtuanFarewellLine,
  getQingtuanLine,
  getQingtuanPosterQuote,
  getQingtuanShiftGreeting,
  PET_REST_TIMER_SEC,
  PET_TEA_BREAK_SNOOZE_MS,
  PET_TEA_BREAK_TRIGGER_SEC,
  resolvePetGrowthStage,
  resolvePetScenePhase,
} from '../petState';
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

const DECORATIVE_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function withMockStorage(run: (store: Map<string, string>) => void): void {
  const store = new Map<string, string>();
  const origLocalStorage = globalThis.localStorage;
  const origWindow = globalThis.window;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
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
    run(store);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: origLocalStorage, configurable: true });
    if (origWindow === undefined) {
      Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true });
    }
  }
}

describe('CompanionPet appearance, petState & Qingtuan (Pip) logic', () => {
  it('retains backward-compatible variant IDs and promotes Qingtuan (Pip) flagship metadata', () => {
    expect(PET_VARIANTS.map((v) => v.id)).toEqual(['dewdrop', 'cat', 'otter']);
    expect(PET_VARIANTS[0]).toEqual({
      id: 'dewdrop',
      nameZh: '青团',
      nameEn: 'Pip',
      styleZh: '青瓷小肥啾',
      styleEn: 'Celadon Tit',
    });
    expect(PET_DAILY_GOAL_OPTIONS).toEqual([60, 120, 180]);
    expect(DEFAULT_APPEARANCE_PREFS.petMode).toBe('off');
    expect(DEFAULT_APPEARANCE_PREFS.petVariant).toBe('dewdrop');
    expect(DEFAULT_APPEARANCE_PREFS.petSize).toBe('md');
    expect(DEFAULT_APPEARANCE_PREFS.petActivity).toBe('quiet');
    expect(DEFAULT_APPEARANCE_PREFS.petAutoRotate).toBe(false);
    expect(DEFAULT_APPEARANCE_PREFS.petRippleEnergy).toBe(0);
    expect(DEFAULT_APPEARANCE_PREFS.petDailyGoalMin).toBe(120);
  });

  it('normalizes petDailyGoalMin in loadAppearancePrefs, saveAppearancePrefs, and backup imports', () => {
    withMockStorage((store) => {
      store.set(
        'floatplan_appearance_prefs_v1',
        JSON.stringify({ petMode: 'panel', petDailyGoalMin: 45, petActivity: 'roam' }),
      );
      const loadedInvalid = loadAppearancePrefs();
      expect(loadedInvalid.petDailyGoalMin).toBe(120);
      expect(loadedInvalid.petActivity).toBe('quiet');
      expect(loadedInvalid.petMode).toBe('panel');

      const saved60 = saveAppearancePrefs({ petDailyGoalMin: 60 });
      expect(saved60.petDailyGoalMin).toBe(60);
      expect(loadAppearancePrefs().petDailyGoalMin).toBe(60);

      const savedOther = saveAppearancePrefs({ reduceMotion: true });
      expect(savedOther.petDailyGoalMin).toBe(60);
      expect(loadAppearancePrefs().petDailyGoalMin).toBe(60);

      const imported180 = applyImportedAppearancePrefs({ petDailyGoalMin: 180 });
      expect(imported180?.petDailyGoalMin).toBe(180);
      expect(loadAppearancePrefs().petDailyGoalMin).toBe(180);

      applyImportedAppearancePrefs({ petDailyGoalMin: 90, reduceMotion: false });
      expect(loadAppearancePrefs().petDailyGoalMin).toBe(180);
    });
  });

  it('preserves legacy custom nicknames when migrating to single flagship IP without leaking explicit variant lookups', () => {
    expect(
      resolvePetCustomName({ petVariant: 'dewdrop', petName: '小青团', petNames: {} }),
    ).toBe('小青团');

    expect(
      resolvePetCustomName({ petVariant: 'dewdrop', petName: '', petNames: { cat: '橘子' } }),
    ).toBe('橘子');

    expect(
      resolvePetCustomName({ petVariant: 'dewdrop', petName: '', petNames: { cat: '橘子' } }, 'dewdrop'),
    ).toBe('');

    expect(
      resolvePetCustomName(
        { petVariant: 'dewdrop', petName: '', petNames: { dewdrop: '', cat: '橘子' } },
      ),
    ).toBe('');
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
      resolveAutoPetMood({ isFocusing: true, hasReminder: true, allDoneToday: true, now: midnight }),
    ).toBe('celebrating');
    expect(
      resolveAutoPetMood({ isFocusing: true, isFeeding: true, hasReminder: true, now: noon }),
    ).toBe('feeding');
    expect(resolveAutoPetMood({ isFocusing: true, hasReminder: true, now: noon })).toBe('reminder');
    expect(resolveAutoPetMood({ isFocusing: true, hasAiWaiting: true, now: noon })).toBe('ai_waiting');
    expect(resolveAutoPetMood({ isFocusing: true, hasOverdue: true, now: noon })).toBe('focusing');
    expect(
      resolveAutoPetMood({ isFocusing: false, isPaused: true, hasOverdue: true, now: noon }),
    ).toBe('paused');
    expect(
      resolveAutoPetMood({ isFocusing: false, isPaused: false, hasOverdue: true, now: noon }),
    ).toBe('overdue');
    expect(resolveAutoPetMood({ isFocusing: true, now: midnight })).toBe('focusing');
    expect(resolveAutoPetMood({ isFocusing: false, isPaused: true, now: noon })).toBe('paused');
    expect(resolveAutoPetMood({ isFocusing: false, now: midnight })).toBe('sleepy');
    expect(resolveAutoPetMood({ isFocusing: false, now: noon })).toBe('idle');
  });

  it('resolves all 5 scene phases and metadata cleanly without decorative emoji', () => {
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 5, 59))).toBe('night');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 6, 0))).toBe('morning');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 8, 59))).toBe('morning');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 9, 0))).toBe('day');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 13, 59))).toBe('day');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 14, 0))).toBe('afternoon');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 17, 59))).toBe('afternoon');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 18, 0))).toBe('evening');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 20, 59))).toBe('evening');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 21, 0))).toBe('night');
    expect(resolvePetScenePhase(new Date(2026, 3, 18, 2, 0))).toBe('night');

    for (const phase of ['morning', 'day', 'afternoon', 'evening', 'night'] as const) {
      const zh = getPetSceneMeta(phase, 'zh-CN');
      const en = getPetSceneMeta(phase, 'en');
      expect(zh.label.length).toBeGreaterThan(0);
      expect(zh.cue.length).toBeGreaterThan(0);
      expect(en.label.length).toBeGreaterThan(0);
      expect(en.cue.length).toBeGreaterThan(0);
      expect(zh.cue).not.toMatch(DECORATIVE_EMOJI_RE);
      expect(en.cue).not.toMatch(DECORATIVE_EMOJI_RE);
    }

    // Legacy 6-phase helper remains functional
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 7, 30))).toBe('morning');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 12, 30))).toBe('noon');
    expect(resolvePetTimePhase(new Date(2026, 3, 18, 23, 0))).toBe('night');
  });

  it('resolves all 4 growth stages and daily focus ring progress with clamping', () => {
    expect(resolvePetGrowthStage(-10)).toBe('seed');
    expect(resolvePetGrowthStage(Number.NaN)).toBe('seed');
    expect(resolvePetGrowthStage(0)).toBe('seed');
    expect(resolvePetGrowthStage(24 * 60 + 59)).toBe('seed');
    expect(resolvePetGrowthStage(25 * 60)).toBe('sprout');
    expect(resolvePetGrowthStage(59 * 60 + 59)).toBe('sprout');
    expect(resolvePetGrowthStage(60 * 60)).toBe('bloom');
    expect(resolvePetGrowthStage(119 * 60 + 59)).toBe('bloom');
    expect(resolvePetGrowthStage(120 * 60)).toBe('starlight');
    expect(resolvePetGrowthStage(200 * 60)).toBe('starlight');

    expect(getPetGrowthMeta('seed', 'zh-CN').thresholdMin).toBe(0);
    expect(getPetGrowthMeta('sprout', 'en').thresholdMin).toBe(25);
    expect(getPetGrowthMeta('bloom', 'zh-CN').thresholdMin).toBe(60);
    expect(getPetGrowthMeta('starlight', 'en').thresholdMin).toBe(120);
    expect(getPetGrowthMeta('seed', 'zh-CN').nextHint).not.toBeNull();
    expect(getPetGrowthMeta('starlight', 'zh-CN').nextHint).toBeNull();
    expect(getPetGrowthMeta('starlight', 'en').nextHint).toBeNull();

    expect(computePetRingProgress(-30, 120)).toEqual({
      ratio: 0,
      percent: 0,
      isGoalReached: false,
      focusedMin: 0,
      goalMin: 120,
    });
    expect(computePetRingProgress(1800, 60)).toEqual({
      ratio: 0.5,
      percent: 50,
      isGoalReached: false,
      focusedMin: 30,
      goalMin: 60,
    });
    expect(computePetRingProgress(7199, 120)).toEqual({
      ratio: 7199 / 7200,
      percent: 99,
      isGoalReached: false,
      focusedMin: 119,
      goalMin: 120,
    });
    expect(computePetRingProgress(7200, 120)).toEqual({
      ratio: 1,
      percent: 100,
      isGoalReached: true,
      focusedMin: 120,
      goalMin: 120,
    });
    expect(computePetRingProgress(240 * 60, 180)).toEqual({
      ratio: 1,
      percent: 100,
      isGoalReached: true,
      focusedMin: 240,
      goalMin: 180,
    });

    // Legacy milestone thresholds preserved
    expect(resolvePetMilestone(1200)).toBe('none');
    expect(resolvePetMilestone(45 * 60)).toBe('flow45');
    expect(resolvePetMilestone(90 * 60)).toBe('deep90');
  });

  it('evaluates care state priority across resting > rest_done > tea_break > task_overrun > none', () => {
    const now = 1_700_000_000_000;
    expect(PET_TEA_BREAK_TRIGGER_SEC).toBe(45 * 60);
    expect(PET_TEA_BREAK_SNOOZE_MS).toBe(20 * 60 * 1000);
    expect(PET_REST_TIMER_SEC).toBe(5 * 60);

    // 1. resting wins over everything and rounds remaining seconds up
    expect(
      evaluatePetCareState({
        isFocusing: true,
        sessionElapsedSec: 60 * 60,
        isTaskOverEstimate: true,
        snoozedUntilMs: null,
        restEndsAtMs: now + 2100,
        restCompletedAcked: false,
        nowMs: now,
      }),
    ).toEqual({ state: 'resting', restRemainingSec: 3, sessionMinutes: 60 });

    // 2. rest_done wins over tea_break and task_overrun until acknowledged
    expect(
      evaluatePetCareState({
        isFocusing: true,
        sessionElapsedSec: 50 * 60,
        isTaskOverEstimate: true,
        snoozedUntilMs: null,
        restEndsAtMs: now,
        restCompletedAcked: false,
        nowMs: now,
      }),
    ).toEqual({ state: 'rest_done', restRemainingSec: 0, sessionMinutes: 50 });

    // 3. acked rest allows tea_break
    expect(
      evaluatePetCareState({
        isFocusing: true,
        sessionElapsedSec: PET_TEA_BREAK_TRIGGER_SEC,
        isTaskOverEstimate: true,
        snoozedUntilMs: null,
        restEndsAtMs: now - 1000,
        restCompletedAcked: true,
        nowMs: now,
      }),
    ).toEqual({ state: 'tea_break', restRemainingSec: 0, sessionMinutes: 45 });

    // 4. snoozed tea_break falls through to task_overrun
    expect(
      evaluatePetCareState({
        isFocusing: true,
        sessionElapsedSec: 55 * 60,
        isTaskOverEstimate: true,
        snoozedUntilMs: now + 60_000,
        restEndsAtMs: null,
        restCompletedAcked: false,
        nowMs: now,
      }),
    ).toEqual({ state: 'task_overrun', restRemainingSec: 0, sessionMinutes: 55 });

    // 5. expired snooze triggers tea_break again
    expect(
      evaluatePetCareState({
        isFocusing: true,
        sessionElapsedSec: 55 * 60,
        isTaskOverEstimate: false,
        snoozedUntilMs: now,
        restEndsAtMs: null,
        restCompletedAcked: false,
        nowMs: now,
      }).state,
    ).toBe('tea_break');

    // 6. non-focusing suppresses tea_break and task_overrun
    expect(
      evaluatePetCareState({
        isFocusing: false,
        sessionElapsedSec: 90 * 60,
        isTaskOverEstimate: true,
        snoozedUntilMs: null,
        restEndsAtMs: null,
        restCompletedAcked: false,
        nowMs: now,
      }),
    ).toEqual({ state: 'none', restRemainingSec: 0, sessionMinutes: 90 });

    expect(formatRestCountdown(-5)).toBe('00:00');
    expect(formatRestCountdown(0)).toBe('00:00');
    expect(formatRestCountdown(9)).toBe('00:09');
    expect(formatRestCountdown(65)).toBe('01:05');
    expect(formatRestCountdown(300)).toBe('05:00');
    expect(formatRestCountdown(Number.NaN)).toBe('00:00');
  });

  it('provides calm bilingual 8-line Qingtuan pools, scene blends, growth cheers, and care prompts without emoji', () => {
    const moods = [
      'idle',
      'focusing',
      'paused',
      'overdue',
      'ai_waiting',
      'celebrating',
      'reminder',
      'sleepy',
      'petted',
      'feeding',
    ] as const;

    for (const mood of moods) {
      const zhLines = Array.from({ length: 8 }, (_, seed) =>
        getQingtuanLine({ mood, locale: 'zh-CN', seed }),
      );
      const enLines = Array.from({ length: 8 }, (_, seed) =>
        getQingtuanLine({ mood, locale: 'en', seed }),
      );
      expect(new Set(zhLines).size).toBe(8);
      expect(new Set(enLines).size).toBe(8);
      for (const line of [...zhLines, ...enLines]) {
        expect(line).not.toMatch(DECORATIVE_EMOJI_RE);
      }
    }

    // Scene phase idle blends differ across morning and night
    expect(getQingtuanLine({ mood: 'idle', locale: 'zh-CN', scenePhase: 'morning', seed: 0 })).not.toBe(
      getQingtuanLine({ mood: 'idle', locale: 'zh-CN', scenePhase: 'night', seed: 0 }),
    );
    expect(getQingtuanLine({ mood: 'idle', locale: 'en', now: new Date(2026, 3, 18, 7, 0), seed: 0 })).not.toBe(
      getQingtuanLine({ mood: 'idle', locale: 'en', now: new Date(2026, 3, 18, 22, 0), seed: 0 }),
    );

    // Growth-stage cheers trigger on focusing
    expect(getQingtuanLine({ mood: 'focusing', locale: 'zh-CN', growthStage: 'sprout', seed: 0 })).toContain('25');
    expect(getQingtuanLine({ mood: 'focusing', locale: 'en', focusedSec: 65 * 60, seed: 0 })).toContain('60');
    expect(getQingtuanLine({ mood: 'focusing', locale: 'zh-CN', growthStage: 'starlight', seed: 0 })).toContain('120');

    // Care state lines take priority over mood
    const teaZh = getQingtuanLine({ mood: 'focusing', locale: 'zh-CN', careState: 'tea_break', seed: 0 });
    const restEn = getQingtuanLine({ mood: 'focusing', locale: 'en', careState: 'resting', seed: 0 });
    const doneZh = getQingtuanLine({ mood: 'paused', locale: 'zh-CN', careState: 'rest_done', seed: 0 });
    const overEn = getQingtuanLine({ mood: 'focusing', locale: 'en', careState: 'task_overrun', seed: 0 });
    expect(teaZh).toContain('45');
    expect(restEn.toLowerCase()).toContain('tea');
    expect(doneZh.length).toBeGreaterThan(0);
    expect(overEn.toLowerCase()).toContain('estimate');
    for (const line of [teaZh, restEn, doneZh, overEn]) {
      expect(line).not.toMatch(DECORATIVE_EMOJI_RE);
    }

    // Legacy getPetLine stays callable and emoji-free
    expect(getPetLine('dewdrop', 'idle', 'zh-CN', 0)).not.toMatch(DECORATIVE_EMOJI_RE);
  });

  it('unlocks accessories monotonically from Ripple Energy with zero decay (#64)', () => {
    expect(PET_ACCESSORIES.length).toBe(4);
    expect(getUnlockedPetAccessories(0)).toEqual(['none']);
    expect(getUnlockedPetAccessories(5)).toEqual(['none', 'leaf_hat']);
    expect(getUnlockedPetAccessories(15)).toEqual(['none', 'leaf_hat', 'scarf']);
    expect(getUnlockedPetAccessories(30)).toEqual(['none', 'leaf_hat', 'scarf', 'night_lamp']);
  });

  it('generates calm personalized greetings, farewells & poster quotes respecting custom nickname', () => {
    expect(getPetDisplayName('cat', 'zh-CN', '橘子')).toBe('橘子');

    const dusk630pm = new Date(2026, 3, 18, 18, 30, 0);
    const evening9pm = new Date(2026, 3, 18, 21, 0, 0);
    const night11pm = new Date(2026, 3, 18, 23, 0, 0);

    const gDusk = getQingtuanShiftGreeting('zh-CN', dusk630pm);
    const gEvening = getQingtuanShiftGreeting('zh-CN', evening9pm);
    const gNight = getQingtuanShiftGreeting('zh-CN', night11pm, '小团');
    const gEn = getQingtuanShiftGreeting('en', night11pm, 'Moss');

    expect(gDusk).toContain('傍晚');
    expect(gEvening).toContain('晚间');
    expect(gEvening).not.toContain('傍晚');
    expect(gEvening).not.toContain('清晨');
    expect(gNight).toContain('夜深');
    expect(gNight).toContain('小团');
    expect(gEn).toContain('Moss');
    for (const line of [gDusk, gEvening, gNight, gEn]) {
      expect(line).not.toMatch(/我（[^）]+）/);
      expect(line).not.toMatch(DECORATIVE_EMOJI_RE);
    }
    expect(gDusk).toContain('我');
    expect(gEvening).toContain('我');
    expect(gNight).toContain('我');

    // Legacy wrapper stays callable
    expect(getPetShiftGreeting('dewdrop', 'zh-CN', evening9pm)).toContain('晚间');

    const farewell = getQingtuanFarewellLine(
      { completedCount: 3, pendingCount: 0, todayFocusedSec: 3600, hour: 22, petName: '小羽' },
      'zh-CN',
    );
    const farewellPending = getQingtuanFarewellLine(
      { completedCount: 0, pendingCount: 2, todayFocusedSec: 0, hour: 23 },
      'en',
    );
    expect(farewell).toContain('小羽');
    expect(farewell).toContain('3');
    expect(farewell).not.toMatch(DECORATIVE_EMOJI_RE);
    expect(farewellPending).toContain('Pip');
    expect(farewellPending).toContain('2');
    expect(farewellPending).not.toMatch(DECORATIVE_EMOJI_RE);

    const poster = getQingtuanPosterQuote(
      { totalCompleted: 7, totalFocusedSec: 7200, streakDays: 4, petName: '阿青' },
      'zh-CN',
    );
    const posterDefault = getQingtuanPosterQuote(
      { totalCompleted: 1, totalFocusedSec: 1500, streakDays: 1 },
      'en',
    );
    expect(poster.speaker).toBe('阿青');
    expect(poster.quote).toContain('7');
    expect(poster.quote).toContain('4');
    expect(poster.quote).not.toMatch(DECORATIVE_EMOJI_RE);
    expect(posterDefault.speaker).toBe('Pip');
    expect(posterDefault.quote).toContain('1 task');
    expect(posterDefault.quote).not.toMatch(DECORATIVE_EMOJI_RE);

    // Legacy wrappers remain callable
    expect(
      getPetFarewellLine(
        'otter',
        { completedCount: 3, pendingCount: 0, todayFocusedSec: 3600, hour: 22, petName: '小獭' },
        'zh-CN',
      ),
    ).toContain('小獭');
    expect(
      getPetPosterQuote(
        'cat',
        { totalCompleted: 7, totalFocusedSec: 7200, streakDays: 4, petName: '毛球' },
        'zh-CN',
      ).speaker,
    ).toBe('毛球');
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
      pickNextPetAction({ prevAction: 'walk', mood: 'ai_waiting', activity: 'lively' }),
    ).toBe('ai_flag');

    expect(
      pickNextPetAction({ prevAction: 'sit', mood: 'paused', activity: 'lively' }),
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

    const clampedLeft = resolveSafePatrolTarget(8, 25, 58, PANEL_HEADER_AVOID_ZONES);
    const clampedRight = resolveSafePatrolTarget(88, 25, 58, PANEL_HEADER_AVOID_ZONES);
    expect(isInsideAvoidZone(clampedLeft, PANEL_HEADER_AVOID_ZONES)).toBe(false);
    expect(isInsideAvoidZone(clampedRight, PANEL_HEADER_AVOID_ZONES)).toBe(false);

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
      formatEdgeCapsuleStatusLabel({ status: 'paused', petName: 'Pip', showPetName: true, locale: 'en-US' }),
    ).toBe('Pip · Paused');
  });

  it('uses ~680ms hold threshold, clamps pet bubble within viewport edges & isolates per-pet nicknames (#78, #82, #84, #86)', () => {
    expect(PET_LONG_PRESS_MS).toBeGreaterThanOrEqual(600);
    expect(PET_LONG_PRESS_MS).toBeLessThanOrEqual(800);
    expect(PET_LONG_PRESS_MOVE_TOLERANCE_PX).toBeGreaterThanOrEqual(20);

    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 112, y: 110 })).toBe(false);
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 124, y: 100 })).toBe(false);
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 132, y: 100 })).toBe(true);
    expect(shouldCancelLongPressOnMove({ x: 100, y: 100 }, { x: 120, y: 120 })).toBe(true);

    expect(resolvePetBubblePlacement({ petPct: 36, surface: 'panel' })).toEqual({ side: 'right', tail: 'left' });
    expect(resolvePetBubblePlacement({ petPct: 68, surface: 'panel' })).toEqual({ side: 'left', tail: 'right' });
    expect(resolvePetBubblePlacement({ petPct: 45, surface: 'viewport' })).toEqual({ side: 'above', tail: 'bottom' });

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

    withMockStorage(() => {
      saveAppearancePrefs({ petVariant: 'cat', petAutoRotate: false });
      const afterCat = savePetCustomName('cat', '小团团');
      expect(resolvePetCustomName(afterCat, 'cat')).toBe('小团团');
      expect(resolvePetCustomName(afterCat, 'otter')).toBe('');

      const afterSwitchOtter = saveAppearancePrefs({ petVariant: 'otter', petAutoRotate: false });
      expect(resolvePetCustomName(afterSwitchOtter, 'otter')).toBe('');
      expect(afterSwitchOtter.petName).toBe('');
      expect(getPetDisplayName('otter', 'zh-CN', resolvePetCustomName(afterSwitchOtter, 'otter'))).toBe('青团');

      const afterSwitchBackCat = saveAppearancePrefs({ petVariant: 'cat', petAutoRotate: false });
      expect(resolvePetCustomName(afterSwitchBackCat, 'cat')).toBe('小团团');
      expect(afterSwitchBackCat.petName).toBe('小团团');

      const capsuleOnly = saveAppearancePrefs({ petMode: 'capsule' });
      expect(capsuleOnly.petMode).toBe('capsule');
    });
  });

  it('formats long durations >= 60m as Xh Ym instead of raw minutes (#97)', () => {
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'focusing', petName: '青团', showPetName: true, focusedMin: 1128, locale: 'zh-CN' }),
    ).toBe('青团 · 专注中 18h 48m');
    expect(
      formatEdgeCapsuleStatusLabel({ status: 'focusing', showPetName: false, focusedMin: 120, locale: 'en-US' }),
    ).toBe('Focusing · 2h');
  });

  it('maps moods to 5 distinct static expressions with token-only lightweight SVG markup', () => {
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
    for (const Comp of [DewdropSvg, MochiCatSvg, PipOtterSvg] as const) {
      const rendered = expressionMoods.map((mood) =>
        renderToStaticMarkup(React.createElement(Comp, { mood, quiet: true })),
      );
      expect(new Set(rendered).size).toBe(5);
      for (const markup of rendered) {
        expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(markup).not.toContain('<text');
        expect(markup).not.toContain('feTurbulence');
        expect(markup).not.toContain('feDisplacementMap');
      }
    }
  });
});
