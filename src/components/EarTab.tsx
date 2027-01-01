import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { DrawerDockEdge } from '../types';
import type { ResolvedLocale } from '../lib/i18n';

export interface EarTabProps {
  dockEdge: DrawerDockEdge;
  yRatio: number;
  todayRemainingCount: number;
  hoverOpen?: boolean;
  locale: ResolvedLocale;
  embedded?: boolean;
  onOpenDrawer: () => void;
  onChangeYRatio?: (nextRatio: number) => void;
  onToggleDockEdge?: (nextEdge: DrawerDockEdge) => void;
}

const HOVER_OPEN_DELAY_MS = 220;
const DRAG_THRESHOLD_PX = 5;

function clampYRatio(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0.12, Math.min(0.88, value));
}

export const EarTab: React.FC<EarTabProps> = ({
  dockEdge,
  yRatio,
  todayRemainingCount,
  hoverOpen = false,
  locale,
  embedded = false,
  onOpenDrawer,
  onChangeYRatio,
}) => {
  const isZh = locale === 'zh-CN';
  const isLeft = dockEdge === 'left';
  const hoverTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startScreenY: number;
    startRatio: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => clearHoverTimer, []);

  const handlePointerEnter = () => {
    if (!hoverOpen || dragging) return;
    clearHoverTimer();
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      onOpenDrawer();
    }, HOVER_OPEN_DELAY_MS);
  };

  const handlePointerLeave = () => {
    clearHoverTimer();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    clearHoverTimer();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startScreenY: e.screenY,
      startRatio: yRatio,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors in synthetic test events.
    }
  };

  const computeDraggedRatio = (
    state: { startY: number; startScreenY: number; startRatio: number },
    e: React.PointerEvent<HTMLButtonElement>,
  ): number => {
    if (embedded) {
      return clampYRatio(state.startRatio + (e.clientY - state.startY) / Math.max(window.innerHeight, 320));
    }
    const availHeight =
      typeof window !== 'undefined' && window.screen?.availHeight ? window.screen.availHeight : 900;
    return clampYRatio(state.startRatio + (e.screenY - state.startScreenY) / Math.max(availHeight, 320));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dy = embedded ? e.clientY - state.startY : e.screenY - state.startScreenY;
    if (!state.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
    if (!state.moved) {
      state.moved = true;
      setDragging(true);
    }
    if (onChangeYRatio) {
      onChangeYRatio(computeDraggedRatio(state, e));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore.
    }
    if (!state) return;
    if (state.moved) {
      if (onChangeYRatio) {
        onChangeYRatio(computeDraggedRatio(state, e));
      }
      return;
    }
    onOpenDrawer();
  };

  const roundedClass = isLeft
    ? 'rounded-r-[14px] rounded-l-none border-l-0'
    : 'rounded-l-[14px] rounded-r-none border-r-0';

  const countLabel = todayRemainingCount > 99 ? '99+' : String(Math.max(0, todayRemainingCount));
  const ariaLabel = isZh
    ? todayRemainingCount > 0
      ? `展开微澜待办抽屉，今日剩余 ${todayRemainingCount} 项`
      : '展开微澜待办抽屉，今日已清空'
    : todayRemainingCount > 0
      ? `Open FloatPlan drawer, ${todayRemainingCount} tasks remaining today`
      : 'Open FloatPlan drawer, all done today';

  const button = (
    <button
      type="button"
      data-testid="ear-tab"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStateRef.current = null;
        setDragging(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDrawer();
        }
      }}
      title={ariaLabel}
      aria-label={ariaLabel}
      className={`group relative flex h-[84px] w-[28px] select-none flex-col items-center justify-center gap-2 border ${roundedClass} transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] ${
        dragging ? 'cursor-grabbing' : 'cursor-pointer'
      } ${
        isLeft ? 'hover:translate-x-[2px]' : 'hover:-translate-x-[2px]'
      }`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
        boxShadow: 'var(--shadow-sm, 0 4px 14px rgba(15, 23, 42, 0.08))',
      }}
    >
      <span
        aria-hidden="true"
        className="h-6 w-[3px] rounded-full transition-opacity duration-150 group-hover:opacity-100"
        style={{
          backgroundColor: 'var(--brand-primary)',
          opacity: todayRemainingCount > 0 ? 0.92 : 0.45,
        }}
      />
      {todayRemainingCount > 0 ? (
        <span
          className="font-mono text-[11px] font-semibold leading-none tabular-nums"
          style={{ color: 'var(--fp-text)' }}
        >
          {countLabel}
        </span>
      ) : (
        <Check
          className="h-3.5 w-3.5"
          style={{ color: 'var(--fp-emerald)' }}
          strokeWidth={2.2}
          aria-hidden="true"
        />
      )}
    </button>
  );

  if (embedded) {
    return (
      <div
        className={`fixed z-40 ${isLeft ? 'left-0' : 'right-0'}`}
        style={{
          top: `${Math.round(clampYRatio(yRatio) * 100)}%`,
          transform: 'translateY(-50%)',
        }}
      >
        {button}
      </div>
    );
  }

  return (
    <div
      className={`flex h-screen w-screen items-center ${isLeft ? 'justify-start' : 'justify-end'} bg-transparent`}
    >
      {button}
    </div>
  );
};
