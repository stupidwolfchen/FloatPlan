import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  saveAppearancePrefs,
  type PetAccessoryId,
  type PetDailyGoalMin,
  type PetMood,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import type { PetBubblePlacement, PetMicroAction } from '../lib/petMotion';
import {
  computePetRingProgress,
  evaluatePetCareState,
  formatRestCountdown,
  getPetGrowthMeta,
  getPetSceneMeta,
  getQingtuanFarewellLine,
  getQingtuanLine,
  getQingtuanPosterQuote,
  getQingtuanShiftGreeting,
  resolvePetGrowthStage,
  resolvePetScenePhase,
  type PetCareState,
  type PetGrowthStage,
  type PetScenePhase,
} from '../lib/petState';

export {
  computePetRingProgress,
  evaluatePetCareState,
  formatRestCountdown,
  getPetGrowthMeta,
  getPetSceneMeta,
  resolvePetGrowthStage,
  resolvePetScenePhase,
  type PetCareState,
  type PetGrowthStage,
  type PetScenePhase,
};

export type PetTimePhase = 'morning' | 'day' | 'noon' | 'afternoon' | 'evening' | 'night';
export type PetMilestone = 'none' | 'flow45' | 'deep90';

export function resolvePetTimePhase(now: Date = new Date()): PetTimePhase {
  const h = now.getHours();
  if (h >= 6 && h < 9) return 'morning';
  if (h >= 9 && h < 12) return 'day';
  if (h >= 12 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 20) return 'evening';
  return 'night';
}

export function resolvePetMilestone(focusedSec: number): PetMilestone {
  if (focusedSec >= 90 * 60) return 'deep90';
  if (focusedSec >= 45 * 60) return 'flow45';
  return 'none';
}

/**
 * Derive automatic mood from current focus & time context (#69).
 * Priority: celebrating > feeding > reminder > ai_waiting > focusing > paused > overdue > sleepy > idle
 */
export function resolveAutoPetMood(params: {
  isFocusing: boolean;
  isPaused?: boolean;
  hasOverdue?: boolean;
  hasAiWaiting?: boolean;
  isFeeding?: boolean;
  hasReminder?: boolean;
  allDoneToday?: boolean;
  now?: Date;
}): PetMood {
  if (params.allDoneToday) return 'celebrating';
  if (params.isFeeding) return 'feeding';
  if (params.hasReminder) return 'reminder';
  if (params.hasAiWaiting) return 'ai_waiting';
  if (params.isFocusing) return 'focusing';
  if (params.isPaused) return 'paused';
  if (params.hasOverdue) return 'overdue';
  const hour = (params.now ?? new Date()).getHours();
  if (hour >= 22 || hour < 6) return 'sleepy';
  return 'idle';
}

export function getPetDisplayName(
  _variant: PetVariantId,
  locale: ResolvedLocale,
  customName?: string,
): string {
  const trimmed = customName?.trim();
  if (trimmed) return trimmed;
  return locale === 'zh-CN' ? '青团' : 'Pip';
}

/** Real-time-aligned shift greeting delegating to single flagship IP copy (#70). */
export function getPetShiftGreeting(
  _variant: PetVariantId,
  locale: ResolvedLocale,
  now: Date = new Date(),
  petName?: string,
): string {
  return getQingtuanShiftGreeting(locale, now, petName);
}

/** Calm storybook whisper line delegating to single flagship IP copy. */
export function getPetLine(
  _variant: PetVariantId,
  mood: PetMood,
  locale: ResolvedLocale,
  seed: number = 0,
  context?: {
    now?: Date;
    focusedSec?: number;
    petName?: string;
    scenePhase?: PetScenePhase;
    growthStage?: PetGrowthStage;
    careState?: PetCareState;
  },
): string {
  return getQingtuanLine({
    mood,
    locale,
    seed,
    scenePhase: context?.scenePhase,
    growthStage: context?.growthStage,
    careState: context?.careState,
    focusedSec: context?.focusedSec,
    now: context?.now,
    petName: context?.petName,
  });
}

