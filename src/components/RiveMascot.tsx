import React, { useEffect, useRef, useState } from 'react';
import type { PetMood, PetVariantId } from '../lib/appearance';
import {
  RIVE_MASCOT_ARTBOARD,
  RIVE_MASCOT_EVENTS,
  RIVE_MASCOT_INPUTS,
  RIVE_MASCOT_STATE_MACHINE,
  clampRiveLook,
  mapPetMoodToRiveCode,
  resolveRiveMascotAssetUrl,
} from '../lib/riveMascotContract';

export interface RiveMascotProps {
  variant: PetVariantId;
  mood: PetMood;
  /** Pointer look X normalized to -1..1. */
  lookX?: number;
  /** Pointer look Y normalized to -1..1. */
  lookY?: number;
  /** True when mounted on the top-left corner (right-docked capsule). */
  mirroredLeft?: boolean;
  isHover?: boolean;
  isPressed?: boolean;
  /** Incrementing nonces fire one-shot State Machine triggers. */
  celebrateNonce?: number;
  patNonce?: number;
  feedNonce?: number;
  blinkNonce?: number;
  /** Display width/height in px (canvas expands headroom automatically). */
  size?: number;
  reduceMotion?: boolean;
  /** Fired on Rive `onJumpApex` event (peak of celebratory leap). */
  onJumpApex?: () => void;
  /** Fired on Rive `onLandImpact` event (exact frame pet touches capsule rim). */
  onLandImpact?: () => void;
  /** Fallback node rendered seamlessly whenever no .riv file is bundled or load fails. */
  fallback: React.ReactNode;
}

type RiveInputLike = {
  name: string;
  value?: number | boolean;
  fire?: () => void;
};

type RiveInstanceLike = {
  cleanup: () => void;
  pause: () => void;
  play: () => void;
  resizeDrawingSurfaceToCanvas: () => void;
  stateMachineInputs: (name: string) => RiveInputLike[] | undefined;
  on: (event: string, cb: (ev: { data?: { name?: string } }) => void) => void;
};

/**
 * Progressive Rive 2D skeletal/mesh mascot renderer:
 * - Auto-activates when `src/assets/pets/rive/<lanzai|tuanzi|ata>.riv` is present.
 * - Lazily imports `@rive-app/canvas` only when a .riv file exists so fallback builds stay tiny.
 * - Pauses automatically when the tab/window is hidden or reduced motion is requested (0% idle CPU).
 * - Bridges Rive `onLandImpact` / `onJumpApex` events back to FloatPlan's WebGL ripple & audio channels.
 */
