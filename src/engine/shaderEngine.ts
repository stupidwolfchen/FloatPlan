import { hudStore, type SurgeEvent } from '../stores/hudStore';
import type { CapsuleShaderStyle, PresetId, ResolvedThemeMode } from '../lib/appearance';

export const CALM_FRAME_INTERVAL_MS = 1000 / 30;
export const BURST_FRAME_INTERVAL_MS = 1000 / 60;
export const LOW_POWER_FRAME_INTERVAL_MS = 1000 / 20;
export const SURGE_BURST_DURATION_MS = 1500;

export const QUAD_VERT = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

/**
 * Volumetric capsule shader palettes for all 8 built-in themes (4 light + 4 dark).
 * Carefully tuned so center text maintains WCAG AAA readability across all 4 styles.
 */
export interface CapsuleThemeShaderPalette {
  baseDark: [number, number, number];
  baseMid: [number, number, number];
  rimTint: [number, number, number];
  railTint: [number, number, number];
  glowMix: number;
  isLight: boolean;
}

/**
 * WebGL capsule shader uniforms contract (Handoff Spec Section 7).
 */
export const CAPSULE_UNIFORMS: Record<
  PresetId,
  {
    tintLight: [number, number, number];
    tintDark: [number, number, number];
    rim: [number, number, number];
    glowMix: number;
  }
> = {
  celadon: {
    tintLight: [0.090, 0.412, 0.412],
    tintDark: [0.400, 0.776, 0.741],
    rim: [0.875, 0.949, 0.941],
    glowMix: 0.35,
  },
  mist: {
    tintLight: [0.976, 0.969, 0.949],
    tintDark: [0.125, 0.114, 0.098],
    rim: [0.996, 0.992, 0.980],
    glowMix: 0.12,
  },
  neon: {
    tintLight: [0.400, 0.776, 0.741],
    tintDark: [0.549, 0.702, 0.976],
    rim: [0.918, 0.929, 0.945],
    glowMix: 0.28,
  },
};

const PRESET_THEME_PALETTES: Record<`${PresetId}:${ResolvedThemeMode}`, CapsuleThemeShaderPalette> = {
  'celadon:light': {
    baseDark: [0.957, 0.976, 0.976], // #F4F9F9
    baseMid: [0.875, 0.949, 0.941],  // #DFF2F0
    rimTint: CAPSULE_UNIFORMS.celadon.tintLight,
    railTint: CAPSULE_UNIFORMS.celadon.tintLight,
    glowMix: CAPSULE_UNIFORMS.celadon.glowMix,
    isLight: true,
  },
  'celadon:dark': {
    baseDark: [0.055, 0.082, 0.086], // #0E1516
    baseMid: [0.086, 0.118, 0.122],  // #161E1F
    rimTint: CAPSULE_UNIFORMS.celadon.tintDark,
    railTint: CAPSULE_UNIFORMS.celadon.tintDark,
    glowMix: CAPSULE_UNIFORMS.celadon.glowMix,
    isLight: false,
  },
  'mist:light': {
    baseDark: [0.976, 0.969, 0.949], // #F9F7F2
    baseMid: [0.941, 0.929, 0.898],  // #F0EDE5
    rimTint: [0.118, 0.373, 0.322],  // #1E5F52
    railTint: [0.118, 0.373, 0.322],
    glowMix: CAPSULE_UNIFORMS.mist.glowMix,
    isLight: true,
  },
  'mist:dark': {
    baseDark: [0.090, 0.078, 0.063], // #171410
    baseMid: [0.125, 0.114, 0.098],  // #201D19
    rimTint: [0.482, 0.765, 0.690],  // #7BC3B0
    railTint: [0.482, 0.765, 0.690],
    glowMix: CAPSULE_UNIFORMS.mist.glowMix,
    isLight: false,
  },
  'neon:light': {
    baseDark: [0.969, 0.973, 0.980], // #F7F8FA
    baseMid: [0.894, 0.933, 0.996],  // #E4EEFE
    rimTint: [0.141, 0.341, 0.667],  // #2457AA
    railTint: CAPSULE_UNIFORMS.neon.tintLight,
    glowMix: CAPSULE_UNIFORMS.neon.glowMix,
    isLight: true,
  },
  'neon:dark': {
    baseDark: [0.059, 0.071, 0.086], // #0F1216
    baseMid: [0.094, 0.106, 0.125],  // #181B20
    rimTint: CAPSULE_UNIFORMS.neon.tintDark,
    railTint: [0.427, 0.827, 0.686], // #6DD3AF AI mint signal
    glowMix: CAPSULE_UNIFORMS.neon.glowMix,
    isLight: false,
  },
};

