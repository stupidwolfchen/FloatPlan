import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HUD_MODE_SPECS,
  hudStore,
  resolvePriorityAccentRgb,
  type SurgeEvent,
} from './hudStore';

describe('hudStore', () => {
  beforeEach(() => {
    hudStore.reset();
  });

  it('transitions cleanly across capsule, capture, today, and week modes', () => {
    expect(hudStore.getState().mode).toBe('capsule');
    expect(HUD_MODE_SPECS.capsule.nonActivating).toBe(true);
    expect(HUD_MODE_SPECS.capture.nonActivating).toBe(false);
    expect(HUD_MODE_SPECS.today.nonActivating).toBe(false);
    expect(HUD_MODE_SPECS.week.nonActivating).toBe(false);

    hudStore.setMode('capture');
    expect(hudStore.getState().mode).toBe('capture');

    hudStore.setMode('today');
    expect(hudStore.getState().mode).toBe('today');

    hudStore.setMode('week');
    expect(hudStore.getState().mode).toBe('week');
  });

  it('dispatches clamped surge events to direct shader listeners', () => {
    const received: SurgeEvent[] = [];
    const unsubscribe = hudStore.subscribeSurge((evt) => received.push(evt));

    hudStore.triggerSurge(2.8, 'complete');
    hudStore.triggerSurge(0.02, 'create');

    expect(received).toHaveLength(2);
    expect(received[0].intensity).toBe(1.5);
    expect(received[0].source).toBe('complete');
    expect(received[1].intensity).toBe(0.15);
    expect(received[1].source).toBe('create');

    unsubscribe();
    hudStore.triggerSurge(1.0, 'manual');
    expect(received).toHaveLength(2);
  });

  it('maps P0-P3 priorities to normalized RGB uniforms and notifies subscribers', () => {
    const listener = vi.fn();
    const unsub = hudStore.subscribe(listener);

    hudStore.setPriorityAccent('P0');
    expect(hudStore.getState().priorityAccent).toBe('P0');
    expect(resolvePriorityAccentRgb('P0')[0]).toBeGreaterThan(0.9);
    expect(resolvePriorityAccentRgb('P3')[1]).toBeGreaterThan(0.7);
    expect(listener).toHaveBeenCalledTimes(1);

    // No-op when setting same priority
    hudStore.setPriorityAccent('P0');
    expect(listener).toHaveBeenCalledTimes(1);

    unsub();
  });

  it('tracks reducedMotion, lowPowerMode, and aiWaitingCount safely', () => {
    hudStore.setReducedMotion(true);
    hudStore.setLowPowerMode(true);
    hudStore.setAiWaitingCount(-3);

    expect(hudStore.getState().reducedMotion).toBe(true);
    expect(hudStore.getState().lowPowerMode).toBe(true);
    expect(hudStore.getState().aiWaitingCount).toBe(0);

    hudStore.setAiWaitingCount(2.9);
    expect(hudStore.getState().aiWaitingCount).toBe(2);
  });

  it('updates capsule pointer without triggering React state subscribers', () => {
    const stateListener = vi.fn();
    const pointerListener = vi.fn();
    const unsubState = hudStore.subscribe(stateListener);
    const unsubPointer = hudStore.subscribePointer(pointerListener);

    hudStore.setCapsulePointer(1.4, -0.2, true);
    expect(stateListener).not.toHaveBeenCalled();
    expect(pointerListener).toHaveBeenCalledTimes(1);
    expect(hudStore.getCapsulePointer()).toEqual({ x: 1, y: 0, inside: true });

    hudStore.setCapsulePointer(0.25, 0.75, false);
    expect(stateListener).not.toHaveBeenCalled();
    expect(hudStore.getCapsulePointer()).toEqual({ x: 0.25, y: 0.75, inside: false });

    unsubState();
    unsubPointer();
  });

  it('writes consecutive capsule ripples into 2-slot ring buffer without React re-renders', () => {
    const stateListener = vi.fn();
    const surgeListener = vi.fn();
    const unsubState = hudStore.subscribe(stateListener);
    const unsubSurge = hudStore.subscribeSurge(surgeListener);

    hudStore.triggerCapsuleRipple(0.14, 0.06, 0.9, 'pet');
    hudStore.triggerCapsuleRipple(0.92, 0.5, 0.75, 'ai');

    const slots = hudStore.getCapsuleRipples();
    expect(stateListener).not.toHaveBeenCalled();
    expect(surgeListener).toHaveBeenCalledTimes(2);
    expect(slots[0].kind).toBe('pet');
    expect(slots[0].x).toBeCloseTo(0.14, 4);
    expect(slots[1].kind).toBe('ai');
    expect(slots[1].x).toBeCloseTo(0.92, 4);

    // 3rd ripple overwrites slot 0
    hudStore.triggerCapsuleRipple(0.5, 0.5, 1.25, 'complete');
    expect(slots[0].kind).toBe('complete');
    expect(slots[1].kind).toBe('ai');

    unsubState();
    unsubSurge();
  });

  it('tracks completion dash progress and expires back to 0', () => {
    const stateListener = vi.fn();
    const unsubState = hudStore.subscribe(stateListener);

    expect(hudStore.getCompletionDashProgress()).toBe(0);
    hudStore.triggerCompletionDash(900);
    expect(stateListener).not.toHaveBeenCalled();

    const now = performance.now();
    const mid = hudStore.getCompletionDashProgress(now + 450);
    expect(mid).toBeGreaterThan(0.35);
    expect(mid).toBeLessThan(0.7);
    expect(hudStore.getCompletionDashProgress(now + 1200)).toBe(0);

    unsubState();
  });
});
