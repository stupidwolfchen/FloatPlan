import { useSyncExternalStore } from 'react';
import type { Priority } from '../types';

export type HudMode = 'capsule' | 'capture' | 'today' | 'week';

export interface HudModeSpec {
  mode: HudMode;
  width: number;
  height: number;
  /** Keep true only for non-typing overlay surfaces so macOS IME popups stay unobstructed */
  nonActivating: boolean;
}

export const HUD_MODE_SPECS: Record<HudMode, HudModeSpec> = {
  capsule: { mode: 'capsule', width: 332, height: 40, nonActivating: true },
  capture: { mode: 'capture', width: 520, height: 112, nonActivating: false },
  today: { mode: 'today', width: 460, height: 640, nonActivating: false },
  week: { mode: 'week', width: 920, height: 660, nonActivating: false },
};

export type SurgeSource =
  | 'complete'
  | 'create'
  | 'reschedule'
  | 'feed'
  | 'focus'
  | 'ai_ping'
  | 'manual';

export interface SurgeEvent {
  intensity: number;
  source: SurgeSource;
  timestamp: number;
}

export type PriorityAccentKey = Priority | 'idle';

export interface PriorityAccentRgb {
  /** Normalized RGB 0..1 for WebGL uniforms */
  rgb: [number, number, number];
  /** CSS hex fallback */
  hex: string;
}

export const PRIORITY_ACCENT_MAP: Record<PriorityAccentKey, PriorityAccentRgb> = {
  P0: { rgb: [0.957, 0.247, 0.369], hex: '#F43F5E' }, // --fp-rose
  P1: { rgb: [0.961, 0.620, 0.043], hex: '#F59E0B' }, // --fp-amber
  P2: { rgb: [0.231, 0.510, 0.965], hex: '#3B82F6' }, // --fp-accent
  P3: { rgb: [0.063, 0.725, 0.506], hex: '#10B981' }, // --fp-emerald
  idle: { rgb: [0.063, 0.725, 0.506], hex: '#10B981' }, // calm emerald
};

export interface HudState {
  mode: HudMode;
  priorityAccent: PriorityAccentKey;
  aiWaitingCount: number;
  reducedMotion: boolean;
  lowPowerMode: boolean;
  lastSurge: SurgeEvent | null;
}

type Listener = () => void;
type SurgeListener = (event: SurgeEvent) => void;

function detectSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

let state: HudState = {
  mode: 'capsule',
  priorityAccent: 'idle',
  aiWaitingCount: 0,
  reducedMotion: detectSystemReducedMotion(),
  lowPowerMode: false,
  lastSurge: null,
};

const listeners = new Set<Listener>();
const surgeListeners = new Set<SurgeListener>();

function emitState() {
  for (const listener of listeners) {
    listener();
  }
}

function getSnapshot(): HudState {
  return state;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

async function syncNativeHudMode(mode: HudMode, spec: HudModeSpec): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('hud_set_mode', {
      mode,
      width: spec.width,
      height: spec.height,
      nonActivating: spec.nonActivating,
    });
  } catch {
    // Gracefully ignore when running outside native Tauri or in older test mocks
  }
}

export const hudStore = {
  getState: getSnapshot,
  subscribe,

  /** Subscribe directly to liquid wave surge pulses without React re-renders */
  subscribeSurge(listener: SurgeListener): () => void {
    surgeListeners.add(listener);
    return () => {
      surgeListeners.delete(listener);
    };
  },

  setMode(mode: HudMode, options?: { syncNative?: boolean }): void {
    if (state.mode === mode) return;
    state = { ...state, mode };
    emitState();
    if (options?.syncNative) {
      void syncNativeHudMode(mode, HUD_MODE_SPECS[mode]);
    }
  },

  setPriorityAccent(priority: PriorityAccentKey): void {
    if (state.priorityAccent === priority) return;
    state = { ...state, priorityAccent: priority };
    emitState();
  },

  setAiWaitingCount(count: number): void {
    const normalized = Math.max(0, Math.floor(count));
    if (state.aiWaitingCount === normalized) return;
    state = { ...state, aiWaitingCount: normalized };
    emitState();
  },

  setReducedMotion(reducedMotion: boolean): void {
    if (state.reducedMotion === reducedMotion) return;
    state = { ...state, reducedMotion };
    emitState();
  },

  setLowPowerMode(lowPowerMode: boolean): void {
    if (state.lowPowerMode === lowPowerMode) return;
    state = { ...state, lowPowerMode };
    emitState();
  },

  /**
   * Trigger a liquid wave / capsule light-beam surge (uSurge).
   * Intensity is clamped to [0.15, 1.5] so animations stay smooth and never blow out.
   */
  triggerSurge(intensity = 1.0, source: SurgeSource = 'manual'): SurgeEvent {
    const clamped = Math.max(0.15, Math.min(1.5, Number.isFinite(intensity) ? intensity : 1.0));
    const event: SurgeEvent = {
      intensity: clamped,
      source,
      timestamp: Date.now(),
    };
    state = { ...state, lastSurge: event };
    for (const listener of surgeListeners) {
      listener(event);
    }
    emitState();
    return event;
  },

  /** Reset store state (primarily for unit tests) */
  reset(): void {
    state = {
      mode: 'capsule',
      priorityAccent: 'idle',
      aiWaitingCount: 0,
      reducedMotion: false,
      lowPowerMode: false,
      lastSurge: null,
    };
    emitState();
  },
};

export function useHudState(): HudState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function resolvePriorityAccentRgb(priority: PriorityAccentKey): [number, number, number] {
  return (PRIORITY_ACCENT_MAP[priority] ?? PRIORITY_ACCENT_MAP.idle).rgb;
}
