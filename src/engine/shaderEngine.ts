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

    // Deep volumetric jade glass body
    vec3 jadeDark = vec3(0.018, 0.135, 0.125);
    vec3 jadeMid  = vec3(0.042, 0.285, 0.245);
    vec3 jadeEdge = mix(vec3(0.095, 0.46, 0.39), uAccent, 0.22);

    float caustic = noise(vec2(uv.x * 6.5 - t * 0.42, uv.y * 2.8 + sin(uv.x * 5.0 + t * 0.55) * 0.35));
    float caustic2 = noise(vec2(uv.x * 11.0 + t * 0.32, uv.y * 4.0));
    vec3 col = mix(jadeDark, jadeMid, smoothstep(0.1, 0.95, uv.x * 0.55 + caustic * 0.55));
    col += jadeEdge * pow(caustic * caustic2, 1.5) * 0.42;

    // Interactive cursor specular glass sheen
    float dMouse = length((uv - uMouse) * vec2(2.8, 1.0));
    col += mix(vec3(0.32, 0.95, 0.84), uAccent, 0.25) * exp(-dMouse * 4.5) * 0.22;

    // Fresnel top & bottom curved glass rim specular
    float topRim = smoothstep(0.76, 1.0, uv.y);
    float botRim = smoothstep(0.24, 0.0, uv.y);
    col += vec3(0.72, 1.0, 0.95) * pow(topRim, 2.6) * 0.28;
    col += mix(vec3(0.22, 0.90, 0.78), uAccent, 0.32) * pow(botRim, 2.2) * 0.20;

    // Bottom luminous energy rail (y ~ 0.13)
    float railY = 0.13;
    float pad = 0.055;
    float inRail = smoothstep(pad - 0.01, pad, uv.x) * (1.0 - smoothstep(1.0 - pad, 1.0 - pad + 0.01, uv.x));
    float dy = abs(uv.y - railY);

    vec3 railTint = mix(vec3(0.28, 0.98, 0.84), uAccent, 0.48);

    // Subtle track line
    float track = exp(-dy * 95.0) * inRail;
    col += railTint * track * 0.26;

    // Progress lit beam
    float progX = mix(pad, 1.0 - pad, clamp(uProgress, 0.12, 0.96));
    float inProg = inRail * (1.0 - smoothstep(progX - 0.01, progX + 0.01, uv.x));
    float beamCore = exp(-dy * 80.0) * inProg;
    float beamHalo = exp(-dy * 18.0) * inProg;
    col += railTint * beamHalo * 0.36 * uBloom;
    col += mix(vec3(0.84, 1.0, 0.96), uAccent, 0.22) * beamCore * 0.82 * uBloom;

    // Gliding comet orb sweeping continuously along rail
    float cometX = mix(pad, 1.0 - pad, fract(t * 0.26));
    vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    float dComet = length((uv - vec2(cometX, railY)) * aspect);
    float cometBloom = exp(-dComet * 10.5) * 0.88 + exp(-dComet * 36.0) * 1.25;
    col += mix(vec3(0.42, 1.0, 0.90), uAccent, 0.35) * cometBloom * uBloom;

    // Anchor progress orb with breathing halo
    float dOrb = length((uv - vec2(progX, railY)) * aspect);
    float pulse = 0.85 + 0.20 * sin(t * 3.4) + uSurge * 0.65;
    float orbGlow = (exp(-dOrb * 12.0) * 0.82 + exp(-dOrb * 42.0) * 1.35) * pulse;
    col += mix(vec3(0.65, 1.0, 0.94), uAccent, 0.25) * orbGlow * uBloom;

    // Silky circular glowing micro-stardust motes along lower rail
    vec2 starGrid = vec2(uv.x * 26.0 - t * 0.85, uv.y * 5.0);
    vec2 starId = floor(starGrid);
    vec2 starF = fract(starGrid) - 0.5;
    float starRnd = hash(starId);
    if (starRnd > 0.82 && uv.y < 0.46) {
      vec2 jitter = vec2(hash(starId + 7.1) - 0.5, hash(starId + 13.7) - 0.5) * 0.45;
      float dStar = length(starF - jitter);
      float dotGlow = exp(-dStar * 14.0);
      float tw = 0.4 + 0.6 * sin(t * 4.2 + starRnd * 80.0);
      col += vec3(0.75, 1.0, 0.95) * dotGlow * tw * 0.65 * uBloom;
    }

    gl_FragColor = vec4(col, 0.88);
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

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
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
      premultipliedAlpha: false,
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
