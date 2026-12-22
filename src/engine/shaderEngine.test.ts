import { describe, expect, it } from 'vitest';
import {
  BURST_FRAME_INTERVAL_MS,
  CALM_FRAME_INTERVAL_MS,
  CAPSULE_FRAG,
  LOW_POWER_FRAME_INTERVAL_MS,
  WAVE_FRAG,
  computeFlowTier,
  resolveCapsuleStyleCode,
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

  it('includes priority accent uniform, circular stardust, and v2 optical uniforms in CAPSULE_FRAG and surge in WAVE_FRAG', () => {
    expect(CAPSULE_FRAG).toContain('uniform vec3 uAccent;');
    expect(CAPSULE_FRAG).toContain('exp(-dStar * 14.0)');
    expect(CAPSULE_FRAG).toContain('sdRoundedBox');
    expect(CAPSULE_FRAG).toContain('uniform float uStyle;');
    expect(CAPSULE_FRAG).toContain('uniform float uRadiusPx;');
    expect(CAPSULE_FRAG).toContain('uniform float uHover;');
    expect(CAPSULE_FRAG).toContain('uniform vec4 uRipple0;');
    expect(CAPSULE_FRAG).toContain('uniform vec4 uRipple1;');
    expect(CAPSULE_FRAG).toContain('uniform float uFlowTier;');
    expect(CAPSULE_FRAG).toContain('uniform float uSoundKind;');
    expect(CAPSULE_FRAG).toContain('uniform float uSoundEnergy;');
    expect(CAPSULE_FRAG).toContain('uniform vec2 uAiMode;');
    expect(CAPSULE_FRAG).toContain('uniform float uDash;');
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

  it('maps the 4 orthogonal capsule shader styles and progressive focus flow tiers', () => {
    expect(resolveCapsuleStyleCode('jade')).toBe(0);
    expect(resolveCapsuleStyleCode('mercury')).toBe(1);
    expect(resolveCapsuleStyleCode('aurora')).toBe(2);
    expect(resolveCapsuleStyleCode('nebula')).toBe(3);
    expect(resolveCapsuleStyleCode(undefined)).toBe(0);

    expect(computeFlowTier(0)).toBe(0);
    expect(computeFlowTier(24 * 60)).toBe(0);
    expect(computeFlowTier(25 * 60)).toBe(0.35);
    expect(computeFlowTier(45 * 60)).toBe(0.7);
    expect(computeFlowTier(90 * 60)).toBe(1.0);
  });
});
