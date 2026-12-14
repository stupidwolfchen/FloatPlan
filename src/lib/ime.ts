import { useCallback, useRef } from 'react';
import type React from 'react';

const COMPOSITION_END_GUARD_MS = 32;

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
    if (composingRef.current) return true;
    const native = e && 'nativeEvent' in e ? e.nativeEvent : e;
    if (native) {
      if (native.isComposing || native.key === 'Process') return true;
      // Legacy WebKit/WKWebView composition keyCode
      if ((native as KeyboardEvent & { keyCode?: number }).keyCode === 229) return true;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return now - lastCompositionEndAtRef.current < COMPOSITION_END_GUARD_MS;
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