const LEGACY_TO_PRESET_KEY: Record<string, `${PresetId}:${ResolvedThemeMode}`> = {
  'celadon-light': 'celadon:light',
  forest: 'celadon:dark',
  'warm-paper': 'mist:light',
  'apple-light': 'mist:light',
  graphite: 'mist:dark',
  'silver-mist': 'neon:light',
  'apple-dark': 'neon:dark',
  obsidian: 'neon:dark',
};

export function resolveCapsuleThemePalette(
  presetOrLegacy?: string | null,
  themeMode?: ResolvedThemeMode | string | null,
): CapsuleThemeShaderPalette {
  if (presetOrLegacy && LEGACY_TO_PRESET_KEY[presetOrLegacy]) {
    return PRESET_THEME_PALETTES[LEGACY_TO_PRESET_KEY[presetOrLegacy]];
  }
  const preset: PresetId =
    presetOrLegacy === 'mist' || presetOrLegacy === 'neon' || presetOrLegacy === 'celadon'
      ? presetOrLegacy
      : 'celadon';
  const mode: ResolvedThemeMode = themeMode === 'light' ? 'light' : 'dark';
  return PRESET_THEME_PALETTES[`${preset}:${mode}`];
}

export function resolveCapsuleStyleCode(style?: CapsuleShaderStyle | string | null): number {
  switch (style) {
    case 'mercury':
      return 1.0;
    case 'aurora':
      return 2.0;
    case 'nebula':
      return 3.0;
    case 'jade':
    default:
      return 0.0;
  }
}

/**
 * Anti-anxiety progressive focus flow tier mapped from todayFocusedSec:
 * 0m -> 0.0, 25m -> 0.35, 45m -> 0.70, 90m+ -> 1.0
 */
export function computeFlowTier(todayFocusedSec: number): number {
  const sec = Math.max(0, Number.isFinite(todayFocusedSec) ? todayFocusedSec : 0);
  if (sec >= 90 * 60) return 1.0;
  if (sec >= 45 * 60) return 0.7;
  if (sec >= 25 * 60) return 0.35;
  return 0.0;
}

/**
 * CAPSULE_FRAG v2:
 * - Rounded-box SDF beveled glass refraction + subtle RGB micro-dispersion + centerGuard
 * - 4 orthogonal optical material styles (0=jade, 1=mercury, 2=aurora, 3=nebula)
 * - Dual-slot localized circular ripples (uRipple0, uRipple1)
 * - Ambient audio reactivity (uSoundKind, uSoundEnergy)
 * - AI right-edge optical pulse (uAiMode)
 * - Progressive Flow Aura (uFlowTier) & Completion Comet Dash (uDash)
 */
