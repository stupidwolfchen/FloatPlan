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
import { CAPSULE_GESTURE } from '../lib/capsuleHelpers';
import { hudStore } from '../stores/hudStore';
import { useMascotSpring } from '../lib/mascotSpring';
import { RiveMascot } from './RiveMascot';
import { ArticulatedMascot } from './ArticulatedMascot';
import lanzai3dPeek from '../assets/pets/lanzai-3d-peek.png';
import lanzai3dCelebrate from '../assets/pets/lanzai-3d-celebrate.png';
import tuanzi3dPeek from '../assets/pets/tuanzi-3d-peek.png';
import tuanzi3dCelebrate from '../assets/pets/tuanzi-3d-celebrate.png';
import ata3dPeek from '../assets/pets/ata-3d-peek.png';
import ata3dCelebrate from '../assets/pets/ata-3d-celebrate.png';

const PET_3D_STYLE: Record<
  PetVariantId,
  {
    peek: string;
    celebrate: string;
    glowInner: string;
    glowOuter: string;
    shadowNormal: string;
    shadowCelebrate: string;
    shadowDnd: string;
  }
> = {
  dewdrop: {
    peek: lanzai3dPeek,
    celebrate: lanzai3dCelebrate,
    glowInner: 'rgba(52, 211, 153, 0.72)',
    glowOuter: 'rgba(16, 185, 129, 0.28)',
    shadowNormal: 'drop-shadow(0 5px 12px rgba(16, 185, 129, 0.42))',
    shadowCelebrate: 'drop-shadow(0 6px 14px rgba(52, 211, 153, 0.56)) brightness(1.04)',
    shadowDnd: 'drop-shadow(0 2px 6px rgba(6, 78, 59, 0.25))',
  },
  cat: {
    peek: tuanzi3dPeek,
    celebrate: tuanzi3dCelebrate,
    glowInner: 'rgba(251, 191, 36, 0.68)',
    glowOuter: 'rgba(245, 158, 11, 0.26)',
    shadowNormal: 'drop-shadow(0 5px 12px rgba(217, 119, 6, 0.36))',
    shadowCelebrate: 'drop-shadow(0 6px 14px rgba(251, 191, 36, 0.54)) brightness(1.04)',
    shadowDnd: 'drop-shadow(0 2px 6px rgba(120, 53, 15, 0.24))',
  },
  otter: {
    peek: ata3dPeek,
    celebrate: ata3dCelebrate,
    glowInner: 'rgba(45, 212, 191, 0.72)',
    glowOuter: 'rgba(14, 165, 233, 0.26)',
    shadowNormal: 'drop-shadow(0 5px 12px rgba(13, 148, 136, 0.40))',
    shadowCelebrate: 'drop-shadow(0 6px 14px rgba(45, 212, 191, 0.56)) brightness(1.04)',
    shadowDnd: 'drop-shadow(0 2px 6px rgba(15, 76, 92, 0.24))',
  },
};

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
 * Corner-peeking capsule companion (v0.2 Liquid HUD):
 * - Peeks from the capsule's top-right rim (auto-mirroring to top-left when right-docked).
 * - For flagship mascot 澜仔 (dewdrop), drives the 3D translucent crystal water-drop sprite
 *   with a live second-order soft-body spring engine (volume-conserving squash & stretch,
 *   pointer lean, hover perk-up, press squish, celebrate leap + 4-point starlight + ripple ring).
 * - Zero text bubbles: communicates exclusively through fluid posture and micro-expressions.
 */
