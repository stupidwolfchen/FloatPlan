import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Coffee, Play, X } from 'lucide-react';
import type { ReminderPopupPayload, Settings } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';
import { getLogicalDateString } from '../lib/nlp';

export const ReminderPopupWindow: React.FC = () => {
  const [payload, setPayload] = useState<ReminderPopupPayload | null>(null);
  const [rolloverHour, setRolloverHour] = useState<number>(4);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));

  const dismiss = useCallback(() => {
    if (payload) {
      void api.handleReminderPopupAction(
        'dismiss',
        payload,
        getLogicalDateString(new Date(), rolloverHour),
      );
    } else {
      void api.hideReminderPopup();
    }
  }, [payload, rolloverHour]);

  useEffect(() => {
    void api.getReminderPopup().then((initial) => {
      if (initial) setPayload(initial);
    });

    void api.getSnapshot(api.getDefaultLogicalToday()).then((snap) => {
      setRolloverHour(snap.settings.rolloverHour);
      setLocale(resolveLocale(snap.settings.language));
      document.documentElement.style.setProperty('--panel-opacity', String(snap.settings.opacity));
    });

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen<ReminderPopupPayload>('reminder-popup-data', (ev) => {
          setPayload(ev.payload);
        }).then((u) => unlisteners.push(u));
        listen<Settings>('settings-updated', (ev) => {
          setRolloverHour(ev.payload.rolloverHour);
          setLocale(resolveLocale(ev.payload.language));
          document.documentElement.style.setProperty('--panel-opacity', String(ev.payload.opacity));
        }).then((u) => unlisteners.push(u));
      });
    }

    return () => {
      unlisteners.forEach((u) => u());
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss]);

  const handleDragStart = async (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    await api.startWindowDrag();
    void api.saveReminderPopupPosition();
  };

  const triggerAction = (action: 'dismiss' | 'snooze_10m' | 'focus_task' | 'defer_1h') => {
    if (!payload) {
      void api.hideReminderPopup();
      return;
    }
    void api.handleReminderPopupAction(
      action,
      payload,
      getLogicalDateString(new Date(), rolloverHour),
    );
  };

  const rp = getMessages(locale).reminderPopup;
  const isTaskAlert = payload?.kind === 'task';

  return (
    <div className="h-full w-full p-1 bg-transparent select-none">
      <div
        onPointerDown={handleDragStart}
        className={`h-full w-full rounded-[18px] glass-surface p-3 flex flex-col justify-between gap-2 cursor-grab active:cursor-grabbing fp-surface-enter ${
          isTaskAlert
            ? 'border-[var(--fp-rose-border)] bg-[var(--glass-bg)]'
            : 'border-[var(--fp-accent-border)] bg-[var(--glass-bg)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {isTaskAlert ? (
              <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            ) : (
              <Coffee className="w-4 h-4 text-[var(--fp-accent)] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`text-[11px] font-medium truncate ${
                    isTaskAlert ? 'text-[var(--fp-rose)]' : 'text-[var(--fp-accent)]'
                  }`}
                >
                  {payload?.subtitle ?? rp.defaultSubtitle}
                </span>
                {payload?.isPreview && (
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.2 text-[9.5px] font-mono ${
                      isTaskAlert
                        ? 'bg-red-500/25 border border-red-400/40 text-red-100'
                        : 'bg-[var(--fp-accent-soft)] border border-[var(--fp-accent-border)] text-[var(--fp-accent)]'
                    }`}
                  >
                    {rp.previewBadge}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[12.5px] font-medium text-[var(--fp-text)] line-clamp-2 break-words select-text cursor-text">
                {payload?.title ?? rp.loadingBody}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={dismiss}
            className="p-1 rounded-lg text-[var(--fp-text-3)] hover:bg-[var(--fp-card-subtle)] hover:text-[var(--fp-text)] shrink-0"
            title={rp.closeTitle}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {isTaskAlert ? (
            <>
              {(payload?.taskId || payload?.isPreview) && (
                <>
                  <button
                    type="button"
                    onClick={() => triggerAction('focus_task')}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300/45 bg-red-500/25 px-2.5 py-1 text-[11px] font-medium text-red-50 hover:bg-red-500/35"
                  >
                    <Play className="w-3 h-3" />
                    {rp.focusNow}
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerAction('defer_1h')}
                    className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)]"
                  >
                    {rp.defer1h}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => triggerAction('dismiss')}
                className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)]"
              >
                {payload?.isPreview ? rp.closePreview : rp.gotIt}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => triggerAction('snooze_10m')}
                className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)]"
              >
                {rp.snooze10m}
              </button>
              <button
                type="button"
                onClick={() => triggerAction('dismiss')}
                className="rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
              >
                {rp.gotIt}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
