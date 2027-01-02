import type { DrawerDockEdge } from '../types';

export const EAR_Y_MIN = 0.12;
export const EAR_Y_MAX = 0.88;
export const EAR_CENTER_SNAP_THRESHOLD = 0.024;

export interface EarStageBounds {
  left: number;
  width: number;
  height: number;
}

export interface EarDragParams {
  dockEdge: DrawerDockEdge;
  startX: number;
  startY: number;
  startRatio: number;
  clientX: number;
  clientY: number;
  stageRect: EarStageBounds;
}

export interface EarDragResult {
  yRatio: number;
  offsetX: number;
  snapTargetEdge: DrawerDockEdge | null;
  snappedToCenter: boolean;
}

export interface EarContextMenuBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function clampEarYRatio(value: number, options?: { snapCenter?: boolean }): number {
  if (!Number.isFinite(value)) return 0.5;
  const clamped = Math.max(EAR_Y_MIN, Math.min(EAR_Y_MAX, value));
  if (options?.snapCenter && Math.abs(clamped - 0.5) <= EAR_CENTER_SNAP_THRESHOLD) {
    return 0.5;
  }
  return clamped;
}

export function resolveEarDragState({
  dockEdge,
  startX,
  startY,
  startRatio,
  clientX,
  clientY,
  stageRect,
}: EarDragParams): EarDragResult {
  const safeHeight = Math.max(stageRect.height, 320);
  const safeWidth = Math.max(stageRect.width, 200);
  const rawRatio = startRatio + (clientY - startY) / safeHeight;
  const yRatio = clampEarYRatio(rawRatio, { snapCenter: true });

  const dx = clientX - startX;
  const relX = (clientX - stageRect.left) / safeWidth;

  let snapTargetEdge: DrawerDockEdge | null = null;
  if (dockEdge === 'right' && relX < 0.42) {
    snapTargetEdge = 'left';
  } else if (dockEdge === 'left' && relX > 0.58) {
    snapTargetEdge = 'right';
  }

  let offsetX = 0;
  if (dockEdge === 'right' && dx < 0) {
    offsetX = -Math.min(42, Math.abs(dx) * 0.28);
  } else if (dockEdge === 'left' && dx > 0) {
    offsetX = Math.min(42, dx * 0.28);
  }

  return {
    yRatio,
    offsetX,
    snapTargetEdge,
    snappedToCenter: yRatio === 0.5,
  };
}

export function resolveEarCardVerticalAlign(yRatio: number): 'start' | 'center' | 'end' {
  const safe = clampEarYRatio(yRatio);
  if (safe < 0.3) return 'start';
  if (safe > 0.7) return 'end';
  return 'center';
}

export function resolveEarContextMenuPosition(params: {
  clientX: number;
  clientY: number;
  menuWidth: number;
  menuHeight: number;
  bounds: EarContextMenuBounds;
  padding?: number;
}): { x: number; y: number } {
  const padding = params.padding ?? 8;
  const relX = params.clientX - params.bounds.left;
  const relY = params.clientY - params.bounds.top;

  const maxX = Math.max(padding, params.bounds.width - params.menuWidth - padding);
  const maxY = Math.max(padding, params.bounds.height - params.menuHeight - padding);

  let x = relX;
  if (x + params.menuWidth + padding > params.bounds.width) {
    x = relX - params.menuWidth;
  }

  let y = relY;
  if (y + params.menuHeight + padding > params.bounds.height) {
    y = relY - params.menuHeight;
  }

  return {
    x: Math.round(Math.max(padding, Math.min(maxX, x))),
    y: Math.round(Math.max(padding, Math.min(maxY, y))),
  };
}
