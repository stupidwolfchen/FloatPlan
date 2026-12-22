import { hudStore, type SurgeEvent } from '../stores/hudStore';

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
 * Volumetric emerald frosted glass capsule with:
 * - Subtle dual-layer liquid caustics inside jade glass body
 * - Interactive cursor specular sheen
 * - Fresnel top/bottom rim highlights
 * - Priority-linked bottom luminous rail + gliding comet orb + circular stardust
 */
export interface CapsuleThemeShaderPalette {
  baseDark: [number, number, number];
  baseMid: [number, number, number];
  rimTint: [number, number, number];
  railTint: [number, number, number];
  isLight: boolean;
}

const CAPSULE_THEME_PALETTES: Record<string, CapsuleThemeShaderPalette> = {
  // 4 Light Themes (high-luminance frosted porcelain/crystal glass for dark high-contrast ink)
  'apple-light': {
    baseDark: [0.955, 0.949, 0.933],
    baseMid: [0.902, 0.892, 0.870],
    rimTint: [0.145, 0.388, 0.922],
    railTint: [0.145, 0.388, 0.922],
    isLight: true,
  },
  'silver-mist': {
    baseDark: [0.949, 0.965, 0.984],
    baseMid: [0.875, 0.910, 0.950],
    rimTint: [0.000, 0.443, 0.890],
    railTint: [0.000, 0.443, 0.890],
    isLight: true,
  },
  'warm-paper': {
    baseDark: [0.969, 0.953, 0.910],
    baseMid: [0.918, 0.886, 0.820],
    rimTint: [0.059, 0.463, 0.431],
    railTint: [0.059, 0.463, 0.431],
    isLight: true,
  },
  'celadon-light': {
    baseDark: [0.925, 0.961, 0.949],
    baseMid: [0.850, 0.918, 0.895],
    rimTint: [0.051, 0.580, 0.533],
    railTint: [0.051, 0.580, 0.533],
    isLight: true,
  },
  // 4 Dark Themes (deep volumetric glass tuned for >10:1 light text readability)
  graphite: {
    baseDark: [0.105, 0.105, 0.125],
    baseMid: [0.175, 0.178, 0.212],
    rimTint: [0.376, 0.647, 0.980],
    railTint: [0.376, 0.647, 0.980],
    isLight: false,
  },
  'apple-dark': {
    baseDark: [0.055, 0.062, 0.086],
    baseMid: [0.115, 0.135, 0.188],
    rimTint: [0.220, 0.630, 1.000],
    railTint: [0.040, 0.518, 1.000],
    isLight: false,
  },
  obsidian: {
    baseDark: [0.062, 0.092, 0.152],
    baseMid: [0.108, 0.175, 0.278],
    rimTint: [0.220, 0.741, 0.973],
    railTint: [0.220, 0.741, 0.973],
    isLight: false,
  },
  forest: {
    baseDark: [0.024, 0.118, 0.108],
    baseMid: [0.052, 0.228, 0.198],
    rimTint: [0.204, 0.827, 0.600],
    railTint: [0.176, 0.831, 0.749],
    isLight: false,
  },
};