export const CapsuleCornerPet: React.FC<CapsuleCornerPetProps> = ({
  variant,
  mood,
  locale,
  size = 44,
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
  const petPx = Math.max(30, Math.min(54, Math.round(size)));

  const [reaction, setReaction] = useState<TactileReaction>('none');
  const [feedProgress, setFeedProgress] = useState(0); // 0..1 while holding
  const [rippleCount, setRippleCount] = useState(0);
  const [rippleKey, setRippleKey] = useState(0);
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [lookNorm, setLookNorm] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isHovering, setIsHovering] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const [riveNonces, setRiveNonces] = useState({ celebrate: 0, pat: 0, feed: 0 });

  const rootRef = useRef<HTMLButtonElement>(null);
  const reactionTimerRef = useRef<number | null>(null);
  const hoverDelayTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const fedOnHoldRef = useRef(false);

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

  const baseTiltDeg =
    effectiveMood === 'ai_waiting'
      ? mirroredLeft
        ? -14
        : 14
      : mirroredLeft
        ? -3
        : 3;

  const is3dMascot = variant === 'dewdrop' || variant === 'cat' || variant === 'otter';
  const pet3d = PET_3D_STYLE[variant] ?? PET_3D_STYLE.dewdrop;
  const spring = useMascotSpring({
    enabled: is3dMascot && !hiddenByToolbar,
    reduceMotion,
    calm: effectiveMood === 'focusing',
    sleepy: dndHidden || effectiveMood === 'sleepy' || effectiveMood === 'paused',
    baseTiltDeg,
  });

  const triggerReaction = (kind: TactileReaction, durationMs = 1500) => {
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    setReaction(kind);
    const petOriginX = mirroredLeft ? 0.14 : 0.86;
    const petOriginY = 0.06;
    if (kind === 'heart') {
      spring.impulse('celebrate');
      setRiveNonces((n) => ({ ...n, celebrate: n.celebrate + 1 }));
      hudStore.triggerCapsuleRipple(petOriginX, petOriginY, 0.9, 'pet');
      setRippleKey((k) => k + 1);
    } else if (kind === 'feed') {
      spring.impulse('feed');
      setRiveNonces((n) => ({ ...n, feed: n.feed + 1 }));
      hudStore.triggerCapsuleRipple(petOriginX, petOriginY, 1.05, 'pet');
      setRippleKey((k) => k + 1);
    } else if (kind === 'pat') {
      spring.impulse('pat');
      setRiveNonces((n) => ({ ...n, pat: n.pat + 1 }));
      hudStore.triggerCapsuleRipple(petOriginX, petOriginY, 0.55, 'pet');
      setRippleKey((k) => k + 1);
    } else {
      hudStore.triggerSurge(0.2, 'manual');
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

  // Pointer-tracking lean for 3D water-drop & eye offset for 2D variants
  useEffect(() => {
    if (reduceMotion || dndHidden) {
      setEyeOffset({ x: 0, y: 0 });
      spring.setLook(0, 0);
      setLookNorm({ x: 0, y: 0 });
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
      const normX = Math.max(-1, Math.min(1, dx / 180));
      const normY = Math.max(-1, Math.min(1, dy / 140));
      spring.setLook(normX, normY);
      setLookNorm({ x: normX, y: normY });
      if (mood === 'idle' || mood === 'ai_waiting') {
        const maxShift = 2.2;
        const scale = Math.min(1, dist / 140) * maxShift;
        setEyeOffset({
          x: Math.round((dx / dist) * scale * 10) / 10,
          y: Math.round((dy / dist) * scale * 10) / 10,
        });
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduceMotion, dndHidden, mood]);

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      if (hoverDelayTimerRef.current) window.clearTimeout(hoverDelayTimerRef.current);
      if (holdRafRef.current) window.cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  const stopHold = () => {
    spring.setPressed(false);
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
    spring.setPressed(true);
    fedOnHoldRef.current = false;
    holdStartRef.current = performance.now();
    const HOLD_MS = CAPSULE_GESTURE.PET_LONG_PRESS_MS;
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
    triggerReaction('pat', 1200);
  };

  // Stand flush on the capsule top rim in normal modes; duck partially only in DND
  const peekTranslateY = hiddenByToolbar
    ? 8
    : dndHidden
      ? hasAiWaiting
        ? Math.round(petPx * 0.25)
        : Math.round(petPx * 0.42)
      : effectiveMood === 'paused' || effectiveMood === 'sleepy'
        ? 2
        : 0;

  const isCatCelebrate = variant === 'cat' && effectiveMood === 'celebrating';
  const isOtterLantern = variant === 'otter' && (isLateNight || effectiveMood === 'sleepy') && !dndHidden;
  const isDewdropSprout = variant === 'dewdrop' && effectiveMood === 'focusing' && !dndHidden;
  const isCelebrating3d = is3dMascot && (effectiveMood === 'celebrating' || reaction === 'heart' || reaction === 'feed');

  const ringRadius = Math.round(petPx / 2) + 3;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - feedProgress);

  const ariaLabel = isZh
    ? hasAiWaiting
      ? '萌宠提示：有 AI 等待确认，点击查看'
      : '胶囊萌宠：单击摸头、长按投喂'
    : hasAiWaiting
      ? 'Companion alert: AI waiting for approval'
      : 'Capsule companion: click to pat, hold to feed';

  return (
    <button
      ref={rootRef}
      type="button"
      data-testid="capsule-corner-pet"
      data-corner={mirroredLeft ? 'top-left' : 'top-right'}
      data-mood={effectiveMood}
      data-dnd={dndHidden ? 'true' : 'false'}
      onPointerEnter={(e) => {
        e.stopPropagation();
        if (hoverDelayTimerRef.current) window.clearTimeout(hoverDelayTimerRef.current);
        hoverDelayTimerRef.current = window.setTimeout(() => {
          hoverDelayTimerRef.current = null;
          setIsHovering(true);
          if (is3dMascot && !hiddenByToolbar && !dndHidden) {
            spring.impulse('hover');
          }
        }, CAPSULE_GESTURE.PET_HOVER_DELAY_MS);
      }}
      onPointerDown={(e) => { setIsPressing(true); handlePointerDown(e); }}
      onPointerUp={(e) => { setIsPressing(false); handlePointerUp(e); }}
      onPointerLeave={(e) => {
        e.stopPropagation();
        if (hoverDelayTimerRef.current) {
          window.clearTimeout(hoverDelayTimerRef.current);
          hoverDelayTimerRef.current = null;
        }
        setIsHovering(false);
        setIsPressing(false);
        stopHold();
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        if (hoverDelayTimerRef.current) {
          window.clearTimeout(hoverDelayTimerRef.current);
          hoverDelayTimerRef.current = null;
        }
        setIsHovering(false);
        setIsPressing(false);
        stopHold();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      aria-label={ariaLabel}
      aria-hidden={hiddenByToolbar || undefined}
      tabIndex={hiddenByToolbar ? -1 : 0}
      className={`group absolute ${is3dMascot ? 'z-20' : 'z-0'} flex items-center justify-center select-none focus:outline-none cursor-pointer`}
      style={{
        bottom: 'calc(100% - 4px)',
        ...(mirroredLeft ? { left: '14px' } : { right: '14px' }),
        width: `${petPx}px`,
        height: `${petPx}px`,
        transform: is3dMascot
          ? 'translate3d(0, 0px, 0)'
          : `translate3d(${eyeOffset.x * 0.35}px, ${peekTranslateY}px, 0) rotate(${baseTiltDeg}deg)`,
        opacity: hiddenByToolbar ? 0 : dndHidden ? (hasAiWaiting ? 0.88 : 0.65) : 1,
        pointerEvents: hiddenByToolbar ? 'none' : 'auto',
        transition: reduceMotion
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
      }}
    >
      {/* Volumetric caustic contact glow anchoring the 3D crystal mascot to the glass rim */}
      {is3dMascot && !dndHidden && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-0.5 left-1/2 rounded-full"
          style={{
            width: `${Math.round(petPx * 0.72)}px`,
            height: `${Math.max(6, Math.round(petPx * 0.16))}px`,
            background: `radial-gradient(ellipse at center, ${pet3d.glowInner} 0%, ${pet3d.glowOuter} 55%, rgba(16, 185, 129, 0) 100%)`,
            transform: `translateX(-50%) scale(${spring.pose.glowScale})`,
            opacity: spring.pose.glowOpacity,
          }}
        />
      )}

      {/* Expanding liquid water ripple ring on tactile reaction */}
      {is3dMascot && rippleKey > 0 && !reduceMotion && (
        <span
          key={rippleKey}
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-0.5 left-1/2 rounded-full fp-mascot-ripple-ring"
          style={{
            width: `${Math.round(petPx * 0.82)}px`,
            height: `${Math.max(10, Math.round(petPx * 0.26))}px`,
          }}
        />
      )}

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

      {/* Main pet sprite: live second-order soft-body spring transform for all 3D crystal mascots */}
      {is3dMascot ? (
        <span
          className="relative inline-flex items-center justify-center overflow-visible"
          style={{
            width: `${petPx}px`,
            height: `${petPx}px`,
            transformOrigin: '50% 92%',
            transform: `translate3d(${spring.pose.x}px, ${spring.pose.y}px, 0) rotate(${spring.pose.rot}deg) scale(${
              (mirroredLeft ? -1 : 1) * spring.pose.scaleX
            }, ${spring.pose.scaleY * (blinking ? 0.96 : 1)})`,
            willChange: reduceMotion ? undefined : 'transform',
          }}
        >
          <RiveMascot
            variant={variant}
            mood={effectiveMood}
            lookX={lookNorm.x}
            lookY={lookNorm.y}
            mirroredLeft={mirroredLeft}
            isHover={isHovering}
            isPressed={isPressing}
            celebrateNonce={riveNonces.celebrate}
            patNonce={riveNonces.pat}
            feedNonce={riveNonces.feed}
            size={petPx}
            reduceMotion={reduceMotion}
            onLandImpact={() => {
              hudStore.triggerCapsuleRipple(mirroredLeft ? 0.14 : 0.86, 0.06, 0.9, 'pet');
              setRippleKey((k) => k + 1);
            }}
            fallback={
              <ArticulatedMascot
                variant={variant}
                mood={effectiveMood}
                lookX={lookNorm.x}
                lookY={lookNorm.y}
                isHover={isHovering}
                isPressed={isPressing}
                celebrating={isCelebrating3d}
                dndHidden={dndHidden}
                size={petPx}
                reduceMotion={reduceMotion}
                filterStyle={
                  dndHidden
                    ? pet3d.shadowDnd
                    : isCelebrating3d
                      ? pet3d.shadowCelebrate
                      : pet3d.shadowNormal
                }
              />
            }
          />
        </span>
      ) : (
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
          <CompanionPetVisual
            variant={variant}
            mood={effectiveMood}
            size={petPx}
            accessory={accessory}
            quiet={reduceMotion || dndHidden || effectiveMood === 'focusing'}
            facing={mirroredLeft ? 'right' : 'left'}
          />
        </span>
      )}

      {/* AI Waiting: exclamation mark */}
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
            boxShadow: '0 0 8px var(--fp-emerald)',
          }}
        />
      )}

      {/* Tactile micro-particles (zero prose): 4-point gold/emerald starlight burst */}
      {(reaction === 'heart' || effectiveMood === 'celebrating') && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-3.5 text-[12px] font-bold fp-starlight-burst"
            style={{ color: reaction === 'heart' ? '#fde68a' : '#6ee7b7' }}
          >
            ✦
          </span>
          {!reduceMotion && is3dMascot && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2.5 -left-2.5 text-[10px] fp-starlight-burst"
                style={{ color: '#6ee7b7', animationDelay: '65ms' }}
              >
                ✧
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-3 -right-2.5 text-[11px] fp-starlight-burst"
                style={{ color: '#fef08a', animationDelay: '125ms' }}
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
          className="pointer-events-none absolute -top-3 text-[11px] fp-starlight-burst"
          style={{ color: '#6ee7b7' }}
        >
          ✦
        </span>
      )}
      {reaction === 'feed' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-3.5 rounded-full px-1.5 text-[9px] font-mono font-bold"
          style={{
            backgroundColor: 'rgba(16, 185, 129, 0.22)',
            color: '#a7f3d0',
            border: '1px solid rgba(110, 231, 183, 0.45)',
          }}
        >
          +1{rippleCount > 0 ? ` · ${rippleCount}` : ''}
        </span>
      )}
    </button>
  );
};
