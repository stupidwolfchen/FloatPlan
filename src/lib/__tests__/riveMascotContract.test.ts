import { describe, expect, it } from 'vitest';
import {
  RIVE_MASCOT_ARTBOARD,
  RIVE_MASCOT_EVENTS,
  RIVE_MASCOT_INPUTS,
  RIVE_MASCOT_STATE_MACHINE,
  clampRiveLook,
  mapPetMoodToRiveCode,
  resolveRiveMascotAssetUrl,
} from '../riveMascotContract';

describe('riveMascotContract', () => {
  it('exposes stable Artboard, State Machine, Input, and Event identifiers', () => {
    expect(RIVE_MASCOT_ARTBOARD).toBe('Main');
    expect(RIVE_MASCOT_STATE_MACHINE).toBe('PetSM');
    expect(RIVE_MASCOT_INPUTS.mood).toBe('mood');
    expect(RIVE_MASCOT_INPUTS.trigCelebrate).toBe('trigCelebrate');
    expect(RIVE_MASCOT_EVENTS.landImpact).toBe('onLandImpact');
    expect(RIVE_MASCOT_EVENTS.jumpApex).toBe('onJumpApex');
  });

  it('maps PetMood values deterministically to Rive numeric codes', () => {
    expect(mapPetMoodToRiveCode('idle')).toBe(0);
    expect(mapPetMoodToRiveCode('focusing')).toBe(1);
    expect(mapPetMoodToRiveCode('ai_waiting')).toBe(2);
    expect(mapPetMoodToRiveCode('sleepy')).toBe(3);
    expect(mapPetMoodToRiveCode('paused')).toBe(4);
    expect(mapPetMoodToRiveCode('overdue')).toBe(5);
  });

  it('clamps normalized look coordinates cleanly into [-100, 100]', () => {
    expect(clampRiveLook(0)).toBe(0);
    expect(clampRiveLook(0.5)).toBe(50);
    expect(clampRiveLook(-1.8)).toBe(-100);
    expect(clampRiveLook(2.4)).toBe(100);
    expect(clampRiveLook(Number.NaN)).toBe(0);
  });

  it('returns null gracefully when no compiled .riv file is bundled yet', () => {
    expect(resolveRiveMascotAssetUrl('dewdrop')).toBeNull();
    expect(resolveRiveMascotAssetUrl('cat')).toBeNull();
    expect(resolveRiveMascotAssetUrl('otter')).toBeNull();
  });
});
