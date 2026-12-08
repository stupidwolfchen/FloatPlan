import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import type {
  AppSnapshot,
  PeriodicReminder,
  ReminderPopupActionEvent,
  Settings,
  Task,
} from './types';
import { api, isTauriEnv } from './lib/api';
import { getMessages, resolveLocale } from './lib/i18n';
import { getLogicalDateString } from './lib/nlp';
import {
  evaluatePeriodicReminders,
  type PeriodicReminderState,
} from './lib/periodicReminders';
import {
  collectDueReminders,
  dispatchSystemNotification,
  isRemindersMuted,
  playSoftChime,
} from './lib/reminders';
import { FocusCapsule } from './components/FocusCapsule';
import { MainPanel } from './components/MainPanel';
import { QuickCaptureWindow } from './components/QuickCaptureWindow';
import { ReminderPopupWindow } from './components/ReminderPopupWindow';

interface UndoToast {
  id: string;
  label: string;
  action: () => Promise<void>;
}

export const App: React.FC = () => {
  const viewMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view');
  }, []);

  if (viewMode === 'quick-capture') {
    return <QuickCaptureWindow />;
  }

  if (viewMode === 'reminder-popup') {
    return <ReminderPopupWindow />;
  }

  return <MainAppView />;
};

const MainAppView: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clickThrough, setClickThrough] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToast | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [activePeriodic, setActivePeriodic] = useState<PeriodicReminder | null>(null);
  const [previewTaskAlert, setPreviewTaskAlert] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const periodicStateRef = useRef<Map<string, PeriodicReminderState>>(new Map());
  const hasSnapshotRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);

  const rolloverHour = snapshot?.settings.rolloverHour ?? 4;
  const locale = resolveLocale(snapshot?.settings.language);
  const msg = useMemo(() => getMessages(locale), [locale]);

  const showError = useCallback((msg: string) => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
    }
    setErrorToast(msg);
    errorTimerRef.current = window.setTimeout(() => {
      setErrorToast(null);
    }, 3000);
  }, []);

  const refresh = useCallback(async () => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    try {
      const logicalToday = getLogicalDateString(new Date(), rolloverHour);
      const data = await api.getSnapshot(logicalToday);
      hasSnapshotRef.current = true;
      retryCountRef.current = 0;
      setLoadError(null);
      setSnapshot(data);
      document.documentElement.style.setProperty('--panel-opacity', String(data.settings.opacity));
      const capOpacity = data.settings.capsuleOpacity ?? 0.72;
      document.documentElement.style.setProperty('--capsule-opacity', String(capOpacity));
      document.documentElement.style.setProperty(
        '--capsule-hover-opacity',
        String(Math.min(1, Number((capOpacity + 0.14).toFixed(2)))),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!hasSnapshotRef.current) {
        const retryDelays = [250, 500, 1000, 1500, 2000];
        if (retryCountRef.current < retryDelays.length) {
          const delay = retryDelays[retryCountRef.current];
          retryCountRef.current += 1;
          retryTimerRef.current = window.setTimeout(() => {
            void refresh();
          }, delay);
        } else {
          setLoadError(msg);
        }
      } else {
        showError(msg);
      }
    }
  }, [rolloverHour, showError]);

  useEffect(() => {
    void refresh();
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [refresh]);

  // Cross-window sync (Tauri events + browser dev fallback)
  useEffect(() => {
    const handleDevUpdate = () => void refresh();
    window.addEventListener('floatplan-dev-updated', handleDevUpdate);

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen('tasks-updated', () => void refresh()).then((u) => unlisteners.push(u));
        listen('settings-updated', () => void refresh()).then((u) => unlisteners.push(u));
        listen('window-mode-changed', () => void refresh()).then((u) => unlisteners.push(u));
        listen<boolean>('click-through-changed', (ev) => {
          setClickThrough(Boolean(ev.payload));
        }).then((u) => unlisteners.push(u));
        listen<ReminderPopupActionEvent>('reminder-popup-action', (ev) => {
          const { action, kind, id, isPreview } = ev.payload;
          if (kind === 'periodic') {
            if (!isPreview && action === 'dismiss') {
              periodicStateRef.current.set(id, {
                lastResetAt: Date.now(),
                snoozedUntil: null,
              });
            } else if (!isPreview && action === 'snooze_10m') {
              const nowMs = Date.now();
              periodicStateRef.current.set(id, {
                lastResetAt: nowMs,
                snoozedUntil: nowMs + 10 * 60_000,
              });
            }
            setActivePeriodic(null);
          }
          if (action === 'focus_task' || action === 'defer_1h') {
            void refresh();
          }
        }).then((u) => unlisteners.push(u));
      });
    }

    return () => {
      window.removeEventListener('floatplan-dev-updated', handleDevUpdate);
      unlisteners.forEach((u) => u());
    };
  }, [refresh]);

  // Lightweight 30s reminder, periodic rest check, & day-rollover check
  useEffect(() => {
    if (!snapshot) return;
    const runCheck = () => {
      const now = new Date();
      const currentLogical = getLogicalDateString(now, snapshot.settings.rolloverHour);
      if (currentLogical !== snapshot.logicalToday) {
        void refresh();
        return;
      }

      if (isRemindersMuted(snapshot.settings, now)) {
        return;
      }

      const alerts = collectDueReminders(snapshot.todayTasks, notifiedKeysRef.current, now, locale);
      if (alerts.length > 0) {
        if (snapshot.settings.soundEnabled) {
          playSoftChime();
        }
        for (const alert of alerts) {
          void dispatchSystemNotification(alert.title, alert.body);
          if (isTauriEnv()) {
            void api.showReminderPopup({
              kind: 'task',
              id: alert.key,
              title: alert.body,
              subtitle: alert.title,
              taskId: alert.taskIds[0] ?? null,
              isPreview: false,
            });
          }
        }
      }

      if (!activePeriodic) {
        const triggered = evaluatePeriodicReminders(
          snapshot.settings.periodicReminders,
          periodicStateRef.current,
          now,
        );
        if (triggered) {
          setActivePeriodic(triggered);
          if (isTauriEnv()) {
            void api.showReminderPopup({
              kind: 'periodic',
              id: triggered.id,
              title: triggered.title,
              subtitle: msg.panel.periodicLabel(triggered.intervalMin),
              taskId: null,
              isPreview: false,
            });
          }
          if (snapshot.settings.soundEnabled) {
            playSoftChime();
          }
        }
      }
    };

    runCheck();
    const id = window.setInterval(runCheck, 30_000);
    return () => window.clearInterval(id);
  }, [snapshot, activePeriodic, refresh, locale, msg]);

  const focusedTasks = useMemo(
    () =>
      snapshot ? snapshot.todayTasks.filter((t) => t.status === 'pending' && t.isFocused) : [],
    [snapshot],
  );

  const showUndo = useCallback((label: string, action: () => Promise<void>) => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoToast({ id: String(Date.now()), label, action });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
    }, 3000);
  }, []);

  const handleToggleFocus = async (taskId: string) => {
    try {
      await api.toggleFocus(taskId);
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showError(msg);
    }
  };

  const handleDismissPeriodic = () => {
    if (activePeriodic) {
      periodicStateRef.current.set(activePeriodic.id, {
        lastResetAt: Date.now(),
        snoozedUntil: null,
      });
    }
    setActivePeriodic(null);
  };

  const handleSnoozePeriodic = () => {
    if (activePeriodic) {
      const nowMs = Date.now();
      periodicStateRef.current.set(activePeriodic.id, {
        lastResetAt: nowMs,
        snoozedUntil: nowMs + 10 * 60_000,
      });
    }
    setActivePeriodic(null);
  };

  const handlePreviewPeriodic = () => {
    const sample = snapshot?.settings.periodicReminders[0] ?? {
      id: 'preview-periodic',
      title: msg.app.previewPeriodicTitle,
      intervalMin: 60,
      startTime: '09:00',
      endTime: '18:00',
      weekdaysOnly: true,
      enabled: true,
    };
    if (isTauriEnv()) {
      void api.showReminderPopup({
        kind: 'periodic',
        id: sample.id,
        title: sample.title,
        subtitle: msg.app.previewPeriodicSubtitle(sample.intervalMin),
        taskId: null,
        isPreview: true,
      });
    } else {
      setActivePeriodic(sample);
    }
    if (snapshot?.settings.soundEnabled) {
      playSoftChime();
    }
  };

  const handlePreviewTaskAlert = () => {
    const firstPending = snapshot?.todayTasks.find((t) => t.status === 'pending');
    const sampleTask = firstPending?.title ?? msg.app.previewDefaultTask;
    if (isTauriEnv()) {
      void api.showReminderPopup({
        kind: 'task',
        id: 'preview-task',
        title: sampleTask,
        subtitle: msg.app.previewTaskSubtitle,
        taskId: firstPending?.id ?? null,
        isPreview: true,
      });
      void dispatchSystemNotification(
        msg.app.previewOsTitle,
        msg.app.previewOsBody(sampleTask),
      );
    } else {
      setPreviewTaskAlert({
        title: sampleTask,
        subtitle: msg.app.previewTaskBannerSubtitle,
      });
    }
    if (snapshot?.settings.soundEnabled) {
      playSoftChime();
    }
  };

  const handleSaveSettings = async (next: Settings) => {
    document.documentElement.style.setProperty('--panel-opacity', String(next.opacity));
    const capOpacity = next.capsuleOpacity ?? 0.72;
    document.documentElement.style.setProperty('--capsule-opacity', String(capOpacity));
    document.documentElement.style.setProperty(
      '--capsule-hover-opacity',
      String(Math.min(1, Number((capOpacity + 0.14).toFixed(2)))),
    );
    await api.saveSettings(next);
    await refresh();
  };

  const handleToggleCompleteWithUndo = async (task: Task) => {
    await api.toggleComplete(task.id);
    await refresh();
    if (task.status === 'pending') {
      showUndo(msg.app.completedUndo(task.title), async () => {
        await api.toggleComplete(task.id);
        await refresh();
      });
    }
  };

  const handleSoftDeleteWithUndo = async (task: Task) => {
    await api.softDeleteTask(task.id);
    await refresh();
    showUndo(msg.app.deletedUndo(task.title), async () => {
      await api.restoreTask(task.id);
      await refresh();
    });
  };

  if (!snapshot) {
    return (
      <div className="h-full w-full p-1">
        <div className="h-full w-full rounded-[22px] glass-surface flex flex-col items-center justify-center gap-3 px-6 text-center text-xs text-slate-300">
          {loadError ? (
            <>
              <div className="flex items-center gap-1.5 text-rose-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{msg.app.loadFailed}</span>
              </div>
              <p className="max-w-full break-words rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100 select-text">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => {
                  retryCountRef.current = 0;
                  setLoadError(null);
                  void refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/20 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-400/30"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {msg.app.retry}
              </button>
            </>
          ) : (
            <span>{msg.app.loading}</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-transparent">
      {snapshot.settings.windowMode === 'capsule' ? (
        <FocusCapsule
          focusedTasks={focusedTasks}
          settings={snapshot.settings}
          locale={locale}
          activePeriodicReminder={isTauriEnv() ? null : activePeriodic}
          onDismissPeriodic={handleDismissPeriodic}
          onSnoozePeriodic={handleSnoozePeriodic}
          onExpandPanel={() => void api.setWindowMode('panel').then(refresh)}
          onToggleFocus={(id) => void handleToggleFocus(id)}
          onStopFocus={(id) => void api.stopFocus(id).then(refresh)}
          onToggleComplete={(id) => {
            const found = snapshot.todayTasks.find((t) => t.id === id);
            if (found) void handleToggleCompleteWithUndo(found);
          }}
          onToggleSubtask={(subtaskId) => void api.toggleSubtask(subtaskId).then(refresh)}
          onAddSubtask={async (taskId, title) => {
            await api.addSubtask(taskId, title);
            await refresh();
          }}
        />
      ) : (
        <MainPanel
          snapshot={snapshot}
          locale={locale}
          clickThrough={clickThrough}
          activePeriodicReminder={isTauriEnv() ? null : activePeriodic}
          previewTaskAlert={previewTaskAlert}
          onClearPreviewTaskAlert={() => setPreviewTaskAlert(null)}
          onPreviewPeriodic={handlePreviewPeriodic}
          onPreviewTaskAlert={handlePreviewTaskAlert}
          onDismissPeriodic={handleDismissPeriodic}
          onSnoozePeriodic={handleSnoozePeriodic}
          onRefresh={refresh}
          onSaveSettings={handleSaveSettings}
          onCollapseCapsule={() => void api.setWindowMode('capsule').then(refresh)}
          onToggleCompleteWithUndo={handleToggleCompleteWithUndo}
          onSoftDeleteWithUndo={handleSoftDeleteWithUndo}
          onToggleFocus={handleToggleFocus}
        />
      )}

      {errorToast && snapshot.settings.windowMode === 'panel' && (
        <div className="absolute bottom-4 left-4 right-4 rounded-xl border border-rose-400/45 bg-[#282E3A]/95 px-3 py-2 flex items-center gap-2 text-xs text-rose-100 shadow-lg">
          <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
          <span className="truncate">{errorToast}</span>
        </div>
      )}

      {undoToast && !errorToast && snapshot.settings.windowMode === 'panel' && (
        <div className="absolute bottom-4 left-4 right-4 rounded-xl border border-sky-400/40 bg-[#282E3A]/95 px-3 py-2 flex items-center justify-between gap-2 text-xs shadow-lg">
          <span className="text-slate-100 truncate">{undoToast.label}</span>
          <button
            type="button"
            onClick={() => {
              const fn = undoToast.action;
              setUndoToast(null);
              void fn();
            }}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-sky-400/20 border border-sky-400/40 px-2 py-1 text-[11px] font-medium text-sky-100 hover:bg-sky-400/30"
          >
            <RotateCcw className="w-3 h-3" />
            {msg.app.undo}
          </button>
        </div>
      )}
    </div>
  );
};
