import { describe, expect, it } from 'vitest';
import {
  EAR_CENTER_SNAP_THRESHOLD,
  EAR_Y_MAX,
  EAR_Y_MIN,
  clampEarYRatio,
  resolveEarCardVerticalAlign,
  resolveEarContextMenuPosition,
  resolveEarDragState,
} from '../earInteraction';
import {
  formatShortcutDisplay,
  formatShortcutKeycaps,
  matchesShortcutEvent,
  normalizeShortcutString,
} from '../shortcuts';

describe('cross-platform shortcut matching and keycap formatting', () => {
  it('normalizes modifiers and key aliases consistently', () => {
    expect(normalizeShortcutString('Alt+N')).toBe('Alt+KeyN');
    expect(normalizeShortcutString('Option+n')).toBe('Alt+KeyN');
    expect(normalizeShortcutString('alt + KeyN')).toBe('Alt+KeyN');
    expect(normalizeShortcutString('Mod+K', { isMac: true })).toBe('Super+KeyK');
    expect(normalizeShortcutString('Mod+K', { isMac: false })).toBe('Control+KeyK');
    expect(normalizeShortcutString('CommandOrControl+Shift+p', { isMac: true })).toBe(
      'Super+Shift+KeyP',
    );
    expect(normalizeShortcutString('Esc')).toBe('Escape');
  });

  it('matches macOS Option+N (key: Dead) and Option+M (key: µ) via e.code', () => {
    expect(
      matchesShortcutEvent(
        { code: 'KeyN', key: 'Dead', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false },
        'Alt+N',
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { code: 'KeyM', key: 'µ', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false },
        'Alt+M',
      ),
    ).toBe(true);
  });

  it('matches Mod+K per platform and rejects wrong modifiers', () => {
    expect(
      matchesShortcutEvent(
        { code: 'KeyK', key: 'k', altKey: false, ctrlKey: false, metaKey: true, shiftKey: false },
        'Mod+KeyK',
        { isMac: true },
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { code: 'KeyK', key: 'k', altKey: false, ctrlKey: true, metaKey: false, shiftKey: false },
        'Mod+KeyK',
        { isMac: false },
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { code: 'KeyK', key: 'k', altKey: true, ctrlKey: true, metaKey: false, shiftKey: false },
        'Mod+KeyK',
        { isMac: false },
      ),
    ).toBe(false);
    expect(
      matchesShortcutEvent(
        { code: 'KeyN', key: 'n', altKey: true, ctrlKey: false, metaKey: false, shiftKey: true },
        'Alt+N',
      ),
    ).toBe(false);
  });

  it('falls back to e.key when synthetic event omits e.code and matches bare Escape', () => {
    expect(
      matchesShortcutEvent(
        { code: '', key: 'n', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false },
        'Alt+N',
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { code: 'Escape', key: 'Escape', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false },
        'Escape',
      ),
    ).toBe(true);
    expect(
      matchesShortcutEvent(
        { code: 'Escape', key: 'Escape', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true },
        'Escape',
      ),
    ).toBe(false);
  });

  it('formats keycaps and display labels for macOS and Windows/Linux', () => {
    expect(formatShortcutKeycaps('Alt+M', { isMac: true })).toEqual(['⌥', 'M']);
    expect(formatShortcutKeycaps('Alt+M', { isMac: false })).toEqual(['Alt', 'M']);
    expect(formatShortcutKeycaps('Mod+KeyK', { isMac: true })).toEqual(['⌘', 'K']);
    expect(formatShortcutKeycaps('Mod+KeyK', { isMac: false })).toEqual(['Ctrl', 'K']);
    expect(formatShortcutDisplay('Alt+N', { isMac: true })).toBe('⌥N');
    expect(formatShortcutDisplay('Alt+N', { isMac: false })).toBe('Alt + N');
    expect(formatShortcutDisplay('Alt+N', { isMac: false, compact: true })).toBe('Alt+N');
    expect(formatShortcutDisplay('Escape', { isMac: false })).toBe('Esc');
  });
});

