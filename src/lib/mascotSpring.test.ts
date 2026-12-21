import { describe, expect, it } from 'vitest';
import {
  applyMascotImpulse,
  createMascotSpringCore,
  evaluateMascotPose,
} from './mascotSpring';

describe('mascotSpring', () => {
  it('preserves approximate volume (scaleX * scaleY ~ 1) during soft-body breathing', () => {
    const core = createMascotSpringCore();
    let pose = evaluateMascotPose(core, 0.5, 1 / 30, { calm: false });
    for (let i = 1; i <= 15; i += 1) {
      pose = evaluateMascotPose(core, 0.5 + i / 30, 1 / 30, { calm: false });
      expect(pose.scaleX * pose.scaleY).toBeCloseTo(1, 2);
      expect(pose.glowScale).toBeGreaterThan(0.4);
      expect(pose.glowOpacity).toBeGreaterThan(0.2);
    }
  });

  it('squishes downward when pressed and leaps upward with reduced contact glow on celebrate impulse', () => {
    const core = createMascotSpringCore();
    core.pressed = true;
    let squished = evaluateMascotPose(core, 0.1, 1 / 30);
    for (let i = 0; i < 8; i += 1) {
      squished = evaluateMascotPose(core, 0.1 + i / 30, 1 / 30);
    }
    expect(squished.scaleX).toBeGreaterThan(1.05);
    expect(squished.scaleY).toBeLessThan(0.95);
    expect(squished.y).toBeGreaterThan(0.5);

    core.pressed = false;
    const now = 10_000;
    applyMascotImpulse(core, 'celebrate', now);
    let leaped = evaluateMascotPose(core, 1.0, 1 / 60, { nowMs: now + 40 });
    for (let i = 1; i <= 6; i += 1) {
      leaped = evaluateMascotPose(core, 1.0 + i / 60, 1 / 60, { nowMs: now + 40 + i * 16 });
    }
    expect(leaped.y).toBeLessThan(-3);
    expect(leaped.glowOpacity).toBeLessThan(0.75);
  });
});