export const CAPSULE_FRAG = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec2 uMouse;
  uniform float uProgress;
  uniform float uBloom;
  uniform float uSurge;
  uniform vec3 uAccent;
  uniform vec3 uBaseDark;
  uniform vec3 uBaseMid;
  uniform vec3 uRimTint;
  uniform vec3 uRailTint;
  uniform float uIsLight;
  uniform float uStyle;
  uniform float uRadiusPx;
  uniform float uHover;
  uniform vec4 uRipple0;
  uniform vec4 uRipple1;
  uniform float uFlowTier;
  uniform float uSoundKind;
  uniform float uSoundEnergy;
  uniform vec2 uAiMode;
  uniform float uDash;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec2 evalRipple(vec2 uv, vec2 aspect, vec4 rip, out float ringOut) {
    ringOut = 0.0;
    if (rip.w <= 0.01 || rip.z < 0.0 || rip.z > 2.2) return vec2(0.0);
    vec2 delta = (uv - rip.xy) * aspect;
    float d = length(delta);
    float front = rip.z * 1.45;
    float ring = exp(-pow((d - front) * 14.0, 2.0)) * exp(-rip.z * 2.4) * rip.w;
    ringOut = ring;
    vec2 dir = delta / max(d, 0.001);
    return dir * clamp(ring * 0.014, -0.012, 0.012);
  }

  void main() {
    vec2 uv = vUv;
    vec2 res = max(uRes, vec2(1.0));
    vec2 aspect = vec2(res.x / res.y, 1.0);
    float t = uTime;

    // 1. Rounded-box SDF, analytical edge normal & beveled glass refraction
    vec2 px = (uv - 0.5) * res;
    vec2 halfBox = res * 0.5;
    float rPx = clamp(uRadiusPx, 4.0, min(halfBox.x, halfBox.y));
    float edgeDist = sdRoundedBox(px, halfBox, rPx);

    vec2 eps = vec2(1.5, 0.0);
    vec2 edgeN = normalize(vec2(
      sdRoundedBox(px + eps.xy, halfBox, rPx) - sdRoundedBox(px - eps.xy, halfBox, rPx),
      sdRoundedBox(px + eps.yx, halfBox, rPx) - sdRoundedBox(px - eps.yx, halfBox, rPx)
    ) + vec2(0.0001));

    float bevelW = max(8.0, min(res.y * 0.28, 16.0));
    float bevel = smoothstep(-bevelW, 0.0, edgeDist);

    // Center text protection band: keeps central typography distortion-free (WCAG AAA)
    float centerGuard = 1.0 - smoothstep(0.0, 0.34, abs(uv.y - 0.54)) * 0.45;
    float edgeMask = 1.0 - centerGuard * 0.72;

    // Dual-slot localized circular ripples
    float ring0 = 0.0;
    float ring1 = 0.0;
    vec2 ripDisp = evalRipple(uv, aspect, uRipple0, ring0) + evalRipple(uv, aspect, uRipple1, ring1);
    float totalRing = clamp(ring0 + ring1, 0.0, 1.4);

    // Ambient audio flow modifiers (0=off, 1=rain, 2=stream, 3=forest)
    float streamDrift = (uSoundKind > 1.5 && uSoundKind < 2.5) ? (uSoundEnergy * 0.45) : 0.0;
    vec2 uvRefract = uv + edgeN * (bevel * 0.018 * edgeMask) + ripDisp * (0.45 + 0.55 * edgeMask);
    vec2 uvChromaR = uvRefract + edgeN * (0.004 * bevel);
    vec2 uvChromaB = uvRefract - edgeN * (0.004 * bevel);

    // 2. Four orthogonal optical material styles
    vec3 col = mix(uBaseDark, uBaseMid, smoothstep(0.08, 0.92, uvRefract.x * 0.52 + 0.24));

    if (uStyle < 0.5) {
      // Style 0: Liquid Jade (volumetric dual-layer caustics + beveled glass refraction)
      float flowX = t * (0.42 + streamDrift);
      float cR = noise(vec2(uvChromaR.x * 5.6 - flowX, uvChromaR.y * 2.5 + sin(uvChromaR.x * 4.4 + t * 0.58) * 0.34));
      float cG = noise(vec2(uvRefract.x * 5.6 - flowX, uvRefract.y * 2.5 + sin(uvRefract.x * 4.4 + t * 0.58) * 0.34));
      float cB = noise(vec2(uvChromaB.x * 5.6 - flowX, uvChromaB.y * 2.5 + sin(uvChromaB.x * 4.4 + t * 0.58) * 0.34));
      float c2 = noise(vec2(uvRefract.x * 11.2 + t * (0.34 + streamDrift * 0.6), uvRefract.y * 4.0 - cos(uvRefract.x * 3.6 - t * 0.38) * 0.26));
      col = mix(uBaseDark, uBaseMid, smoothstep(0.06, 0.94, uvRefract.x * 0.48 + cG * 0.52));
      vec3 causticRgb = pow(max(vec3(cR, cG, cB) * c2, vec3(0.0001)), vec3(1.42));
      if (uIsLight > 0.5) {
        col = mix(col, mix(vec3(1.0), uRimTint, 0.22), dot(causticRgb, vec3(0.333)) * 0.34);
      } else {
        col += mix(uBaseMid * 1.55, uRimTint, 0.46) * causticRgb * 0.42 * (0.68 + 0.32 * (1.0 - centerGuard));
      }
    } else if (uStyle < 1.5) {
      // Style 1: Liquid Mercury (brushed mirror flow + dual-peak sharp metallic Fresnel rim)
      float brush1 = noise(vec2(uvRefract.x * 3.2 - t * (0.28 + streamDrift * 0.5), uvRefract.y * 14.0));
      float brush2 = noise(vec2(uvRefract.x * 6.4 + t * 0.22, uvRefract.y * 22.0));
      float sheenWave = sin((uvRefract.x * 4.5 + uvRefract.y * 1.6) - t * 0.85) * 0.5 + 0.5;
      float metallic = pow(sheenWave, 3.0) * 0.55 + (brush1 * 0.65 + brush2 * 0.35) * 0.45;
      vec3 chromeBase = mix(uBaseDark, uBaseMid, smoothstep(0.1, 0.9, brush1));
      vec3 metalTint = uIsLight > 0.5 ? mix(vec3(0.98, 0.99, 1.0), uRimTint, 0.14) : mix(vec3(0.68, 0.76, 0.86), uRimTint, 0.28);
      if (uIsLight > 0.5) {
        col = mix(chromeBase, metalTint, metallic * 0.42 * (0.6 + 0.4 * edgeMask));
      } else {
        col = chromeBase + metalTint * metallic * 0.30 * (0.55 + 0.45 * edgeMask);
      }
      // Dual-peak sharp metallic bevel ridge
      float metalRidge = pow(bevel, 1.8) * (0.65 + 0.35 * sin(uv.x * 12.0 - t * 1.4));
      col = uIsLight > 0.5
        ? mix(col, vec3(1.0), metalRidge * 0.38)
        : col + mix(vec3(0.85, 0.92, 1.0), uRimTint, 0.32) * metalRidge * 0.34;
    } else if (uStyle < 2.5) {
      // Style 2: Aurora Silk (3 soft low-frequency drifting silk bands)
      float b1 = sin(uvRefract.x * 3.6 + t * (0.48 + streamDrift * 0.5) + sin(uvRefract.y * 2.4) * 0.8) * 0.5 + 0.5;
      float b2 = sin(uvRefract.x * 5.2 - t * 0.36 + uvRefract.y * 3.1 + 1.8) * 0.5 + 0.5;
      float b3 = cos(uvRefract.x * 2.5 + t * 0.28 - uvRefract.y * 2.0 + 3.4) * 0.5 + 0.5;
      vec3 silkA = mix(uRimTint, uAccent, 0.35);
      vec3 silkB = mix(uRailTint, vec3(0.62, 0.84, 1.0), 0.32);
      float bandEnergy = (b1 * 0.45 + b2 * 0.35 + b3 * 0.20);
      if (uIsLight > 0.5) {
        col = mix(uBaseDark, uBaseMid, 0.45);
        col = mix(col, mix(vec3(1.0), mix(silkA, silkB, b2), 0.38), bandEnergy * 0.36);
      } else {
        col = mix(uBaseDark, uBaseMid, 0.55);
        col += mix(silkA, silkB, b2) * pow(bandEnergy, 1.55) * 0.38 * (0.62 + 0.38 * edgeMask);
      }
    } else {
      // Style 3: Bioluminescent Nebula (calm micro-flow + cursor-reactive bioluminescent motes)
      float drift = noise(vec2(uvRefract.x * 4.2 - t * (0.18 + streamDrift * 0.4), uvRefract.y * 2.8 + t * 0.12));
      col = mix(uBaseDark, uBaseMid, smoothstep(0.12, 0.88, drift * 0.72 + uvRefract.x * 0.28));
      vec2 nebGrid = vec2(uvRefract.x * 16.0 - t * 0.35, uvRefract.y * 4.2);
      vec2 nId = floor(nebGrid);
      vec2 nF = fract(nebGrid) - 0.5;
      float nRnd = hash(nId);
      if (nRnd > 0.74) {
        vec2 nPos = vec2(hash(nId + 3.7) - 0.5, hash(nId + 9.2) - 0.5) * 0.42;
        float dMote = length(nF - nPos);
        float nearMouse = exp(-length((uv - uMouse) * aspect) * 3.2);
        float moteGlow = exp(-dMote * 11.0) * (0.45 + 0.55 * sin(t * 2.8 + nRnd * 40.0)) * (0.75 + nearMouse * 0.9);
        if (uIsLight > 0.5) {
          col = mix(col, uRimTint, moteGlow * 0.32);
        } else {
          col += mix(uRimTint, vec3(0.72, 0.96, 1.0), 0.45) * moteGlow * 0.58 * uBloom;
        }
      }
    }

    // 3. Ambient Sound Micro-Effects (Rain micro-drops / Forest dappled light)
    if (uSoundEnergy > 0.02) {
      if (uSoundKind > 0.5 && uSoundKind < 1.5) {
        // Rain: subtle quantized micro-droplet rings
        float slot = floor(t * 1.8);
        vec2 dropPos = vec2(hash(vec2(slot, 1.7)), 0.18 + hash(vec2(slot, 4.3)) * 0.64);
        float dropAge = fract(t * 1.8);
        float dDrop = length((uv - dropPos) * aspect);
        float dropRing = exp(-pow((dDrop - dropAge * 0.32) * 34.0, 2.0)) * (1.0 - dropAge) * uSoundEnergy;
        col += mix(uRimTint, vec3(1.0), 0.5) * dropRing * (uIsLight > 0.5 ? 0.14 : 0.24);
      } else if (uSoundKind > 2.5) {
        // Forest: slow dappled sunlight breathing
        float dapple = noise(vec2(uv.x * 3.8 + t * 0.12, uv.y * 2.2 - t * 0.08));
        float breath = (0.5 + 0.5 * sin(t * 0.9)) * uSoundEnergy;
        col += mix(uRimTint, vec3(0.95, 0.98, 0.85), 0.45) * smoothstep(0.55, 0.9, dapple) * breath * (uIsLight > 0.5 ? 0.08 : 0.14);
      }
    }

    // 4. Interactive cursor specular sheen & cursor-tracked SDF Fresnel bevel highlight
    float hoverBoost = 0.72 + 0.46 * uHover;
    float dMouse = length((uv - uMouse) * vec2(2.7, 1.0));
    if (uIsLight > 0.5) {
      col = mix(col, mix(vec3(1.0), uRimTint, 0.20), exp(-dMouse * 4.0) * 0.34 * hoverBoost);
    } else {
      col += mix(uRimTint, mix(vec3(0.85, 0.98, 1.0), uAccent, 0.35), 0.32) * exp(-dMouse * 4.1) * 0.26 * hoverBoost;
    }

    vec2 lightDir = normalize(vec2(uMouse.x - 0.5, (uMouse.y - 0.5) * 1.8) + vec2(0.0, 0.65));
    float fresnelDir = clamp(dot(edgeN, lightDir) * 0.5 + 0.5, 0.0, 1.0);
    float bevelRim = pow(bevel, 2.2) * (0.42 + 0.58 * fresnelDir) * hoverBoost;
    vec3 prism = vec3(
      0.58 + 0.42 * sin(uv.x * 7.5 + t * 1.05),
      0.76 + 0.24 * sin(uv.x * 7.5 + t * 1.05 + 2.0),
      0.86 + 0.14 * sin(uv.x * 7.5 + t * 1.05 + 4.0)
    );
    if (uIsLight > 0.5) {
      col = mix(col, mix(vec3(1.0), prism * uRimTint + 0.35, 0.42), bevelRim * 0.34);
    } else {
      col += mix(uRimTint, prism, 0.40) * bevelRim * 0.36;
    }

    // 5. Progressive Anti-Anxiety Flow Aura (uFlowTier: 25m/45m/90m)
    if (uFlowTier > 0.05) {
      float flowWave = 0.55 + 0.45 * sin(uv.x * 6.2831 - t * 0.75 + uv.y * 3.1415);
      float flowRim = pow(bevel, 2.6) * flowWave * uFlowTier;
      vec3 flowCol = mix(uRimTint, vec3(0.75, 0.96, 1.0), 0.35);
      if (uIsLight > 0.5) {
        col = mix(col, flowCol, flowRim * 0.26);
      } else {
        col += flowCol * flowRim * 0.32 * uBloom;
      }
    }

    // 6. Localized Ripple Crest Illumination
    if (totalRing > 0.005) {
      vec3 ripCol = mix(uRimTint, vec3(1.0), 0.45);
      if (uIsLight > 0.5) {
        col = mix(col, ripCol, clamp(totalRing * 0.26, 0.0, 0.42));
      } else {
        col += ripCol * totalRing * 0.32;
      }
    }

    // 7. AI Squad Right-Edge Optical Pulse (uAiMode.x=running, uAiMode.y=alert)
    if (uAiMode.x > 0.01) {
      float rightEdge = smoothstep(0.82, 1.0, uv.x);
      float feedFlow = exp(-abs(uv.y - 0.16) * 16.0) * rightEdge * (0.65 + 0.35 * sin(t * 3.2 - uv.x * 16.0));
      col += mix(uRimTint, vec3(0.45, 0.96, 0.92), 0.4) * feedFlow * uAiMode.x * (uIsLight > 0.5 ? 0.26 : 0.46);
    }
    if (uAiMode.y > 0.01) {
      float alertZone = smoothstep(0.76, 1.0, uv.x);
      float alertPulse = (0.55 + 0.45 * sin(t * 3.6)) * alertZone * uAiMode.y;
      vec3 amberCol = vec3(0.96, 0.62, 0.06);
      if (uIsLight > 0.5) {
        col = mix(col, amberCol, alertPulse * 0.24);
      } else {
        col += amberCol * alertPulse * 0.36;
      }
    }

    // 8. Bottom unified luminous comet energy rail (y ~ 0.12) + Completion Dash (uDash)
    float railY = 0.12;
    float pad = 0.055;
    float inRail = smoothstep(pad - 0.01, pad, uv.x) * (1.0 - smoothstep(1.0 - pad, 1.0 - pad + 0.01, uv.x));
    float dy = abs(uv.y - railY);
    vec3 dashGold = vec3(0.98, 0.84, 0.36);
    vec3 railCol = mix(mix(uRailTint, uAccent, 0.22), dashGold, uDash * 0.48);

    float track = exp(-dy * 88.0) * inRail;
    if (uIsLight > 0.5) {
      col = mix(col, railCol, track * 0.32);
    } else {
      col += railCol * track * 0.34;
    }

    float effectiveProgress = mix(clamp(uProgress, 0.06, 0.98), 0.98, uDash);
    float progX = mix(pad, 1.0 - pad, effectiveProgress);
    float inProg = inRail * (1.0 - smoothstep(progX - 0.01, progX + 0.01, uv.x));
    float beamCore = exp(-dy * 72.0) * inProg;
    float beamHalo = exp(-dy * 18.0) * inProg;
    if (uIsLight > 0.5) {
      col = mix(col, railCol, clamp(beamHalo * 0.28 + beamCore * 0.84, 0.0, 0.90));
    } else {
      col += railCol * beamHalo * (0.44 + uDash * 0.35) * uBloom;
      col += mix(vec3(0.90, 0.99, 1.0), railCol, 0.32) * beamCore * (0.90 + uDash * 0.35) * uBloom;
    }

    // Gliding comet orb (accelerates into full-rail sprint during uDash > 0)
    float cometPhase = uDash > 0.01 ? clamp(uDash * 1.15, 0.0, 1.0) : fract(t * (0.28 + uSurge * 0.22));
    float cometX = mix(pad, 1.0 - pad, cometPhase);
    float dComet = length((uv - vec2(cometX, railY)) * aspect);
    float tailDist = cometX - uv.x;
    float cometTail = step(0.0, tailDist) * exp(-tailDist * (11.5 - uDash * 5.0)) * exp(-dy * 26.0) * inRail;
    if (uIsLight > 0.5) {
      float cometMask = clamp(cometTail * 0.65 + exp(-dComet * 10.0) * 0.48 + exp(-dComet * 32.0) * 0.90, 0.0, 0.94);
      col = mix(col, mix(railCol, vec3(1.0), 0.35), cometMask);
    } else {
      float cometBloom = cometTail * (0.85 + uDash * 0.55) + exp(-dComet * 10.0) * 0.80 + exp(-dComet * 34.0) * 1.25;
      col += mix(railCol, vec3(0.94, 1.0, 0.98), 0.38) * cometBloom * uBloom;
    }

    // Anchor progress orb with breathing halo
    float dOrb = length((uv - vec2(progX, railY)) * aspect);
    float pulse = 0.88 + 0.22 * sin(t * 3.4) + uSurge * 0.72 + uDash * 0.55;
    if (uIsLight > 0.5) {
      float orbMask = clamp((exp(-dOrb * 12.0) * 0.44 + exp(-dOrb * 38.0) * 0.92) * pulse, 0.0, 0.96);
      col = mix(col, mix(railCol, vec3(1.0), 0.42), orbMask);
    } else {
      float orbGlow = (exp(-dOrb * 11.5) * 0.78 + exp(-dOrb * 40.0) * 1.28) * pulse;
      col += mix(railCol, vec3(0.95, 1.0, 1.0), 0.38) * orbGlow * uBloom;
    }

    // Silky circular glowing micro-stardust motes along lower rail
    vec2 starGrid = vec2(uv.x * 26.0 - t * 0.85, uv.y * 5.0);
    vec2 starId = floor(starGrid);
    vec2 starF = fract(starGrid) - 0.5;
    float starRnd = hash(starId);
    if (starRnd > 0.80 && uv.y < 0.44) {
      vec2 jitter = vec2(hash(starId + 7.1) - 0.5, hash(starId + 13.7) - 0.5) * 0.45;
      float dStar = length(starF - jitter);
      float dotGlow = exp(-dStar * 14.0);
      float tw = 0.42 + 0.58 * sin(t * 4.2 + starRnd * 80.0);
      if (uIsLight > 0.5) {
        col = mix(col, railCol, dotGlow * tw * 0.44);
      } else {
        col += mix(vec3(0.86, 0.98, 1.0), railCol, 0.38) * dotGlow * tw * 0.68 * uBloom;
      }
    }

    // 9. Ripple Surge Wave Sweep
    if (uSurge > 0.01) {
      float waveX = 1.22 - uSurge * 1.44;
      float wave = exp(-abs(uv.x - waveX) * 8.5) * uSurge;
      col += mix(uRimTint, vec3(1.0), 0.45) * wave * (uIsLight > 0.5 ? 0.34 : 0.48);
    }

    float capAlpha = uIsLight > 0.5 ? 0.96 : 0.94;
    gl_FragColor = vec4(col * capAlpha, capAlpha);
  }
