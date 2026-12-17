import React from 'react';
import type { FocusState } from '../types';
import type { ResolvedLocale } from '../lib/i18n';

export function formatFocusedDuration(totalSec: number, locale: ResolvedLocale = 'zh-CN'): string {
  const mins = Math.max(0, Math.round(totalSec / 60));
  if (mins < 60) {
    return locale === 'en' ? `${mins}m` : `${mins}m`;
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Fresh botanical & water-ripple brand icon for 微澜待办 (Floating Todo):
 * Soft pastel watercolor pebble with gentle concentric ripples & a floating tender leaf.
 */
export const FloatPlanLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => {
  const gradId = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={`${gradId}-bg`} x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="55%" stopColor="#5EEAD4" />
          <stop offset="100%" stopColor="#7DD3FC" />
        </linearGradient>
        <linearGradient id={`${gradId}-sheen`} x1="14" y1="1.5" x2="14" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Soft pebble squircle */}
      <rect x="1.5" y="1.5" width="25" height="25" rx="8.5" fill={`url(#${gradId}-bg)`} />
      <rect x="2" y="2" width="24" height="12.5" rx="7.5" fill={`url(#${gradId}-sheen)`} />
      {/* Gentle concentric water ripples */}
      <ellipse cx="14" cy="18.2" rx="8.5" ry="3.2" stroke="#FFFFFF" strokeOpacity="0.52" strokeWidth="1.2" />
      <ellipse cx="14" cy="18.2" rx="4.8" ry="1.7" stroke="#FFFFFF" strokeOpacity="0.82" strokeWidth="1.1" />
      {/* Floating tender leaf resting over the ripple */}
      <path
        d="M9.6 15.6C9.6 10.6 13.4 7.4 18.8 7.4C18.6 12.6 15.4 15.8 9.6 15.6Z"
        fill="#FFFFFF"
        fillOpacity="0.95"
      />
      {/* Delicate leaf vein */}
      <path
        d="M10.4 15C12.5 13 14.8 11.2 17.2 9.4"
        stroke="#34D399"
        strokeOpacity="0.72"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      {/* Tiny morning dewdrop */}
      <circle cx="8.6" cy="10.2" r="1.25" fill="#FFFFFF" fillOpacity="0.85" />
    </svg>
  );
};

/**
 * Fresh watercolor dual-leaf sprout badge with a tiny morning dewdrop.
 */
export const SproutBadge: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => {
  const gradId = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={`${gradId}-leaf`} x1="12" y1="6" x2="18" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="var(--fp-emerald)" />
        </linearGradient>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="10.2"
        fill="var(--fp-emerald-soft)"
        stroke="var(--fp-emerald)"
        strokeOpacity="0.32"
        strokeWidth="1"
      />
      {/* Gentle curved stem */}
      <path
        d="M12 17.6C12 15.2 12 13 12 11.2"
        stroke="var(--fp-emerald)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Right main tender leaf */}
      <path
        d="M12 12.4C12 9 14.5 6.8 17.6 6.8C17.4 10.1 15.2 12.4 12 12.4Z"
        fill={`url(#${gradId}-leaf)`}
      />
      {/* Left soft baby leaf */}
      <path
        d="M12 14.1C12 11.4 9.8 9.6 7 9.6C7.1 12.3 9.1 14.1 12 14.1Z"
        fill="var(--fp-emerald)"
        fillOpacity="0.52"
      />
      {/* Morning dew highlight */}
      <circle cx="15.2" cy="8.9" r="0.9" fill="#FFFFFF" fillOpacity="0.85" />
    </svg>
  );
};

/**
 * Calm fresh pastel lakeside & paper-boat illustration for all-done / empty states.
 */