/** Personalized wrap-up line for ExitRitualModal (#65). */
export function getPetFarewellLine(
  _variant: PetVariantId,
  params: {
    completedCount: number;
    pendingCount: number;
    todayFocusedSec: number;
    hour: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): string {
  return getQingtuanFarewellLine(params, locale);
}

/** Personalized watercolor poster signature quote for TrajectoryShareCard (#65). */
export function getPetPosterQuote(
  _variant: PetVariantId,
  params: {
    totalCompleted: number;
    totalFocusedSec: number;
    streakDays: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): { speaker: string; quote: string } {
  return getQingtuanPosterQuote(params, locale);
}

// ==================== FLAGSHIP WATERCOLOR IP: 青团 / PIP (v0.7.0) ====================

type StaticExpression = 'calm' | 'focused' | 'happy' | 'sleepy' | 'gentle';

export function resolveStaticExpression(mood: PetMood): StaticExpression {
  if (mood === 'celebrating' || mood === 'petted' || mood === 'feeding') return 'happy';
  if (mood === 'sleepy' || mood === 'paused') return 'sleepy';
  if (mood === 'focusing') return 'focused';
  if (mood === 'overdue' || mood === 'reminder' || mood === 'ai_waiting') return 'gentle';
  return 'calm';
}

function buildFourPointStar(cx: number, cy: number, outerR: number, innerR = outerR * 0.3): string {
  return [
    `M${cx} ${cy - outerR}`,
    `L${cx + innerR} ${cy - innerR}`,
    `L${cx + outerR} ${cy}`,
    `L${cx + innerR} ${cy + innerR}`,
    `L${cx} ${cy + outerR}`,
    `L${cx - innerR} ${cy + innerR}`,
    `L${cx - outerR} ${cy}`,
    `L${cx - innerR} ${cy - innerR}`,
    'Z',
  ].join(' ');
}

function sanitizeSvgId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'qt';
}

function resolveEffectiveExpression(mood: PetMood, careState: PetCareState): StaticExpression {
  if (careState === 'resting') return 'sleepy';
  if (careState === 'rest_done') return 'happy';
  if (mood === 'petted' || mood === 'celebrating' || mood === 'feeding') return 'happy';
  if (careState === 'tea_break' || careState === 'task_overrun') return 'gentle';
  return resolveStaticExpression(mood);
}

function resolveSceneWashStops(phase: PetScenePhase): {
  innerColor: string;
  innerOpacity: number;
  midColor: string;
  midOpacity: number;
} {
  switch (phase) {
    case 'morning':
      return {
        innerColor: 'var(--status-warning)',
        innerOpacity: 0.2,
        midColor: 'var(--fp-rose)',
        midOpacity: 0.08,
      };
    case 'afternoon':
      return {
        innerColor: 'var(--status-warning)',
        innerOpacity: 0.14,
        midColor: 'var(--brand-primary)',
        midOpacity: 0.11,
      };
    case 'evening':
      return {
        innerColor: 'var(--status-warning)',
        innerOpacity: 0.24,
        midColor: 'var(--fp-rose)',
        midOpacity: 0.13,
      };
    case 'night':
      return {
        innerColor: 'var(--status-info)',
        innerOpacity: 0.18,
        midColor: 'var(--brand-primary)',
        midOpacity: 0.1,
      };
    case 'day':
    default:
      return {
        innerColor: 'var(--brand-primary)',
        innerOpacity: 0.16,
        midColor: 'var(--status-info)',
        midOpacity: 0.07,
      };
  }
}

export interface QingtuanSvgProps {
  mood: PetMood;
  scenePhase?: PetScenePhase;
  growthStage?: PetGrowthStage;
  careState?: PetCareState;
  detailMode?: 'compact' | 'full';
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  quiet?: boolean;
  idPrefix?: string;
}

const QingtuanFace: React.FC<{
  expr: StaticExpression;
  isCareOverrun: boolean;
}> = ({ expr, isCareOverrun }) => {
  const leftX = 31.8;
  const rightX = 46.2;
  const eyeY = 39.2;
  const midX = 39.0;
  const beakY = 42.0;

  const renderBeak = (happy = false) => {
    if (happy) {
      return (
        <g>
          <path
            d={`M${midX - 2.6} ${beakY - 0.6} Q${midX} ${beakY - 2.0} ${midX + 2.6} ${beakY - 0.6} Q${midX} ${beakY + 3.0} ${midX - 2.6} ${beakY - 0.6} Z`}
            fill="var(--status-warning)"
            fillOpacity="0.92"
            stroke="var(--status-warning)"
            strokeOpacity="0.28"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <path
            d={`M${midX - 1.5} ${beakY + 0.1} Q${midX} ${beakY + 1.8} ${midX + 1.5} ${beakY + 0.1}`}
            fill="var(--fp-rose)"
            fillOpacity="0.45"
          />
        </g>
      );
    }
    return (
      <g>
        <path
          d={`M${midX - 2.3} ${beakY - 0.3} Q${midX} ${beakY - 2.1} ${midX + 2.3} ${beakY - 0.3} Q${midX} ${beakY + 1.55} ${midX - 2.3} ${beakY - 0.3} Z`}
          fill="var(--status-warning)"
          fillOpacity="0.9"
          stroke="var(--status-warning)"
          strokeOpacity="0.26"
          strokeWidth="0.55"
          strokeLinejoin="round"
        />
        <path
          d={`M${midX - 1.6} ${beakY + 0.05} Q${midX} ${beakY + 0.95} ${midX + 1.6} ${beakY + 0.05}`}
          fill="none"
          stroke="var(--fp-pet-eye, var(--fp-text))"
          strokeOpacity="0.22"
          strokeWidth="0.6"
          strokeLinecap="round"
        />
      </g>
    );
  };

  if (expr === 'happy') {
    return (
      <g>
        <g
          fill="none"
          stroke="var(--fp-pet-eye, var(--fp-text))"
          strokeWidth="1.95"
          strokeLinecap="round"
          strokeOpacity="0.88"
        >
          <path d={`M${leftX - 2.8} ${eyeY + 0.8} Q${leftX} ${eyeY - 2.5} ${leftX + 2.8} ${eyeY + 0.8}`} />
          <path d={`M${rightX - 2.8} ${eyeY + 0.8} Q${rightX} ${eyeY - 2.5} ${rightX + 2.8} ${eyeY + 0.8}`} />
        </g>
        {renderBeak(true)}
      </g>
    );
  }

  if (expr === 'sleepy') {
    return (
      <g>
        <g
          fill="none"
          stroke="var(--fp-pet-eye, var(--fp-text))"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeOpacity="0.72"
        >
          <path d={`M${leftX - 2.7} ${eyeY - 0.1} Q${leftX} ${eyeY + 2.1} ${leftX + 2.7} ${eyeY - 0.1}`} />
          <path d={`M${rightX - 2.7} ${eyeY - 0.1} Q${rightX} ${eyeY + 2.1} ${rightX + 2.7} ${eyeY - 0.1}`} />
        </g>
        {renderBeak(false)}
      </g>
    );
  }

  if (expr === 'focused') {
    return (
      <g>
        {[leftX, rightX].map((cx) => (
          <g key={cx}>
            <ellipse
              cx={cx}
              cy={eyeY + 0.2}
              rx="2.3"
              ry="2.05"
              fill="var(--fp-pet-eye, var(--fp-text))"
              fillOpacity="0.9"
            />
            <circle cx={cx - 0.7} cy={eyeY - 0.55} r="0.82" fill="var(--fp-pet-glint, var(--bg-surface-elevated))" />
            <circle
              cx={cx + 0.78}
              cy={eyeY + 0.72}
              r="0.34"
              fill="var(--fp-pet-glint, var(--bg-surface-elevated))"
              fillOpacity="0.85"
            />
          </g>
        ))}
        {renderBeak(false)}
      </g>
    );
  }

  if (expr === 'gentle') {
    return (
      <g transform="rotate(-3.2 38.8 43.2)">
        {[leftX, rightX].map((cx) => (
          <g key={cx}>
            <circle cx={cx + 0.25} cy={eyeY - 0.15} r="2.45" fill="var(--fp-pet-eye, var(--fp-text))" fillOpacity="0.9" />
            <circle cx={cx - 0.5} cy={eyeY - 0.9} r="0.94" fill="var(--fp-pet-glint, var(--bg-surface-elevated))" />
            <circle
              cx={cx + 0.92}
              cy={eyeY + 0.5}
              r="0.38"
              fill="var(--fp-pet-glint, var(--bg-surface-elevated))"
              fillOpacity="0.86"
            />
          </g>
        ))}
        {renderBeak(false)}
        {!isCareOverrun && (
          <path
            d={`M${leftX - 2.1} ${eyeY - 4.1} Q${leftX} ${eyeY - 4.8} ${leftX + 2.0} ${eyeY - 4.2}`}
            fill="none"
            stroke="var(--brand-primary)"
            strokeOpacity="0.26"
            strokeWidth="1"
            strokeLinecap="round"
          />
        )}
      </g>
    );
  }

  return (
    <g>
      {[leftX, rightX].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={eyeY} r="2.45" fill="var(--fp-pet-eye, var(--fp-text))" fillOpacity="0.9" />
          <circle cx={cx - 0.78} cy={eyeY - 0.78} r="0.92" fill="var(--fp-pet-glint, var(--bg-surface-elevated))" />
          <circle
            cx={cx + 0.78}
            cy={eyeY + 0.75}
            r="0.38"
            fill="var(--fp-pet-glint, var(--bg-surface-elevated))"
            fillOpacity="0.86"
          />
        </g>
      ))}
      {renderBeak(false)}
    </g>
  );
};