`;

/**
 * Volumetric fluid caustics double water wave for bottom edge of Capture / Today / Week cards.
 * Responds immediately to uSurge on task creation, completion, or drag reschedule.
 */
export const WAVE_FRAG = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uRes;
  uniform float uSurge;
  uniform float uSpeed;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float waveHeight(float x, float t, float freq, float phase, float amp) {
    return sin(x * freq + t + phase) * amp
         + sin(x * freq * 1.75 - t * 1.25 + phase * 1.3) * (amp * 0.42)
         + cos(x * freq * 0.65 + t * 0.7) * (amp * 0.25);
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime * (1.28 * uSpeed);
    float boost = 1.0 + uSurge * 1.25;

    // Back translucent aqua wave
    float h1 = 0.44 + uSurge * 0.10 + waveHeight(uv.x, t, 6.2, 0.5, 0.085 * boost);
    float mask1 = 1.0 - smoothstep(h1 - 0.025, h1 + 0.015, uv.y);
    float d1 = (uv.y - h1) * 42.0;
    float crest1 = exp(-(d1 * d1));

    // Front deeper emerald caustic wave
    float h2 = 0.34 + uSurge * 0.09 + waveHeight(uv.x, -t * 1.28, 8.4, 2.1, 0.075 * boost);
    float mask2 = 1.0 - smoothstep(h2 - 0.02, h2 + 0.012, uv.y);
    float d2 = (uv.y - h2) * 52.0;
    float crest2 = exp(-(d2 * d2));

    // Animated liquid caustics inside water volume
    float c1 = noise(vec2(uv.x * 14.0 + t * 0.5, uv.y * 6.0 - t * 0.35));
    float c2 = noise(vec2(uv.x * 20.0 - t * 0.4, uv.y * 8.0 + t * 0.25));
    float caustic = pow(max(c1 * c2, 0.0001), 1.4) * 1.8;

    vec3 backCol = mix(
      vec3(0.18, 0.76, 0.68),
      vec3(0.55, 0.96, 0.88),
      clamp(uv.y / max(h1, 0.01), 0.0, 1.0)
    );
    backCol += vec3(0.45, 1.0, 0.92) * caustic * 0.32;

    vec3 frontCol = mix(
      vec3(0.06, 0.48, 0.44),
      vec3(0.24, 0.82, 0.73),
      clamp(uv.y / max(h2, 0.01), 0.0, 1.0)
    );
    frontCol += vec3(0.55, 1.0, 0.92) * caustic * 0.45;

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    col = mix(col, backCol, mask1 * 0.48);
    alpha = max(alpha, mask1 * 0.48);
    col += vec3(0.92, 1.0, 0.98) * crest1 * 0.55;
    alpha = max(alpha, crest1 * 0.55);

    col = mix(col, frontCol, mask2 * 0.72);
    alpha = max(alpha, mask2 * 0.72);
    col += vec3(1.0, 1.0, 1.0) * crest2 * 0.88;
    alpha = max(alpha, crest2 * 0.88);

    float finalAlpha = clamp(alpha, 0.0, 0.95);
    gl_FragColor = vec4(col * finalAlpha, finalAlpha);
  }
`;

