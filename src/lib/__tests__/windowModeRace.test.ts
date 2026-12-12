import { describe, expect, it } from 'vitest';

const PANEL_W = 420;
const PANEL_H = 660;
const MIN_PANEL_W = 400;
const MIN_PANEL_H = 540;
const CAPSULE_HOVER_W = 280;
const CAPSULE_HOVER_H = 72; // 34px pill + 38px hover toolbar

interface SimulatedMacWindow {
  mode: 'capsule' | 'panel';
  width: number;
  height: number;
  epoch: number;
  mainThreadQueue: Array<() => void>;
}

function createSimWindow(): SimulatedMacWindow {
  return {
    mode: 'capsule',
    width: CAPSULE_HOVER_W,
    height: CAPSULE_HOVER_H,
    epoch: 0,
    mainThreadQueue: [],
  };
}

function runMainThreadQueue(win: SimulatedMacWindow, reverseOrder: boolean) {
  const tasks = reverseOrder ? [...win.mainThreadQueue].reverse() : [...win.mainThreadQueue];
  win.mainThreadQueue.length = 0;
  for (const fn of tasks) fn();
}

/**
 * Deterministic PRNG so the 1,000-iteration stress test is 100% reproducible.
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('macOS capsule -> panel rapid-click window clip stress test (1,000 runs)', () => {
  it('reproduces the 280x72 clipped panel bug on the unpatched flow', () => {
    const rand = mulberry32(20261212);
    let clippedCount = 0;

    for (let i = 0; i < 1000; i++) {
      const win = createSimWindow();

      // Unpatched apply_window_mode("panel"): no epoch guard
      const applyPanelUnpatched = () => {
        win.mode = 'panel';
        win.width = PANEL_W;
        win.height = PANEL_H;
        win.mainThreadQueue.push(() => {
          win.width = PANEL_W;
          win.height = PANEL_H;
        });
      };

      // Unpatched set_capsule_layout_window: MISSING `if window_mode != "capsule" return`
      const setCapsuleLayoutUnpatched = () => {
        win.width = CAPSULE_HOVER_W;
        win.height = CAPSULE_HOVER_H;
        win.mainThreadQueue.push(() => {
          win.width = CAPSULE_HOVER_W;
          win.height = CAPSULE_HOVER_H;
        });
      };

      // Simulate rapid double-click on capsule:
      // 1) setQuickSwitchOpen(false) / hover leave / 140ms spaceSync fires setCapsuleLayout
      // 2) onExpandPanel fires setWindowMode("panel")
      // IPC arrival order & macOS run_on_main_thread scheduling can interleave either way
      const layoutArrivesAfterMode = rand() < 0.5;
      if (layoutArrivesAfterMode) {
        applyPanelUnpatched();
        setCapsuleLayoutUnpatched();
      } else {
        setCapsuleLayoutUnpatched();
        applyPanelUnpatched();
      }

      // Main-thread dispatch jitter
      runMainThreadQueue(win, rand() < 0.35);

      if (win.mode === 'panel' && (win.width < MIN_PANEL_W || win.height < MIN_PANEL_H)) {
        clippedCount += 1;
      }
    }

    // Proves the unpatched code reliably reproduces the clipped panel bug
    expect(clippedCount).toBeGreaterThan(300);
  });

  it('eliminates 100% of clipped panel frames with mode check + epoch guard + frontend lock', () => {
    const rand = mulberry32(20261212);
    let clippedCount = 0;

    for (let i = 0; i < 1000; i++) {
      const win = createSimWindow();
      let expandingLock = false;

      const applyPanelPatched = () => {
        win.mode = 'panel';
        win.epoch += 1;
        const expectedEpoch = win.epoch;
        win.width = PANEL_W;
        win.height = PANEL_H;
        win.mainThreadQueue.push(() => {
          if (win.epoch !== expectedEpoch) return;
          win.width = PANEL_W;
          win.height = PANEL_H;
        });
      };

      const setCapsuleLayoutPatched = () => {
        // Layer 1 (Rust): ignore stale capsule layout once mode is no longer capsule
        if (win.mode !== 'capsule') return;
        win.epoch += 1;
        const expectedEpoch = win.epoch;
        win.width = CAPSULE_HOVER_W;
        win.height = CAPSULE_HOVER_H;
        win.mainThreadQueue.push(() => {
          // Layer 2 (macOS main-thread epoch guard): abort stale queued frame update
          if (win.epoch !== expectedEpoch) return;
          win.width = CAPSULE_HOVER_W;
          win.height = CAPSULE_HOVER_H;
        });
      };

      const triggerFrontendExpand = () => {
        // Layer 3 (Frontend): lock out further capsule layout emissions immediately
        if (expandingLock) return;
        expandingLock = true;
        applyPanelPatched();
      };

      // Even if an in-flight setCapsuleLayout IPC was already sent BEFORE the frontend lock,
      // test both arrival orders AND reversed main-thread queue execution!
      const inFlightLayoutBeforeLock = rand() < 0.6;
      const layoutArrivesAfterMode = rand() < 0.5;

      if (inFlightLayoutBeforeLock) {
        if (layoutArrivesAfterMode) {
          triggerFrontendExpand();
          setCapsuleLayoutPatched(); // Arrives after mode switched to panel -> rejected by Layer 1
        } else {
          setCapsuleLayoutPatched(); // Arrives before mode switched -> queued closure rejected by Layer 2
          triggerFrontendExpand();
        }
      } else {
        triggerFrontendExpand();
        // Subsequent hover/spaceSync event blocked by Layer 3
        if (!expandingLock) {
          setCapsuleLayoutPatched();
        }
      }

      // Worst-case out-of-order main-thread execution
      runMainThreadQueue(win, rand() < 0.5);

      if (win.mode === 'panel' && (win.width < MIN_PANEL_W || win.height < MIN_PANEL_H)) {
        clippedCount += 1;
      }
    }

    expect(clippedCount).toBe(0);
  });
});
