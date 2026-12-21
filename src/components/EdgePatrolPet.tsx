import React, { useEffect, useRef, useState } from 'react';
import type { PetAccessoryId, PetActivityLevel, PetMood, PetVariantId } from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import {
  PET_LONG_PRESS_MOVE_TOLERANCE_PX,
  computePatrolStep,
  pickNextPetAction,
  resolvePauseDurationMs,
  resolvePetBubblePlacement,
  type PetMicroAction,
} from '../lib/petMotion';
import { CompanionPetButton } from './CompanionPet';

interface EdgePatrolPetProps {
  variant: PetVariantId;
  mood: PetMood;
  locale: ResolvedLocale;
  size: number;
  accessory: PetAccessoryId;
  petName?: string;
  focusedSec: number;
  activity: PetActivityLevel;
  surface: 'panel' | 'capsule' | 'viewport';
  /** When provided on capsule surface, smoothly anchors the pet horizontally along the day timeline. */
  timelinePct?: number | null;
  quiet?: boolean;
  /** Hides the pet and fully disables pointer/keyboard hit-testing (e.g. when capsule hover toolbar is shown). */
  hidden?: boolean;
  /** Tucks the pet completely hidden behind the top border (non-interactive) until woken. */
  peeking?: boolean;
  /** Notifies parent when the user starts or ends interacting/hovering with the pet. */
  onInteractChange?: (interacting: boolean) => void;
  onOpenSettings?: () => void;
}

/**
 * Edge-resident patrolling pet (#72, #73, #74, #76, #77, #78).
 * Stands with feet flush on the panel/capsule top border, avoids header buttons,
 * and pauses cleanly when hovered or long-pressed for reliable feeding.
 */
