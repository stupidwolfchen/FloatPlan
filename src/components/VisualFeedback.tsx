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

export const SproutBadge: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <circle cx="12" cy="12" r="10.5" fill="var(--fp-emerald-soft)" stroke="var(--fp-emerald)" strokeOpacity="0.45" strokeWidth="1" />
    <path
      d="M12 17.5V11.2"
      stroke="var(--fp-emerald)"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M12 12.2C12 9.1 14.3 7.2 17 7.2C17 10.1 15 12.2 12 12.2Z"
      fill="var(--fp-emerald)"
      fillOpacity="0.88"
    />
    <path
      d="M12 13.8C12 11.1 9.9 9.4 7.3 9.4C7.3 12 9.2 13.8 12 13.8Z"
      fill="var(--fp-emerald)"
      fillOpacity="0.58"
    />
  </svg>
);

export const SunriseEmptyIllustration: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    width="124"
    height="84"
    viewBox="0 0 124 84"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <radialGradient id="fpSunGlow" cx="50%" cy="68%" r="52%">
        <stop offset="0%" stopColor="var(--fp-emerald)" stopOpacity="0.34" />
        <stop offset="55%" stopColor="var(--fp-accent)" stopOpacity="0.14" />
        <stop offset="100%" stopColor="var(--fp-accent)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="fpSunDisc" x1="62" y1="28" x2="62" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--fp-emerald)" stopOpacity="0.95" />
        <stop offset="100%" stopColor="var(--fp-accent)" stopOpacity="0.72" />
      </linearGradient>
    </defs>
    <ellipse cx="62" cy="56" rx="50" ry="26" fill="url(#fpSunGlow)" />
    <path
      d="M42 58C42 46.954 50.954 38 62 38C73.046 38 82 46.954 82 58"
      fill="url(#fpSunDisc)"
    />
    <path
      d="M22 58H102"
      stroke="var(--fp-border-strong)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M36 65H88"
      stroke="var(--fp-border)"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <circle cx="31" cy="30" r="2" fill="var(--fp-emerald)" fillOpacity="0.65" />
    <circle cx="94" cy="26" r="1.6" fill="var(--fp-accent)" fillOpacity="0.65" />
    <path
      d="M62 21V26M44 26L47.5 29.5M80 26L76.5 29.5"
      stroke="var(--fp-emerald)"
      strokeOpacity="0.55"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

const SPARK_COLORS = ['#34D399', '#60A5FA', '#FBBF24', '#F472B6', '#A78BFA', '#2DD4BF'];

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
}> = ({ focusState, isRunning, size = 'sm' }) => {
  const dim = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  if (focusState === 'needs_attention') {
    return (
      <span className={`relative inline-flex items-center justify-center ${dim} shrink-0`}>
        <span className="absolute inset-0 rounded-full bg-emerald-400/35 fp-emerald-ripple" />
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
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
            strokeWidth="1.8"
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
      <span className="w-[2.5px] h-[9px] rounded-full bg-[var(--fp-text-3)]" />
      <span className="w-[2.5px] h-[9px] rounded-full bg-[var(--fp-text-3)]" />
    </span>
  );
};
