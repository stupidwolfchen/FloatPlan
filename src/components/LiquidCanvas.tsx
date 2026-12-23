import React, { useEffect, useRef, useState } from 'react';
import {
  CAPSULE_FRAG,
  WAVE_FRAG,
  computeCanvasPixelSize,
  computeFlowTier,
  createShaderSurface,
  resolveCapsuleStyleCode,
  resolveCapsuleThemePalette,
  shaderScheduler,
} from '../engine/shaderEngine';
import {
  hudStore,
  resolvePriorityAccentRgb,
  useHudState,
  type PriorityAccentKey,
} from '../stores/hudStore';
import type { CapsuleShaderStyle } from '../lib/appearance';

export interface CapsuleAiVisualMode {
  running: number;
  alert: number;
}

export interface SoundVisualSignal {
  kindCode: 0 | 1 | 2 | 3;
  energy: number;
}

interface LiquidCapsuleCanvasProps {
  priority?: PriorityAccentKey;
  progress?: number;
  mouseNorm?: { x: number; y: number };
  reduceMotion?: boolean;
  bloom?: number;
  styleId?: CapsuleShaderStyle;
  hovered?: boolean;
  radiusPx?: number;
  todayFocusedSec?: number;
  aiVisualMode?: CapsuleAiVisualMode;
  soundReactive?: boolean;
  sampleSoundSignal?: () => SoundVisualSignal;
  /** Optional canvas surface opacity (0.2..1), defaults to 0.94 so live preview reflects capsuleOpacity. */
  surfaceOpacity?: number;
  className?: string;
}

function dampAlpha(lambda: number, dtSec: number): number {
  return 1 - Math.exp(-lambda * Math.max(0.001, dtSec));
}

/**
 * Low-power WebGL volumetric glass capsule + 4 orthogonal optical material styles.
 * Uses in-frame exponential damping (zero React re-renders) and falls back cleanly
 * to a style-matched static CSS gradient when reduced-motion is active or WebGL is unavailable.
 */
