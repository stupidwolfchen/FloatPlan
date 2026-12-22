import React, { useEffect, useRef, useState } from 'react';
import {
  CAPSULE_FRAG,
  WAVE_FRAG,
  computeCanvasPixelSize,
  createShaderSurface,
  resolveCapsuleThemePalette,
  shaderScheduler,
} from '../engine/shaderEngine';
import {
  resolvePriorityAccentRgb,
  useHudState,
  type PriorityAccentKey,
} from '../stores/hudStore';

interface LiquidCapsuleCanvasProps {
  priority?: PriorityAccentKey;
  progress?: number;
  mouseNorm?: { x: number; y: number };
  reduceMotion?: boolean;
  bloom?: number;
  className?: string;
}

/**
 * Low-power WebGL volumetric emerald frosted glass + priority-linked luminous rail.
 * Falls back seamlessly to a static CSS emerald gradient when prefers-reduced-motion
 * is active or WebGL is unavailable.
 */
export const LiquidCapsuleCanvas: React.FC<LiquidCapsuleCanvasProps> = ({
  priority = 'idle',
  progress = 0.42,
  mouseNorm = { x: 0.5, y: 0.5 },
  reduceMotion = false,
  bloom = 1.05,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hud = useHudState();
  const effectiveReduceMotion = reduceMotion || hud.reducedMotion;
  const [webglReady, setWebglReady] = useState(false);

  const propsRef = useRef({ priority, progress, mouseNorm, bloom });
  propsRef.current = { priority, progress, mouseNorm, bloom };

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
      const accent = resolvePriorityAccentRgb(cur.priority);
      const themeId =
        typeof document !== 'undefined'
          ? document.documentElement.getAttribute('data-theme')
          : null;
      const palette = resolveCapsuleThemePalette(themeId);
      if (uniforms.uTime) gl.uniform1f(uniforms.uTime, elapsedSec);
      if (uniforms.uRes) gl.uniform2f(uniforms.uRes, w, h);
      if (uniforms.uMouse) gl.uniform2f(uniforms.uMouse, cur.mouseNorm.x, 1.0 - cur.mouseNorm.y);
      if (uniforms.uProgress) gl.uniform1f(uniforms.uProgress, cur.progress);
      if (uniforms.uBloom) gl.uniform1f(uniforms.uBloom, cur.bloom);
      if (uniforms.uSurge) gl.uniform1f(uniforms.uSurge, surge);
      if (uniforms.uAccent) gl.uniform3f(uniforms.uAccent, accent[0], accent[1], accent[2]);
      if (uniforms.uBaseDark) gl.uniform3f(uniforms.uBaseDark, palette.baseDark[0], palette.baseDark[1], palette.baseDark[2]);
      if (uniforms.uBaseMid) gl.uniform3f(uniforms.uBaseMid, palette.baseMid[0], palette.baseMid[1], palette.baseMid[2]);
      if (uniforms.uRimTint) gl.uniform3f(uniforms.uRimTint, palette.rimTint[0], palette.rimTint[1], palette.rimTint[2]);
      if (uniforms.uRailTint) gl.uniform3f(uniforms.uRailTint, palette.railTint[0], palette.railTint[1], palette.railTint[2]);
      if (uniforms.uIsLight) gl.uniform1f(uniforms.uIsLight, palette.isLight ? 1.0 : 0.0);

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
        data-testid="liquid-capsule-fallback"
        className={`pointer-events-none absolute inset-0 rounded-[inherit] ${className}`}
        style={{
          background:
            'linear-gradient(108deg, rgba(8, 52, 46, 0.34) 0%, rgba(16, 98, 84, 0.24) 55%, rgba(16, 185, 129, 0.16) 100%)',
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="liquid-capsule-canvas"
      data-webgl-ready={webglReady ? 'true' : 'false'}
      className={`pointer-events-none absolute inset-0 w-full h-full rounded-[inherit] ${className}`}
      style={{ opacity: webglReady ? 0.92 : 0 }}
    />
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
        className={`pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden ${className}`}
        style={{
          height: `${height}px`,
          background:
            'linear-gradient(180deg, rgba(16, 185, 129, 0) 0%, rgba(16, 185, 129, 0.14) 68%, rgba(13, 148, 136, 0.24) 100%)',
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
      style={{ height: `${height}px`, opacity: webglReady ? 0.88 : 0 }}
    />
  );
};
