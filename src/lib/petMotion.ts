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

export interface PatrolAvoidZone {
  startPct: number;
  endPct: number;
}

/**
 * Header control zones on MainPanel top border where the pet should avoid resting
 * so logo/title (left) and Headphones/Theme/Settings/Capsule/Power buttons (right) are never blocked (#77).
 */
export const PANEL_HEADER_AVOID_ZONES: PatrolAvoidZone[] = [
  { startPct: 0, endPct: 25 },
  { startPct: 58, endPct: 100 },
];

/** Default hold duration (ms) & pointer drift tolerance (px) for reliable long-press feeding (#78, #82, #86). */
export const PET_LONG_PRESS_MS = 680;
export const PET_LONG_PRESS_MOVE_TOLERANCE_PX = 24;
export const PET_MANUAL_FEED_COOLDOWN_MS = 5000;

export interface PetBubblePlacement {
  side: 'left' | 'right' | 'above';
  tail: 'left' | 'right' | 'bottom';
}

/**
 * Anchor speech bubble directly beside/above the pet near the top rail so it never drops
 * onto task cards or overlaps completion toasts, flipping horizontally when space is tight (#82, #84).
 */
export function resolvePetBubblePlacement(params: {
  petPct: number;
  surface: 'panel' | 'capsule' | 'viewport';
}): PetBubblePlacement {
  if (params.surface === 'viewport') {
    return { side: 'above', tail: 'bottom' };
  }
  if (params.petPct > 60) {
    return { side: 'left', tail: 'right' };
  }
  return { side: 'right', tail: 'left' };
}

export interface ClampedPetBubbleCoords {
  left: number;
  top: number;
  side: 'left' | 'right' | 'above';
  tail: 'left' | 'right' | 'bottom';
  tailOffsetPx: number;
  maxWidth: number;
}

/**
 * Clamp a pet-anchored speech bubble strictly within the visible viewport horizontally
 * so the bubble is never clipped at the left or right edge regardless of pet position (#84).
 */
export function clampPetBubbleCoords(params: {
  petLeft: number;
  petRight: number;
  petTop: number;
  petBottom: number;
  bubbleWidth: number;
  bubbleHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  preferredSide: 'left' | 'right' | 'above';
  margin?: number;
  gap?: number;
}): ClampedPetBubbleCoords {
  const margin = params.margin ?? 8;
  const gap = params.gap ?? 8;
  const vw = Math.max(200, params.viewportWidth);
  const vh = Math.max(120, params.viewportHeight);
  const petCenterX = (params.petLeft + params.petRight) / 2;
  const petCenterY = (params.petTop + params.petBottom) / 2;

  const spaceRight = vw - margin - (params.petRight + gap);
  const spaceLeft = params.petLeft - gap - margin;

  let side: 'left' | 'right' | 'above' = params.preferredSide;
  if (side !== 'above') {
    if (side === 'left' && spaceLeft < params.bubbleWidth && spaceRight > spaceLeft) {
      side = 'right';
    } else if (side === 'right' && spaceRight < params.bubbleWidth && spaceLeft > spaceRight) {
      side = 'left';
    }
  }

  // If neither side has comfortable room (e.g. narrow capsule with pet near center), center-clamp horizontally
  const availableSide = side === 'right' ? spaceRight : side === 'left' ? spaceLeft : vw - margin * 2;
  const maxWidth = Math.max(120, Math.min(220, vw - margin * 2));
  const effW = Math.min(params.bubbleWidth, maxWidth);

  if (side === 'above' || availableSide < 116) {
    const rawLeft = petCenterX - effW / 2;
    const clampedLeft = Math.max(margin, Math.min(vw - margin - effW, rawLeft));
    const canGoAbove = params.petTop - gap - params.bubbleHeight >= margin;
    const top = canGoAbove
      ? params.petTop - gap - params.bubbleHeight
      : Math.min(vh - margin - params.bubbleHeight, Math.max(margin, params.petTop + 4));
    const tailOffsetPx = Math.max(12, Math.min(effW - 12, petCenterX - clampedLeft));
    return {
      left: Math.round(clampedLeft),
      top: Math.round(Math.max(margin, top)),
      side: 'above',
      tail: 'bottom',
      tailOffsetPx: Math.round(tailOffsetPx),
      maxWidth: Math.round(maxWidth),
    };
  }

  const sideMaxWidth = Math.max(120, Math.min(220, Math.floor(availableSide)));
  const finalW = Math.min(params.bubbleWidth, sideMaxWidth);
  const rawLeft = side === 'right' ? params.petRight + gap : params.petLeft - gap - finalW;
  const clampedLeft = Math.max(margin, Math.min(vw - margin - finalW, rawLeft));
  const rawTop = petCenterY - params.bubbleHeight / 2;
  const clampedTop = Math.max(margin, Math.min(vh - margin - params.bubbleHeight, rawTop));

  return {
    left: Math.round(clampedLeft),
    top: Math.round(clampedTop),
    side,
    tail: side === 'right' ? 'left' : 'right',
    tailOffsetPx: Math.round(Math.max(10, Math.min(params.bubbleHeight - 10, petCenterY - clampedTop))),
    maxWidth: sideMaxWidth,
  };
}

