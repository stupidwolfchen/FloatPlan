import { useEffect, useRef, useState } from 'react';
import { shaderScheduler } from '../engine/shaderEngine';
import { hudStore } from '../stores/hudStore';

export type MascotSpringImpulse = 'hover' | 'pat' | 'celebrate' | 'feed';

export interface MascotSpringPose {
  /** Vertical offset in px (negative = leaping upward). */
  y: number;
  /** Horizontal micro-shift in px (follows cursor subtly). */
  x: number;
  /** Horizontal scale (volume-conserving squash & stretch). */
  scaleX: number;
  /** Vertical scale (volume-conserving squash & stretch). */
  scaleY: number;
  /** Tilt angle in degrees. */
  rot: number;
  /** Contact caustic glow scale beneath the droplet on the capsule rim. */
  glowScale: number;
  /** Contact caustic glow opacity (dims smoothly as the droplet leaps up). */
  glowOpacity: number;
}

export interface SpringChannel {
  value: number;
  velocity: number;
  target: number;
}

export interface MascotSpringCore {
  y: SpringChannel;
  x: SpringChannel;
  squash: SpringChannel;
  rot: SpringChannel;
  pressed: boolean;
  celebratingUntilMs: number;
}

const DEFAULT_POSE: MascotSpringPose = {
  y: 0,
  x: 0,
  scaleX: 1,
  scaleY: 1,
  rot: 0,
  glowScale: 1,
  glowOpacity: 0.72,
};

export function createMascotSpringCore(): MascotSpringCore {
  return {
    y: { value: 0, velocity: 0, target: 0 },
    x: { value: 0, velocity: 0, target: 0 },
    squash: { value: 0, velocity: 0, target: 0 },
    rot: { value: 0, velocity: 0, target: 0 },
    pressed: false,
    celebratingUntilMs: 0,
  };
}

/**
 * Semi-implicit Euler second-order damped spring integrator.
 * Clamps dt to <= 40ms so background tab resumes never explode.
 */
export function stepSpringChannel(
  ch: SpringChannel,
  stiffness: number,
  damping: number,
  dtSec: number,
): void {
  const dt = Math.min(0.04, Math.max(0.001, dtSec));
  const force = (ch.target - ch.value) * stiffness;
  ch.velocity = (ch.velocity + force * dt) * Math.exp(-damping * dt);
  ch.value += ch.velocity * dt;
}

export function applyMascotImpulse(
  core: MascotSpringCore,
  kind: MascotSpringImpulse,
  nowMs: number = Date.now(),
): void {
  if (kind === 'hover') {
    core.y.velocity -= 62;
    core.squash.velocity += 2.6;
    core.rot.velocity += 28;
    hudStore.triggerSurge(0.18, 'manual');
  } else if (kind === 'pat') {
    core.y.velocity -= 115;
    core.squash.value = -0.18;
    core.squash.velocity += 4.2;
    core.rot.velocity -= 82;
    hudStore.triggerSurge(0.38, 'manual');
  } else if (kind === 'feed') {
    core.y.velocity -= 145;
    core.squash.value = -0.22;
    core.squash.velocity += 5.4;
    core.rot.velocity += 95;
    core.celebratingUntilMs = Math.max(core.celebratingUntilMs, nowMs + 1200);
    hudStore.triggerSurge(0.75, 'feed');
  } else if (kind === 'celebrate') {
    core.y.velocity -= 210;
    core.squash.value = -0.24;
    core.squash.velocity += 6.8;
    core.rot.velocity += 130;
    core.celebratingUntilMs = Math.max(core.celebratingUntilMs, nowMs + 1500);
    hudStore.triggerSurge(1.0, 'complete');
  }
}