export function computeTargetFrameIntervalMs(
  surge: number,
  burstActive: boolean,
  lowPowerMode: boolean,
): number {
  if (lowPowerMode) {
    return LOW_POWER_FRAME_INTERVAL_MS;
  }
  if (burstActive || surge > 0.04) {
    return BURST_FRAME_INTERVAL_MS;
  }
  return CALM_FRAME_INTERVAL_MS;
}

export function computeCanvasPixelSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  scale = 1.0,
  maxDpr = 1.25,
): [number, number] {
  const safeDpr = Math.min(Math.max(dpr || 1, 1), maxDpr) * scale;
  const w = Math.max(1, Math.round(Math.max(cssWidth, 1) * safeDpr));
  const h = Math.max(1, Math.round(Math.max(cssHeight, 1) * safeDpr));
  return [w, h];
}

export interface CompiledShaderSurface {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  canvas: HTMLCanvasElement;
  uniforms: Record<string, WebGLUniformLocation | null>;
  dispose: () => void;
}

export function createShaderSurface(
  canvas: HTMLCanvasElement,
  fragSource: string,
  uniformNames: string[],
): CompiledShaderSurface | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }
  if (!gl) return null;

  const compile = (type: number, src: string): WebGLShader | null => {
    const sh = gl!.createShader(type);
    if (!sh) return null;
    gl!.shaderSource(sh, src);
    gl!.compileShader(sh);
    if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
      gl!.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, QUAD_VERT);
  const fs = compile(gl.FRAGMENT_SHADER, fragSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const aPosLoc = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPosLoc);
  gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);

  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of uniformNames) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  return {
    gl,
    program,
    buffer,
    canvas,
    uniforms,
    dispose() {
      try {
        gl!.deleteBuffer(buffer);
        gl!.deleteProgram(program);
      } catch {
        // Ignore teardown errors on lost context
      }
    },
  };
}

