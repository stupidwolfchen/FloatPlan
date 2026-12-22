import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { shaderScheduler } from '../engine/shaderEngine';
import { hudStore } from '../stores/hudStore';

export interface UseCapsuleTiltOptions {
  enabled: boolean;
  draggingRef?: MutableRefObject<boolean>;
  maxRotateXDeg?: number;
  maxRotateYDeg?: number;
  parallaxX?: number;
  parallaxY?: number;
}

/**
 * Restrained 3D elastic micro-tilt + inverse foreground micro-parallax controller.
 * Shares the single global `shaderScheduler` RAF loop (zero independent RAF, zero React setState).
 * Immediately zeros tilt while dragging, when drawers are open, or when reduced motion is active.
 */
export function useCapsuleTilt(
  pillRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  options: UseCapsuleTiltOptions,
): void {
  const optsRef = useRef(options);
  optsRef.current = options;

  useEffect(() => {
    const clearTransforms = () => {
      const pill = pillRef.current;
      const content = contentRef.current;
      if (pill && pill.style.transform) pill.style.transform = '';
      if (content && content.style.transform) content.style.transform = '';
    };

    if (!options.enabled) {
      clearTransforms();
      return;
    }

    let curRx = 0;
    let curRy = 0;
    let curTy = 0;
    let curPx = 0;
    let curPy = 0;

    const unregister = shaderScheduler.register((_elapsedSec, _surge, dtSec) => {
      const pill = pillRef.current;
      const content = contentRef.current;
      if (!pill) return;

      const curOpts = optsRef.current;
      const isDragging = Boolean(curOpts.draggingRef?.current);
      const ptr = hudStore.getCapsulePointer();
      const active = curOpts.enabled && !isDragging && ptr.inside;

      const maxRx = curOpts.maxRotateXDeg ?? 2.4;
      const maxRy = curOpts.maxRotateYDeg ?? 3.2;
      const maxPx = curOpts.parallaxX ?? 1.5;
      const maxPy = curOpts.parallaxY ?? 0.8;

      const nx = (ptr.x - 0.5) * 2; // -1..1
      const ny = (ptr.y - 0.5) * 2; // -1..1

      const targetRx = active ? -ny * maxRx : 0;
      const targetRy = active ? nx * maxRy : 0;
      const targetTy = active ? -1.0 : 0;
      const targetPx = active ? -nx * maxPx : 0;
      const targetPy = active ? -ny * maxPy : 0;

      const k = 1 - Math.exp(-(active ? 12.0 : 16.0) * Math.max(0.001, dtSec));
      curRx += (targetRx - curRx) * k;
      curRy += (targetRy - curRy) * k;
      curTy += (targetTy - curTy) * k;
      curPx += (targetPx - curPx) * k;
      curPy += (targetPy - curPy) * k;

      const settled =
        !active &&
        Math.abs(curRx) < 0.02 &&
        Math.abs(curRy) < 0.02 &&
        Math.abs(curTy) < 0.02;

      if (settled) {
        if (pill.style.transform) pill.style.transform = '';
        if (content && content.style.transform) content.style.transform = '';
        return;
      }

      pill.style.transform = `perspective(640px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) translateY(${curTy.toFixed(2)}px)`;
      if (content) {
        content.style.transform = `translate3d(${curPx.toFixed(2)}px, ${curPy.toFixed(2)}px, 0)`;
      }
    });

    return () => {
      unregister();
      clearTransforms();
    };
  }, [options.enabled, pillRef, contentRef]);
}
