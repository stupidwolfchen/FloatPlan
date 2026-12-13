import { useEffect, useRef, useState } from 'react';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface AnimatedPresenceState {
  /** Whether the element should remain mounted in the DOM. */
  mounted: boolean;
  /** Whether the element is currently playing its exit transition. */
  exiting: boolean;
}

/**
 * Keeps a modal, drawer, or popover mounted long enough to play its CSS exit
 * animation before unmounting. Immediately unmounts when reduced motion is preferred.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs = 165,
): AnimatedPresenceState {
  const [mounted, setMounted] = useState(open);
  const [exiting, setExiting] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (open) {
      setMounted(true);
      setExiting(false);
      return;
    }

    if (!mounted) {
      setExiting(false);
      return;
    }

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setExiting(false);
      setMounted(false);
      return;
    }

    setExiting(true);
    timerRef.current = window.setTimeout(() => {
      setMounted(false);
      setExiting(false);
      timerRef.current = null;
    }, exitDurationMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, exitDurationMs, mounted]);

  return { mounted, exiting };
}
