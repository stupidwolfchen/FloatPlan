import type { PetActivityLevel, PetMood } from './appearance';

export type PetMicroAction =
  | 'walk'
  | 'sit'
  | 'look_around'
  | 'yawn'
  | 'stretch'
  | 'hop'
  | 'peek'
  | 'spin'
  | 'wave'
  | 'nap'
  | 'ai_flag';

export const IDLE_MICRO_ACTIONS: PetMicroAction[] = [
  'sit',
  'look_around',
  'yawn',
  'stretch',
  'hop',
  'peek',
  'spin',
  'wave',
];

const CALM_FOCUS_ACTIONS: PetMicroAction[] = ['sit', 'look_around', 'peek', 'yawn'];

/**
 * Pick the next non-repeating micro-action for the stop-and-go state machine (#72, #73).
 * Deep focus gradually biases toward calmer actions so the pet never distracts.
 */
export function pickNextPetAction(params: {
  prevAction: PetMicroAction;
  mood: PetMood;
  activity: PetActivityLevel;
  focusedSec?: number;
  rand?: () => number;
}): PetMicroAction {
  const { prevAction, mood, activity, focusedSec = 0, rand = Math.random } = params;

  if (mood === 'ai_waiting') return 'ai_flag';
  if (mood === 'paused' || mood === 'sleepy') return prevAction === 'nap' ? 'stretch' : 'nap';
  if (mood === 'celebrating') return prevAction === 'hop' ? 'spin' : 'hop';
  if (activity === 'quiet') return 'sit';

  const deepFocus = mood === 'focusing' && focusedSec >= 25 * 60;
  const basePool = deepFocus ? CALM_FOCUS_ACTIONS : IDLE_MICRO_ACTIONS;
  const candidates = basePool.filter((a) => a !== prevAction);
  const pool = candidates.length > 0 ? candidates : basePool;
  const idx = Math.floor(Math.max(0, Math.min(0.9999, rand())) * pool.length);
  return pool[idx];
}

/**
 * Compute the next patrol destination along an edge rail (percentage 8..90) (#72).
 * Flips direction cleanly at the ends; sprints to the right edge (88%) when AI is waiting.
 */
export function computePatrolStep(params: {
  currentPct: number;
  direction: 1 | -1;
  mood: PetMood;
  activity: PetActivityLevel;
  rand?: () => number;
}): {
  targetPct: number;
  nextDirection: 1 | -1;
  durationMs: number;
} {
  const { currentPct, direction, mood, activity, rand = Math.random } = params;

  if (mood === 'ai_waiting') {
    const targetPct = 88;
    const dist = Math.abs(targetPct - currentPct);
    return {
      targetPct,
      nextDirection: targetPct >= currentPct ? 1 : -1,
      durationMs: Math.max(450, Math.round(dist * 16)),
    };
  }

  if (activity === 'quiet') {
    return { targetPct: currentPct, nextDirection: direction, durationMs: 0 };
  }

  const r = Math.max(0, Math.min(0.9999, rand()));
  // Occasionally flip direction mid-patrol for organic curiosity
  let nextDir: 1 | -1 = direction;
  if (currentPct <= 12) nextDir = 1;
  else if (currentPct >= 86) nextDir = -1;
  else if (r < 0.22) nextDir = (direction * -1) as 1 | -1;

  // Step size: slower & shorter when focusing, livelier when idle
  const minStep = mood === 'focusing' ? 10 : 16;
  const maxStep = mood === 'focusing' ? 22 : 34;
  const step = minStep + r * (maxStep - minStep);
  const rawTarget = currentPct + nextDir * step;
  const targetPct = Math.round(Math.max(8, Math.min(90, rawTarget)));
  const actualDist = Math.abs(targetPct - currentPct);

  // Speed: calm steady stroll in focus, bouncy stroll in idle
  const msPerPct = mood === 'focusing' ? 78 : activity === 'roam' ? 46 : 56;
  const durationMs = Math.max(700, Math.round(actualDist * msPerPct));

  return { targetPct, nextDirection: nextDir, durationMs };
}

/**
 * Pause duration between walks (1.3s - 3.0s normally; longer as focus deepens, #72, #73).
 */
export function resolvePauseDurationMs(params: {
  mood: PetMood;
  activity: PetActivityLevel;
  focusedSec?: number;
  rand?: () => number;
}): number {
  const { mood, activity, focusedSec = 0, rand = Math.random } = params;
  const r = Math.max(0, Math.min(0.9999, rand()));
  if (mood === 'ai_waiting') return 2600;
  if (activity === 'quiet') return 6000;

  // Base 1300..3000ms (#73)
  let base = 1300 + Math.round(r * 1700);
  if (mood === 'focusing') {
    const calmBonus = focusedSec >= 45 * 60 ? 2800 : focusedSec >= 20 * 60 ? 1600 : 900;
    base += calmBonus;
  } else if (mood === 'paused' || mood === 'sleepy') {
    base += 1800;
  }
  return base;
}