const QingtuanCrown: React.FC<{
  stage: PetGrowthStage;
  isFull: boolean;
  isRestDone: boolean;
  sproutGradId: string;
  accessory: PetAccessoryId;
}> = ({ stage, isFull, isRestDone, sproutGradId, accessory }) => {
  const showLeafHat = accessory === 'leaf_hat';

  return (
    <g>
      {isRestDone && (
        <circle cx="38.8" cy="19.2" r="9.5" fill="var(--status-success)" fillOpacity="0.16" />
      )}
      {stage === 'seed' && (
        <g>
          <path
            d="M39 25.2 C37.2 21.8 34.4 20.5 34.8 18.8 C36.9 19.2 38.6 21.2 39.2 24.4"
            fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
            stroke="var(--brand-primary)"
            strokeOpacity="0.26"
            strokeWidth="0.95"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M39.4 24.8 C40.8 21.2 43.2 20.2 43.7 21.6 C43.2 23 41.4 24 39.7 25.2"
            fill="var(--brand-primary)"
            fillOpacity="0.22"
            stroke="var(--brand-primary)"
            strokeOpacity="0.24"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {(stage === 'sprout' || stage === 'bloom' || stage === 'starlight') && (
        <g>
          {stage === 'starlight' && (
            <ellipse
              cx="38.8"
              cy="15.8"
              rx={isFull ? 14 : 12.2}
              ry={isFull ? 5.6 : 4.8}
              fill="none"
              stroke="var(--status-warning)"
              strokeOpacity="0.26"
              strokeWidth="0.85"
              strokeDasharray="2.4 2.4"
            />
          )}
          <path
            d="M39 25.6 Q39.4 21.2 38.6 17.8"
            fill="none"
            stroke="var(--status-success)"
            strokeOpacity="0.72"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M38.8 21.6 C34.2 19.6 31.2 16.2 32.8 14.5 C34.8 13.6 37.8 16.2 38.9 20.4 Z"
            fill={`url(#${sproutGradId})`}
            stroke="var(--status-success)"
            strokeOpacity="0.26"
            strokeWidth="0.65"
          />
          <path
            d="M39.0 20.6 C42.8 17.8 46.2 16.2 46.2 18.4 C45.8 20.8 42.4 22.0 39.0 21.5 Z"
            fill="var(--status-success)"
            fillOpacity="0.58"
            stroke="var(--status-success)"
            strokeOpacity="0.24"
            strokeWidth="0.65"
          />
          {isFull && (
            <path
              d="M34.2 16.1 Q36.6 17.4 37.9 19.3"
              fill="none"
              stroke="var(--fp-pet-feather, var(--bg-surface-elevated))"
              strokeOpacity="0.52"
              strokeWidth="0.65"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {(stage === 'bloom' || stage === 'starlight') && (
        <g transform="translate(38.6, 14.8)">
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-2.8"
              rx="1.95"
              ry="2.65"
              transform={`rotate(${deg})`}
              fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
              stroke="var(--brand-primary)"
              strokeOpacity="0.26"
              strokeWidth="0.6"
            />
          ))}
          <circle cx="0" cy="0" r="1.55" fill="var(--status-warning)" fillOpacity="0.88" />
        </g>
      )}

      {stage === 'starlight' && (
        <g>
          <path d={buildFourPointStar(25.2, 13.5, 2.7, 0.72)} fill="var(--status-warning)" fillOpacity="0.84" />
          <path d={buildFourPointStar(52.5, 14.8, 2.2, 0.62)} fill="var(--brand-primary)" fillOpacity="0.68" />
          {isFull && (
            <path d={buildFourPointStar(47.2, 8.8, 1.65, 0.46)} fill="var(--status-warning)" fillOpacity="0.62" />
          )}
        </g>
      )}

      {showLeafHat && (
        <g transform="translate(49.5, 28.5) rotate(18)">
          <path
            d="M0 0 C2.6 -3.8 7.0 -4.2 7.2 -1.2 C6.4 1.6 2.8 2.2 0 0 Z"
            fill="var(--status-success)"
            fillOpacity="0.66"
            stroke="var(--status-success)"
            strokeOpacity="0.28"
            strokeWidth="0.65"
          />
          <path
            d="M1.2 -0.3 Q4.2 -1.3 6.0 -1.0"
            fill="none"
            stroke="var(--fp-pet-feather, var(--bg-surface-elevated))"
            strokeOpacity="0.5"
            strokeWidth="0.55"
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
};

const MiniTeacup: React.FC<{
  isFull: boolean;
  showWarmSteamDot: boolean;
}> = ({ isFull, showWarmSteamDot }) => {
  if (!isFull) {
    return (
      <g transform="translate(5.5, 52.5)">
        <path
          d="M2.2 4.6 H11.2 L10.3 10.6 C10.1 11.7 9.1 12.4 7.9 12.4 H5.5 C4.3 12.4 3.3 11.7 3.1 10.6 Z"
          fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
          stroke="var(--brand-primary)"
          strokeOpacity="0.3"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
        <ellipse cx="6.7" cy="4.6" rx="4.2" ry="1.2" fill="var(--status-warning)" fillOpacity="0.62" />
        <path
          d="M10.9 6.0 C13.0 6.0 13.0 9.4 10.6 9.6"
          fill="none"
          stroke="var(--brand-primary)"
          strokeOpacity="0.28"
          strokeWidth="0.85"
          strokeLinecap="round"
        />
        {showWarmSteamDot && (
          <circle cx="6.7" cy="1.2" r="1.2" fill="var(--status-warning)" fillOpacity="0.78" />
        )}
      </g>
    );
  }

  return (
    <g transform="translate(5.5, 52)">
      <ellipse cx="7.4" cy="14.2" rx="6.6" ry="1.6" fill="var(--brand-primary)" fillOpacity="0.14" />
      <path
        d="M2.0 5.4 H12.8 L11.7 12.0 C11.4 13.3 10.2 14.0 8.8 14.0 H6.0 C4.6 14.0 3.4 13.3 3.1 12.0 Z"
        fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
        stroke="var(--brand-primary)"
        strokeOpacity="0.3"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M3.2 9.6 H11.6 L11.2 12.0 C11.0 12.8 10.1 13.3 8.8 13.3 H6.0 C4.7 13.3 3.8 12.8 3.6 12.0 Z"
        fill="var(--brand-primary)"
        fillOpacity="0.12"
      />
      <ellipse cx="7.4" cy="5.4" rx="5.2" ry="1.5" fill="var(--status-warning)" fillOpacity="0.58" />
      <path
        d="M12.5 6.8 C15.2 6.8 15.2 10.7 12.0 10.9"
        fill="none"
        stroke="var(--brand-primary)"
        strokeOpacity="0.28"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path
        d="M5.6 3.0 C4.9 1.6 6.2 0.8 5.8 -0.8"
        fill="none"
        stroke="var(--status-warning)"
        strokeOpacity="0.46"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path
        d="M9.0 2.6 C8.4 1.3 9.7 0.5 9.2 -1.0"
        fill="none"
        stroke="var(--brand-primary)"
        strokeOpacity="0.3"
        strokeWidth="0.85"
        strokeLinecap="round"
      />
      {showWarmSteamDot && (
        <circle cx="7.3" cy="-2.2" r="1.4" fill="var(--status-warning)" fillOpacity="0.85" />
      )}
    </g>
  );
};

const WarmLantern: React.FC<{
  lanternGradId: string;
  breathe: boolean;
  isFull: boolean;
}> = ({ lanternGradId, breathe, isFull }) => (
  <g transform="translate(61.8, 50.5)">
    <circle
      cx="6"
      cy="8.5"
      r={isFull ? 10.5 : 8.5}
      fill={`url(#${lanternGradId})`}
      className={breathe ? 'fp-pet-focus-breathe' : undefined}
    />
    <path
      d="M3.6 3.2 C3.6 0.6 8.4 0.6 8.4 3.2"
      fill="none"
      stroke="var(--status-warning)"
      strokeOpacity="0.48"
      strokeWidth="0.95"
      strokeLinecap="round"
    />
    <rect
      x="2.2"
      y="4.2"
      width="7.6"
      height="8.6"
      rx="3.0"
      fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
      fillOpacity="0.92"
      stroke="var(--status-warning)"
      strokeOpacity="0.3"
      strokeWidth="0.85"
    />
    <rect x="3.4" y="5.4" width="5.2" height="6.2" rx="2.0" fill="var(--status-warning)" fillOpacity="0.28" />
    <rect x="1.8" y="3.0" width="8.4" height="1.5" rx="0.75" fill="var(--status-warning)" fillOpacity="0.68" />
    <rect x="1.8" y="12.6" width="8.4" height="1.5" rx="0.75" fill="var(--status-warning)" fillOpacity="0.68" />
    <circle cx="6" cy="8.5" r="1.7" fill="var(--status-warning)" fillOpacity="0.92" />
    <circle cx="5.6" cy="7.9" r="0.65" fill="var(--fp-pet-glint, var(--bg-surface-elevated))" />
  </g>
);

export const QingtuanSvg: React.FC<QingtuanSvgProps> = ({
  mood,
  scenePhase = 'day',
  growthStage = 'seed',
  careState = 'none',
  detailMode = 'full',
  accessory = 'none',
  quiet = false,
  idPrefix,
}) => {
  const reactId = useId();
  const uid = sanitizeSvgId(idPrefix ? `${idPrefix}-${reactId}` : `qt-${reactId}`);
  const isFull = detailMode === 'full';
  const expr = resolveEffectiveExpression(mood, careState);
  const wash = resolveSceneWashStops(scenePhase);
  const isJoyful = expr === 'happy';
  const isOverrun = careState === 'task_overrun';
  const isTeaBreak = careState === 'tea_break';
  const isRestDone = careState === 'rest_done';
  const showTeacup = scenePhase === 'afternoon' || isTeaBreak;
  const showLantern = scenePhase === 'night' || accessory === 'night_lamp';
  const wingShiftY = isJoyful ? -1.0 : isOverrun ? -0.7 : 0;
  const tailRotate = isJoyful ? -4.5 : isOverrun ? -2.8 : 0;
  const blushOpacity = isJoyful ? 0.96 : 0.72;

  const sceneGradId = `${uid}-scene`;
  const bodyWashId = `${uid}-body-wash`;
  const wingGradId = `${uid}-wing`;
  const tailGradId = `${uid}-tail`;
  const blushGradId = `${uid}-blush`;
  const lanternGradId = `${uid}-lantern`;
  const sproutGradId = `${uid}-sprout`;

  return (
    <svg
      viewBox="0 0 80 80"
      className="w-full h-full block fp-qingtuan-svg"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={sceneGradId} cx="46%" cy="46%" r="52%">
          <stop offset="0%" stopColor={wash.innerColor} stopOpacity={wash.innerOpacity} />
          <stop offset="56%" stopColor={wash.midColor} stopOpacity={wash.midOpacity} />
          <stop offset="100%" stopColor={wash.midColor} stopOpacity="0" />
        </radialGradient>

        <radialGradient id={bodyWashId} cx="68%" cy="76%" r="64%">
          <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.22" />
          <stop offset="58%" stopColor="var(--brand-primary)" stopOpacity="0.06" />
          <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={wingGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--brand-hover)" stopOpacity="0.44" />
          <stop offset="58%" stopColor="var(--brand-primary)" stopOpacity="0.66" />
          <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.82" />
        </linearGradient>

        <linearGradient id={tailGradId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.62" />
          <stop offset="100%" stopColor="var(--brand-hover)" stopOpacity="0.28" />
        </linearGradient>

        <radialGradient id={blushGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--fp-rose)" stopOpacity="0.34" />
          <stop offset="58%" stopColor="var(--status-warning)" stopOpacity="0.14" />
          <stop offset="100%" stopColor="var(--fp-rose)" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={lanternGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--status-warning)" stopOpacity="0.42" />
          <stop offset="52%" stopColor="var(--status-warning)" stopOpacity="0.14" />
          <stop offset="100%" stopColor="var(--status-warning)" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={sproutGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--status-success)" stopOpacity="0.72" />
          <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.68" />
        </linearGradient>
      </defs>

      {/* Time-scene atmospheric watercolor wash */}
      <circle cx="40" cy="43" r="35" fill={`url(#${sceneGradId})`} />

      {scenePhase === 'morning' && (
        <g>
          {isFull && (
            <path
              d="M14 57 Q40 46 66 57"
              fill="none"
              stroke="var(--status-warning)"
              strokeOpacity="0.18"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          )}
          <path
            d="M18.5 22.5 C21.2 26.2 22.0 28.4 20.5 30.2 C19.0 31.8 16.0 31.8 14.8 30.0 C13.6 28.2 15.8 25.8 18.5 22.5 Z"
            fill="var(--status-info)"
            fillOpacity="0.34"
            stroke="var(--status-info)"
            strokeOpacity="0.28"
            strokeWidth="0.75"
          />
          <circle cx="17.2" cy="27.8" r="0.95" fill="var(--fp-pet-glint, var(--bg-surface-elevated))" fillOpacity="0.88" />
        </g>
      )}

      {scenePhase === 'evening' && (
        <g>
          <circle cx="40" cy="41" r="28.5" fill="var(--status-warning)" fillOpacity="0.12" />
          {isFull && (
            <path
              d="M11.5 55.5 A21 21 0 0 1 28 37"
              fill="none"
              stroke="var(--fp-rose)"
              strokeOpacity="0.2"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {scenePhase === 'night' && (
        <g>
          <path
            d="M18.8 11.4 A6.2 6.2 0 1 0 24.4 20.2 A4.9 4.9 0 1 1 18.8 11.4 Z"
            fill="var(--status-warning)"
            fillOpacity="0.62"
            stroke="var(--status-warning)"
            strokeOpacity="0.22"
            strokeWidth="0.6"
          />
          {isFull && (
            <g fill="var(--status-warning)" fillOpacity="0.58">
              <circle cx="12.5" cy="25.8" r="0.95" />
              <path d={buildFourPointStar(63.2, 20.4, 2.0, 0.54)} />
            </g>
          )}
        </g>
      )}

      {/* Soft ground shadow & serene daytime ripple */}
      <ellipse cx="39" cy="66.8" rx="15.8" ry="3.2" fill="var(--brand-primary)" fillOpacity="0.11" />
      {scenePhase === 'day' && isFull && (
        <g fill="none" stroke="var(--brand-primary)" strokeLinecap="round">
          <ellipse cx="39" cy="67.5" rx="22.5" ry="4.4" strokeOpacity="0.18" strokeWidth="0.9" />
          <path d="M12.5 68.5 Q39 74.2 65.5 68.5" strokeOpacity="0.1" strokeWidth="0.9" />
        </g>
      )}

      {/* Delicate folded feet */}
      <g
        fill="none"
        stroke="var(--status-warning)"
        strokeOpacity="0.62"
        strokeWidth="1.55"
        strokeLinecap="round"
      >
        <path d="M34.2 62.2 V65.8 M32.6 66.0 H35.8" />
        <path d="M43.4 62.2 V65.8 M41.8 66.0 H45.0" />
      </g>

      {/* Upturned long-tailed tit tail */}
      <g transform={tailRotate ? `rotate(${tailRotate} 55 49)` : undefined}>
        <path
          d="M55.8 49.4 C61.2 44.8 66.2 37.2 71.2 30.8 C72.2 29.6 73.3 30.7 72.3 32.4 C68.8 39.2 63.4 47.6 56.6 53.2 Z"
          fill={`url(#${tailGradId})`}
          stroke="var(--brand-primary)"
          strokeOpacity="0.24"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <path
          d="M56.8 51.0 C61.6 47.6 66.4 42.0 70.0 36.8 C70.6 36.0 71.2 37.0 70.4 38.2 C66.8 44.0 61.8 49.8 56.6 54.0 Z"
          fill="var(--brand-primary)"
          fillOpacity="0.26"
        />
        {isFull && (
          <path
            d="M58.8 48.2 Q64.4 42.0 69.6 34.4"
            fill="none"
            stroke="var(--fp-pet-feather, var(--bg-surface-elevated))"
            strokeOpacity="0.46"
            strokeWidth="0.7"
            strokeLinecap="round"
          />
        )}
      </g>

      {/* Plump cream-paper round body */}
      <path
        d="M39 24.4 C50.8 24.4 59.8 32.6 59.8 44.5 C59.8 56.2 51.2 63.6 39 63.6 C26.8 63.6 18.2 56.2 18.2 44.5 C18.2 32.6 27.2 24.4 39 24.4 Z"
        fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
        stroke="var(--brand-primary)"
        strokeOpacity="0.22"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path
        d="M39 24.4 C50.8 24.4 59.8 32.6 59.8 44.5 C59.8 56.2 51.2 63.6 39 63.6 C26.8 63.6 18.2 56.2 18.2 44.5 C18.2 32.6 27.2 24.4 39 24.4 Z"
        fill={`url(#${bodyWashId})`}
      />

      {/* Soft celadon eyebrow-cap watercolor tint (signature long-tailed tit markings) */}
      <path
        d="M22.2 34.6 C25.0 27.2 31.6 25.0 39 25.0 C46.4 25.0 53.0 27.2 55.8 34.6 C51.2 30.2 45.0 29.2 39 31.8 C33.0 29.2 26.8 30.2 22.2 34.6 Z"
        fill="var(--brand-primary)"
        fillOpacity="0.14"
      />

      {/* Fluffy inner belly paper highlight */}
      <ellipse
        cx="38.8"
        cy="47.2"
        rx="14.2"
        ry="11.8"
        fill="var(--fp-pet-feather, var(--bg-surface-elevated))"
        fillOpacity="0.56"
      />

      {/* Cozy scarf accessory */}
      {accessory === 'scarf' && (
        <g>
          <path
            d="M24.2 52.8 Q39 58.6 53.8 52.8 Q52.6 56.8 39 59.2 Q25.4 56.8 24.2 52.8 Z"
            fill="var(--fp-rose)"
            fillOpacity="0.54"
            stroke="var(--brand-primary)"
            strokeOpacity="0.2"
            strokeWidth="0.6"
          />
          <path
            d="M46.8 56.6 L49.4 62.6 L45.2 61.8 L44.4 57.6 Z"
            fill="var(--fp-rose)"
            fillOpacity="0.46"
          />
        </g>
      )}

      {/* Symmetric soft celadon flank wings cradling lower sides (face 100% open) */}
      <g transform={wingShiftY ? `translate(0, ${wingShiftY})` : undefined}>
        {/* Left folded flank wing */}
        <path
          d="M20.4 45.8 C15.6 47.0 15.0 53.6 18.8 57.4 C21.2 59.2 24.0 58.0 25.0 55.2 C25.6 52.0 23.8 47.2 20.4 45.8 Z"
          fill={`url(#${wingGradId})`}
          stroke="var(--brand-primary)"
          strokeOpacity="0.22"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <path
          d="M21.0 50.0 Q19.2 52.4 19.6 55.2"
          fill="none"
          stroke="var(--fp-pet-feather, var(--bg-surface-elevated))"
          strokeOpacity="0.42"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
        {/* Right folded flank wing */}
        <path
          d="M57.6 45.8 C62.4 47.0 63.0 53.6 59.2 57.4 C56.8 59.2 54.0 58.0 53.0 55.2 C52.4 52.0 54.2 47.2 57.6 45.8 Z"
          fill={`url(#${wingGradId})`}
          stroke="var(--brand-primary)"
          strokeOpacity="0.22"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
        <path
          d="M57.0 50.0 Q58.8 52.4 58.4 55.2"
          fill="none"
          stroke="var(--fp-pet-feather, var(--bg-surface-elevated))"
          strokeOpacity="0.42"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
      </g>

      {/* Warm tea cheek blush */}
      <ellipse cx="26.8" cy="43.8" rx="4.6" ry="2.9" fill={`url(#${blushGradId})`} opacity={blushOpacity} />
      <ellipse cx="51.2" cy="43.8" rx="4.6" ry="2.9" fill={`url(#${blushGradId})`} opacity={blushOpacity} />

      {/* Expression face */}
      <QingtuanFace expr={expr} isCareOverrun={isOverrun} />

      {/* Growth stage crown */}
      <QingtuanCrown
        stage={growthStage}
        isFull={isFull}
        isRestDone={isRestDone}
        sproutGradId={sproutGradId}
        accessory={accessory}
      />

      {/* Joyful sparkles */}
      {isJoyful && (
        <g>
          <path d={buildFourPointStar(18.0, 35.5, 2.5, 0.7)} fill="var(--status-warning)" fillOpacity="0.82" />
          <path d={buildFourPointStar(60.6, 33.2, 2.0, 0.56)} fill="var(--brand-primary)" fillOpacity="0.62" />
        </g>
      )}

      {/* Calm sleepy Z hint in full mode */}
      {expr === 'sleepy' && isFull && (
        <g
          fill="none"
          stroke="var(--brand-primary)"
          strokeOpacity="0.52"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M55.8 25.0 H58.8 L55.8 28.2 H58.8" />
          <path d="M60.2 19.6 H64.2 L60.2 23.8 H64.2" />
        </g>
      )}

      {/* Soft attentive warm dot for gentle/reminder/overrun (never red) */}
      {(expr === 'gentle' || isOverrun) && !isTeaBreak && (
        <g>
          <circle cx="58.2" cy="24.5" r="4.2" fill="var(--status-warning)" fillOpacity="0.18" />
          <circle cx="58.2" cy="24.5" r="2.1" fill="var(--status-warning)" fillOpacity="0.88" />
        </g>
      )}

      {/* Afternoon or tea_break miniature porcelain teacup */}
      {showTeacup && <MiniTeacup isFull={isFull} showWarmSteamDot={isTeaBreak} />}

      {/* Night or unlocked night_lamp warm lantern */}
      {showLantern && (
        <WarmLantern
          lanternGradId={lanternGradId}
          breathe={mood === 'focusing' && !quiet}
          isFull={isFull}
        />
      )}
    </svg>
  );
};

// Backward-compatible thin aliases delegating to flagship QingtuanSvg
export const DewdropSvg: React.FC<QingtuanSvgProps> = (props) => <QingtuanSvg {...props} />;
export const MochiCatSvg: React.FC<QingtuanSvgProps> = (props) => <QingtuanSvg {...props} />;
export const PipOtterSvg: React.FC<QingtuanSvgProps> = (props) => <QingtuanSvg {...props} />;

export interface PetVisualProps {
  variant: PetVariantId;
  mood: PetMood;
  size?: number;
  scenePhase?: PetScenePhase;
  growthStage?: PetGrowthStage;
  careState?: PetCareState;
  detailMode?: 'compact' | 'full';
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  facing?: 'left' | 'right';
  easterEgg?: 'none' | 'spin' | 'yawn';
  quiet?: boolean;
  className?: string;
}

export const CompanionPetVisual: React.FC<PetVisualProps> = ({
  mood,
  size = 24,
  scenePhase,
  growthStage,
  careState = 'none',
  detailMode,
  accessory = 'none',
  action,
  facing = 'right',
  quiet = true,
  className = '',
}) => {
  const resolvedScene = scenePhase ?? resolvePetScenePhase();
  const resolvedDetailMode = detailMode ?? (size <= 46 ? 'compact' : 'full');

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{
        width: size,
        height: size,
        transform: facing === 'left' ? 'scaleX(-1)' : undefined,
      }}
    >
      <QingtuanSvg
        mood={mood}
        scenePhase={resolvedScene}
        growthStage={growthStage ?? 'seed'}
        careState={careState}
        detailMode={resolvedDetailMode}
        accessory={accessory}
        action={action}
        quiet={quiet}
      />
    </span>
  );
};

// ==================== OUTER RING + INTERACTIVE MINI CARD (v0.7.0) ====================

export interface CompanionPetButtonProps {
  variant: PetVariantId;
  mood: PetMood;
  locale: ResolvedLocale;
  size?: number;
  scenePhase?: PetScenePhase;
  growthStage?: PetGrowthStage;
  dailyGoalMin?: PetDailyGoalMin;
  isFocusing?: boolean;
  canResumeFocus?: boolean;
  careState?: PetCareState;
  restRemainingSec?: number;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  facing?: 'left' | 'right';
  petName?: string;
  focusedSec?: number;
  showBubble?: boolean;
  bubbleAlign?: 'left' | 'right';
  bubblePlacement?: PetBubblePlacement;
  quiet?: boolean;
  onTakeBreak?: () => void;
  onSnoozeBreak?: () => void;
  onResumeFocus?: () => void;
  onOpenSettings?: () => void;
  onInteractChange?: (interacting: boolean) => void;
  className?: string;
}

const RING_RADIUS = 19.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const POPOVER_WIDTH = 292;
const POPOVER_EST_HEIGHT = 276;

export const CompanionPetButton: React.FC<CompanionPetButtonProps> = ({
  variant,
  mood,
  locale,
  size = 34,
  scenePhase,
  growthStage,
  dailyGoalMin = 120,
  isFocusing,
  canResumeFocus = false,
  careState = 'none',
  restRemainingSec = 0,
  accessory = 'none',
  petName,
  focusedSec = 0,
  onTakeBreak,
  onSnoozeBreak,
  onResumeFocus,
  onOpenSettings,
  onInteractChange,
  className = '',
}) => {
  const isZh = locale === 'zh-CN';
  const [whisperOpen, setWhisperOpen] = useState(false);
  const [lineSeed, setLineSeed] = useState(0);
  const [patCount, setPatCount] = useState(0);
  const [patActive, setPatActive] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 52, left: 16 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const patTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolvedIsFocusing = isFocusing ?? mood === 'focusing';
  const resolvedScene = scenePhase ?? resolvePetScenePhase();
  const resolvedGrowth = growthStage ?? resolvePetGrowthStage(focusedSec);
  const ring = computePetRingProgress(focusedSec, dailyGoalMin);
  const sceneMeta = getPetSceneMeta(resolvedScene, locale);
  const growthMeta = getPetGrowthMeta(resolvedGrowth, locale);
  const displayName = getPetDisplayName(variant, locale, petName);

  const effectiveStageMood: PetMood = patActive ? 'petted' : mood;
  const currentLine = useMemo(
    () =>
      getQingtuanLine({
        mood: patActive ? 'petted' : mood,
        locale,
        seed: lineSeed,
        scenePhase: resolvedScene,
        growthStage: resolvedGrowth,
        careState: patActive ? 'none' : careState,
        focusedSec,
        petName,
      }),
    [patActive, mood, locale, lineSeed, resolvedScene, resolvedGrowth, careState, focusedSec, petName],
  );

  const showCareDot =
    careState === 'tea_break' || careState === 'task_overrun' || careState === 'rest_done';

  useEffect(() => {
    return () => {
      if (patTimerRef.current) {
        clearTimeout(patTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onInteractChange?.(whisperOpen);
  }, [whisperOpen, onInteractChange]);

  useEffect(() => {
    if (!whisperOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        (btnRef.current && target && btnRef.current.contains(target)) ||
        (popoverRef.current && target && popoverRef.current.contains(target))
      ) {
        return;
      }
      setWhisperOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setWhisperOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [whisperOpen]);

  useLayoutEffect(() => {
    if (!whisperOpen || !btnRef.current || !popoverRef.current) return;
    const anchor = btnRef.current.getBoundingClientRect();
    const popRect = popoverRef.current.getBoundingClientRect();
    const maxLeft = Math.max(12, window.innerWidth - POPOVER_WIDTH - 12);
    const maxTop = Math.max(12, window.innerHeight - popRect.height - 12);
    setPopoverPos({
      top: Math.min(maxTop, Math.max(12, anchor.bottom + 8)),
      left: Math.min(maxLeft, Math.max(12, anchor.left - 4)),
    });
  }, [whisperOpen, careState]);

  const handleToggleWhisper = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (whisperOpen) {
      setWhisperOpen(false);
      return;
    }
    setLineSeed((s) => s + 1);
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const maxLeft = Math.max(12, window.innerWidth - POPOVER_WIDTH - 12);
      const maxTop = Math.max(12, window.innerHeight - POPOVER_EST_HEIGHT - 12);
      setPopoverPos({
        top: Math.min(maxTop, Math.max(12, rect.bottom + 8)),
        left: Math.min(maxLeft, Math.max(12, rect.left - 4)),
      });
    }
    setWhisperOpen(true);
  };

  const handlePat = () => {
    setPatCount((c) => c + 1);
    setPatActive(true);
    setLineSeed((s) => s + 1);
    if (patTimerRef.current) {
      clearTimeout(patTimerRef.current);
    }
    patTimerRef.current = setTimeout(() => {
      setPatActive(false);
      patTimerRef.current = null;
    }, 1100);
  };

  const handleTurnOff = () => {
    setWhisperOpen(false);
    saveAppearancePrefs({ petMode: 'off' });
  };

  const ringStrokeDashoffset = RING_CIRCUMFERENCE * (1 - ring.ratio);
  const ringColor = ring.isGoalReached ? 'var(--status-success)' : 'var(--brand-primary)';

  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggleWhisper}
        aria-expanded={whisperOpen}
        aria-label={isZh ? `${displayName}，点击查看轻语` : `${displayName}, click for quiet note`}
        title={isZh ? `${displayName}（今日专注 ${ring.focusedMin}m / ${ring.goalMin}m）` : `${displayName} (${ring.focusedMin}m / ${ring.goalMin}m today)`}
        className="relative inline-flex items-center justify-center w-[42px] h-[42px] rounded-full transition-colors duration-150 hover:bg-[var(--fp-card-subtle)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--brand-primary)] cursor-pointer"
        style={{ backgroundColor: 'transparent' }}
      >
        <svg
          viewBox="0 0 42 42"
          className="pointer-events-none absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          <circle
            cx="21"
            cy="21"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--border-hairline)"
            strokeWidth="1.75"
          />
          <circle
            cx="21"
            cy="21"
            r={RING_RADIUS}
            fill="none"
            stroke={ringColor}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={ringStrokeDashoffset}
            transform="rotate(-90 21 21)"
            className={resolvedIsFocusing ? 'fp-pet-focus-breathe' : undefined}
          />
        </svg>

        <span
          className="inline-flex items-center justify-center shrink-0"
          style={{ width: Math.min(size, 36), height: Math.min(size, 36) }}
        >
          <QingtuanSvg
            mood={mood}
            scenePhase={resolvedScene}
            growthStage={resolvedGrowth}
            careState={careState}
            detailMode="compact"
            accessory={accessory}
            quiet={!resolvedIsFocusing}
          />
        </span>
      </button>

      {showCareDot && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] right-[1px] w-[7px] h-[7px] rounded-full"
          style={{
            backgroundColor:
              careState === 'rest_done' ? 'var(--status-success)' : 'var(--accent-secondary)',
            boxShadow: '0 0 0 1.5px var(--bg-surface)',
          }}
        />
      )}

      {whisperOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={displayName}
            className="fixed z-[9999] w-[292px] fp-bento-card rounded-2xl p-3 shadow-lg fp-surface-enter"
            style={{
              top: popoverPos.top,
              left: popoverPos.left,
              backgroundColor: 'var(--fp-card)',
              boxShadow: 'var(--glass-shadow)',
              color: 'var(--fp-text)',
            }}
          >
            {/* Interactive watercolor stage */}
            <button
              type="button"
              onClick={handlePat}
              aria-label={isZh ? `轻拍${displayName}` : `Pat ${displayName}`}
              className="w-full h-[76px] rounded-xl flex items-center justify-center relative overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--brand-primary)]"
              style={{
                background: 'var(--accent-wash)',
              }}
            >
              <span
                key={patCount}
                className={`inline-flex items-center justify-center w-[68px] h-[68px] ${
                  patCount > 0 ? 'fp-pet-pat-pop' : ''
                }`}
              >
                <QingtuanSvg
                  mood={effectiveStageMood}
                  scenePhase={resolvedScene}
                  growthStage={resolvedGrowth}
                  careState={patActive ? 'none' : careState}
                  detailMode="full"
                  accessory={accessory}
                  quiet={!resolvedIsFocusing}
                  idPrefix="stage"
                />
              </span>
            </button>

            {/* Progress & growth strip */}
            <div className="mt-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span
                  className="inline-flex items-center rounded-md px-1.5 py-0.5 font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-2)',
                  }}
                >
                  {sceneMeta.label}
                </span>
                <span className="font-mono tabular-nums truncate" style={{ color: 'var(--fp-text-2)' }}>
                  {isZh
                    ? `今日专注 ${ring.focusedMin}m / ${ring.goalMin}m`
                    : `${ring.focusedMin}m / ${ring.goalMin}m`}
                </span>
                <span
                  className="inline-flex items-center rounded-md px-1.5 py-0.5 font-medium shrink-0"
                  style={{
                    backgroundColor: ring.isGoalReached
                      ? 'var(--status-success-bg)'
                      : 'var(--accent-wash)',
                    color: ring.isGoalReached ? 'var(--status-success)' : 'var(--brand-text)',
                  }}
                >
                  {growthMeta.label}
                </span>
              </div>
              <div
                className="w-full h-[3px] rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--bg-surface-sunken)' }}
              >
                <div
                  className="h-full rounded-full transition-colors duration-200"
                  style={{
                    width: `${Math.round(ring.ratio * 100)}%`,
                    backgroundColor: ringColor,
                  }}
                />
              </div>
            </div>

            {/* Quiet whisper line */}
            <p className="mt-2.5 text-[12px] leading-snug" style={{ color: 'var(--fp-text)' }}>
              {currentLine}
            </p>

            {/* Contextual care / action bar */}
            <div className="mt-2.5 flex flex-col gap-1.5">
              {careState === 'tea_break' && (
                <div
                  className="rounded-xl p-2 flex flex-col gap-1.5"
                  style={{ backgroundColor: 'var(--accent-secondary-bg)' }}
                >
                  <div className="text-[11px]" style={{ color: 'var(--accent-secondary)' }}>
                    {isZh ? '专注一阵啦，端杯温茶歇五分钟吧' : 'Steady stretch — warm tea and a 5m breather'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onTakeBreak && (
                      <button
                        type="button"
                        onClick={onTakeBreak}
                        className="flex-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-text)',
                        }}
                      >
                        {isZh ? '暂歇 5 分钟' : 'Break 5m'}
                      </button>
                    )}
                    {onSnoozeBreak && (
                      <button
                        type="button"
                        onClick={onSnoozeBreak}
                        className="flex-1 rounded-lg px-2 py-1 text-[11px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--fp-card-subtle)',
                          color: 'var(--fp-text-2)',
                        }}
                      >
                        {isZh ? '继续 (+20m)' : 'Continue (+20m)'}
                      </button>
                    )}
                    {!onTakeBreak && !onSnoozeBreak && (
                      <button
                        type="button"
                        onClick={handlePat}
                        className="flex-1 rounded-lg px-2 py-1 text-[11px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-text-2)',
                        }}
                      >
                        {isZh ? '摸头打气' : 'Pat & cheer'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {careState === 'task_overrun' && (
                <div
                  className="rounded-xl p-2 flex flex-col gap-1.5"
                  style={{ backgroundColor: 'var(--accent-secondary-bg)' }}
                >
                  <div className="text-[11px]" style={{ color: 'var(--accent-secondary)' }}>
                    {isZh ? '比预估多花了点时间，放轻松慢慢收尾' : 'A bit past estimate — ease your pace gently'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onTakeBreak && (
                      <button
                        type="button"
                        onClick={onTakeBreak}
                        className="flex-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-text)',
                        }}
                      >
                        {isZh ? '暂歇 5 分钟' : 'Break 5m'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handlePat}
                      className="flex-1 rounded-lg px-2 py-1 text-[11px] transition-colors cursor-pointer"
                      style={{
                        backgroundColor: 'var(--fp-card-subtle)',
                        color: 'var(--fp-text-2)',
                      }}
                    >
                      {isZh ? '摸头打气' : 'Pat & cheer'}
                    </button>
                  </div>
                </div>
              )}

              {careState === 'resting' && (
                <div
                  className="rounded-xl p-2 flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--fp-card-subtle)' }}
                >
                  <span className="font-mono tabular-nums text-[11.5px] font-medium" style={{ color: 'var(--fp-text)' }}>
                    {isZh
                      ? `茶歇中 · ${formatRestCountdown(restRemainingSec)}`
                      : `Tea break · ${formatRestCountdown(restRemainingSec)}`}
                  </span>
                  {onResumeFocus && (
                    <button
                      type="button"
                      onClick={onResumeFocus}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0"
                      style={{
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--text-on-brand)',
                      }}
                    >
                      {isZh ? '提前回来继续' : 'Resume early'}
                    </button>
                  )}
                </div>
              )}

              {careState === 'rest_done' && (
                <div
                  className="rounded-xl p-2 flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--status-success-bg)' }}
                >
                  <span className="text-[11px] font-medium" style={{ color: 'var(--status-success)' }}>
                    {isZh ? '歇好啦，随时继续' : 'Rested and ready'}
                  </span>
                  {onResumeFocus && (
                    <button
                      type="button"
                      onClick={onResumeFocus}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0"
                      style={{
                        backgroundColor: 'var(--status-success)',
                        color: 'var(--text-on-brand)',
                      }}
                    >
                      {isZh ? '继续专注' : 'Resume focus'}
                    </button>
                  )}
                </div>
              )}

              {careState === 'none' && (
                <div className="flex items-center gap-1.5">
                  {resolvedIsFocusing && onTakeBreak && (
                    <button
                      type="button"
                      onClick={onTakeBreak}
                      className="flex-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--fp-card-hover)] cursor-pointer"
                      style={{
                        backgroundColor: 'var(--fp-card-subtle)',
                        color: 'var(--fp-text-2)',
                      }}
                    >
                      {isZh ? '暂歇 5 分钟' : 'Break 5m'}
                    </button>
                  )}
                  {!resolvedIsFocusing && canResumeFocus && onResumeFocus && (
                    <button
                      type="button"
                      onClick={onResumeFocus}
                      className="flex-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--text-on-brand)',
                      }}
                    >
                      {isZh ? '继续专注' : 'Resume focus'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePat}
                    className="flex-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--accent-wash-hover)] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-wash)',
                      color: 'var(--brand-text)',
                    }}
                  >
                    {isZh ? '摸头打气' : 'Pat & cheer'}
                  </button>
                </div>
              )}
            </div>

            {/* Slim footer */}
            <div
              className="mt-2.5 pt-2 flex items-center justify-between gap-2 text-[10.5px]"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              <span className="truncate" style={{ color: 'var(--fp-text-3)' }}>
                {displayName}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleTurnOff}
                  className="rounded-lg px-2 py-0.5 transition-colors hover:bg-[var(--fp-card-subtle)] cursor-pointer"
                  style={{ color: 'var(--fp-text-3)' }}
                >
                  {isZh ? '极简隐藏' : 'Hide'}
                </button>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setWhisperOpen(false);
                      onOpenSettings();
                    }}
                    className="rounded-lg px-2 py-0.5 font-medium transition-colors hover:bg-[var(--fp-card-subtle)] cursor-pointer"
                    style={{ color: 'var(--brand-text)' }}
                  >
                    {isZh ? '设置' : 'Setup'}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
};