export function evaluateMascotPose(
  core: MascotSpringCore,
  elapsedSec: number,
  dtSec: number,
  opts: {
    calm?: boolean;
    sleepy?: boolean;
    baseTiltDeg?: number;
    lookX?: number;
    lookY?: number;
    nowMs?: number;
  } = {},
): MascotSpringPose {
  const calm = Boolean(opts.calm);
  const sleepy = Boolean(opts.sleepy);
  const baseTiltDeg = opts.baseTiltDeg ?? 0;
  const lookX = opts.lookX ?? 0;
  const nowMs = opts.nowMs ?? Date.now();
  const inCelebrate = nowMs < core.celebratingUntilMs;

  // Organic soft-body liquid jelly breathing (volume-conserving)
  const breathFreq = sleepy ? 1.15 : calm ? 1.55 : 2.35;
  const breathAmp = sleepy ? 0.018 : calm ? 0.024 : 0.042;
  const breathWave = Math.sin(elapsedSec * breathFreq);
  const secondaryWave = Math.sin(elapsedSec * (breathFreq * 1.85) + 0.9) * 0.32;
  const floatBob = sleepy
    ? Math.sin(elapsedSec * 1.15) * 0.8 + 1.4
    : calm
      ? Math.sin(elapsedSec * 1.55) * 1.2
      : Math.sin(elapsedSec * 2.35 - 0.5) * 2.4;

  // Targets driven by pointer-down squish vs celebration vs idle breathing
  if (core.pressed) {
    core.y.target = 2.6;
    core.squash.target = -0.21;
    core.rot.target = baseTiltDeg * 0.4;
  } else if (inCelebrate) {
    const hopWave = Math.abs(Math.sin(elapsedSec * 7.8));
    core.y.target = -5.5 - hopWave * 4.5;
    core.squash.target = (hopWave - 0.45) * 0.22;
    core.rot.target = baseTiltDeg + Math.sin(elapsedSec * 9.2) * 8.5;
  } else {
    core.y.target = floatBob;
    core.squash.target = (breathWave + secondaryWave) * breathAmp;
    core.rot.target = baseTiltDeg + lookX * 7.5 + Math.sin(elapsedSec * 1.4) * (calm ? 1.0 : 2.4);
  }
  core.x.target = lookX * 3.0;

  // Second-order soft-body spring integration
  stepSpringChannel(core.y, 195, 7.2, dtSec);
  stepSpringChannel(core.x, 140, 8.5, dtSec);
  stepSpringChannel(core.squash, 220, 6.4, dtSec);
  stepSpringChannel(core.rot, 165, 6.8, dtSec);

  // Clamp squash so volume stays physically believable (scaleX * scaleY ~ 1)
  const s = Math.max(-0.26, Math.min(0.28, core.squash.value));
  const scaleY = 1 + s;
  const scaleX = 1 / Math.max(0.74, Math.min(1.28, scaleY));
  const clampedY = Math.max(-20, Math.min(6, core.y.value));

  // Contact caustic glow scales inversely with jump height
  const liftNorm = Math.max(0, Math.min(1, -clampedY / 16));
  const glowScale = Math.max(0.55, 1.0 - liftNorm * 0.36 + (scaleX - 1) * 0.65);
  const glowOpacity = Math.max(0.24, 0.76 - liftNorm * 0.42);

  return {
    y: Math.round(clampedY * 100) / 100,
    x: Math.round(core.x.value * 100) / 100,
    scaleX: Math.round(scaleX * 1000) / 1000,
    scaleY: Math.round(scaleY * 1000) / 1000,
    rot: Math.round(core.rot.value * 100) / 100,
    glowScale: Math.round(glowScale * 1000) / 1000,
    glowOpacity: Math.round(glowOpacity * 1000) / 1000,
  };
}

export interface UseMascotSpringOptions {
  enabled: boolean;
  reduceMotion?: boolean;
  calm?: boolean;
  sleepy?: boolean;
  baseTiltDeg?: number;
}

/**
 * Drives the 3D crystal water-drop mascot using the shared low-power shaderScheduler
 * (zero extra RAF loops; 30fps calm / 60fps burst on impulses; auto-pauses when hidden).
 */
export function useMascotSpring({
  enabled,
  reduceMotion = false,
  calm = false,
  sleepy = false,
  baseTiltDeg = 0,
}: UseMascotSpringOptions) {
  const [pose, setPose] = useState<MascotSpringPose>(DEFAULT_POSE);
  const coreRef = useRef<MascotSpringCore>(createMascotSpringCore());
  const lookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const optsRef = useRef({ calm, sleepy, baseTiltDeg });
  optsRef.current = { calm, sleepy, baseTiltDeg };

  useEffect(() => {
    if (!enabled || reduceMotion) {
      setPose({ ...DEFAULT_POSE, rot: baseTiltDeg });
      return;
    }
    let lastElapsed = -1;
    const unregister = shaderScheduler.register((elapsedSec) => {
      const dt = lastElapsed < 0 ? 1 / 30 : Math.max(0.008, elapsedSec - lastElapsed);
      lastElapsed = elapsedSec;
      const next = evaluateMascotPose(coreRef.current, elapsedSec, dt, {
        calm: optsRef.current.calm,
        sleepy: optsRef.current.sleepy,
        baseTiltDeg: optsRef.current.baseTiltDeg,
        lookX: lookRef.current.x,
        lookY: lookRef.current.y,
      });
      setPose(next);
    });
    return unregister;
  }, [enabled, reduceMotion, baseTiltDeg]);

  const impulse = (kind: MascotSpringImpulse) => {
    if (reduceMotion) return;
    applyMascotImpulse(coreRef.current, kind);
  };

  const setPressed = (pressed: boolean) => {
    if (reduceMotion) return;
    const prev = coreRef.current.pressed;
    coreRef.current.pressed = pressed;
    if (prev && !pressed) {
      // Snap upward cleanly on release
      coreRef.current.y.velocity -= 75;
      coreRef.current.squash.velocity += 3.2;
    }
  };

  const setLook = (xNorm: number, yNorm: number) => {
    lookRef.current = {
      x: Math.max(-1, Math.min(1, xNorm)),
      y: Math.max(-1, Math.min(1, yNorm)),
    };
  };

  return { pose, impulse, setPressed, setLook };
}
