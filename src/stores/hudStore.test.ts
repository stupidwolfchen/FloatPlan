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
});