export const SunriseEmptyIllustration: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const id = React.useId();
  return (
    <svg
      width="148"
      height="96"
      viewBox="0 0 148 96"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="56%" r="52%">
          <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.32" />
          <stop offset="55%" stopColor="#7DD3FC" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-sun`} x1="74" y1="22" x2="74" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#A7F3D0" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id={`${id}-sail`} x1="68" y1="36" x2="86" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0.85" />
        </linearGradient>
      </defs>

      {/* Soft morning watercolor halo */}
      <ellipse cx="74" cy="54" rx="58" ry="30" fill={`url(#${id}-glow)`} />

      {/* Warm pastel morning sun */}
      <circle cx="95" cy="33" r="11" fill={`url(#${id}-sun)`} />

      {/* Fluffy minimalist clouds */}
      <path
        d="M32 34C32 31.2 34.2 29 37 29C37.8 29 38.6 29.2 39.2 29.6C40.1 27.6 42.1 26.2 44.5 26.2C47.7 26.2 50.3 28.8 50.3 32C50.3 32.2 50.3 32.4 50.2 32.6C51.8 33 53 34.4 53 36.1C53 38.1 51.4 39.7 49.4 39.7H35.5C33.6 39.7 32 38.1 32 36.2V34Z"
        fill="var(--fp-card)"
        fillOpacity="0.82"
        stroke="var(--fp-border-strong)"
        strokeWidth="1"
      />
      <path
        d="M105 42C105 40.3 106.4 39 108.1 39C108.8 39 109.4 39.2 109.9 39.6C110.6 38.4 111.9 37.6 113.4 37.6C115.6 37.6 117.4 39.4 117.4 41.6C118.6 41.9 119.5 43 119.5 44.3C119.5 45.8 118.3 47 116.8 47H107.6C106.2 47 105 45.8 105 44.4V42Z"
        fill="var(--fp-card)"
        fillOpacity="0.7"
        stroke="var(--fp-border)"
        strokeWidth="0.9"
      />

      {/* Paper boat floating gently on the calm lake */}
      <path
        d="M73 37L85 57H73V37Z"
        fill={`url(#${id}-sail)`}
        stroke="var(--fp-accent)"
        strokeOpacity="0.45"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M73 41L63 57H73V41Z"
        fill="var(--fp-accent-soft)"
        stroke="var(--fp-accent)"
        strokeOpacity="0.45"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M57 57H91L86 64H62L57 57Z"
        fill="var(--fp-card)"
        stroke="var(--fp-emerald)"
        strokeOpacity="0.65"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />

      {/* Calm water ripples */}
      <path
        d="M30 66C44 63.5 58 68.5 74 66C90 63.5 104 68.5 118 66"
        stroke="var(--fp-accent)"
        strokeOpacity="0.42"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M44 73.5C56 71.8 66 75.2 78 73.5C90 71.8 98 74.8 106 73.5"
        stroke="var(--fp-emerald)"
        strokeOpacity="0.4"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M60 80.5H88"
        stroke="var(--fp-border-strong)"
        strokeOpacity="0.5"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Tiny botanical sparkles */}
      <circle cx="40" cy="54" r="1.8" fill="#6EE7B7" fillOpacity="0.75" />
      <circle cx="110" cy="56" r="1.5" fill="#7DD3FC" fillOpacity="0.75" />
      <path
        d="M62 24V28M60 26H64"
        stroke="#6EE7B7"
        strokeOpacity="0.75"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Light watercolor ripple-and-leaf decorative illustration for the Trajectory Hero Card.
 */
export const RippleEchoIllustration: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const id = React.useId();
  return (
    <svg
      width="74"
      height="46"
      viewBox="0 0 74 46"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={`${id}-leaf`} x1="34" y1="6" x2="54" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.68" />
        </linearGradient>
      </defs>
      {/* Concentric translucent water ripples */}
      <ellipse cx="40" cy="31" rx="28" ry="10.5" stroke="var(--fp-accent)" strokeOpacity="0.22" strokeWidth="1.1" />
      <ellipse cx="40" cy="31" rx="18" ry="6.5" stroke="var(--fp-emerald)" strokeOpacity="0.34" strokeWidth="1.15" />
      <ellipse cx="40" cy="31" rx="8.5" ry="3.2" fill="var(--fp-emerald-soft)" stroke="var(--fp-emerald)" strokeOpacity="0.48" strokeWidth="1" />
      {/* Drifting watercolor leaf */}
      <path
        d="M35 28C35 19.5 41.5 13 51.5 12.5C51 21.5 45 28 35 28Z"
        fill={`url(#${id}-leaf)`}
      />
      <path
        d="M36.5 26.8C40.5 23 44.5 19.4 48.5 15.8"
        stroke="#FFFFFF"
        strokeOpacity="0.75"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      {/* Gentle sparkles */}
      <circle cx="20" cy="15" r="1.8" fill="#6EE7B7" fillOpacity="0.7" />
      <circle cx="62" cy="12" r="1.4" fill="#FDE68A" fillOpacity="0.85" />
      <path
        d="M27 8V12M25 10H29"
        stroke="var(--fp-accent)"
        strokeOpacity="0.55"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Quiet lotus-leaf & dewdrop illustration for empty trajectory / history states.
 */
export const QuietPondIllustration: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    width="104"
    height="64"
    viewBox="0 0 104 64"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <ellipse cx="52" cy="40" rx="38" ry="14" fill="var(--fp-emerald-soft)" fillOpacity="0.6" />
    <ellipse cx="52" cy="40" rx="28" ry="9.5" stroke="var(--fp-accent)" strokeOpacity="0.28" strokeWidth="1.1" />
    {/* Soft lily pad */}
    <path
      d="M52 38L66 34.5C63.5 29.2 58.2 26 52 26C42.8 26 35.5 31.8 35.5 39C35.5 46.2 42.8 52 52 52C60.5 52 67.5 47 68.4 40.5L52 38Z"
      fill="var(--fp-emerald)"
      fillOpacity="0.32"
      stroke="var(--fp-emerald)"
      strokeOpacity="0.65"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* Dewdrop pearl on lily pad */}
    <circle cx="46" cy="37" r="2.6" fill="#FFFFFF" fillOpacity="0.88" />
    <circle cx="45.2" cy="36.2" r="0.8" fill="var(--fp-accent)" fillOpacity="0.55" />
    <circle cx="24" cy="24" r="1.5" fill="#7DD3FC" fillOpacity="0.7" />
    <circle cx="80" cy="22" r="1.8" fill="#6EE7B7" fillOpacity="0.75" />
  </svg>
);

