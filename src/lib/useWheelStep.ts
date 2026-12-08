import { useEffect, useRef } from 'react';
import { stepEstimatedMinutes } from './sorting';

export function useWheelEstimateStep(
  ref: React.RefObject<HTMLElement | null>,
  currentMin: number | null,
  onStep: (nextMin: number) => void,
  enabled = true,
): void {
  const latestMinRef = useRef(currentMin);
  const latestOnStepRef = useRef(onStep);
  latestMinRef.current = currentMin;
  latestOnStepRef.current = onStep;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let lastStepAt = 0;
    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      // Throttle rapid trackpad inertial events to crisp ~70ms steps
      if (now - lastStepAt < 70) return;
      lastStepAt = now;

      const next = stepEstimatedMinutes(latestMinRef.current, e.deltaY);
      latestMinRef.current = next;
      latestOnStepRef.current(next);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [ref, enabled]);
}
