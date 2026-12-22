import { describe, expect, it } from 'vitest';
import {
  BURST_FRAME_INTERVAL_MS,
  CALM_FRAME_INTERVAL_MS,
  CAPSULE_FRAG,
  LOW_POWER_FRAME_INTERVAL_MS,
  WAVE_FRAG,
  resolveCapsuleThemePalette,
  computeCanvasPixelSize,
  computeTargetFrameIntervalMs,
} from './shaderEngine';

describe('shaderEngine low-power scheduling & resolution clamping', () => {
  it('defaults to 30fps calm cruise, boosts to 60fps on surge/burst, and drops to 20fps in low-power mode', () => {
    expect(computeTargetFrameIntervalMs(0, false, false)).toBeCloseTo(CALM_FRAME_INTERVAL_MS, 2);
    expect(computeTargetFrameIntervalMs(0.6, false, false)).toBeCloseTo(BURST_FRAME_INTERVAL_MS, 2);
    expect(computeTargetFrameIntervalMs(0, true, false)).toBeCloseTo(BURST_FRAME_INTERVAL_MS, 2);
    expect(computeTargetFrameIntervalMs(0.9, true, true)).toBeCloseTo(LOW_POWER_FRAME_INTERVAL_MS, 2);
  });

  it('clamps capsule and wave backing resolutions to stay within thermal budget on Retina displays', () => {
    // 332x40 capsule on 2x Retina clamped to maxDpr 1.25 -> 415x50
    expect(computeCanvasPixelSize(332, 40, 2.0, 1.0, 1.25)).toEqual([415, 50]);
    // 460x56 wave footer at 0.75x scale on 2x Retina -> 431x53
    expect(computeCanvasPixelSize(460, 56, 2.0, 0.75, 1.25)).toEqual([431, 53]);
    // Never returns zero dimensions
    expect(computeCanvasPixelSize(0, 0, 1.0, 0.75, 1.25)).toEqual([1, 1]);
  });

  it('includes priority accent uniform and circular stardust in CAPSULE_FRAG and surge in WAVE_FRAG', () => {
    expect(CAPSULE_FRAG).toContain('uniform vec3 uAccent;');
    expect(CAPSULE_FRAG).toContain('exp(-dStar * 14.0)');
    expect(WAVE_FRAG).toContain('uniform float uSurge;');
  });

  it('resolves distinct high-contrast capsule shader palettes for all 8 built-in themes', () => {
    const lightIds = ['apple-light', 'silver-mist', 'warm-paper', 'celadon-light'];
    const darkIds = ['graphite', 'apple-dark', 'obsidian', 'forest'];
    for (const id of lightIds) {
      const p = resolveCapsuleThemePalette(id);
      expect(p.isLight).toBe(true);
      expect(p.baseDark[0]).toBeGreaterThan(0.8);
    }
    for (const id of darkIds) {
      const p = resolveCapsuleThemePalette(id);
      expect(p.isLight).toBe(false);
      expect(p.baseDark[0]).toBeLessThan(0.25);
    }
  });
});
