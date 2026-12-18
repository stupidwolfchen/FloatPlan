import { useCallback, useRef } from 'react';
import type React from 'react';

export const COMPOSITION_END_GUARD_MS = 32;

export interface ImeLikeKeyboardEvent {
  isComposing?: boolean;
  key?: string;
  keyCode?: number;
}

/**
 * Pure helper to determine whether a keyboard event is part of an active or just-ended IME composition.
 */
export function isImeKeyboardEvent(
  native: ImeLikeKeyboardEvent | undefined,
  isComposingRef: boolean,
  lastCompositionEndAt: number,
  nowMs: number,
): boolean {
  if (isComposingRef) return true;
  if (native) {
    if (native.isComposing || native.key === 'Process') return true;
    // Legacy WebKit/WKWebView composition keyCode
    if (native.keyCode === 229) return true;
  }
  return nowMs - lastCompositionEndAt < COMPOSITION_END_GUARD_MS;
}

/**
 * Guards Enter / Escape keyboard handlers against IME composition confirmation
 * (including the macOS WKWebView quirk where `compositionend` fires right before `keydown`).
 */
export function useImeGuard() {
  const composingRef = useRef(false);
  const lastCompositionEndAtRef = useRef(0);

  const onCompositionStart = useCallback(() => {
    composingRef.current = true;
  }, []);

  const onCompositionEnd = useCallback(() => {
    composingRef.current = false;
    lastCompositionEndAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);

  const isImeEvent = useCallback((e?: React.KeyboardEvent<unknown> | KeyboardEvent): boolean => {
    const native =
      e && 'nativeEvent' in e
        ? (e.nativeEvent as ImeLikeKeyboardEvent)
        : (e as ImeLikeKeyboardEvent | undefined);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return isImeKeyboardEvent(native, composingRef.current, lastCompositionEndAtRef.current, now);
  }, []);

  return {
    onCompositionStart,
    onCompositionEnd,
    isImeEvent,
    imeInputProps: {
      onCompositionStart,
      onCompositionEnd,
    },
  };
}
