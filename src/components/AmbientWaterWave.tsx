import React, { useEffect, useRef, useState } from 'react';

interface AmbientWaterWaveProps {
  /** Completion ratio in [0, 1]. Higher values gently lift the waterline. */
  progress?: number;
  /** Event trigger value (e.g. completedCount + totalCount). Ripples for 1.2s on change, then rests at 0% GPU. */
  rippleKey?: number | string;
  /** Respect user/system reduced-motion or DND preference. */
  reduceMotion?: boolean;
  /** Compact height variant for QuickCapture or smaller popovers. */
  compact?: boolean;
  className?: string;
}

/**
 * Event-driven translucent ambient water wave ("微澜水位"):
 * - Sits at the bottom of porcelain/jade panels with pointer-events disabled.
 * - Waterline height maps smoothly to today's completion ratio via GPU transform.
 * - Zero continuous animation at idle; ripples gently for 1.2s only when rippleKey changes.
 */
export const AmbientWaterWave: React.FC<AmbientWaterWaveProps> = ({
  progress = 0.25,
  rippleKey,
  reduceMotion = false,
  compact = false,
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const [rippling, setRippling] = useState(false);
  const prevKeyRef = useRef<number | string | undefined>(rippleKey);

  useEffect(() => {
    if (rippleKey === undefined || prevKeyRef.current === rippleKey) {
      return;
    }
    prevKeyRef.current = rippleKey;
    if (reduceMotion) return;

    setRippling(true);
    const timer = window.setTimeout(() => setRippling(false), 1250);
    return () => window.clearTimeout(timer);
  }, [rippleKey, reduceMotion]);

  // Translate waterline smoothly upward as completion ratio increases
  const maxOffset = compact ? 14 : 20;
  const minOffset = compact ? 4 : 3;
  const translateY = Math.round(maxOffset - clamped * (maxOffset - minOffset));

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-x-0 bottom-0 overflow-hidden z-0 ${
        compact ? 'h-[34px]' : 'h-[44px]'
      } ${className}`}
    >
      <div
        className={`fp-ambient-wave-track ${rippling ? 'is-rippling' : ''}`}
        style={{ transform: `translate3d(0, ${translateY}px, 0)` }}
      >
        <svg
          viewBox="0 0 1200 60"
          preserveAspectRatio="none"
          className="w-full h-full block"
        >
          <path
            d="M0,26 C150,48 320,6 480,26 C640,46 820,8 980,26 C1080,38 1150,24 1200,26 L1200,60 L0,60 Z"
            fill="var(--fp-wave-back, color-mix(in srgb, var(--fp-accent) 16%, transparent))"
          />
          <path
            d="M0,34 C180,14 360,50 540,32 C720,14 900,48 1080,30 C1140,24 1180,32 1200,34 L1200,60 L0,60 Z"
            fill="var(--fp-wave-front, color-mix(in srgb, var(--fp-emerald) 18%, transparent))"
          />
        </svg>
      </div>
    </div>
  );
};

export default AmbientWaterWave;