export const LiquidCapsuleCanvas: React.FC<LiquidCapsuleCanvasProps> = ({
  priority = 'idle',
  progress = 0.42,
  mouseNorm,
  reduceMotion = false,
  bloom = 1.05,
  styleId,
  hovered = false,
  radiusPx = 13,
  todayFocusedSec = 0,
  aiVisualMode,
  soundReactive = true,
  sampleSoundSignal,
  surfaceOpacity = 0.94,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hud = useHudState();
  const effectiveReduceMotion = reduceMotion || hud.reducedMotion;
  const [webglReady, setWebglReady] = useState(false);

  const propsRef = useRef({
    priority,
    progress,
    mouseNorm,
    bloom,
    styleId,
    hovered,
    radiusPx,
    todayFocusedSec,
    aiVisualMode,
    soundReactive,
    sampleSoundSignal,
  });
  propsRef.current = {
    priority,
    progress,
    mouseNorm,
    bloom,
    styleId,
    hovered,
    radiusPx,
    todayFocusedSec,
    aiVisualMode,
    soundReactive,
    sampleSoundSignal,
  };

  useEffect(() => {
    if (effectiveReduceMotion) {
      setWebglReady(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    const surface = createShaderSurface(canvas, CAPSULE_FRAG, [
      'uTime',
      'uRes',
      'uMouse',
      'uProgress',
      'uBloom',
      'uSurge',
      'uAccent',
      'uBaseDark',
      'uBaseMid',
      'uRimTint',
      'uRailTint',
      'uIsLight',
      'uStyle',
      'uRadiusPx',
      'uHover',
      'uRipple0',
      'uRipple1',
      'uFlowTier',
      'uSoundKind',
      'uSoundEnergy',
      'uAiMode',
      'uDash',
    ]);
    if (!surface) {
      setWebglReady(false);
      return;
    }

    // Frame-local damped optical state (zero React setState / zero allocations)
    const initAccent = resolvePriorityAccentRgb(propsRef.current.priority);
    let smoothMouseX = 0.5;
    let smoothMouseY = 0.5;
    let smoothAccentR = initAccent[0];
    let smoothAccentG = initAccent[1];
    let smoothAccentB = initAccent[2];
    let smoothProgress = propsRef.current.progress;
    let smoothHover = propsRef.current.hovered ? 1.0 : 0.0;
    let smoothFlowTier = computeFlowTier(propsRef.current.todayFocusedSec);
    let smoothAiRun = propsRef.current.aiVisualMode?.running ?? 0;
    let smoothAiAlert = propsRef.current.aiVisualMode?.alert ?? 0;
    let smoothSoundEnergy = 0;
    let hasDrawnFirstFrame = false;

    const { gl, uniforms } = surface;
    const renderFrame = (elapsedSec: number, surge: number, dtSec: number): boolean => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 1.25);
      const [w, h] = computeCanvasPixelSize(
        rect.width,
        rect.height,
        window.devicePixelRatio || 1,
        1.0,
        1.25,
      );
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(surface.program);

      const cur = propsRef.current;
      const ptr = cur.mouseNorm
        ? { x: cur.mouseNorm.x, y: cur.mouseNorm.y, inside: true }
        : hudStore.getCapsulePointer();
      const targetMouseX = ptr.inside ? ptr.x : 0.5;
      const targetMouseY = ptr.inside ? ptr.y : 0.5;
      const kMouse = dampAlpha(10.0, dtSec);
      smoothMouseX += (targetMouseX - smoothMouseX) * kMouse;
      smoothMouseY += (targetMouseY - smoothMouseY) * kMouse;

      const targetAccent = resolvePriorityAccentRgb(cur.priority);
      const kAccent = dampAlpha(7.5, dtSec); // ~400ms smooth color transition
      smoothAccentR += (targetAccent[0] - smoothAccentR) * kAccent;
      smoothAccentG += (targetAccent[1] - smoothAccentG) * kAccent;
      smoothAccentB += (targetAccent[2] - smoothAccentB) * kAccent;

      const kProg = dampAlpha(6.0, dtSec);
      smoothProgress += (cur.progress - smoothProgress) * kProg;

      const targetHover = cur.hovered || ptr.inside ? 1.0 : 0.0;
      const kHover = dampAlpha(10.0, dtSec);
      smoothHover += (targetHover - smoothHover) * kHover;

      const targetFlow = computeFlowTier(cur.todayFocusedSec);
      smoothFlowTier += (targetFlow - smoothFlowTier) * dampAlpha(4.0, dtSec);

      const targetAiRun = cur.aiVisualMode?.running ?? 0;
      const targetAiAlert = cur.aiVisualMode?.alert ?? 0;
      const kAi = dampAlpha(6.0, dtSec);
      smoothAiRun += (targetAiRun - smoothAiRun) * kAi;
      smoothAiAlert += (targetAiAlert - smoothAiAlert) * kAi;

      let soundKind = 0;
      let targetSoundEnergy = 0;
      if (cur.soundReactive && cur.sampleSoundSignal) {
        const sig = cur.sampleSoundSignal();
        soundKind = sig.kindCode;
        targetSoundEnergy = sig.energy;
      }
      smoothSoundEnergy += (targetSoundEnergy - smoothSoundEnergy) * dampAlpha(8.0, dtSec);

      const docEl = typeof document !== 'undefined' ? document.documentElement : null;
      const presetId = docEl ? docEl.getAttribute('data-preset') : null;
      const themeMode = docEl ? (docEl.getAttribute('data-theme') || docEl.getAttribute('data-theme-mode')) : null;
      const activeStyle = cur.styleId ?? docEl?.dataset.capsuleStyle ?? 'jade';
      const palette = resolveCapsuleThemePalette(presetId, themeMode);
      const styleCode = resolveCapsuleStyleCode(activeStyle);

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const [r0, r1] = hudStore.getCapsuleRipples();
      const r0Age = (nowMs - r0.t0Ms) / 1000;
      const r1Age = (nowMs - r1.t0Ms) / 1000;
      const dashProgress = hudStore.getCompletionDashProgress(nowMs);

      if (uniforms.uTime) gl.uniform1f(uniforms.uTime, elapsedSec);
      if (uniforms.uRes) gl.uniform2f(uniforms.uRes, w, h);
      if (uniforms.uMouse) gl.uniform2f(uniforms.uMouse, smoothMouseX, 1.0 - smoothMouseY);
      if (uniforms.uProgress) gl.uniform1f(uniforms.uProgress, smoothProgress);
      if (uniforms.uBloom) gl.uniform1f(uniforms.uBloom, cur.bloom);
      if (uniforms.uSurge) gl.uniform1f(uniforms.uSurge, surge);
      if (uniforms.uAccent) gl.uniform3f(uniforms.uAccent, smoothAccentR, smoothAccentG, smoothAccentB);
      if (uniforms.uBaseDark) gl.uniform3f(uniforms.uBaseDark, palette.baseDark[0], palette.baseDark[1], palette.baseDark[2]);
      if (uniforms.uBaseMid) gl.uniform3f(uniforms.uBaseMid, palette.baseMid[0], palette.baseMid[1], palette.baseMid[2]);
      if (uniforms.uRimTint) gl.uniform3f(uniforms.uRimTint, palette.rimTint[0], palette.rimTint[1], palette.rimTint[2]);
      if (uniforms.uRailTint) gl.uniform3f(uniforms.uRailTint, palette.railTint[0], palette.railTint[1], palette.railTint[2]);
      if (uniforms.uIsLight) gl.uniform1f(uniforms.uIsLight, palette.isLight ? 1.0 : 0.0);
      if (uniforms.uStyle) gl.uniform1f(uniforms.uStyle, styleCode);
      if (uniforms.uRadiusPx) gl.uniform1f(uniforms.uRadiusPx, cur.radiusPx * dpr);
      if (uniforms.uHover) gl.uniform1f(uniforms.uHover, smoothHover);
      if (uniforms.uRipple0) gl.uniform4f(uniforms.uRipple0, r0.x, 1.0 - r0.y, r0Age, r0.strength);
      if (uniforms.uRipple1) gl.uniform4f(uniforms.uRipple1, r1.x, 1.0 - r1.y, r1Age, r1.strength);
      if (uniforms.uFlowTier) gl.uniform1f(uniforms.uFlowTier, smoothFlowTier);
      if (uniforms.uSoundKind) gl.uniform1f(uniforms.uSoundKind, soundKind);
      if (uniforms.uSoundEnergy) gl.uniform1f(uniforms.uSoundEnergy, smoothSoundEnergy);
      if (uniforms.uAiMode) gl.uniform2f(uniforms.uAiMode, smoothAiRun, smoothAiAlert);
      if (uniforms.uDash) gl.uniform1f(uniforms.uDash, dashProgress);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return true;
    };

    // Draw frame 0 synchronously before revealing the canvas so fallback -> WebGL never flashes empty
    if (renderFrame(0, 0, 1 / 60)) {
      hasDrawnFirstFrame = true;
      setWebglReady(true);
    }

    const unregister = shaderScheduler.register((elapsedSec, surge, dtSec) => {
      const drew = renderFrame(elapsedSec, surge, dtSec);
      if (drew && !hasDrawnFirstFrame) {
        hasDrawnFirstFrame = true;
        setWebglReady(true);
      }
    });

    return () => {
      unregister();
      surface.dispose();
    };
  }, [effectiveReduceMotion]);

  if (effectiveReduceMotion) {
    return (
      <div
        aria-hidden="true"
        data-testid="liquid-capsule-fallback"
        data-capsule-style={styleId}
        className={`fp-capsule-fallback pointer-events-none absolute inset-0 rounded-[inherit] ${className}`}
      />
    );
  }

  return (
    <>
      {!webglReady && (
        <div
          aria-hidden="true"
          data-capsule-style={styleId}
          className={`fp-capsule-fallback pointer-events-none absolute inset-0 rounded-[inherit] ${className}`}
        />
      )}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="liquid-capsule-canvas"
        data-webgl-ready={webglReady ? 'true' : 'false'}
        className={`pointer-events-none absolute inset-0 w-full h-full rounded-[inherit] ${className}`}
        style={{ opacity: webglReady ? Math.max(0.2, Math.min(1, surfaceOpacity)) : 0 }}
      />
    </>
  );
};

interface LiquidWaveCanvasProps {
  height?: number;
  speed?: number;
  reduceMotion?: boolean;
  className?: string;
}

/**
 * Volumetric fluid caustics double water wave mounted along the bottom edge of
 * Quick Capture, Today Journal, and Weekly Workbench cards.
 * Renders at 0.75x backing scale and pauses automatically when hidden.
 */
export const LiquidWaveCanvas: React.FC<LiquidWaveCanvasProps> = ({
  height = 44,
  speed = 1.0,
  reduceMotion = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hud = useHudState();
  const effectiveReduceMotion = reduceMotion || hud.reducedMotion;
  const [webglReady, setWebglReady] = useState(false);

  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    if (effectiveReduceMotion) {
      setWebglReady(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    const surface = createShaderSurface(canvas, WAVE_FRAG, [
      'uTime',
      'uRes',
      'uSurge',
      'uSpeed',
    ]);
    if (!surface) {
      setWebglReady(false);
      return;
    }
    setWebglReady(true);

    const { gl, uniforms } = surface;
    const unregister = shaderScheduler.register((elapsedSec, surge) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const [w, h] = computeCanvasPixelSize(
        rect.width,
        rect.height,
        window.devicePixelRatio || 1,
        0.75,
        1.25,
      );
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(surface.program);
      if (uniforms.uTime) gl.uniform1f(uniforms.uTime, elapsedSec);
      if (uniforms.uRes) gl.uniform2f(uniforms.uRes, w, h);
      if (uniforms.uSurge) gl.uniform1f(uniforms.uSurge, surge);
      if (uniforms.uSpeed) gl.uniform1f(uniforms.uSpeed, speedRef.current);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    });

    return () => {
      unregister();
      surface.dispose();
    };
  }, [effectiveReduceMotion]);

  if (effectiveReduceMotion) {
    return (
      <div
        aria-hidden="true"
        data-testid="liquid-wave-fallback"
        className={`pointer-events-none absolute inset-x-0 bottom-0 ${className}`}
        style={{
          height: `${height}px`,
          background:
            'linear-gradient(180deg, rgba(20, 184, 166, 0) 0%, rgba(20, 184, 166, 0.10) 60%, rgba(16, 185, 129, 0.22) 100%)',
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="liquid-wave-canvas"
      data-webgl-ready={webglReady ? 'true' : 'false'}
      className={`pointer-events-none absolute inset-x-0 bottom-0 w-full ${className}`}
      style={{
        height: `${height}px`,
        opacity: webglReady ? 0.78 : 0,
      }}
    />
  );
};