export function shouldCancelLongPressOnMove(
  start: { x: number; y: number },
  current: { x: number; y: number },
  tolerancePx: number = PET_LONG_PRESS_MOVE_TOLERANCE_PX,
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > tolerancePx;
}

export function isInsideAvoidZone(pct: number, avoidZones?: PatrolAvoidZone[]): boolean {
  if (!avoidZones || avoidZones.length === 0) return false;
  return avoidZones.some((z) => pct >= z.startPct && pct <= z.endPct);
}

/** Clamp a target percentage into the nearest safe gap outside avoidZones (#77). */
export function resolveSafePatrolTarget(
  targetPct: number,
  minPct: number,
  maxPct: number,
  avoidZones?: PatrolAvoidZone[],
): number {
  const clamped = Math.round(Math.max(minPct, Math.min(maxPct, targetPct)));
  if (!avoidZones || avoidZones.length === 0 || !isInsideAvoidZone(clamped, avoidZones)) {
    return clamped;
  }

  // Build sorted safe intervals inside [minPct, maxPct]
  const sorted = [...avoidZones]
    .map((z) => ({
      start: Math.max(minPct, z.startPct),
      end: Math.min(maxPct, z.endPct),
    }))
    .filter((z) => z.end >= z.start)
    .sort((a, b) => a.start - b.start);

  const safeIntervals: Array<{ start: number; end: number }> = [];
  let cursor = minPct;
  for (const zone of sorted) {
    if (zone.start > cursor) {
      safeIntervals.push({ start: cursor, end: zone.start - 1 });
    }
    cursor = Math.max(cursor, zone.end + 1);
  }
  if (cursor <= maxPct) {
    safeIntervals.push({ start: cursor, end: maxPct });
  }

  if (safeIntervals.length === 0) return clamped;

  let best = clamped;
  let bestDist = Infinity;
  for (const seg of safeIntervals) {
    if (seg.end < seg.start) continue;
    const candidate = Math.max(seg.start, Math.min(seg.end, clamped));
    const dist = Math.abs(candidate - clamped);
    if (dist < bestDist) {
      bestDist = dist;
      best = Math.round(candidate);
    }
  }
  return best;
}

export type EdgeCapsuleStatusKind = 'focusing' | 'paused' | 'ai_waiting' | 'idle';

/**
 * Single source of truth for edge-capsule status copy across focusing / paused / AI-waiting / idle states (#77).
 */