export function resolveCapsuleThemePalette(themeId?: string | null): CapsuleThemeShaderPalette {
  if (themeId && CAPSULE_THEME_PALETTES[themeId]) {
    return CAPSULE_THEME_PALETTES[themeId];
  }
  return CAPSULE_THEME_PALETTES.forest;
}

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

  void main() {
    vec2 uv = vUv;
    float t = uTime;

    // 1. Gem-Liquid dual-layer organic caustics with center readability protection band
    float caustic = noise(vec2(uv.x * 5.8 - t * 0.45, uv.y * 2.6 + sin(uv.x * 4.5 + t * 0.60) * 0.35));
    float caustic2 = noise(vec2(uv.x * 11.5 + t * 0.36, uv.y * 4.2 - cos(uv.x * 3.8 - t * 0.40) * 0.28));
    vec3 col = mix(uBaseDark, uBaseMid, smoothstep(0.06, 0.94, uv.x * 0.48 + caustic * 0.52));

    float centerGuard = 1.0 - smoothstep(0.0, 0.34, abs(uv.y - 0.54)) * 0.42;
    float causticEnergy = pow(max(caustic * caustic2, 0.0001), 1.42);
    if (uIsLight > 0.5) {
      // Luminous porcelain-crystal refraction (keeps dark ink WCAG AAA crisp)
      col = mix(col, mix(vec3(1.0), uRimTint, 0.24), causticEnergy * 0.36);
    } else {
      // Deep volumetric gem-liquid emerald/sapphire caustics
      col += mix(uBaseMid * 1.65, uRimTint, 0.48) * causticEnergy * 0.44 * (0.68 + 0.32 * (1.0 - centerGuard));
    }

    // 2. Interactive cursor optical specular glass sheen
    float dMouse = length((uv - uMouse) * vec2(2.7, 1.0));
    if (uIsLight > 0.5) {
      col = mix(col, mix(vec3(1.0), uRimTint, 0.22), exp(-dMouse * 4.0) * 0.38);
    } else {
      col += mix(uRimTint, mix(vec3(0.85, 0.98, 1.0), uAccent, 0.35), 0.32) * exp(-dMouse * 4.1) * 0.26;
    }

    // 3. Prismatic chromatic rim dispersion (strictly outer edges so text band stays crisp)
    float topRim = pow(smoothstep(0.87, 1.0, uv.y), 2.5);
    float botRim = pow(smoothstep(0.21, 0.0, uv.y), 2.2);
    float sideRim = pow(smoothstep(0.92, 1.0, abs(uv.x - 0.5) * 2.0), 2.2);
    vec3 prism = vec3(
      0.55 + 0.45 * sin(uv.x * 8.0 + t * 1.1),
      0.75 + 0.25 * sin(uv.x * 8.0 + t * 1.1 + 2.0),
      0.85 + 0.15 * sin(uv.x * 8.0 + t * 1.1 + 4.0)
    );
    if (uIsLight > 0.5) {
      col = mix(col, mix(vec3(1.0), prism * uRimTint + 0.35, 0.45), (topRim * 0.72 + sideRim * 0.45) * 0.36);
      col = mix(col, mix(uBaseMid, uRimTint, 0.36), botRim * 0.30);
    } else {
      col += mix(uRimTint, prism, 0.42) * (topRim * 0.62 + sideRim * 0.55) * 0.38;
      col += mix(uRailTint, uAccent, 0.25) * botRim * 0.30;
    }

    // 4. Bottom luminous fluid comet energy rail (y ~ 0.12)
    float railY = 0.12;
    float pad = 0.055;
    float inRail = smoothstep(pad - 0.01, pad, uv.x) * (1.0 - smoothstep(1.0 - pad, 1.0 - pad + 0.01, uv.x));
    float dy = abs(uv.y - railY);
    vec3 railCol = mix(uRailTint, uAccent, 0.22);

    // Track line
    float track = exp(-dy * 88.0) * inRail;
    if (uIsLight > 0.5) {
      col = mix(col, railCol, track * 0.32);
    } else {
      col += railCol * track * 0.34;
    }

    // Progress lit beam
    float progX = mix(pad, 1.0 - pad, clamp(uProgress, 0.12, 0.96));
    float inProg = inRail * (1.0 - smoothstep(progX - 0.01, progX + 0.01, uv.x));
    float beamCore = exp(-dy * 72.0) * inProg;
    float beamHalo = exp(-dy * 18.0) * inProg;
    if (uIsLight > 0.5) {
      col = mix(col, railCol, clamp(beamHalo * 0.28 + beamCore * 0.84, 0.0, 0.90));
    } else {
      col += railCol * beamHalo * 0.44 * uBloom;
      col += mix(vec3(0.90, 0.99, 1.0), railCol, 0.32) * beamCore * 0.90 * uBloom;
    }

    // Gliding comet orb with luminous fluid tail
    float cometX = mix(pad, 1.0 - pad, fract(t * (0.24 + uSurge * 0.18)));
    vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    float dComet = length((uv - vec2(cometX, railY)) * aspect);
    float tailDist = cometX - uv.x;
    float cometTail = step(0.0, tailDist) * exp(-tailDist * 11.5) * exp(-dy * 26.0) * inRail;
    if (uIsLight > 0.5) {
      float cometMask = clamp(cometTail * 0.65 + exp(-dComet * 10.0) * 0.48 + exp(-dComet * 32.0) * 0.90, 0.0, 0.94);
      col = mix(col, mix(railCol, vec3(1.0), 0.35), cometMask);
    } else {
      float cometBloom = cometTail * 0.85 + exp(-dComet * 10.0) * 0.80 + exp(-dComet * 34.0) * 1.25;
      col += mix(railCol, vec3(0.92, 1.0, 0.98), 0.38) * cometBloom * uBloom;
    }

    // Anchor progress orb with breathing halo
    float dOrb = length((uv - vec2(progX, railY)) * aspect);
    float pulse = 0.88 + 0.22 * sin(t * 3.4) + uSurge * 0.72;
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

    // 5. Ripple Surge Wave Sweep (sweeps across capsule on morph / completion / click)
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