describe('ear tab interaction geometry', () => {
  it('clamps yRatio to safe range and snaps softly to center when requested', () => {
    expect(clampEarYRatio(NaN)).toBe(0.5);
    expect(clampEarYRatio(Infinity)).toBe(0.5);
    expect(clampEarYRatio(-0.2)).toBe(EAR_Y_MIN);
    expect(clampEarYRatio(1.4)).toBe(EAR_Y_MAX);
    expect(clampEarYRatio(0.5 + EAR_CENTER_SNAP_THRESHOLD - 0.002, { snapCenter: true })).toBe(0.5);
    expect(clampEarYRatio(0.5 - EAR_CENTER_SNAP_THRESHOLD + 0.002, { snapCenter: true })).toBe(0.5);
    expect(clampEarYRatio(0.6, { snapCenter: true })).toBe(0.6);
  });

  it('computes stage-relative vertical ratio, magnetic cross-edge snap, and rubber-band offset', () => {
    const stageRect = { left: 100, width: 500, height: 800 };

    // Drag right ear downward 160px (+0.2) and slightly inward
    const vertical = resolveEarDragState({
      dockEdge: 'right',
      startX: 590,
      startY: 320,
      startRatio: 0.4,
      clientX: 520,
      clientY: 480,
      stageRect,
    });
    expect(vertical.yRatio).toBeCloseTo(0.6, 5);
    expect(vertical.snapTargetEdge).toBeNull();
    expect(vertical.offsetX).toBeLessThan(0);
    expect(vertical.offsetX).toBeGreaterThanOrEqual(-42);

    // Drag right ear past left threshold (relX < 0.42)
    const snapLeft = resolveEarDragState({
      dockEdge: 'right',
      startX: 590,
      startY: 400,
      startRatio: 0.5,
      clientX: 250, // relX = 150/500 = 0.30
      clientY: 408,
      stageRect,
    });
    expect(snapLeft.snapTargetEdge).toBe('left');
    expect(snapLeft.snappedToCenter).toBe(true);
    expect(snapLeft.offsetX).toBe(-42);

    // Drag left ear past right threshold (relX > 0.58)
    const snapRight = resolveEarDragState({
      dockEdge: 'left',
      startX: 110,
      startY: 400,
      startRatio: 0.5,
      clientX: 460, // relX = 360/500 = 0.72
      clientY: 400,
      stageRect,
    });
    expect(snapRight.snapTargetEdge).toBe('right');
    expect(snapRight.offsetX).toBe(42);

    // Pulling outward past the docked edge yields 0 offset
    const outward = resolveEarDragState({
      dockEdge: 'right',
      startX: 590,
      startY: 400,
      startRatio: 0.5,
      clientX: 620,
      clientY: 400,
      stageRect,
    });
    expect(outward.offsetX).toBe(0);
  });

  it('aligns quick card downward near top, centered in middle, upward near bottom', () => {
    expect(resolveEarCardVerticalAlign(0.18)).toBe('start');
    expect(resolveEarCardVerticalAlign(0.5)).toBe('center');
    expect(resolveEarCardVerticalAlign(0.84)).toBe('end');
  });

  it('flips and clamps context menu inside stage bounds on all four edges', () => {
    const bounds = { left: 50, top: 80, width: 400, height: 600 };

    // Bottom-right corner flips up-left and stays padded
    const bottomRight = resolveEarContextMenuPosition({
      clientX: 448,
      clientY: 678,
      menuWidth: 200,
      menuHeight: 240,
      bounds,
      padding: 8,
    });
    expect(bottomRight.x).toBe(192); // 400 - 200 - 8
    expect(bottomRight.y).toBe(352); // 600 - 240 - 8

    // Top-left corner clamps to padding
    const topLeft = resolveEarContextMenuPosition({
      clientX: 45,
      clientY: 75,
      menuWidth: 200,
      menuHeight: 240,
      bounds,
      padding: 8,
    });
    expect(topLeft).toEqual({ x: 8, y: 8 });
  });
});