export const EdgePatrolPet: React.FC<EdgePatrolPetProps> = ({
  variant,
  mood,
  locale,
  size,
  accessory,
  petName,
  focusedSec,
  activity,
  surface,
  timelinePct = null,
  quiet = false,
  hidden = false,
  peeking = false,
  onInteractChange,
  onOpenSettings,
}) => {
  const initialPct =
    surface === 'capsule' && timelinePct !== null
      ? Math.max(14, Math.min(86, timelinePct))
      : surface === 'panel'
        ? 42
        : surface === 'capsule'
          ? 24
          : 68;
  const [posPct, setPosPct] = useState<number>(initialPct);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const [action, setAction] = useState<PetMicroAction>('sit');
  const [walkDurationMs, setWalkDurationMs] = useState<number>(900);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [railDragPct, setRailDragPct] = useState<number | null>(null);
  const [interacting, setInteracting] = useState(false);

  const railRef = useRef<HTMLDivElement | null>(null);
  const walkerRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(posPct);
  posRef.current = posPct;

  /**
   * Freeze the pet on its exact visual pixel position when hovered or pressed mid-walk
   * so disabling CSS transition never teleports the pet away from the cursor (#86).
   */
  const handleInteractChange = (nextInteracting: boolean) => {
    if (nextInteracting && railRef.current && walkerRef.current) {
      const railRect = railRef.current.getBoundingClientRect();
      const walkerRect = walkerRef.current.getBoundingClientRect();
      if (railRect.width > 10) {
        const walkerCenterX = walkerRect.left + walkerRect.width / 2;
        const visualPct = ((walkerCenterX - railRect.left) / railRect.width) * 100;
        const clampedPct = Math.max(minPct, Math.min(maxPct, Number(visualPct.toFixed(2))));
        // Freeze transition & left synchronously on the DOM node so mid-walk long-press never drifts (#89)
        walkerRef.current.style.transition = 'none';
        walkerRef.current.style.left = `${clampedPct}%`;
        posRef.current = clampedPct;
        setPosPct(clampedPct);
      }
    }
    if (nextInteracting) {
      setAction((prev) => (prev === 'walk' ? 'sit' : prev));
    }
    setInteracting(nextInteracting);
    onInteractChange?.(nextInteracting);
  };
  const dirRef = useRef<1 | -1>(1);
  const actionRef = useRef<PetMicroAction>(action);
  actionRef.current = action;
  const moodRef = useRef<PetMood>(mood);
  moodRef.current = mood;
  const focusedSecRef = useRef(focusedSec);
  focusedSecRef.current = focusedSec;
  const prevPeekingRef = useRef(peeking);

  // MainPanel reserves dedicated top padding above the card, so the pet can stroll full width safely
  const avoidZones = undefined;
  const minPct = surface === 'capsule' ? 14 : 8;
  const maxPct = surface === 'capsule' ? 86 : 90;

  // Reset stuck interaction/drag state when the pet is hidden (e.g. capsule hover toolbar covers it)
  useEffect(() => {
    if (!hidden) return;
    setInteracting(false);
    setRailDragPct(null);
    onInteractChange?.(false);
  }, [hidden, onInteractChange]);

  // Cheerful hop when waking from tucked ear-peek mode
  useEffect(() => {
    if (prevPeekingRef.current && !peeking) {
      setAction('hop');
    }
    prevPeekingRef.current = peeking;
  }, [peeking]);

  // Reset interacting if pointer leaves the window or window loses focus while not dragging
  useEffect(() => {
    if (!interacting) return;
    const resetIfNotDragging = () => {
      if (railDragPct === null) {
        setInteracting(false);
        onInteractChange?.(false);
      }
    };
    window.addEventListener('blur', resetIfNotDragging);
    document.addEventListener('mouseleave', resetIfNotDragging);
    return () => {
      window.removeEventListener('blur', resetIfNotDragging);
      document.removeEventListener('mouseleave', resetIfNotDragging);
    };
  }, [interacting, railDragPct, onInteractChange]);

  // Stop-and-go edge patrol state machine (#72, #73, #77, #78, #88)
  useEffect(() => {
    if (peeking) {
      setAction('sit');
      return;
    }

    if (quiet || activity === 'quiet') {
      setAction(mood === 'ai_waiting' ? 'ai_flag' : mood === 'paused' || mood === 'sleepy' ? 'nap' : 'sit');
      return;
    }

    // Freeze patrol while pointer is hovering or holding so long-press feeding never slips away (#78, #89)
    if (interacting) {
      setAction((prev) => (prev === 'walk' ? 'sit' : prev));
      return;
    }

    let timerId: number | null = null;
    let cancelled = false;

    const runWalkCycle = () => {
      if (cancelled) return;
      const curMood = moodRef.current;

      // Sprint to safe right-side spot and raise AI flag when AI is waiting
      if (curMood === 'ai_waiting') {
        const step = computePatrolStep({
          currentPct: posRef.current,
          direction: dirRef.current,
          mood: curMood,
          activity,
          minPct,
          maxPct,
          avoidZones,
        });
        dirRef.current = step.nextDirection;
        setFacing(step.nextDirection === 1 ? 'right' : 'left');
        setWalkDurationMs(step.durationMs);
        setAction(step.targetPct !== posRef.current ? 'walk' : 'ai_flag');
        setPosPct(step.targetPct);
        timerId = window.setTimeout(() => {
          if (cancelled) return;
          setAction('ai_flag');
          timerId = window.setTimeout(runWalkCycle, 2400);
        }, step.durationMs + 80);
        return;
      }

      // Compute next walk segment (paused/sleepy strolls gently then naps via pickNextPetAction)
      const step = computePatrolStep({
        currentPct: posRef.current,
        direction: dirRef.current,
        mood: curMood,
        activity,
        minPct,
        maxPct,
        avoidZones,
      });
      dirRef.current = step.nextDirection;
      setFacing(step.nextDirection === 1 ? 'right' : 'left');
      setWalkDurationMs(step.durationMs);
      setAction('walk');
      setPosPct(step.targetPct);

      // Pause after arriving and perform a non-repeating micro-action (1.3s - 3.0s)
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        const nextAct = pickNextPetAction({
          prevAction: actionRef.current,
          mood: moodRef.current,
          activity,
          focusedSec: focusedSecRef.current,
        });
        setAction(nextAct);
        const pauseMs = resolvePauseDurationMs({
          mood: moodRef.current,
          activity,
          focusedSec: focusedSecRef.current,
        });
        timerId = window.setTimeout(runWalkCycle, pauseMs);
      }, step.durationMs + 60);
    };

    timerId = window.setTimeout(runWalkCycle, 400);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [activity, quiet, mood, interacting, peeking, minPct, maxPct, avoidZones, surface]);

  // Cursor curiosity & gentle startle in roam mode (works on viewport and top rail) (#74)
  useEffect(() => {
    if (quiet || peeking || activity !== 'roam' || interacting) return;
    let lastX = 0;
    let lastT = 0;
    const onMove = (e: MouseEvent) => {
      const now = Date.now();
      const dt = Math.max(16, now - lastT);
      const speed = Math.abs(e.clientX - lastX) / dt;
      lastX = e.clientX;
      lastT = now;

      if (surface === 'viewport') {
        const nearBottom = window.innerHeight - e.clientY < 96;
        if (!nearBottom) return;
        const petX = (posRef.current / 100) * window.innerWidth;
        const dist = Math.abs(e.clientX - petX);
        if (dist < 120 && speed > 1.8) {
          setAction('hop');
        } else if (dist < 180 && dist > 36 && speed < 0.5) {
          setFacing(e.clientX >= petX ? 'right' : 'left');
        }
        return;
      }

      const railEl = railRef.current;
      if (!railEl) return;
      const rect = railEl.getBoundingClientRect();
      if (rect.width < 10) return;
      const nearRailY = Math.abs(e.clientY - rect.top) < 88;
      if (!nearRailY) return;
      const petX = rect.left + (posRef.current / 100) * rect.width;
      const dist = Math.abs(e.clientX - petX);
      if (dist < 84 && speed > 1.6) {
        setAction('hop');
      } else if (dist < 160 && dist > 28 && speed < 0.6) {
        setFacing(e.clientX >= petX ? 'right' : 'left');
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [surface, quiet, peeking, activity, interacting]);

  if (quiet) return null;

  // Viewport bottom-edge roaming bar (#74)
  if (surface === 'viewport') {
    return (
      <div
        className="pointer-events-none fixed left-0 right-0 bottom-1 z-30 h-14 overflow-visible"
        aria-hidden="false"
      >
        <div
          className="pointer-events-auto absolute bottom-0 -translate-x-1/2"
          style={{
            left: dragOffset ? `${dragOffset.x}px` : `${posPct}%`,
            bottom: dragOffset ? `${dragOffset.y}px` : '0px',
            transition: dragOffset || interacting
              ? 'none'
              : `left ${walkDurationMs}ms cubic-bezier(0.37, 0, 0.63, 1)`,
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || e.detail > 1) return;
            const startX = e.clientX;
            const startY = e.clientY;
            let dragging = false;
            const onMove = (ev: PointerEvent) => {
              if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > PET_LONG_PRESS_MOVE_TOLERANCE_PX) {
                dragging = true;
              }
              if (dragging) {
                setDragOffset({
                  x: Math.max(24, Math.min(window.innerWidth - 24, ev.clientX)),
                  y: Math.max(0, Math.min(window.innerHeight - 56, window.innerHeight - ev.clientY - 16)),
                });
              }
            };
            const onUp = (ev: PointerEvent) => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              if (dragging) {
                const dropPct = Math.round(
                  Math.max(8, Math.min(92, (ev.clientX / Math.max(1, window.innerWidth)) * 100)),
                );
                setDragOffset(null);
                setPosPct(dropPct);
                setAction('hop');
              }
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
        >
          <CompanionPetButton
            variant={variant}
            mood={mood}
            locale={locale}
            size={Math.max(36, size + 4)}
            accessory={accessory}
            action={action}
            facing={facing}
            petName={petName}
            focusedSec={focusedSec}
            showBubble
            bubbleAlign="right"
            bubblePlacement={resolvePetBubblePlacement({ petPct: posPct, surface: 'viewport' })}
            quiet={quiet}
            onOpenSettings={onOpenSettings}
            onInteractChange={handleInteractChange}
          />
        </div>
      </div>
    );
  }

  // MainPanel or FocusCapsule top-border patrol rail (#72, #76, #77)
  // Feet sit flush on the card/pill top border without overlapping header buttons
  const tucked = hidden || peeking;
  const peekDropPx = size + 6;
  return (
    <div
      ref={railRef}
      data-pet-rail={surface}
      data-pet-peeking={peeking ? 'true' : 'false'}
      aria-hidden={tucked || undefined}
      inert={tucked || undefined}
      className={`pointer-events-none absolute left-4 right-4 bottom-full h-0 overflow-visible transition-opacity duration-200 ${
        tucked ? 'z-0 opacity-0' : 'z-30 opacity-100'
      }`}
    >
      <div
        ref={walkerRef}
        aria-hidden={tucked || undefined}
        inert={tucked || undefined}
        onPointerDownCapture={() => {
          if (tucked) return;
          handleInteractChange(true);
        }}
        onPointerDown={(e) => {
          if (tucked) return;
          e.stopPropagation();
          if (activity !== 'roam' || e.button !== 0 || e.detail > 1) return;
          const startX = e.clientX;
          const startY = e.clientY;
          let dragging = false;
          const onMove = (ev: PointerEvent) => {
            if (
              !dragging &&
              Math.hypot(ev.clientX - startX, ev.clientY - startY) > PET_LONG_PRESS_MOVE_TOLERANCE_PX
            ) {
              dragging = true;
            }
            if (dragging && railRef.current) {
              const rect = railRef.current.getBoundingClientRect();
              if (rect.width > 10) {
                const rawPct = ((ev.clientX - rect.left) / rect.width) * 100;
                const clamped = Math.max(minPct, Math.min(maxPct, rawPct));
                setFacing(clamped >= posRef.current ? 'right' : 'left');
                setRailDragPct(clamped);
              }
            }
          };
          const onUp = (ev: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (dragging && railRef.current) {
              const rect = railRef.current.getBoundingClientRect();
              const rawPct =
                rect.width > 10 ? ((ev.clientX - rect.left) / rect.width) * 100 : posRef.current;
              const dropPct = Math.max(minPct, Math.min(maxPct, rawPct));
              setRailDragPct(null);
              posRef.current = dropPct;
              setPosPct(dropPct);
              setAction('hop');
              setInteracting(false);
              onInteractChange?.(false);
            } else if (
              walkerRef.current &&
              !(ev.target instanceof Node && walkerRef.current.contains(ev.target))
            ) {
              setInteracting(false);
              onInteractChange?.(false);
            }
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
        className={`${tucked ? 'pointer-events-none' : 'pointer-events-auto'} fp-pet-edge-straddle absolute bottom-[-3.5px] ${
          activity === 'roam' && !tucked ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          left: `${railDragPct ?? posPct}%`,
          opacity: peeking ? 0 : 1,
          transform: peeking
            ? `translateX(-50%) translateY(${peekDropPx}px)`
            : 'translateX(-50%) translateY(0px)',
          clipPath: peeking
            ? 'inset(-24px -24px 100% -24px)'
            : 'inset(-24px -24px -24px -24px)',
          transition:
            interacting || railDragPct !== null
              ? 'transform 320ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 220ms ease, clip-path 320ms cubic-bezier(0.22, 1.28, 0.36, 1)'
              : `left ${walkDurationMs}ms cubic-bezier(0.37, 0, 0.63, 1), transform 320ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 220ms ease, clip-path 320ms cubic-bezier(0.22, 1.28, 0.36, 1)`,
        }}
      >
        <CompanionPetButton
          variant={variant}
          mood={mood}
          locale={locale}
          size={size}
          accessory={accessory}
          action={action}
          facing={facing}
          petName={petName}
          focusedSec={focusedSec}
          showBubble={!peeking}
          bubbleAlign={posPct > 52 ? 'right' : 'left'}
          bubblePlacement={resolvePetBubblePlacement({ petPct: posPct, surface })}
          quiet={quiet}
          onOpenSettings={onOpenSettings}
          onInteractChange={(next) => {
            if (peeking && next) return;
            handleInteractChange(next);
          }}
        />
      </div>
    </div>
  );
};