export function formatEdgeCapsuleStatusLabel(params: {
  status: EdgeCapsuleStatusKind;
  locale: 'zh-CN' | 'en-US';
  petName?: string;
  showPetName?: boolean;
  focusedMin?: number;
}): string {
  const { status, locale, petName, showPetName = false, focusedMin = 0 } = params;
  const isZh = locale === 'zh-CN';
  const safeMin = Math.max(0, Math.round(focusedMin));
  const durText =
    safeMin >= 60
      ? safeMin % 60 === 0
        ? `${Math.floor(safeMin / 60)}h`
        : `${Math.floor(safeMin / 60)}h ${safeMin % 60}m`
      : `${safeMin}m`;
  const prefix = showPetName && petName ? `${petName} · ` : '';

  if (status === 'ai_waiting') {
    if (isZh) return showPetName && petName ? `${petName} · AI 待确认` : '⚡ AI 等待确认';
    return showPetName && petName ? `${petName} · AI Waiting` : '⚡ AI Waiting';
  }
  if (status === 'paused') {
    if (isZh) return `${prefix}已暂停`;
    return `${prefix}Paused`;
  }
  if (status === 'idle') {
    if (isZh) return `${prefix}待开始`;
    return `${prefix}Ready`;
  }
  if (isZh) {
    return showPetName && petName
      ? `${petName} · 专注中 ${durText}`
      : `正在专注 · ${durText}`;
  }
  return showPetName && petName
    ? `${petName} · Focusing ${durText}`
    : `Focusing · ${durText}`;
}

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
  if (mood === 'paused' || mood === 'sleepy') {
    if (prevAction === 'nap') return rand() < 0.5 ? 'yawn' : 'stretch';
    return 'nap';
  }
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
 * Compute the next patrol destination along an edge rail (percentage minPct..maxPct) (#72, #77).
 * Flips direction cleanly at the ends; respects button avoidZones so controls are never covered.
 */
export function computePatrolStep(params: {
  currentPct: number;
  direction: 1 | -1;
  mood: PetMood;
  activity: PetActivityLevel;
  minPct?: number;
  maxPct?: number;
  avoidZones?: PatrolAvoidZone[];
  rand?: () => number;
}): {
  targetPct: number;
  nextDirection: 1 | -1;
  durationMs: number;
} {
  const {
    currentPct,
    direction,
    mood,
    activity,
    minPct = 8,
    maxPct = 90,
    avoidZones,
    rand = Math.random,
  } = params;

  if (mood === 'ai_waiting') {
    const desired = Math.min(maxPct, 88);
    const targetPct = resolveSafePatrolTarget(desired, minPct, maxPct, avoidZones);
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
  // Determine effective bounds when avoidZones bracket the ends
  const safeMin = resolveSafePatrolTarget(minPct, minPct, maxPct, avoidZones);
  const safeMax = resolveSafePatrolTarget(maxPct, minPct, maxPct, avoidZones);
  const span = Math.max(6, safeMax - safeMin);

  let nextDir: 1 | -1 = direction;
  if (currentPct <= safeMin + 4) nextDir = 1;
  else if (currentPct >= safeMax - 4) nextDir = -1;
  else if (r < 0.22) nextDir = (direction * -1) as 1 | -1;

  // Step size scales gracefully to rail span so even panel center gap walks visibly
  const isCalmMood = mood === 'focusing' || mood === 'paused' || mood === 'sleepy';
  const rawMinStep = isCalmMood ? 10 : 16;
  const rawMaxStep = mood === 'focusing' ? 22 : isCalmMood ? 20 : 34;
  const minStep = Math.min(rawMinStep, Math.max(6, Math.round(span * 0.35)));
  const maxStep = Math.min(rawMaxStep, Math.max(minStep + 4, Math.round(span * 0.8)));
  const step = minStep + r * (maxStep - minStep);
  const rawTarget = currentPct + nextDir * step;
  const targetPct = resolveSafePatrolTarget(rawTarget, minPct, maxPct, avoidZones);
  const actualDist = Math.abs(targetPct - currentPct);

  // Speed: calm steady stroll in focus/paused/sleepy, bouncy stroll in idle
  const msPerPct =
    mood === 'paused' || mood === 'sleepy'
      ? 88
      : mood === 'focusing'
        ? 78
        : activity === 'roam'
          ? 46
          : 56;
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

  // Base 2000..3800ms so exaggerated micro-actions play clearly for 2+ cycles (#73, #81)
  let base = 2000 + Math.round(r * 1800);
  if (mood === 'focusing') {
    const calmBonus = focusedSec >= 45 * 60 ? 2800 : focusedSec >= 20 * 60 ? 1600 : 900;
    base += calmBonus;
  } else if (mood === 'paused' || mood === 'sleepy') {
    // Gentle nap -> yawn/stretch rhythm every 3.6s..5.2s so paused state never looks frozen (#81)
    return 3600 + Math.round(r * 1600);
  }
  return base;
}