export type ShaderFrameCallback = (elapsedSec: number, surge: number, dtSec: number) => void;

class UnifiedShaderScheduler {
  private callbacks = new Set<ShaderFrameCallback>();
  private rafId: number | null = null;
  private startTimeMs = 0;
  private lastDrawMs = 0;
  private surge = 0;
  private burstUntilMs = 0;
  private unsubSurge: (() => void) | null = null;
  private visibilityBound = false;

  private handleSurge = (event: SurgeEvent) => {
    this.surge = Math.min(1.5, Math.max(this.surge, event.intensity));
    this.burstUntilMs = Math.max(
      this.burstUntilMs,
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + SURGE_BURST_DURATION_MS,
    );
  };

  private handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this.stopLoop();
    } else if (this.callbacks.size > 0 && !hudStore.getState().reducedMotion) {
      this.ensureLoop();
    }
  };

  register(cb: ShaderFrameCallback): () => void {
    this.callbacks.add(cb);
    if (!this.unsubSurge) {
      this.unsubSurge = hudStore.subscribeSurge(this.handleSurge);
    }
    if (!this.visibilityBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityBound = true;
    }
    if (!hudStore.getState().reducedMotion && (typeof document === 'undefined' || !document.hidden)) {
      this.ensureLoop();
    }
    return () => {
      this.callbacks.delete(cb);
      if (this.callbacks.size === 0) {
        this.stopLoop();
        if (this.unsubSurge) {
          this.unsubSurge();
          this.unsubSurge = null;
        }
        if (this.visibilityBound && typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', this.handleVisibilityChange);
          this.visibilityBound = false;
        }
      }
    };
  }

  private ensureLoop() {
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.startTimeMs === 0) {
      this.startTimeMs = now;
    }
    this.lastDrawMs = now - CALM_FRAME_INTERVAL_MS;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop() {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (nowMs: number) => {
    this.rafId = null;
    if (this.callbacks.size === 0) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const { reducedMotion, lowPowerMode } = hudStore.getState();
    if (reducedMotion) return;

    const intervalMs = computeTargetFrameIntervalMs(
      this.surge,
      nowMs < this.burstUntilMs,
      lowPowerMode,
    );
    const deltaMs = nowMs - this.lastDrawMs;
    if (deltaMs >= intervalMs - 1.5) {
      const dtSec = Math.min(0.1, Math.max(0.008, deltaMs / 1000));
      this.lastDrawMs = nowMs;
      // Exponential decay for uSurge so wave settles smoothly over ~1.4s
      this.surge = Math.max(0, this.surge * Math.pow(0.14, dtSec));
      if (this.surge < 0.005) this.surge = 0;
      const elapsedSec = (nowMs - this.startTimeMs) / 1000;
      for (const cb of this.callbacks) {
        cb(elapsedSec, this.surge, dtSec);
      }
    }
    this.rafId = requestAnimationFrame(this.tick);
  };
}

export const shaderScheduler = new UnifiedShaderScheduler();
