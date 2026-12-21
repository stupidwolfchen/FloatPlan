import React, { useEffect, useRef, useState } from 'react';
import {
  earnPetRippleEnergy,
  subscribePetEvent,
  type PetAccessoryId,
  type PetMood,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import { CompanionPetVisual } from './CompanionPet';
import { hudStore } from '../stores/hudStore';
import lanzai3dPeek from '../assets/pets/lanzai-3d-peek.png';
import lanzai3dCelebrate from '../assets/pets/lanzai-3d-celebrate.png';

export interface CapsuleCornerPetProps {
  variant: PetVariantId;
  mood: PetMood;
  locale: ResolvedLocale;
  /** Size in px (derived from user petSize setting, clamped neatly for corner peek). */
  size?: number;
  accessory?: PetAccessoryId;
  /** Which edge the capsule is docked to; 'right' mirrors the pet to the top-left corner (#66). */
  dockEdge?: 'none' | 'top' | 'left' | 'right';
  /** True when user is in presentation DND or quiet hours and petFollowDnd is enabled. */
  dndHidden?: boolean;
  /** True when the hover toolbar occupies the top headroom so the pet should gracefully fade away. */
  hiddenByToolbar?: boolean;
  /** True when an AI agent is actively waiting for approval (penetrates DND as a minimal cue). */
  hasAiWaiting?: boolean;
  /** Respect reduced motion preference. */
  reduceMotion?: boolean;
  /** Optional callback when user clicks the pet during AI waiting to peek/expand. */
  onAiCueClick?: () => void;
}

type TactileReaction = 'none' | 'pat' | 'heart' | 'feed';

/**
 * Corner-peeking capsule companion (#66 2026-12-20 final design):
 * - Peeks half-head from the capsule's top-right corner (tilted slightly right),
 *   auto-mirroring to top-left when docked to the right screen edge.
 * - Zero text bubbles: communicates exclusively through posture, depth, and micro-expressions.
 * - Never enters the top hover-toolbar functional zone.
 */
export const CapsuleCornerPet: React.FC<CapsuleCornerPetProps> = ({
  variant,
  mood,
  locale,
  size = 40,
  accessory = 'none',
  dockEdge = 'top',
  dndHidden = false,
  hiddenByToolbar = false,
  hasAiWaiting = false,
  reduceMotion = false,
  onAiCueClick,
}) => {
  const isZh = locale === 'zh-CN';
  const mirroredLeft = dockEdge === 'right';
  const petPx = Math.max(32, Math.min(64, Math.round(size)));

  const [reaction, setReaction] = useState<TactileReaction>('none');
  const [feedProgress, setFeedProgress] = useState(0); // 0..1 while holding
  const [rippleCount, setRippleCount] = useState(0);
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);

  const rootRef = useRef<HTMLButtonElement>(null);
  const reactionTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const fedOnHoldRef = useRef(false);

  const triggerReaction = (kind: TactileReaction, durationMs = 1500) => {
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    setReaction(kind);
    if (kind === 'heart') {
      hudStore.triggerSurge(1.0, 'complete');
    } else if (kind === 'feed') {
      hudStore.triggerSurge(0.75, 'feed');
    } else if (kind === 'pat') {
      hudStore.triggerSurge(0.35, 'manual');
    }
    reactionTimerRef.current = window.setTimeout(() => {
      reactionTimerRef.current = null;
      setReaction('none');
    }, durationMs);
  };

  // Subscribe to global pet events (task completed, paused, etc.) without showing text bubbles
  useEffect(() => {
    return subscribePetEvent((ev) => {
      if (ev.kind === 'task_done' || ev.kind === 'all_done' || ev.kind === 'subtask_done') {
        triggerReaction('heart', 1800);
      } else if (ev.kind === 'accessory_unlocked') {
        triggerReaction('pat', 1400);
      }
    });
  }, []);

  // Gentle blinking loop (slower during focus, disabled in reduced motion or sleepy/dnd)
  useEffect(() => {
    if (reduceMotion || dndHidden || mood === 'sleepy' || mood === 'paused') {
      setBlinking(false);
      return;
    }
    let alive = true;
    let t1: number | null = null;
    let t2: number | null = null;
    const schedule = () => {
      if (!alive) return;
      const baseMs = mood === 'focusing' ? 5400 : 3200;
      const jitter = Math.round(Math.random() * 1800);
      t1 = window.setTimeout(() => {
        if (!alive) return;
        setBlinking(true);
        t2 = window.setTimeout(() => {
          if (!alive) return;
          setBlinking(false);
          schedule();
        }, 145);
      }, baseMs + jitter);
    };
    schedule();
    return () => {
      alive = false;
      if (t1) window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
    };
  }, [reduceMotion, dndHidden, mood]);

  // Subtle eye-tracking toward pointer when idle/curious
  useEffect(() => {
    if (reduceMotion || dndHidden || (mood !== 'idle' && mood !== 'ai_waiting')) {
      setEyeOffset({ x: 0, y: 0 });
      return;
    }
    const onMove = (e: PointerEvent) => {
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const maxShift = 2.2;
      const scale = Math.min(1, dist / 140) * maxShift;
      setEyeOffset({
        x: Math.round((dx / dist) * scale * 10) / 10,
        y: Math.round((dy / dist) * scale * 10) / 10,
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduceMotion, dndHidden, mood]);

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (holdRafRef.current) window.cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  const stopHold = () => {
    holdStartRef.current = null;
    if (holdRafRef.current) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setFeedProgress(0);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    fedOnHoldRef.current = false;
    holdStartRef.current = performance.now();
    const HOLD_MS = 520;
    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const pct = Math.min(1, (now - holdStartRef.current) / HOLD_MS);
      setFeedProgress(pct);
      if (pct >= 1) {
        fedOnHoldRef.current = true;
        stopHold();
        const earned = earnPetRippleEnergy(1);
        setRippleCount(earned.total);
        triggerReaction('feed', 1800);
        return;
      }
      holdRafRef.current = window.requestAnimationFrame(tick);
    };
    holdRafRef.current = window.requestAnimationFrame(tick);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    const wasFed = fedOnHoldRef.current;
    stopHold();
    if (wasFed) {
      fedOnHoldRef.current = false;
      return;
    }
    if (hasAiWaiting && onAiCueClick) {
      onAiCueClick();
      return;
    }
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      triggerReaction('heart', 1600);
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      triggerReaction('pat', 1200);
    }, 220);
  };

  const hour = new Date().getHours();
  const isLateNight = hour >= 22 || hour < 6;
  const effectiveMood: PetMood =
    reaction === 'feed'
      ? 'feeding'
      : reaction === 'heart' || mood === 'celebrating'
        ? 'celebrating'
        : hasAiWaiting || mood === 'ai_waiting'
          ? 'ai_waiting'
          : dndHidden
            ? 'sleepy'
            : mood;

  // Stand 100% flush on the capsule top rim in normal modes; duck partially only in DND
  const peekTranslateY = hiddenByToolbar
    ? 8
    : dndHidden
      ? hasAiWaiting
        ? Math.round(petPx * 0.25)
        : Math.round(petPx * 0.42)
      : effectiveMood === 'celebrating'
        ? -3
        : effectiveMood === 'ai_waiting'
          ? -2
          : effectiveMood === 'paused' || effectiveMood === 'sleepy'
            ? 2
            : 0;

  const baseTiltDeg = mirroredLeft ? -4 : 4;
  const tiltDeg =
    effectiveMood === 'ai_waiting'
      ? mirroredLeft
        ? -16
        : 16
      : reaction === 'pat'
        ? mirroredLeft
          ? -4
          : 4
        : baseTiltDeg;

  const isCatCelebrate = variant === 'cat' && effectiveMood === 'celebrating';
  const isOtterLantern = variant === 'otter' && (isLateNight || effectiveMood === 'sleepy') && !dndHidden;
  const isDewdropSprout = variant === 'dewdrop' && effectiveMood === 'focusing' && !dndHidden;

  const ringRadius = Math.round(petPx / 2) + 3;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - feedProgress);

  const ariaLabel = isZh
    ? hasAiWaiting
      ? '萌宠提示：有 AI 等待确认，点击查看'
      : '胶囊萌宠：单击摸头、双击比心、长按投喂'
    : hasAiWaiting
      ? 'Companion alert: AI waiting for approval'
      : 'Capsule companion: click to pat, double-click for heart, hold to feed';

  return (
    <button
      ref={rootRef}
      type="button"
      data-testid="capsule-corner-pet"
      data-corner={mirroredLeft ? 'top-left' : 'top-right'}
      data-mood={effectiveMood}
      data-dnd={dndHidden ? 'true' : 'false'}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onClick={(e) => e.stopPropagation()}
      aria-label={ariaLabel}
      aria-hidden={hiddenByToolbar || undefined}
      tabIndex={hiddenByToolbar ? -1 : 0}
      className="group absolute z-0 flex items-center justify-center select-none focus:outline-none cursor-pointer"
      style={{
        bottom: 'calc(100% - 2px)',
        ...(mirroredLeft ? { left: '14px' } : { right: '14px' }),
        width: `${petPx}px`,
        height: `${petPx}px`,
        transform: `translate3d(${eyeOffset.x * 0.35}px, ${peekTranslateY}px, 0) rotate(${tiltDeg}deg)`,
        opacity: hiddenByToolbar ? 0 : dndHidden ? (hasAiWaiting ? 0.88 : 0.65) : 1,
        pointerEvents: hiddenByToolbar ? 'none' : 'auto',
        transition: reduceMotion
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
      }}
    >
      {/* Long-press feeding progress ring */}
      {feedProgress > 0.04 && (
        <svg
          width={ringRadius * 2 + 6}
          height={ringRadius * 2 + 6}
          viewBox={`0 0 ${ringRadius * 2 + 6} ${ringRadius * 2 + 6}`}
          className="pointer-events-none absolute"
          style={{ transform: 'rotate(-90deg)' }}
          aria-hidden="true"
        >
          <circle
            cx={ringRadius + 3}
            cy={ringRadius + 3}
            r={ringRadius}
            fill="none"
            stroke="var(--fp-border-strong)"
            strokeWidth="2.5"
          />
          <circle
            cx={ringRadius + 3}
            cy={ringRadius + 3}
            r={ringRadius}
            fill="none"
            stroke="var(--fp-emerald)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={ringCirc}
            strokeDashoffset={ringOffset}
          />
        </svg>
      )}

      {/* Main pet sprite clipped neatly so half-head peeks from the capsule rim */}
      <span
        className={`relative inline-flex items-center justify-center overflow-visible ${
          !reduceMotion && isCatCelebrate
            ? 'animate-bounce'
            : !reduceMotion && effectiveMood === 'focusing'
              ? 'fp-pet-breathe-slow'
              : ''
        }`}
        style={{
          transform: `translate(${eyeOffset.x}px, ${eyeOffset.y * 0.6}px) scaleY(${blinking ? 0.94 : 1})`,
          transition: reduceMotion ? 'none' : 'transform 120ms ease-out',
        }}
      >
        {variant === 'dewdrop' ? (
          <img
            src={
              effectiveMood === 'celebrating' || reaction === 'heart' || reaction === 'feed'
                ? lanzai3dCelebrate
                : lanzai3dPeek
            }
            alt=""
            draggable={false}
            data-testid="lanzai-3d-sprite"
            className={`select-none pointer-events-none object-contain ${
              !reduceMotion && (effectiveMood === 'celebrating' || reaction === 'heart' || reaction === 'feed')
                ? 'fp-mascot-spring-celebrate'
                : !reduceMotion && reaction === 'pat'
                  ? 'fp-mascot-spring-pat'
                  : !reduceMotion && !dndHidden
                    ? 'fp-mascot-float'
                    : ''
            }`}
            style={{
              width: `${petPx}px`,
              height: `${petPx}px`,
              transform: mirroredLeft ? 'scaleX(-1)' : undefined,
              filter: dndHidden
                ? 'drop-shadow(0 2px 6px rgba(6, 78, 59, 0.22))'
                : 'drop-shadow(0 4px 10px rgba(16, 185, 129, 0.34))',
            }}
          />
        ) : (
          <CompanionPetVisual
            variant={variant}
            mood={effectiveMood}
            size={petPx}
            accessory={accessory}
            quiet={reduceMotion || dndHidden || effectiveMood === 'focusing'}
            facing={mirroredLeft ? 'right' : 'left'}
          />
        )}
      </span>

      {/* AI Waiting: exclamation mark + same-side waving cue (left side when top-right, right side when mirrored) */}
      {hasAiWaiting && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -top-2 flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold shadow-sm ${
            reduceMotion ? '' : 'animate-pulse'
          }`}
          style={{
            ...(mirroredLeft ? { right: '-4px' } : { left: '-4px' }),
            backgroundColor: 'var(--fp-amber)',
            color: '#ffffff',
          }}
        >
          !
        </span>
      )}

      {/* Paused yawn cue (O-mouth micro-badge, zero text) */}
      {effectiveMood === 'paused' && !dndHidden && !hasAiWaiting && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1.5 w-2.5 h-2.5 rounded-full border-2"
          style={{
            ...(mirroredLeft ? { right: '-2px' } : { left: '-2px' }),
            borderColor: 'var(--fp-amber)',
            backgroundColor: 'var(--fp-panel-solid)',
          }}
        />
      )}

      {/* Late-night / sleepy zZ glyph */}
      {effectiveMood === 'sleepy' && !dndHidden && !hasAiWaiting && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 font-mono text-[9px] font-bold"
          style={{
            ...(mirroredLeft ? { right: '-6px' } : { left: '-6px' }),
            color: 'var(--fp-text-3)',
          }}
        >
          zZ
        </span>
      )}

      {/* Otter night lantern warm glow */}
      {isOtterLantern && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 w-3 h-3 rounded-full"
          style={{
            ...(mirroredLeft ? { right: '-3px' } : { left: '-3px' }),
            background: 'radial-gradient(circle, rgba(251,191,36,0.92) 0%, rgba(251,191,36,0) 75%)',
          }}
        />
      )}

      {/* Dewdrop focus sprout watering shimmer */}
      {isDewdropSprout && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -top-1.5 w-2 h-2 rounded-full ${
            reduceMotion ? '' : 'animate-pulse'
          }`}
          style={{
            backgroundColor: 'var(--fp-emerald)',
            boxShadow: '0 0 6px var(--fp-emerald)',
          }}
        />
      )}

      {/* Tactile micro-particles (zero prose): heart / pat sparkle / feed +1 ripple */}
      {(reaction === 'heart' || effectiveMood === 'celebrating') && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-3 text-[11px] font-bold fp-starlight-burst"
            style={{ color: reaction === 'heart' ? 'var(--fp-rose)' : 'var(--fp-emerald)' }}
          >
            {reaction === 'heart' ? '♥' : '✦'}
          </span>
          {!reduceMotion && variant === 'dewdrop' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 -left-2 text-[9px] fp-starlight-burst"
                style={{ color: '#6ee7b7', animationDelay: '70ms' }}
              >
                ✧
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2.5 -right-2 text-[10px] fp-starlight-burst"
                style={{ color: '#a7f3d0', animationDelay: '130ms' }}
              >
                ✦
              </span>
            </>
          )}
        </>
      )}
      {reaction === 'pat' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 text-[10px]"
          style={{ color: 'var(--fp-emerald)' }}
        >
          ✦
        </span>
      )}
      {reaction === 'feed' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-3 rounded-full px-1 text-[9px] font-mono font-bold"
          style={{
            backgroundColor: 'var(--fp-emerald-soft)',
            color: 'var(--fp-emerald)',
            border: '1px solid var(--fp-emerald-border)',
          }}
        >
          +1{rippleCount > 0 ? ` · ${rippleCount}` : ''}
        </span>
      )}
    </button>
  );
};
