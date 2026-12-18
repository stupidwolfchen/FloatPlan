import React, { useEffect, useRef, useState } from 'react';
import type { PetAccessoryId, PetActivityLevel, PetMood, PetVariantId } from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import {
  computePatrolStep,
  pickNextPetAction,
  resolvePauseDurationMs,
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
  quiet?: boolean;
  onOpenSettings?: () => void;
}

/**
 * Edge-resident patrolling pet (#72, #73, #74).
 * Walks ONLY along the top/bottom border edge — never enters content area or blocks clicks.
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
  quiet = false,
  onOpenSettings,
}) => {
  const [posPct, setPosPct] = useState<number>(surface === 'capsule' ? 22 : 68);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const [action, setAction] = useState<PetMicroAction>('sit');
  const [walkDurationMs, setWalkDurationMs] = useState<number>(900);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);

  const posRef = useRef(posPct);
  posRef.current = posPct;
  const dirRef = useRef<1 | -1>(1);
  const actionRef = useRef<PetMicroAction>(action);
  actionRef.current = action;
  const moodRef = useRef<PetMood>(mood);
  moodRef.current = mood;
  const focusedSecRef = useRef(focusedSec);
  focusedSecRef.current = focusedSec;

  // Stop-and-go edge patrol state machine (#72, #73)
  useEffect(() => {
    if (quiet || activity === 'quiet') {
      setAction(mood === 'ai_waiting' ? 'ai_flag' : 'sit');
      return;
    }

    let timerId: number | null = null;
    let cancelled = false;

    const runWalkCycle = () => {
      if (cancelled) return;
      const curMood = moodRef.current;

      // Immediately sprint to right edge and raise AI flag when AI is waiting
      if (curMood === 'ai_waiting') {
        const step = computePatrolStep({
          currentPct: posRef.current,
          direction: dirRef.current,
          mood: curMood,
          activity,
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

      // Compute next walk segment
      const step = computePatrolStep({
        currentPct: posRef.current,
        direction: dirRef.current,
        mood: curMood,
        activity,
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

    timerId = window.setTimeout(runWalkCycle, 1200);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [activity, quiet, mood]);

  // Viewport roaming cursor curiosity & gentle startle (#74)
  useEffect(() => {
    if (surface !== 'viewport' || quiet || activity !== 'roam') return;
    let lastX = 0;
    let lastT = 0;
    const onMove = (e: MouseEvent) => {
      const now = Date.now();
      const dt = Math.max(16, now - lastT);
      const speed = Math.abs(e.clientX - lastX) / dt;
      lastX = e.clientX;
      lastT = now;

      const nearBottom = window.innerHeight - e.clientY < 96;
      if (!nearBottom) return;
      const petX = (posRef.current / 100) * window.innerWidth;
      const dist = Math.abs(e.clientX - petX);
      if (dist < 120 && speed > 1.8) {
        // Startled little hop when cursor zips past
        setAction('hop');
      } else if (dist < 180 && dist > 36 && speed < 0.5) {
        // Curiously face toward slow cursor
        setFacing(e.clientX >= petX ? 'right' : 'left');
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [surface, quiet, activity]);

  if (quiet) return null;

  // Viewport bottom-edge roaming bar (#74)
  if (surface === 'viewport') {
    return (
      <div
        className="pointer-events-none fixed left-0 right-0 bottom-1 z-30 h-9"
        aria-hidden="false"
      >
        <div
          className="pointer-events-auto absolute bottom-0 -translate-x-1/2"
          style={{
            left: dragOffset ? `${dragOffset.x}px` : `${posPct}%`,
            bottom: dragOffset ? `${dragOffset.y}px` : '0px',
            transition: dragOffset
              ? 'none'
              : `left ${walkDurationMs}ms cubic-bezier(0.37, 0, 0.63, 1)`,
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || e.detail > 1) return;
            const startX = e.clientX;
            const startY = e.clientY;
            let dragging = false;
            const onMove = (ev: PointerEvent) => {
              if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) {
                dragging = true;
              }
              if (dragging) {
                setDragOffset({
                  x: Math.max(24, Math.min(window.innerWidth - 24, ev.clientX)),
                  y: Math.max(0, Math.min(window.innerHeight - 48, window.innerHeight - ev.clientY - 16)),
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
            size={Math.max(28, size + 4)}
            accessory={accessory}
            action={action}
            facing={facing}
            petName={petName}
            focusedSec={focusedSec}
            showBubble
            bubbleAlign="right"
            quiet={quiet}
            onOpenSettings={onOpenSettings}
          />
        </div>
      </div>
    );
  }

  // MainPanel or FocusCapsule top-border patrol rail (#72)
  const railHeight = surface === 'capsule' ? 'h-4 -top-2.5' : 'h-6 top-0';
  return (
    <div
      className={`pointer-events-none absolute left-4 right-4 ${railHeight} z-20 overflow-visible`}
    >
      {/* Subtle ripple progress trail walked by the pet on capsule */}
      {surface === 'capsule' && (
        <div
          className="absolute bottom-[3px] left-0 h-[1.5px] rounded-full opacity-55"
          style={{
            width: `${posPct}%`,
            background: 'linear-gradient(90deg, transparent, var(--fp-accent))',
            transition: `width ${walkDurationMs}ms cubic-bezier(0.37, 0, 0.63, 1)`,
          }}
        />
      )}
      <div
        className="pointer-events-auto absolute top-0 -translate-x-1/2"
        style={{
          left: `${posPct}%`,
          transition: `left ${walkDurationMs}ms cubic-bezier(0.37, 0, 0.63, 1)`,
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
          showBubble={surface === 'panel'}
          bubbleAlign={posPct > 55 ? 'right' : 'left'}
          quiet={quiet}
          onOpenSettings={onOpenSettings}
        />
      </div>
    </div>
  );
};
