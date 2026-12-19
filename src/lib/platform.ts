/**
 * Centralized platform & runtime capability abstraction layer (#92 P3).
 * UI components should query this module instead of inspecting
 * `window.__TAURI_INTERNALS__` or `navigator.platform` directly.
 */

export type PlatformOs = 'macos' | 'windows' | 'linux' | 'web';

export interface PlatformCapabilities {
  /** Native Tauri desktop runtime (vs. browser web demo) */
  isDesktop: boolean;
  /** Desktop-only window edge docking & auto-hide */
  edgeDocking: boolean;
  /** Desktop-only mouse click-through lock */
  clickThrough: boolean;
  /** Desktop-only OS always-on-top floating window */
  alwaysOnTop: boolean;
  /** Desktop-only OS global keyboard shortcuts */
  globalShortcuts: boolean;
  /** Desktop-only native OS notifications */
  nativeNotifications: boolean;
  /** Desktop-only transparent frameless window */
  transparentWindow: boolean;
}

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
}

export function isWindowsPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Win/i.test(navigator.platform || navigator.userAgent || '');
}

export function getPlatformOs(): PlatformOs {
  if (!isDesktopRuntime()) return 'web';
  if (isMacPlatform()) return 'macos';
  if (isWindowsPlatform()) return 'windows';
  return 'linux';
}

export function getPlatformCapabilities(): PlatformCapabilities {
  const isDesktop = isDesktopRuntime();
  return {
    isDesktop,
    edgeDocking: isDesktop,
    clickThrough: isDesktop,
    alwaysOnTop: isDesktop,
    globalShortcuts: isDesktop,
    nativeNotifications: isDesktop,
    transparentWindow: isDesktop,
  };
}