// Soft pastel macaron petals & dewdrops for gentle completion celebration
const SPARK_COLORS = ['#6EE7B7', '#7DD3FC', '#FDE68A', '#F9A8D4', '#C4B5FD', '#5EEAD4'];

export const CompletionSparks: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
      {SPARK_COLORS.map((color, idx) => {
        const angle = idx * 60;
        return (
          <span
            key={color}
            className="fp-spark-dot"
            style={
              {
                backgroundColor: color,
                '--spark-angle': `${angle}deg`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
};

export const FocusStatusGlyph: React.FC<{
  focusState: FocusState;
  isRunning: boolean;
  size?: 'sm' | 'md';
  accentColor?: string;
}> = ({ focusState, isRunning, size = 'sm', accentColor }) => {
  const dim = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  if (focusState === 'needs_attention') {
    return (
      <span className={`relative inline-flex items-center justify-center ${dim} shrink-0`}>
        <span className="absolute inset-0 rounded-full bg-emerald-400/35 fp-emerald-ripple" />
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
      </span>
    );
  }

  if (focusState === 'waiting') {
    return (
      <span className={`inline-flex items-center justify-center ${dim} shrink-0`}>
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 fp-spin-slow" fill="none" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="5.5"
            stroke="var(--fp-indigo)"
            strokeWidth="1.6"
            strokeDasharray="3.2 2.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (isRunning) {
    return (
      <span
        className={`inline-flex items-end justify-center gap-[1.5px] ${dim} pb-[2px] shrink-0`}
        style={accentColor ? ({ '--fp-eq-color': accentColor } as React.CSSProperties) : undefined}
        aria-hidden="true"
      >
        <span className="fp-eq-bar fp-eq-1" />
        <span className="fp-eq-bar fp-eq-2" />
        <span className="fp-eq-bar fp-eq-3" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center gap-[2px] ${dim} shrink-0 opacity-75`}
      aria-hidden="true"
    >
      <span className="w-[2.2px] h-[8.5px] rounded-full bg-[var(--fp-text-3)]" />
      <span className="w-[2.2px] h-[8.5px] rounded-full bg-[var(--fp-text-3)]" />
    </span>
  );
};