export const RiveMascot: React.FC<RiveMascotProps> = ({
  variant,
  mood,
  lookX = 0,
  lookY = 0,
  mirroredLeft = false,
  isHover = false,
  isPressed = false,
  celebrateNonce = 0,
  patNonce = 0,
  feedNonce = 0,
  blinkNonce = 0,
  size = 48,
  reduceMotion = false,
  onJumpApex,
  onLandImpact,
  fallback,
}) => {
  const assetUrl = reduceMotion ? null : resolveRiveMascotAssetUrl(variant);
  const [riveFailed, setRiveFailed] = useState(false);
  const [riveReady, setRiveReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const riveRef = useRef<RiveInstanceLike | null>(null);
  const inputsRef = useRef<Record<string, RiveInputLike>>({});
  const callbacksRef = useRef({ onJumpApex, onLandImpact });
  callbacksRef.current = { onJumpApex, onLandImpact };

  useEffect(() => {
    setRiveFailed(false);
    setRiveReady(false);
  }, [assetUrl]);

  useEffect(() => {
    if (!assetUrl || reduceMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let instance: RiveInstanceLike | null = null;

    const handleVisibility = () => {
      if (!instance) return;
      if (document.hidden) {
        instance.pause();
      } else {
        instance.play();
      }
    };

    void import('@rive-app/canvas')
      .then((mod) => {
        if (disposed || !canvasRef.current) return;
        const RiveCtor = mod.Rive;
        const EventType = mod.EventType;
        const Layout = mod.Layout;
        const Fit = mod.Fit;
        const Alignment = mod.Alignment;

        const rive = new RiveCtor({
          src: assetUrl,
          canvas: canvasRef.current,
          artboard: RIVE_MASCOT_ARTBOARD,
          stateMachines: RIVE_MASCOT_STATE_MACHINE,
          autoplay: !document.hidden,
          layout: new Layout({
            fit: Fit.Contain,
            alignment: Alignment.BottomCenter,
          }),
          onLoad: () => {
            if (disposed) return;
            rive.resizeDrawingSurfaceToCanvas();
            const list = rive.stateMachineInputs(RIVE_MASCOT_STATE_MACHINE) ?? [];
            const map: Record<string, RiveInputLike> = {};
            for (const inp of list) {
              map[inp.name] = inp as RiveInputLike;
            }
            inputsRef.current = map;
            setRiveReady(true);
          },
          onLoadError: () => {
            if (!disposed) setRiveFailed(true);
          },
        }) as unknown as RiveInstanceLike;

        rive.on(EventType.RiveEvent, (ev) => {
          const eventName = ev?.data?.name;
          if (eventName === RIVE_MASCOT_EVENTS.landImpact) {
            callbacksRef.current.onLandImpact?.();
          } else if (eventName === RIVE_MASCOT_EVENTS.jumpApex) {
            callbacksRef.current.onJumpApex?.();
          }
        });

        instance = rive;
        riveRef.current = rive;
        document.addEventListener('visibilitychange', handleVisibility);
      })
      .catch(() => {
        if (!disposed) setRiveFailed(true);
      });

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      inputsRef.current = {};
      if (instance) {
        instance.cleanup();
      }
      riveRef.current = null;
    };
  }, [assetUrl, reduceMotion]);

  // Sync continuous State Machine inputs
  useEffect(() => {
    if (!riveReady) return;
    const inputs = inputsRef.current;
    if (inputs[RIVE_MASCOT_INPUTS.mood]) {
      inputs[RIVE_MASCOT_INPUTS.mood].value = mapPetMoodToRiveCode(mood);
    }
    if (inputs[RIVE_MASCOT_INPUTS.lookX]) {
      inputs[RIVE_MASCOT_INPUTS.lookX].value = clampRiveLook(lookX);
    }
    if (inputs[RIVE_MASCOT_INPUTS.lookY]) {
      inputs[RIVE_MASCOT_INPUTS.lookY].value = clampRiveLook(lookY);
    }
    if (inputs[RIVE_MASCOT_INPUTS.dockSide]) {
      inputs[RIVE_MASCOT_INPUTS.dockSide].value = mirroredLeft ? 1 : 0;
    }
    if (inputs[RIVE_MASCOT_INPUTS.isHover]) {
      inputs[RIVE_MASCOT_INPUTS.isHover].value = isHover;
    }
    if (inputs[RIVE_MASCOT_INPUTS.isPressed]) {
      inputs[RIVE_MASCOT_INPUTS.isPressed].value = isPressed;
    }
  }, [riveReady, mood, lookX, lookY, mirroredLeft, isHover, isPressed]);

  // One-shot trigger relays
  useEffect(() => {
    if (riveReady && celebrateNonce > 0) {
      inputsRef.current[RIVE_MASCOT_INPUTS.trigCelebrate]?.fire?.();
    }
  }, [riveReady, celebrateNonce]);

  useEffect(() => {
    if (riveReady && patNonce > 0) {
      inputsRef.current[RIVE_MASCOT_INPUTS.trigPat]?.fire?.();
    }
  }, [riveReady, patNonce]);

  useEffect(() => {
    if (riveReady && feedNonce > 0) {
      inputsRef.current[RIVE_MASCOT_INPUTS.trigFeed]?.fire?.();
    }
  }, [riveReady, feedNonce]);

  useEffect(() => {
    if (riveReady && blinkNonce > 0) {
      inputsRef.current[RIVE_MASCOT_INPUTS.trigBlink]?.fire?.();
    }
  }, [riveReady, blinkNonce]);

  if (!assetUrl || riveFailed) {
    return <>{fallback}</>;
  }

  // Expand canvas upward by 1.45x so celebratory leap & sparkles never clip
  const canvasBox = Math.round(size * 1.45);

  return (
    <span
      className="relative inline-flex items-end justify-center overflow-visible"
      style={{ width: `${size}px`, height: `${size}px` }}
      data-testid={`${variant}-rive-host`}
    >
      {!riveReady && fallback}
      <canvas
        ref={canvasRef}
        width={canvasBox * 2}
        height={canvasBox * 2}
        className="pointer-events-none select-none absolute bottom-0 left-1/2 -translate-x-1/2"
        style={{
          width: `${canvasBox}px`,
          height: `${canvasBox}px`,
          opacity: riveReady ? 1 : 0,
          transition: 'opacity 140ms ease',
        }}
        aria-hidden="true"
      />
    </span>
  );
};
