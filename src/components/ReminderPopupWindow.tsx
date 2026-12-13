import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Coffee, X } from 'lucide-react';
import type { ReminderPopupPayload } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { subscribeAppearance } from '../lib/appearance';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';

const PREVIEW_DURATION_MS = 5000;
const MIN_RESUME_BUFFER_MS = 1800;
const EXIT_ANIM_MS = 180;

export const ReminderPopupWindow: React.FC = () => {
  const [payload, setPayload] = useState<ReminderPopupPayload | null>(null);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));
  const [paused, setPaused] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [railDurationMs, setRailDurationMs] = useState(PREVIEW_DURATION_MS);
  const [railKey, setRailKey] = useState(0);

  const logicalTodayRef = useRef<string>(api.getDefaultLogicalToday());
  const remainingMsRef = useRef<number>(PREVIEW_DURATION_MS);
  const timerStartedAtRef = useRef<number | null>(null);
  const autoCloseTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const exitingRef = useRef(false);
  const pausedRef = useRef(false);
  const payloadRef = useRef<ReminderPopupPayload | null>(null);
  const lastAppliedRef = useRef<{ sig: string; at: number } | null>(null);

  payloadRef.current = payload;
  pausedRef.current = paused;
  exitingRef.current = exiting;

  const clearTimers = useCallback(() => {
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const triggerExitAndClose = useCallback(
    (action?: 'dismiss' | 'snooze_10m' | 'focus_task' | 'defer_1h') => {
      if (exitingRef.current) return;
      clearTimers();
      exitingRef.current = true;
      setExiting(true);

      const currentPayload = payloadRef.current;
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        if (action && currentPayload) {
          void api.handleReminderPopupAction(action, currentPayload, logicalTodayRef.current);
        } else {
          void api.hideReminderPopup();
        }
      }, EXIT_ANIM_MS);
    },
    [clearTimers],
  );

  const scheduleAutoClose = useCallback(
    (durationMs: number, resetRail: boolean) => {
      if (autoCloseTimerRef.current !== null) {
        window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
      remainingMsRef.current = durationMs;
      timerStartedAtRef.current = Date.now();
      if (resetRail) {
        setRailDurationMs(durationMs);
        setRailKey((k) => k + 1);
      }
      autoCloseTimerRef.current = window.setTimeout(() => {
        autoCloseTimerRef.current = null;
        triggerExitAndClose();
      }, durationMs);
    },
    [triggerExitAndClose],
  );

  const applyPayload = useCallback(
    (next: ReminderPopupPayload | null) => {
      if (!next) return;
      const sig = `${next.kind}|${next.id}|${next.title}|${next.subtitle}|${next.isPreview}|${next.dockEdge ?? 'none'}`;
      const now = Date.now();
      if (lastAppliedRef.current && lastAppliedRef.current.sig === sig && now - lastAppliedRef.current.at < 150) {
        return;
      }
      lastAppliedRef.current = { sig, at: now };
      clearTimers();
      exitingRef.current = false;
      setExiting(false);
      setPaused(false);
      pausedRef.current = false;
      setPayload(next);
      if (next.isPreview) {
        scheduleAutoClose(PREVIEW_DURATION_MS, true);
      }
    },
    [clearTimers, scheduleAutoClose],
  );

  const syncSettings = useCallback(async () => {
    try {
      const snap = await api.getSnapshot(api.getDefaultLogicalToday());
      logicalTodayRef.current = snap.logicalToday;
      setLocale(resolveLocale(snap.settings.language));
      const capOpacity = snap.settings.capsuleOpacity ?? 0.84;
      document.documentElement.style.setProperty('--capsule-opacity', String(capOpacity));
      document.documentElement.style.setProperty(
        '--capsule-hover-opacity',
        String(Math.min(1, Number((capOpacity + 0.12).toFixed(2)))),
      );
    } catch {
      // Ignore settings sync errors in standalone popup
    }
  }, []);

  const hydratePayload = useCallback(async () => {
    try {
      const latest = await api.getReminderPopup();
      if (latest) {
        applyPayload(latest);
      }
    } catch {
      // Ignore hydration errors
    }
  }, [applyPayload]);

  // Subscribe appearance, initial hydration, Tauri events, and visibilitychange re-hydration
  useEffect(() => {
    const unsubAppearance = subscribeAppearance(() => {});
    void syncSettings();
    void hydratePayload();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncSettings();
        void hydratePayload();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerExitAndClose('dismiss');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('keydown', handleKeyDown);

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen<ReminderPopupPayload>('reminder-popup-data', (ev) => {
          if (ev.payload) {
            applyPayload(ev.payload);
          }
        }).then((fn) => unlisteners.push(fn));
        listen('settings-updated', () => {
          void syncSettings();
        }).then((fn) => unlisteners.push(fn));
      });
    }

    return () => {
      unsubAppearance();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleKeyDown);
      unlisteners.forEach((fn) => fn());
      clearTimers();
    };
  }, [applyPayload, clearTimers, hydratePayload, syncSettings, triggerExitAndClose]);

  const handleMouseEnter = () => {
    if (!payload?.isPreview || exitingRef.current) return;
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (timerStartedAtRef.current !== null) {
      const elapsed = Date.now() - timerStartedAtRef.current;
      remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
      timerStartedAtRef.current = null;
    }
    setPaused(true);
  };

  const handleMouseLeave = () => {
    if (!payload?.isPreview || exitingRef.current || !pausedRef.current) return;
    setPaused(false);
    const nextRemaining = Math.max(MIN_RESUME_BUFFER_MS, remainingMsRef.current);
    const bumped = nextRemaining > remainingMsRef.current;
    scheduleAutoClose(nextRemaining, bumped);
  };

  const handleDragStart = (e: React.PointerEvent) => {
    if (payloadRef.current?.isPreview || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    void api.startWindowDrag().then(() => api.saveReminderPopupPosition());
  };

  if (!payload) {
    return <div className="h-full w-full bg-transparent" />;
  }

  const isZh = locale === 'zh-CN';
  const c = getMessages(locale).capsule;
  const isTask = payload.kind === 'task';
  const isPreview = Boolean(payload.isPreview);
  const dockEdge = payload.dockEdge ?? 'none';
  const enterAnimClass =
    isPreview && (dockEdge === 'left' || dockEdge === 'right' || dockEdge === 'top')
      ? 'fp-undock-spring'
      : 'fp-surface-enter';

  return (
    <div
      onMouseEnter={isPreview ? undefined : handleMouseEnter}
      onMouseLeave={isPreview ? undefined : handleMouseLeave}
      className={`h-full w-full px-1.5 py-[7px] bg-transparent flex items-center select-none ${
        isPreview ? 'pointer-events-none' : ''
      }`}
    >
      <div
        key={isPreview ? `preview-${payload.kind}-${railKey}` : `live-${payload.kind}-${payload.id}`}
        data-dock-edge={dockEdge}
        onPointerDown={isPreview ? undefined : handleDragStart}
        className={`relative overflow-hidden h-[40px] w-full rounded-full glass-capsule px-3 flex items-center justify-between gap-2 ${
          isPreview ? '' : 'cursor-grab active:cursor-grabbing'
        } ${exiting ? 'fp-preview-exit' : enterAnimClass}`}
        style={
          isTask
            ? {
                borderColor: 'var(--fp-rose-border)',
                boxShadow: '0 0 16px rgba(244, 63, 94, 0.24), var(--glass-shadow)',
              }
            : {
                borderColor: 'var(--fp-accent-border)',
              }
        }
        title={payload.subtitle ? `${payload.subtitle} · ${payload.title}` : payload.title}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {isTask ? (
            <AlertTriangle
              className="w-3.5 h-3.5 shrink-0 motion-safe:animate-pulse"
              style={{ color: 'var(--fp-rose)' }}
            />
          ) : (
            <Coffee className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
          )}

          {payload.isPreview && (
            <span
              className="shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-medium"
              style={
                isTask
                  ? {
                      backgroundColor: 'var(--fp-rose-soft)',
                      color: 'var(--fp-rose)',
                    }
                  : {
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }
              }
            >
              {isZh ? '预览' : 'Preview'}
            </span>
          )}

          <span
            className={`text-[11.5px] font-medium truncate ${isPreview ? 'select-none' : 'select-text'}`}
            style={{ color: 'var(--fp-text)' }}
          >
            {payload.title}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isTask ? (
            <>
              {payload.taskId && (
                <button
                  type="button"
                  onClick={() => triggerExitAndClose('focus_task')}
                  className="rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--fp-rose-soft)',
                    color: 'var(--fp-rose)',
                  }}
                >
                  {isZh ? '专注' : 'Focus'}
                </button>
              )}
              {payload.taskId && (
                <button
                  type="button"
                  onClick={() => triggerExitAndClose('defer_1h')}
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-mono bg-[var(--fp-card-subtle)]"
                  style={{ color: 'var(--fp-text-2)' }}
                  title={isZh ? '顺延 1 小时' : 'Defer 1 hour'}
                >
                  +1h
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerExitAndClose('dismiss')}
                className="p-1 rounded-full bg-[var(--fp-card-subtle)] hover:opacity-85"
                style={{ color: 'var(--fp-text-2)' }}
                title={c.gotIt}
                aria-label={c.gotIt}
              >
                <X className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => triggerExitAndClose('dismiss')}
                className="rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }}
              >
                {c.gotIt}
              </button>
              <button
                type="button"
                onClick={() => triggerExitAndClose('snooze_10m')}
                className="rounded-full px-1.5 py-0.5 text-[10.5px] font-mono bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-2)' }}
                title={c.snooze10mTitle}
              >
                +10m
              </button>
            </>
          )}
        </div>

        {/* Synchronized 6s Countdown Rail for Preview Mode */}
        {payload.isPreview && (
          <div
            key={railKey}
            className="absolute bottom-0 left-0 right-0 h-[2px] fp-toast-rail"
            style={
              {
                backgroundColor: isTask ? 'var(--fp-rose)' : 'var(--fp-accent)',
                '--toast-duration': `${railDurationMs}ms`,
                animationPlayState: paused ? 'paused' : 'running',
              } as React.CSSProperties
            }
          />
        )}
      </div>
    </div>
  );
};
