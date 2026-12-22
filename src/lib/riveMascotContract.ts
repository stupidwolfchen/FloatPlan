import type { PetMood, PetVariantId } from './appearance';

/**
 * Canonical Rive 2D rigging & State Machine contract for FloatPlan companion pets.
 * Dropping `lanzai.riv`, `tuanzi.riv`, or `ata.riv` into `src/assets/pets/rive/`
 * automatically upgrades that pet to Rive skeletal/mesh animation with zero code changes.
 */
export const RIVE_MASCOT_ARTBOARD = 'Main';
export const RIVE_MASCOT_STATE_MACHINE = 'PetSM';

export const RIVE_MASCOT_INPUTS = {
  mood: 'mood',
  lookX: 'lookX',
  lookY: 'lookY',
  dockSide: 'dockSide',
  isHover: 'isHover',
  isPressed: 'isPressed',
  trigCelebrate: 'trigCelebrate',
  trigPat: 'trigPat',
  trigFeed: 'trigFeed',
  trigBlink: 'trigBlink',
} as const;

export const RIVE_MASCOT_EVENTS = {
  jumpApex: 'onJumpApex',
  landImpact: 'onLandImpact',
} as const;

export const RIVE_VARIANT_FILE_STEM: Record<PetVariantId, string> = {
  dewdrop: 'lanzai',
  cat: 'tuanzi',
  otter: 'ata',
};

export const RIVE_MOOD_CODE: Record<PetMood, number> = {
  idle: 0,
  focusing: 1,
  ai_waiting: 2,
  sleepy: 3,
  paused: 4,
  overdue: 5,
  celebrating: 0,
  reminder: 2,
  petted: 0,
  feeding: 0,
};

export function mapPetMoodToRiveCode(mood: PetMood): number {
  return RIVE_MOOD_CODE[mood] ?? 0;
}

/** Normalize pointer look delta (-1..1) into Rive State Machine range (-100..100). */
export function clampRiveLook(norm: number): number {
  if (!Number.isFinite(norm)) return 0;
  return Math.max(-100, Math.min(100, Math.round(norm * 100)));
}

// Auto-discover any compiled .riv files placed in src/assets/pets/rive/
const discoveredRiveModules = import.meta.glob('../assets/pets/rive/*.riv', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export function resolveRiveMascotAssetUrl(variant: PetVariantId): string | null {
  const stem = RIVE_VARIANT_FILE_STEM[variant];
  if (!stem) return null;
  const suffix = `/${stem}.riv`;
  for (const [path, url] of Object.entries(discoveredRiveModules)) {
    if (path.endsWith(suffix) && typeof url === 'string' && url.length > 0) {
      return url;
    }
  }
  return null;
}
