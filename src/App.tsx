import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, RotateCcw, X } from 'lucide-react';
import type {
  AiActivityEvent,
  AiActivityKind,
  AppSnapshot,
  FocusState,
  InlineTaskAlert,
  PeriodicReminder,
  DrawerDockEdge,
  ReminderPopupActionEvent,
  Settings,
  Task,
  WindowMode,
} from './types';
import { api, isTauriEnv, subscribeTasksMutated } from './lib/api';
import { prefersReducedMotion, useAnimatedPresence } from './lib/useAnimatedPresence';
import { dispatchPetEvent, earnPetRippleEnergy, loadAppearancePrefs, subscribeAppearance } from './lib/appearance';
import { getMessages, resolveLocale } from './lib/i18n';
import { isImeKeyboardEvent } from './lib/ime';
import { getLogicalDateString, parseQuickCaptureInput } from './lib/nlp';
import { DEFAULT_SHORTCUTS, matchesShortcutEvent } from './lib/shortcuts';
import {
  resolveActiveFocusedTask,
  resolveCollapseWindowMode,
  resolveEarTopTasks,
} from './lib/focusSelector';
import { selectNextDemoMcpPreset } from './lib/demoMcpSync';
import type { UnifiedCapturePayload } from './components/TaskCaptureBar';
import {
  evaluatePeriodicReminders,
  type PeriodicReminderState,
} from './lib/periodicReminders';
import {
  collectDueReminders,
  dispatchSystemNotification,
  isRemindersMuted,
  playCompletionSound,
  playSoftChime,
} from './lib/reminders';
import { computeTodayFocusedSec } from './lib/sorting';
import { formatDndSummaryText, type DndEventDigest } from './lib/capsuleTimeline';
import { ambientSound } from './lib/ambientSound';
import { computeNextOccurrenceDate, formatNextDateFriendly, normalizeRecurrence } from './lib/recurrence';
import {
  getOnboardingSeeds,
  isOnboardingSeeded,
  markOnboardingSeeded,
  ONBOARDING_SOURCE_APP,
} from './lib/onboarding';
import { EarTab } from './components/EarTab';
import { FocusCapsule } from './components/FocusCapsule';
import { hudStore } from './stores/hudStore';
import { MainPanel } from './components/MainPanel';
const QuickCaptureModal = React.lazy(() =>
  import('./components/QuickCaptureModal').then((m) => ({ default: m.QuickCaptureModal })),
);
const QuickCaptureWindow = React.lazy(() =>
  import('./components/QuickCaptureWindow').then((m) => ({ default: m.QuickCaptureWindow })),
);
const ReminderPopupWindow = React.lazy(() =>
  import('./components/ReminderPopupWindow').then((m) => ({ default: m.ReminderPopupWindow })),
);
const CapsulePreviewWindow = React.lazy(() =>
  import('./components/CapsulePreviewWindow').then((m) => ({ default: m.CapsulePreviewWindow })),
);
import { CompletionSparks, SproutBadge } from './components/VisualFeedback';


export interface RecentDeletedItem {
  id: string;
  title: string;
  deletedAt: number;
}

const RECENT_DELETED_KEY = 'floatplan_recent_deleted_v1';
const RECENT_DELETED_TTL_MS = 60 * 60 * 1000; // 1 hour

function loadRecentDeleted(): RecentDeletedItem[] {
  try {
    const raw = localStorage.getItem(RECENT_DELETED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentDeletedItem[];
    const cutoff = Date.now() - RECENT_DELETED_TTL_MS;
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && item.id && item.deletedAt > cutoff)
      : [];
  } catch {
    return [];
  }
}

function saveRecentDeleted(items: RecentDeletedItem[]): void {
  try {
    const cutoff = Date.now() - RECENT_DELETED_TTL_MS;
    const active = items.filter((item) => item.deletedAt > cutoff).slice(0, 20);
    localStorage.setItem(RECENT_DELETED_KEY, JSON.stringify(active));
  } catch {
    // Ignore storage errors
  }
}

export type UndoToastKind = 'complete' | 'delete' | 'action';

interface UndoToast {
  id: string;
  kind: UndoToastKind;
  title: string;
  label: string;
  action: () => Promise<void>;
}

interface ErrorToastState {
  message: string;
  retry?: () => Promise<void>;
}

export const App: React.FC = () => {
  // Route B T3.2: Zero-Idle WebView — pause CSS animations when hidden/blurred
  useEffect(() => {
    const syncIdle = () => {
      const idle = document.hidden || !document.hasFocus();
      document.documentElement.dataset.windowIdle = idle ? 'true' : 'false';
    };
    syncIdle();
    document.addEventListener('visibilitychange', syncIdle);
    window.addEventListener('blur', syncIdle);
    window.addEventListener('focus', syncIdle);
    return () => {
      document.removeEventListener('visibilitychange', syncIdle);
      window.removeEventListener('blur', syncIdle);
      window.removeEventListener('focus', syncIdle);
    };
  }, []);

  const viewMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view');
  }, []);

  useEffect(() => {
    return subscribeAppearance(() => {});
  }, []);

  if (viewMode === 'quick-capture') {
    return (
      <React.Suspense fallback={null}>
        <QuickCaptureWindow />
      </React.Suspense>
    );
  }

  if (viewMode === 'reminder-popup') {
    return (
      <React.Suspense fallback={null}>
        <ReminderPopupWindow />
      </React.Suspense>
    );
  }

  if (viewMode === 'capsule-preview') {
    return (
      <React.Suspense fallback={null}>
        <CapsulePreviewWindow />
      </React.Suspense>
    );
  }

  return <MainAppView />;
};

const MainAppView: React.FC = () => {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [manualPresentationDnd, setManualPresentationDnd] = useState(false);
  const [autoFullscreenDnd, setAutoFullscreenDnd] = useState(false);
  const [capsuleDndBarrierEnabled, setCapsuleDndBarrierEnabled] = useState(
    () => loadAppearancePrefs().capsuleDndBarrierEnabled !== false,
  );
  const [capsuleDndAutoFullscreen, setCapsuleDndAutoFullscreen] = useState(
    () => Boolean(loadAppearancePrefs().capsuleDndAutoFullscreen),
  );
  const presentationDnd = manualPresentationDnd || autoFullscreenDnd;
  const [pendingSettingsJump, setPendingSettingsJump] = useState<{
    section?: 'batchImport' | 'pet' | 'ai' | 'capsule';
    nonce: number;
  }>({ section: undefined, nonce: 0 });
  const presentationDndRef = useRef(false);
  presentationDndRef.current = presentationDnd;
  const prevDndRef = useRef(false);
  const dndDigestRef = useRef<DndEventDigest>({
    aiCompleted: 0,
    aiNeedsApproval: 0,
    aiFailed: 0,
    taskReminders: 0,
  });
  const [dndExitSummary, setDndExitSummary] = useState<string | null>(null);
  const [focusRequestNonce, setFocusRequestNonce] = useState(0);
  const [quickCaptureRequestNonce, setQuickCaptureRequestNonce] = useState(0);
  const [demoQuickCaptureOpen, setDemoQuickCaptureOpen] = useState(false);
  const [earHoverPreviewNonce, setEarHoverPreviewNonce] = useState(0);
  const demoQuickCapturePresence = useAnimatedPresence(demoQuickCaptureOpen, 165);
  const demoMcpSyncRef = useRef<{ lastTaskId: string | null; cursor: number }>({
    lastTaskId: null,
    cursor: 0,
  });
  const [modeTransition, setModeTransition] = useState<'to-capsule' | 'to-panel' | 'to-ear' | null>(null);
  const [modeEnterAnim, setModeEnterAnim] = useState<'capsule' | 'panel' | 'ear' | null>(null);
  const onboardingCheckedRef = useRef(false);
  const [undoToast, setUndoToast] = useState<UndoToast | null>(null);
  const undoStackRef = useRef<UndoToast[]>([]);
  const [undoPaused, setUndoPaused] = useState(false);
  const [errorToast, setErrorToast] = useState<ErrorToastState | null>(null);
  const [errorPaused, setErrorPaused] = useState(false);
  const [copiedError, setCopiedError] = useState(false);
  const [activePeriodic, setActivePeriodic] = useState<PeriodicReminder | null>(null);
  const [activeTaskAlert, setActiveTaskAlert] = useState<InlineTaskAlert | null>(null);
  const [aiActivities, setAiActivities] = useState<AiActivityEvent[]>([]);
  const [activeAiRibbon, setActiveAiRibbon] = useState<AiActivityEvent | null>(null);
  const [aiRibbonPaused, setAiRibbonPaused] = useState(false);
  const [aiHighlightedTaskIds, setAiHighlightedTaskIds] = useState<Set<string>>(new Set());
  const [recentDeleted, setRecentDeleted] = useState<RecentDeletedItem[]>(() => loadRecentDeleted());
  const [focusTickNow, setFocusTickNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      const cutoff = Date.now() - RECENT_DELETED_TTL_MS;
      setRecentDeleted((prev) => {
        const next = prev.filter((item) => item.deletedAt > cutoff);
        if (next.length === prev.length) return prev;
        saveRecentDeleted(next);
        return next;
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const periodicStateRef = useRef<Map<string, PeriodicReminderState>>(new Map());
  const hasSnapshotRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const previewPeriodicTimerRef = useRef<number | null>(null);
  const previewTaskAlertTimerRef = useRef<number | null>(null);
  const estimateTimersRef = useRef<Map<string, number>>(new Map());
  const aiRibbonTimerRef = useRef<number | null>(null);
  const showUndoRef = useRef<
    (kind: UndoToastKind, title: string, label: string, action: () => Promise<void>) => void
  >(() => {});
  const handleUndoAiActivityRef = useRef<(ev: AiActivityEvent) => Promise<void>>(async () => {});
  const latestSettingsRef = useRef<Settings | null>(null);
  latestSettingsRef.current = snapshot?.settings ?? null;
  const latestSnapshotRef = useRef<AppSnapshot | null>(null);
  latestSnapshotRef.current = snapshot;

  const rolloverHour = snapshot?.settings.rolloverHour ?? 4;
  const locale = resolveLocale(snapshot?.settings.language);
  const msg = useMemo(() => getMessages(locale), [locale]);

  const formatAiActivityDetail = useCallback(
    (kind: AiActivityKind, title: string, sourceApp?: string | null) => {
      const actor = sourceApp ? `AI (${sourceApp})` : 'AI';
      if (locale === 'en') {
        switch (kind) {
          case 'created':
            return `${actor} added "${title}"`;
          case 'completed':
            return `${actor} completed "${title}"`;
          case 'subtask_added':
            return `${actor} added steps to "${title}"`;
          case 'waiting':
            return `${actor} is working on "${title}"`;
          case 'needs_attention':
            return `${actor} needs your review on "${title}"`;
          default:
            return `${actor} updated "${title}"`;
        }
      }
      switch (kind) {
        case 'created':
          return `${actor} 新增了「${title}」`;
        case 'completed':
          return `${actor} 已完成「${title}」`;
        case 'subtask_added':
          return `${actor} 为「${title}」拆解了步骤`;
        case 'waiting':
          return `${actor} 正在后台处理「${title}」`;
        case 'needs_attention':
          return `${actor} 请确认「${title}」`;
        default:
          return `${actor} 更新了「${title}」`;
      }
    },
    [locale],
  );

  const startAiRibbonTimer = useCallback(() => {
    if (aiRibbonTimerRef.current) {
      window.clearTimeout(aiRibbonTimerRef.current);
    }
    aiRibbonTimerRef.current = window.setTimeout(() => {
      setActiveAiRibbon(null);
    }, 4200);
  }, []);

  useEffect(() => {
    if (!activeAiRibbon) return;
    if (aiRibbonPaused) {
      if (aiRibbonTimerRef.current) {
        window.clearTimeout(aiRibbonTimerRef.current);
        aiRibbonTimerRef.current = null;
      }
    } else {
      startAiRibbonTimer();
    }
  }, [aiRibbonPaused, activeAiRibbon, startAiRibbonTimer]);

  const recordAiActivity = useCallback(
    (payload: {
      kind: AiActivityKind;
      taskId: string | null;
      title: string;
      sourceApp?: string | null;
      detail?: string | null;
      skipToast?: boolean;
    }) => {
      const ev: AiActivityEvent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: payload.kind,
        taskId: payload.taskId,
        title: payload.title,
        sourceApp: payload.sourceApp ?? null,
        detail:
          payload.detail ??
          formatAiActivityDetail(payload.kind, payload.title, payload.sourceApp),
        timestamp: Date.now(),
      };
      setAiActivities((prev) => [ev, ...prev].slice(0, 12));
      if (!payload.skipToast && ev.taskId && (ev.kind === 'created' || ev.kind === 'completed')) {
        const toastText = ev.detail || ev.title;
        showUndoRef.current(
          ev.kind === 'completed' ? 'complete' : 'delete',
          toastText,
          toastText,
          async () => {
            await handleUndoAiActivityRef.current(ev);
          },
        );
      }
      if (ev.taskId) {
        const tid = ev.taskId;
        setAiHighlightedTaskIds((prev) => {
          const next = new Set(prev);
          next.add(tid);
          return next;
        });
        window.setTimeout(() => {
          setAiHighlightedTaskIds((prev) => {
            const next = new Set(prev);
            next.delete(tid);
            return next;
          });
        }, 2500);
      }
    },
    [formatAiActivityDetail, startAiRibbonTimer],
  );

  const startErrorTimer = useCallback(() => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setErrorToast(null);
    }, 8000);
  }, []);

  const showError = useCallback(
    (text: string, retry?: () => Promise<void>) => {
      setCopiedError(false);
      setErrorPaused(false);
      setErrorToast({ message: text, retry });
      startErrorTimer();
    },
    [startErrorTimer],
  );

  useEffect(() => {
    if (!errorToast) return;
    if (errorPaused) {
      if (errorTimerRef.current) {
        window.clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
    } else {
      startErrorTimer();
    }
  }, [errorPaused, errorToast, startErrorTimer]);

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
      setDataVersion((v) => v + 1);
      document.documentElement.style.setProperty('--panel-opacity', String(data.settings.opacity));
      const capOpacity = data.settings.capsuleOpacity ?? 0.84;
      document.documentElement.style.setProperty('--capsule-opacity', String(capOpacity));
      document.documentElement.style.setProperty(
        '--capsule-hover-opacity',
        String(Math.min(1, Number((capOpacity + 0.12).toFixed(2)))),
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (!hasSnapshotRef.current) {
        const retryDelays = [250, 500, 1000, 1500, 2000];
        if (retryCountRef.current < retryDelays.length) {
          const delay = retryDelays[retryCountRef.current];
          retryCountRef.current += 1;
          retryTimerRef.current = window.setTimeout(() => {
            void refresh();
          }, delay);
        } else {
          setLoadError(errMsg);
        }
      } else {
        showError(errMsg);
      }
    }
  }, [rolloverHour, showError]);

  const windowModeSwitchInFlightRef = useRef<Promise<void> | null>(null);
  const handleSwitchWindowMode = useCallback(
    (targetMode: WindowMode) => {
      if (windowModeSwitchInFlightRef.current) return;
      const task = (async () => {
        try {
          const reduced = prefersReducedMotion();
          if (targetMode === 'panel') {
            hudStore.triggerSurge(0.75);
          }
          if (!reduced && targetMode !== 'ear') {
            setModeTransition(targetMode === 'capsule' ? 'to-capsule' : 'to-panel');
            await new Promise<void>((resolve) =>
              window.setTimeout(resolve, targetMode === 'capsule' ? 140 : 90),
            );
          }
          await api.setWindowMode(targetMode);
          if (targetMode !== 'ear') {
            setEarHoverPreviewNonce(0);
          }
          // Optimistically flip windowMode so React renders the target view immediately without waiting for refresh()
          setSnapshot((prev) =>
            prev
              ? {
                  ...prev,
                  settings: {
                    ...prev.settings,
                    windowMode: targetMode,
                  },
                }
              : prev,
          );
          setModeTransition(null);
          if (!reduced) {
            setModeEnterAnim(targetMode);
            if (targetMode !== 'ear') {
              hudStore.triggerSurge(targetMode === 'capsule' ? 0.48 : 0.72);
            }
            window.setTimeout(() => {
              setModeEnterAnim((cur) => (cur === targetMode ? null : cur));
            }, 320);
          }
          try {
            const cur = latestSettingsRef.current;
            window.dispatchEvent(
              new CustomEvent('floatplan-window-mode-changed', {
                detail: {
                  mode: targetMode,
                  dockEdge: cur?.drawerDockEdge ?? 'right',
                  pinned: Boolean(cur?.drawerPinned),
                  earFocusStripPinned: Boolean(cur?.earFocusStripPinned),
                  hoverOpen: cur?.drawerHoverOpen !== false,
                  yRatio: cur?.drawerYRatio ?? 0.5,
                },
              }),
            );
          } catch {
            // Ignore in non-DOM environments
          }
          await refresh();
        } finally {
          setModeTransition(null);
          windowModeSwitchInFlightRef.current = null;
        }
      })();
      windowModeSwitchInFlightRef.current = task;
    },
    [refresh],
  );

  const emitShortcutTriggered = useCallback(
    (
      action: 'toggleMode' | 'quickCapture' | 'collapseDrawer',
      shortcut: string,
      source: 'keyboard' | 'button',
      nextMode?: WindowMode,
    ) => {
      try {
        window.dispatchEvent(
          new CustomEvent('floatplan-shortcut-triggered', {
            detail: { action, shortcut, source, nextMode },
          }),
        );
      } catch {
        // Ignore in non-DOM environments
      }
    },
    [],
  );

  const openDemoQuickCapture = useCallback(
    (source: 'keyboard' | 'button' = 'keyboard', shortcutOverride?: string) => {
      const cur = latestSettingsRef.current;
      const shortcut = shortcutOverride || cur?.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture;
      if (cur?.windowMode === 'panel') {
        setQuickCaptureRequestNonce((n) => n + 1);
      } else {
        setDemoQuickCaptureOpen((prev) => !prev);
      }
      emitShortcutTriggered('quickCapture', shortcut, source);
    },
    [emitShortcutTriggered],
  );

  // Sync windowMode + dock metadata with landing-page host stage
  useEffect(() => {
    const settings = snapshot?.settings;
    if (!settings) return;
    try {
      window.dispatchEvent(
        new CustomEvent('floatplan-window-mode-changed', {
          detail: {
            mode: settings.windowMode,
            dockEdge: settings.drawerDockEdge ?? 'right',
            pinned: Boolean(settings.drawerPinned),
            earFocusStripPinned: Boolean(settings.earFocusStripPinned),
            hoverOpen: settings.drawerHoverOpen !== false,
            yRatio: settings.drawerYRatio ?? 0.5,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('floatplan-shortcuts-updated', {
          detail: {
            quickCapture: settings.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture,
            toggleMode: settings.shortcutToggleMode || DEFAULT_SHORTCUTS.toggleMode,
          },
        }),
      );
    } catch {
      // Ignore
    }
  }, [
    snapshot?.settings.windowMode,
    snapshot?.settings.drawerDockEdge,
    snapshot?.settings.drawerPinned,
    snapshot?.settings.earFocusStripPinned,
    snapshot?.settings.drawerHoverOpen,
    snapshot?.settings.drawerYRatio,
    snapshot?.settings.shortcutQuickCapture,
    snapshot?.settings.shortcutToggleMode,
  ]);

  useEffect(() => {
    const onDemoSwitch = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: WindowMode }>).detail;
      const target: WindowMode =
        detail?.mode === 'capsule' || detail?.mode === 'panel' || detail?.mode === 'ear'
          ? detail.mode
          : snapshot?.settings.windowMode === 'panel'
            ? resolveCollapseWindowMode(snapshot.settings)
            : 'panel';
      if (target === 'panel') {
        setDemoQuickCaptureOpen(false);
      }
      handleSwitchWindowMode(target);
    };
    window.addEventListener('floatplan-demo-switch-mode', onDemoSwitch as EventListener);
    return () => {
      window.removeEventListener('floatplan-demo-switch-mode', onDemoSwitch as EventListener);
    };
  }, [handleSwitchWindowMode, snapshot?.settings]);

  // Clear floating demo QuickCapture when entering panel mode
  useEffect(() => {
    if (snapshot?.settings.windowMode === 'panel' && demoQuickCaptureOpen) {
      setDemoQuickCaptureOpen(false);
    }
  }, [snapshot?.settings.windowMode, demoQuickCaptureOpen]);

  // Keep landing mock desktop focus indicator synced when floating QuickCapture opens/closes in ear/strip mode
  useEffect(() => {
    if (isTauriEnv() || !snapshot || snapshot.settings.windowMode === 'panel') return;
    try {
      window.dispatchEvent(
        new CustomEvent('floatplan-ear-interaction', {
          detail: {
            kind: demoQuickCaptureOpen ? 'quick-capture-open' : 'quick-capture-close',
            interactive: demoQuickCaptureOpen,
          },
        }),
      );
    } catch {
      // Ignore
    }
  }, [demoQuickCaptureOpen, snapshot?.settings.windowMode]);

  useEffect(() => {
    void refresh();
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (previewPeriodicTimerRef.current) {
        window.clearTimeout(previewPeriodicTimerRef.current);
        previewPeriodicTimerRef.current = null;
      }
      if (previewTaskAlertTimerRef.current) {
        window.clearTimeout(previewTaskAlertTimerRef.current);
        previewTaskAlertTimerRef.current = null;
      }
    };
  }, [refresh]);

  // Web Demo keyboard parity (bubble phase so SettingsDrawer shortcut recorder runs first):
  // - Alt+M (or custom toggleMode): toggle drawer <-> ear tab / pinned focus strip
  // - Alt+N (or custom quickCapture): float QuickCaptureModal in ear/strip mode or toggle in panel
  // - Cmd+K / Ctrl+K: spotlight QuickCaptureModal when outside panel (MainPanel handles panel mode)
  // - Esc: collapse unpinned drawer when no dialog/menu/input is active
  useEffect(() => {
    if (isTauriEnv()) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (isImeKeyboardEvent(e, false, 0, Date.now())) return;
      const cur = latestSettingsRef.current;
      if (!cur) return;

      const qcShortcut = cur.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture;
      const tmShortcut = cur.shortcutToggleMode || DEFAULT_SHORTCUTS.toggleMode;

      if (matchesShortcutEvent(e, tmShortcut)) {
        e.preventDefault();
        setDemoQuickCaptureOpen(false);
        const nextMode = cur.windowMode === 'panel' ? resolveCollapseWindowMode(cur) : 'panel';
        handleSwitchWindowMode(nextMode);
        emitShortcutTriggered('toggleMode', tmShortcut, 'keyboard', nextMode);
        return;
      }

      if (matchesShortcutEvent(e, qcShortcut)) {
        e.preventDefault();
        openDemoQuickCapture('keyboard', qcShortcut);
        return;
      }

      if (cur.windowMode !== 'panel' && matchesShortcutEvent(e, 'Mod+KeyK')) {
        e.preventDefault();
        setDemoQuickCaptureOpen((prev) => !prev);
        emitShortcutTriggered('quickCapture', 'Mod+KeyK', 'keyboard');
        return;
      }

      if (
        matchesShortcutEvent(e, 'Escape') &&
        cur.windowMode === 'panel' &&
        !cur.drawerPinned
      ) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        ) {
          return;
        }
        if (
          document.querySelector(
            '[role="dialog"]:not([aria-hidden="true"]), [role="menu"]:not([aria-hidden="true"])',
          )
        )
          return;
        const nextMode = resolveCollapseWindowMode(cur);
        handleSwitchWindowMode(nextMode);
        emitShortcutTriggered('collapseDrawer', 'Escape', 'keyboard', nextMode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSwitchWindowMode, openDemoQuickCapture, emitShortcutTriggered]);

  // Landing-page clickable shortcut chip bridge -> runs the exact same React logic
  useEffect(() => {
    if (isTauriEnv()) return;
    const onTriggerShortcut = (ev: Event) => {
      const cur = latestSettingsRef.current;
      if (!cur) return;
      const action = (ev as CustomEvent<{ action?: string }>).detail?.action;
      const qcShortcut = cur.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture;
      const tmShortcut = cur.shortcutToggleMode || DEFAULT_SHORTCUTS.toggleMode;

      if (action === 'toggleMode') {
        setDemoQuickCaptureOpen(false);
        const nextMode = cur.windowMode === 'panel' ? resolveCollapseWindowMode(cur) : 'panel';
        handleSwitchWindowMode(nextMode);
        emitShortcutTriggered('toggleMode', tmShortcut, 'button', nextMode);
      } else if (action === 'earHoverDemo') {
        setDemoQuickCaptureOpen(false);
        setEarHoverPreviewNonce((n) => n + 1);
        if (cur.windowMode !== 'ear') {
          handleSwitchWindowMode('ear');
        }
      } else if (action === 'quickCapture') {
        openDemoQuickCapture('button', qcShortcut);
      } else if (action === 'spotlightCapture') {
        openDemoQuickCapture('button', 'Mod+KeyK');
      } else if (action === 'toggleDockEdge') {
        const nextEdge: DrawerDockEdge = (cur.drawerDockEdge ?? 'right') === 'left' ? 'right' : 'left';
        void api
          .setDrawerDockEdge(nextEdge)
          .catch(() => {})
          .then(() => api.saveSettings({ ...cur, drawerDockEdge: nextEdge }))
          .then((saved) => {
            setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
            latestSettingsRef.current = saved;
            return refresh();
          })
          .catch((err) => showError(err instanceof Error ? err.message : String(err)));
      } else if (action === 'collapseDrawer') {
        if (demoQuickCaptureOpen) {
          setDemoQuickCaptureOpen(false);
          emitShortcutTriggered('collapseDrawer', 'Escape', 'button');
        } else if (cur.windowMode === 'panel') {
          const nextMode = resolveCollapseWindowMode(cur);
          handleSwitchWindowMode(nextMode);
          emitShortcutTriggered('collapseDrawer', 'Escape', 'button', nextMode);
        }
      }
    };
    window.addEventListener('floatplan-demo-trigger-shortcut', onTriggerShortcut as EventListener);
    return () => {
      window.removeEventListener('floatplan-demo-trigger-shortcut', onTriggerShortcut as EventListener);
    };
  }, [demoQuickCaptureOpen, emitShortcutTriggered, handleSwitchWindowMode, openDemoQuickCapture, refresh, showError]);

  // Landing-page real MCP task sync bridge (creates, reuses, views, and undoes real demo tasks)
  useEffect(() => {
    if (isTauriEnv()) return;

    const highlightTask = (taskId: string, durationMs = 2800) => {
      setAiHighlightedTaskIds((prev) => {
        const next = new Set(prev);
        next.add(taskId);
        return next;
      });
      window.setTimeout(() => {
        setAiHighlightedTaskIds((prev) => {
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
      }, durationMs);
    };

    const onDemoMcpSync = async () => {
      const curSnap = latestSnapshotRef.current;
      if (!curSnap) return;
      const allTasks = [...curSnap.todayTasks, ...(curSnap.upcomingTasks ?? [])];
      const selection = selectNextDemoMcpPreset(
        allTasks,
        demoMcpSyncRef.current.lastTaskId,
        demoMcpSyncRef.current.cursor,
      );
      demoMcpSyncRef.current.cursor = selection.nextCursor;

      try {
        if (selection.kind === 'reuse') {
          const existing = selection.existingTask;
          demoMcpSyncRef.current.lastTaskId = existing.id;
          highlightTask(existing.id, 2800);
          const subtasks =
            existing.subtasks.length > 0
              ? existing.subtasks.map((s) => s.title)
              : selection.preset.subtasks;
          window.dispatchEvent(
            new CustomEvent('floatplan-demo-mcp-synced', {
              detail: {
                taskId: existing.id,
                title: existing.title,
                subtasks,
                sourceApp: existing.sourceApp || selection.preset.sourceApp,
                toolName: selection.preset.toolName,
                reused: true,
              },
            }),
          );
          return;
        }

        const preset = selection.preset;
        const created = await api.createTask({
          title: preset.title,
          priority: preset.priority,
          estimatedMin: preset.estimatedMin,
          tags: ['MCP'],
          sourceApp: preset.sourceApp,
          scheduledDate: curSnap.logicalToday,
        });
        for (const subtaskTitle of preset.subtasks) {
          await api.addSubtask(created.id, subtaskTitle);
        }
        demoMcpSyncRef.current.lastTaskId = created.id;
        recordAiActivity({
          kind: 'created',
          taskId: created.id,
          title: created.title,
          sourceApp: preset.sourceApp,
          skipToast: true,
        });
        await refresh();
        window.dispatchEvent(
          new CustomEvent('floatplan-demo-mcp-synced', {
            detail: {
              taskId: created.id,
              title: created.title,
              subtasks: preset.subtasks,
              sourceApp: preset.sourceApp,
              toolName: preset.toolName,
              reused: false,
            },
          }),
        );
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    };

    const onDemoMcpView = (ev: Event) => {
      const taskId = (ev as CustomEvent<{ taskId?: string }>).detail?.taskId;
      const curSettings = latestSettingsRef.current;
      if (curSettings && curSettings.windowMode !== 'panel') {
        handleSwitchWindowMode('panel');
      }
      if (taskId) {
        highlightTask(taskId, 2800);
      }
    };

    const onDemoMcpUndo = async (ev: Event) => {
      const taskId = (ev as CustomEvent<{ taskId?: string }>).detail?.taskId;
      if (!taskId) return;
      try {
        await api.softDeleteTask(taskId);
        if (demoMcpSyncRef.current.lastTaskId === taskId) {
          demoMcpSyncRef.current.lastTaskId = null;
        }
        await refresh();
        window.dispatchEvent(
          new CustomEvent('floatplan-demo-mcp-undone', {
            detail: { taskId },
          }),
        );
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    };

    const handleSync = () => {
      void onDemoMcpSync();
    };
    const handleUndo = (ev: Event) => {
      void onDemoMcpUndo(ev);
    };

    window.addEventListener('floatplan-demo-mcp-sync', handleSync);
    window.addEventListener('floatplan-demo-mcp-view', onDemoMcpView as EventListener);
    window.addEventListener('floatplan-demo-mcp-undo', handleUndo as EventListener);
    return () => {
      window.removeEventListener('floatplan-demo-mcp-sync', handleSync);
      window.removeEventListener('floatplan-demo-mcp-view', onDemoMcpView as EventListener);
      window.removeEventListener('floatplan-demo-mcp-undo', handleUndo as EventListener);
    };
  }, [handleSwitchWindowMode, recordAiActivity, refresh, showError]);

  // Cross-window sync (Tauri events + browser dev fallback)
  useEffect(() => {
    const handleDevUpdate = () => void refresh();
    window.addEventListener('floatplan-dev-updated', handleDevUpdate);

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen('tasks-updated', () => void refresh()).then((u) => unlisteners.push(u));
        listen<{
          kind?: AiActivityKind;
          taskId?: string | null;
          title?: string;
          sourceApp?: string | null;
          detail?: string | null;
        }>('ai-activity', (ev) => {
          void refresh();
          if (ev.payload?.title) {
            recordAiActivity({
              kind: ev.payload.kind ?? 'updated',
              taskId: ev.payload.taskId ?? null,
              title: ev.payload.title,
              sourceApp: ev.payload.sourceApp ?? null,
              detail: ev.payload.detail ?? null,
            });
          }
        }).then((u) => unlisteners.push(u));
        listen('settings-updated', () => void refresh()).then((u) => unlisteners.push(u));
        listen('window-mode-changed', () => void refresh()).then((u) => unlisteners.push(u));
        listen('focus-capture-input', () => {
          handleSwitchWindowMode('panel');
          setFocusRequestNonce((n) => n + 1);
        }).then((u) => unlisteners.push(u));
        listen('focus-attention-pulse', () => {
          void refresh();
          const curSettings = latestSettingsRef.current;
          if (!presentationDndRef.current && curSettings?.soundEnabled && !isRemindersMuted(curSettings)) {
            playSoftChime();
          }
        }).then((u) => unlisteners.push(u));
        listen<ReminderPopupActionEvent>('reminder-popup-action', (ev) => {
          const act = ev.payload;
          if (!act || act.isPreview) return;
          if (act.kind === 'periodic') {
            const nowMs = Date.now();
            periodicStateRef.current.set(act.id, {
              lastResetAt: nowMs,
              snoozedUntil: act.action === 'snooze_10m' ? nowMs + 10 * 60_000 : null,
            });
            setActivePeriodic(null);
          } else if (act.kind === 'task') {
            setActiveTaskAlert(null);
            if (act.action === 'focus_task' || act.action === 'defer_1h') {
              void refresh();
            }
          }
        }).then((u) => unlisteners.push(u));
      });
    }

    return () => {
      window.removeEventListener('floatplan-dev-updated', handleDevUpdate);
      unlisteners.forEach((u) => u());
    };
  }, [refresh, recordAiActivity]);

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

      if (presentationDndRef.current || isRemindersMuted(snapshot.settings, now)) {
        if (presentationDndRef.current) {
          const wouldAlert = collectDueReminders(
            snapshot.todayTasks,
            new Set(notifiedKeysRef.current),
            now,
            locale,
          );
          if (wouldAlert.length > 0) {
            dndDigestRef.current.taskReminders += wouldAlert.length;
          }
        }
        return;
      }

      const alerts = collectDueReminders(snapshot.todayTasks, notifiedKeysRef.current, now, locale);
      if (alerts.length > 0) {
        if (snapshot.settings.soundEnabled) {
          playSoftChime();
        }
        for (const alert of alerts) {
          void dispatchSystemNotification(alert.title, alert.body);
          setActiveTaskAlert({
            id: alert.key,
            taskId: alert.taskIds[0] ?? null,
            title: alert.body,
            subtitle: alert.title,
            isPreview: false,
          });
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

  const activeFocusedTask = useMemo(() => resolveActiveFocusedTask(snapshot), [snapshot]);

  const focusedTasks = useMemo(
    () => (activeFocusedTask ? [activeFocusedTask] : []),
    [activeFocusedTask],
  );

  const earTopTasks = useMemo(
    () =>
      snapshot
        ? resolveEarTopTasks(
            snapshot,
            activeFocusedTask?.id ?? null,
            5,
            snapshot.settings.sortMode,
          )
        : [],
    [snapshot, activeFocusedTask?.id],
  );

  // Calm 60-second refresh for today's accumulated focused duration
  const hasActiveFocusTimer = useMemo(
    () =>
      Boolean(
        snapshot &&
          (snapshot.todayTasks.some((t) => t.status === 'pending' && t.focusStartedAt !== null) ||
            (snapshot.inboxTasks ?? []).some(
              (t) => t.status === 'pending' && t.focusStartedAt !== null,
            ) ||
            snapshot.rolloverTasks.some((t) => t.status === 'pending' && t.focusStartedAt !== null)),
      ),
    [snapshot],
  );

  useEffect(() => {
    setFocusTickNow(new Date());
    if (!hasActiveFocusTimer) return;
    const id = window.setInterval(() => setFocusTickNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, [hasActiveFocusTimer, snapshot?.todayTasks, snapshot?.inboxTasks, snapshot?.rolloverTasks]);

  const todayFocusedSec = useMemo(() => {
    if (!snapshot) return 0;
    return computeTodayFocusedSec(snapshot, focusTickNow);
  }, [snapshot, focusTickNow]);

  const startUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
    }, 7000);
  }, []);

  const showUndo = useCallback(
    (kind: UndoToastKind, title: string, label: string, action: () => Promise<void>) => {
      const entry: UndoToast = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind, title, label, action };
      undoStackRef.current = [...undoStackRef.current.slice(-19), entry];
      setUndoPaused(false);
      setUndoToast(entry);
      startUndoTimer();
    },
    [startUndoTimer],
  );
  showUndoRef.current = showUndo;

  const triggerLatestUndo = useCallback(async () => {
    const stack = undoStackRef.current;
    const latest = stack[stack.length - 1];
    if (!latest) return;
    undoStackRef.current = stack.slice(0, -1);
    setUndoToast((cur) => (cur?.id === latest.id ? null : cur));
    try {
      await latest.action();
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }, [showError]);

  useEffect(() => {
    const onGlobalUndoKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== 'z') return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      if (undoStackRef.current.length === 0) return;
      e.preventDefault();
      void triggerLatestUndo();
    };
    window.addEventListener('keydown', onGlobalUndoKey);
    return () => window.removeEventListener('keydown', onGlobalUndoKey);
  }, [triggerLatestUndo]);

  useEffect(() => {
    if (!undoToast) return;
    if (undoPaused) {
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
    } else {
      startUndoTimer();
    }
  }, [undoPaused, undoToast, startUndoTimer]);

  useEffect(() => {
    return subscribeTasksMutated(() => {
      setDataVersion((v) => v + 1);
    });
  }, []);

  const patchTaskInSnapshot = useCallback(
    (taskId: string, updater: (task: Task) => Task) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          todayTasks: prev.todayTasks.map((t) => (t.id === taskId ? updater(t) : t)),
          inboxTasks: (prev.inboxTasks ?? []).map((t) => (t.id === taskId ? updater(t) : t)),
          rolloverTasks: prev.rolloverTasks.map((t) => (t.id === taskId ? updater(t) : t)),
          upcomingTasks: (prev.upcomingTasks ?? []).map((t) => (t.id === taskId ? updater(t) : t)),
        };
      });
    },
    [],
  );

  const handleCollapseToCompanion = useCallback(() => {
    const cur = latestSettingsRef.current;
    handleSwitchWindowMode(resolveCollapseWindowMode(cur));
  }, [handleSwitchWindowMode]);

  const handlePinFocusStrip = useCallback(async () => {
    const cur = latestSettingsRef.current;
    if (!cur) return;
    try {
      const saved = await api.saveSettings({ ...cur, earFocusStripPinned: true });
      setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
      latestSettingsRef.current = saved;
      handleSwitchWindowMode('capsule');
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }, [handleSwitchWindowMode, showError]);

  const handleUnpinFocusStrip = useCallback(async () => {
    const cur = latestSettingsRef.current;
    if (!cur) return;
    try {
      const saved = await api.saveSettings({ ...cur, earFocusStripPinned: false });
      setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
      latestSettingsRef.current = saved;
      handleSwitchWindowMode('ear');
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }, [handleSwitchWindowMode, showError]);

  const handleToggleHoverOpen = useCallback(
    async (next: boolean) => {
      const cur = latestSettingsRef.current;
      if (!cur) return;
      try {
        const saved = await api.saveSettings({ ...cur, drawerHoverOpen: next });
        setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
        latestSettingsRef.current = saved;
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    },
    [showError],
  );

  const handleEarDeferTask = useCallback(
    async (tk: Task, mode: '+1h' | 'tomorrow') => {
      if (!snapshot) return;
      const prevStartAt = tk.startAt;
      const prevDueAt = tk.dueAt;
      const prevScheduledDate = tk.scheduledDate;
      try {
        await api.deferTask(tk.id, mode, snapshot.logicalToday);
        showUndo(
          'action',
          tk.title,
          mode === '+1h'
            ? locale === 'zh-CN'
              ? `已推迟 1 小时「${tk.title}」`
              : `Deferred 1h: ${tk.title}`
            : locale === 'zh-CN'
              ? `已顺延至明天「${tk.title}」`
              : `Moved to tomorrow: ${tk.title}`,
          async () => {
            await api.updateTask({
              id: tk.id,
              scheduledDate: prevScheduledDate,
              startAt: prevStartAt,
              dueAt: prevDueAt,
            });
            await refresh();
          },
        );
        await refresh();
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    },
    [locale, refresh, showError, showUndo, snapshot],
  );

  const handleEarQuickCreateTask = useCallback(
    async (rawInput: string) => {
      if (!snapshot) return;
      const draft = parseQuickCaptureInput(rawInput, new Date(), rolloverHour, locale);
      const title = draft.title.trim();
      if (!title) return;
      try {
        await api.createTask({
          title,
          priority: draft.priority,
          estimatedMin: draft.estimatedMin,
          startAt: draft.startAt,
          dueAt: draft.dueAt,
          scheduledDate: draft.scheduledDate || snapshot.logicalToday,
          recurrence: draft.recurrence ?? null,
          tags: draft.tags,
        });
        await refresh();
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
        throw err;
      }
    },
    [snapshot, rolloverHour, locale, refresh, showError],
  );

  const handleDemoQuickCaptureSubmit = useCallback(
    async (payload: {
      title: string;
      priority: Task['priority'];
      estimatedMin: number | null;
      startAt: string | null;
      dueAt: string | null;
      scheduledDate: string;
      recurrence?: Task['recurrence'] | null;
      note?: string | null;
      tags?: string[];
      focusImmediately: boolean;
      placementSummary?: string;
    }) => {
      if (!snapshot) return;
      const created = await api.createTask({
        title: payload.title,
        priority: payload.priority,
        estimatedMin: payload.estimatedMin,
        startAt: payload.startAt,
        dueAt: payload.dueAt,
        scheduledDate: payload.scheduledDate || snapshot.logicalToday,
        recurrence: payload.recurrence ?? null,
        notes: payload.note ?? null,
        tags: payload.tags ?? [],
      });
      showUndo(
        'action',
        created.title,
        locale === 'zh-CN'
          ? `已记下「${created.title}」`
          : `Added: ${created.title}`,
        async () => {
          await api.softDeleteTask(created.id);
          await refresh();
        },
      );
      await refresh();
      if (payload.focusImmediately && created.scheduledDate === snapshot.logicalToday) {
        await api.toggleFocus(created.id);
        await refresh();
      }
    },
    [locale, refresh, showUndo, snapshot],
  );

  // Single-Active-Focus enforcement across Today, Inbox, and Rollover
  const handleToggleFocus = async (taskId: string) => {
    const prevSnapshot = snapshot;
    const knownTasksMap = new Map<string, Task>();
    if (prevSnapshot) {
      for (const t of prevSnapshot.rolloverTasks) knownTasksMap.set(t.id, t);
      for (const t of prevSnapshot.todayTasks) knownTasksMap.set(t.id, t);
      for (const t of prevSnapshot.inboxTasks ?? []) knownTasksMap.set(t.id, t);
    }
    const target = knownTasksMap.get(taskId);
    const willBecomeRunning = target
      ? !target.isFocused || target.focusStartedAt === null
      : true;

    if (target && prevSnapshot) {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const applyExclusive = (list: Task[]) =>
        list.map((t) => {
          if (t.id !== taskId) {
            if (!willBecomeRunning || !t.isFocused) return t;
            const extraSec = t.focusStartedAt
              ? Math.max(0, Math.floor((nowMs - Date.parse(t.focusStartedAt)) / 1000))
              : 0;
            return {
              ...t,
              isFocused: false,
              focusStartedAt: null,
              actualSec: t.actualSec + extraSec,
              updatedAt: nowIso,
            };
          }
          if (!t.isFocused) {
            return {
              ...t,
              isFocused: true,
              focusState: 'focusing' as FocusState,
              focusStartedAt: nowIso,
              updatedAt: nowIso,
            };
          }
          if (t.focusStartedAt) {
            const extraSec = Math.max(0, Math.floor((nowMs - Date.parse(t.focusStartedAt)) / 1000));
            return {
              ...t,
              focusStartedAt: null,
              actualSec: t.actualSec + extraSec,
              updatedAt: nowIso,
            };
          }
          return {
            ...t,
            focusState: 'focusing' as FocusState,
            focusStartedAt: nowIso,
            updatedAt: nowIso,
          };
        });

      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              todayTasks: applyExclusive(prev.todayTasks),
              inboxTasks: applyExclusive(prev.inboxTasks ?? []),
              rolloverTasks: applyExclusive(prev.rolloverTasks),
            }
          : prev,
      );
    }

    try {
      await api.toggleFocus(taskId);
      await refresh();
      if (
        willBecomeRunning &&
        !prevSnapshot?.settings.drawerPinned &&
        prevSnapshot?.settings.windowMode === 'panel'
      ) {
        handleSwitchWindowMode(resolveCollapseWindowMode(prevSnapshot.settings));
      }
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      void refresh();
      const errMsg = err instanceof Error ? err.message : String(err);
      showError(errMsg);
    }
  };

  const handleTogglePin = useCallback(async () => {
    const cur = latestSettingsRef.current;
    if (!cur) return;
    const nextPinned = !cur.drawerPinned;
    try {
      await api.setDrawerPinned(nextPinned);
    } catch {
      // ignore outside Tauri
    }
    const saved = await api.saveSettings({ ...cur, drawerPinned: nextPinned });
    setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
    latestSettingsRef.current = saved;
    await refresh();
  }, [refresh]);

  const handleToggleDockEdge = useCallback(
    async (edge: DrawerDockEdge) => {
      const cur = latestSettingsRef.current;
      if (!cur) return;
      try {
        await api.setDrawerDockEdge(edge);
      } catch {
        // ignore outside Tauri
      }
      const saved = await api.saveSettings({ ...cur, drawerDockEdge: edge });
      setSnapshot((prev) => (prev ? { ...prev, settings: saved } : prev));
      latestSettingsRef.current = saved;
      await refresh();
    },
    [refresh],
  );

  const handleEarYRatioChange = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0.12, Math.min(0.88, ratio));
      setSnapshot((prev) =>
        prev
          ? { ...prev, settings: { ...prev.settings, drawerYRatio: clamped } }
          : prev,
      );
      void api.setEarYRatio(clamped).catch(() => {});
    },
    [],
  );

  const handleMoveTaskToToday = useCallback(
    async (taskId: string) => {
      if (!snapshot) return;
      await api.updateTask({ id: taskId, scheduledDate: snapshot.logicalToday });
      await refresh();
    },
    [refresh, snapshot],
  );

  const handleMoveTaskToInbox = useCallback(
    async (taskId: string) => {
      await api.updateTask({ id: taskId, scheduledDate: '' });
      await refresh();
    },
    [refresh],
  );

  const handleRescheduleTask = useCallback(
    async (taskId: string, date: string) => {
      await api.updateTask({ id: taskId, scheduledDate: date });
      await refresh();
    },
    [refresh],
  );

  // Add a queued task into Focus zone in standby/paused state WITHOUT interrupting current running timer
  const handleAddToFocusQueue = async (taskId: string) => {
    const prevSnapshot = snapshot;
    const target = prevSnapshot?.todayTasks.find((t) => t.id === taskId);
    if (!target || target.isFocused || !prevSnapshot) return;

    const existingFocused = prevSnapshot.todayTasks.filter(
      (t) => t.status === 'pending' && t.isFocused,
    );
    const evictTarget =
      existingFocused.length >= 4
        ? ([...existingFocused].sort((a, b) => {
            const aRun = a.focusStartedAt ? 1 : 0;
            const bRun = b.focusStartedAt ? 1 : 0;
            if (aRun !== bRun) return aRun - bRun;
            return Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
          })[0] ?? null)
        : null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        todayTasks: prev.todayTasks.map((t) => {
          if (evictTarget && t.id === evictTarget.id) {
            const extraSec = t.focusStartedAt
              ? Math.max(0, Math.floor((nowMs - Date.parse(t.focusStartedAt)) / 1000))
              : 0;
            return {
              ...t,
              isFocused: false,
              focusStartedAt: null,
              actualSec: t.actualSec + extraSec,
              updatedAt: nowIso,
            };
          }
          if (t.id !== taskId) return t;
          return {
            ...t,
            isFocused: true,
            focusState: 'focusing',
            focusStartedAt: null,
            updatedAt: nowIso,
          };
        }),
      };
    });

    try {
      if (evictTarget) {
        await api.stopFocus(evictTarget.id);
      }
      // Toggle on then immediately pause so it joins Focus zone in standby without touching active timer
      await api.toggleFocus(taskId);
      await api.toggleFocus(taskId);
      await refresh();
      if (evictTarget) {
        const evicted = evictTarget;
        const label =
          locale === 'en'
            ? `Moved "${evicted.title}" back to queue`
            : `已将「${evicted.title}」移回待办`;
        showUndo('action', evicted.title, label, async () => {
          await api.stopFocus(taskId);
          await api.toggleFocus(evicted.id);
          await api.toggleFocus(evicted.id);
          await refresh();
        });
      }
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStopFocus = async (taskId: string) => {
    const prevSnapshot = snapshot;
    const nowIso = new Date().toISOString();
    patchTaskInSnapshot(taskId, (t) => {
      const extraSec = t.focusStartedAt
        ? Math.max(0, Math.floor((Date.now() - Date.parse(t.focusStartedAt)) / 1000))
        : 0;
      return {
        ...t,
        isFocused: false,
        focusStartedAt: null,
        actualSec: t.actualSec + extraSec,
        updatedAt: nowIso,
      };
    });
    try {
      await api.stopFocus(taskId);
      await refresh();
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      void refresh();
      const errMsg = err instanceof Error ? err.message : String(err);
      showError(errMsg);
    }
  };

  const handleToggleSubtask = async (subtaskId: string) => {
    const prevSnapshot = snapshot;
    const autoComplete = prevSnapshot?.settings.autoCompleteOnSubtasksDone !== false;
    let becomingCompleted = false;
    const applySubtaskToggle = (tasks: Task[]) =>
      tasks.map((t) => {
        if (!t.subtasks.some((s) => s.id === subtaskId)) return t;
        const nextSubtasks = t.subtasks.map((s) => {
          if (s.id !== subtaskId) return s;
          becomingCompleted = !s.completed;
          return { ...s, completed: !s.completed };
        });
        let nextStatus = t.status;
        let nextIsFocused = t.isFocused;
        let nextFocusStartedAt = t.focusStartedAt;
        let nextCompletedAt = t.completedAt;
        if (autoComplete && nextSubtasks.length > 0) {
          const allDone = nextSubtasks.every((s) => s.completed);
          if (allDone && t.status === 'pending') {
            nextStatus = 'completed';
            nextIsFocused = false;
            nextFocusStartedAt = null;
            nextCompletedAt = new Date().toISOString();
          } else if (!allDone && t.status === 'completed') {
            nextStatus = 'pending';
            nextCompletedAt = null;
          }
        }
        return {
          ...t,
          subtasks: nextSubtasks,
          status: nextStatus,
          isFocused: nextIsFocused,
          focusStartedAt: nextFocusStartedAt,
          completedAt: nextCompletedAt,
        };
      });

    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        todayTasks: applySubtaskToggle(prev.todayTasks),
        inboxTasks: applySubtaskToggle(prev.inboxTasks ?? []),
        rolloverTasks: applySubtaskToggle(prev.rolloverTasks),
        upcomingTasks: applySubtaskToggle(prev.upcomingTasks ?? []),
      };
    });
    if (becomingCompleted) {
      const { newlyUnlocked } = earnPetRippleEnergy(1);
      dispatchPetEvent({ kind: 'subtask_done', rippleGain: 1 });
      if (newlyUnlocked.length > 0) {
        dispatchPetEvent({ kind: 'accessory_unlocked', accessoryId: newlyUnlocked[0] });
      }
    }
    if (becomingCompleted && !presentationDndRef.current && prevSnapshot?.settings.soundEnabled) {
      playCompletionSound();
    }
    try {
      await api.toggleSubtask(subtaskId);
      await refresh();
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      void refresh();
      const errMsg = err instanceof Error ? err.message : String(err);
      showError(errMsg);
    }
  };

  const handleReorderSubtasks = async (taskId: string, orderedIds: string[]) => {
    const prevSnapshot = snapshot;
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        todayTasks: prev.todayTasks.map((t) => {
          if (t.id !== taskId) return t;
          const byId = new Map(t.subtasks.map((s) => [s.id, s]));
          const reordered = orderedIds
            .map((id, idx) => {
              const found = byId.get(id);
              return found ? { ...found, sortOrder: idx } : null;
            })
            .filter((s): s is NonNullable<typeof s> => s !== null);
          const remaining = t.subtasks.filter((s) => !orderedIds.includes(s.id));
          return { ...t, subtasks: [...reordered, ...remaining] };
        }),
      };
    });
    try {
      await api.reorderSubtasks(taskId, orderedIds);
      await refresh();
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateEstimate = useCallback(
    (taskId: string, nextMin: number) => {
      patchTaskInSnapshot(taskId, (t) => ({
        ...t,
        estimatedMin: nextMin,
        updatedAt: new Date().toISOString(),
      }));
      const prevTimer = estimateTimersRef.current.get(taskId);
      if (prevTimer) {
        window.clearTimeout(prevTimer);
      }
      const timerId = window.setTimeout(() => {
        estimateTimersRef.current.delete(taskId);
        void api
          .updateTask({ id: taskId, estimatedMin: nextMin })
          .then(() => refresh())
          .catch((err) => {
            showError(err instanceof Error ? err.message : String(err));
            void refresh();
          });
      }, 300);
      estimateTimersRef.current.set(taskId, timerId);
    },
    [patchTaskInSnapshot, refresh, showError],
  );

  // Single-active-focus enforcement when setting state back to 'focusing'
  const handleSetFocusState = async (
    taskId: string,
    focusState: FocusState,
    attentionMessage?: string | null,
  ) => {
    const prevSnapshot = snapshot;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const runningOthers =
      focusState === 'focusing' && prevSnapshot
        ? [
            ...prevSnapshot.todayTasks,
            ...(prevSnapshot.inboxTasks ?? []),
            ...prevSnapshot.rolloverTasks,
          ].filter(
            (t) =>
              t.id !== taskId &&
              t.status === 'pending' &&
              t.isFocused &&
              t.focusStartedAt !== null,
          )
        : [];

    const applyFocusState = (list: Task[]) =>
      list.map((t) => {
        if (focusState === 'focusing' && t.id !== taskId && t.isFocused && t.focusStartedAt) {
          const extraSec = Math.max(0, Math.floor((nowMs - Date.parse(t.focusStartedAt)) / 1000));
          return {
            ...t,
            focusStartedAt: null,
            actualSec: t.actualSec + extraSec,
            updatedAt: nowIso,
          };
        }
        if (t.id !== taskId) return t;
        const extraSec =
          t.focusStartedAt && focusState !== 'focusing'
            ? Math.max(0, Math.floor((nowMs - Date.parse(t.focusStartedAt)) / 1000))
            : 0;
        return {
          ...t,
          focusState,
          attentionMessage:
            focusState === 'focusing' ? null : (attentionMessage ?? t.attentionMessage ?? null),
          focusStartedAt: focusState === 'focusing' ? (t.focusStartedAt ?? nowIso) : null,
          actualSec: t.actualSec + extraSec,
          updatedAt: nowIso,
        };
      });

    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        todayTasks: applyFocusState(prev.todayTasks),
        inboxTasks: applyFocusState(prev.inboxTasks ?? []),
        rolloverTasks: applyFocusState(prev.rolloverTasks),
      };
    });

    try {
      for (const other of runningOthers) {
        await api.toggleFocus(other.id);
      }
      await api.setFocusState(taskId, focusState, attentionMessage);
      await refresh();
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleJumpToSource = async (taskId: string) => {
    try {
      await api.jumpToSourceWindow(taskId);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDismissPeriodic = () => {
    if (previewPeriodicTimerRef.current) {
      window.clearTimeout(previewPeriodicTimerRef.current);
      previewPeriodicTimerRef.current = null;
    }
    if (activePeriodic) {
      periodicStateRef.current.set(activePeriodic.id, {
        lastResetAt: Date.now(),
        snoozedUntil: null,
      });
    }
    setActivePeriodic(null);
  };

  const handleSnoozePeriodic = () => {
    if (previewPeriodicTimerRef.current) {
      window.clearTimeout(previewPeriodicTimerRef.current);
      previewPeriodicTimerRef.current = null;
    }
    if (activePeriodic) {
      const nowMs = Date.now();
      periodicStateRef.current.set(activePeriodic.id, {
        lastResetAt: nowMs,
        snoozedUntil: nowMs + 10 * 60_000,
      });
    }
    setActivePeriodic(null);
  };

  const showInlinePeriodicPreview = (sample: PeriodicReminder) => {
    if (previewPeriodicTimerRef.current) {
      window.clearTimeout(previewPeriodicTimerRef.current);
    }
    setActivePeriodic(sample);
    previewPeriodicTimerRef.current = window.setTimeout(() => {
      previewPeriodicTimerRef.current = null;
      setActivePeriodic((cur) => (cur?.id === sample.id ? null : cur));
    }, 6000);
  };

  const showInlineTaskAlertPreview = (alert: InlineTaskAlert) => {
    if (previewTaskAlertTimerRef.current) {
      window.clearTimeout(previewTaskAlertTimerRef.current);
    }
    setActiveTaskAlert(alert);
    previewTaskAlertTimerRef.current = window.setTimeout(() => {
      previewTaskAlertTimerRef.current = null;
      setActiveTaskAlert((cur) => (cur?.id === alert.id ? null : cur));
    }, 6000);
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
    if (snapshot?.settings.soundEnabled) {
      playSoftChime();
    }
    if (isTauriEnv()) {
      void api
        .showReminderPopup({
          kind: 'periodic',
          id: sample.id,
          title: sample.title,
          subtitle: msg.panel.periodicLabel(sample.intervalMin),
          taskId: null,
          isPreview: true,
        })
        .catch((err) => {
          const reason = err instanceof Error ? err.message : String(err);
          showError(
            locale === 'en'
              ? `Popup preview fallback: ${reason}`
              : `独立提醒窗暂不可用，已切至顶部预览：${reason}`,
          );
          showInlinePeriodicPreview(sample);
        });
      return;
    }
    showInlinePeriodicPreview(sample);
  };

  const handlePreviewTaskAlert = () => {
    const firstPending = snapshot?.todayTasks.find((t) => t.status === 'pending');
    const sampleTask = firstPending?.title ?? msg.app.previewDefaultTask;
    const inlineAlert: InlineTaskAlert = {
      id: 'preview-task',
      taskId: firstPending?.id ?? null,
      title: sampleTask,
      subtitle: msg.app.previewTaskBannerSubtitle,
      isPreview: true,
    };
    if (snapshot?.settings.soundEnabled) {
      playSoftChime();
    }
    if (isTauriEnv()) {
      void api
        .showReminderPopup({
          kind: 'task',
          id: inlineAlert.id,
          title: inlineAlert.title,
          subtitle: inlineAlert.subtitle,
          taskId: inlineAlert.taskId,
          isPreview: true,
        })
        .catch((err) => {
          const reason = err instanceof Error ? err.message : String(err);
          showError(
            locale === 'en'
              ? `Popup preview fallback: ${reason}`
              : `独立提醒窗暂不可用，已切至顶部预览：${reason}`,
          );
          showInlineTaskAlertPreview(inlineAlert);
        });
      return;
    }
    showInlineTaskAlertPreview(inlineAlert);
  };

  const handleQuickCreateAndFocus = async (payload: UnifiedCapturePayload) => {
    if (!snapshot) return;
    if (!payload.title.trim()) return;
    const created = await api.createTask({
      title: payload.title,
      priority: payload.priority,
      estimatedMin: payload.estimatedMin,
      startAt: payload.startAt,
      dueAt: payload.dueAt,
      scheduledDate: payload.scheduledDate || snapshot.logicalToday,
      recurrence: payload.recurrence ?? null,
      notes: payload.note ?? null,
    });
    if (payload.focusImmediately) {
      const runningOthers = snapshot.todayTasks.filter(
        (t) => t.status === 'pending' && t.isFocused && t.focusStartedAt !== null,
      );
      for (const other of runningOthers) {
        await api.toggleFocus(other.id);
      }
      await api.toggleFocus(created.id);
    }
    await refresh();
  };

  const handleFocusAlertTask = async (taskId: string) => {
    setActiveTaskAlert(null);
    const existing =
      snapshot?.todayTasks.find((t) => t.id === taskId) ??
      snapshot?.inboxTasks?.find((t) => t.id === taskId) ??
      snapshot?.rolloverTasks.find((t) => t.id === taskId);
    if (existing && existing.isFocused && existing.focusStartedAt !== null) {
      return;
    }
    await handleToggleFocus(taskId);
  };

  const handleDeferAlertTask = async (taskId: string) => {
    setActiveTaskAlert(null);
    if (!snapshot) return;
    await api.deferTask(taskId, '+1h', snapshot.logicalToday);
    await refresh();
  };

  const handleUndoAiActivity = async (ev: AiActivityEvent) => {
    if (!ev.taskId) return;
    setActiveAiRibbon(null);
    if (ev.kind === 'created') {
      await api.softDeleteTask(ev.taskId);
      await refresh();
    } else if (ev.kind === 'completed') {
      await api.toggleComplete(ev.taskId);
      await refresh();
    }
  };
  handleUndoAiActivityRef.current = handleUndoAiActivity;

  const handleSaveSettings = async (next: Settings) => {
    document.documentElement.style.setProperty('--panel-opacity', String(next.opacity));
    const capOpacity = next.capsuleOpacity ?? 0.84;
    document.documentElement.style.setProperty('--capsule-opacity', String(capOpacity));
    document.documentElement.style.setProperty(
      '--capsule-hover-opacity',
      String(Math.min(1, Number((capOpacity + 0.12).toFixed(2)))),
    );
    await api.saveSettings(next);
    await refresh();
  };


  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setCapsuleDndBarrierEnabled(prefs.capsuleDndBarrierEnabled !== false);
      setCapsuleDndAutoFullscreen(Boolean(prefs.capsuleDndAutoFullscreen));
    });
  }, []);

  useEffect(() => {
    if (!capsuleDndBarrierEnabled || !capsuleDndAutoFullscreen || !isTauriEnv()) {
      setAutoFullscreenDnd(false);
      return;
    }
    let cancelled = false;
    const poll = () => {
      void api.isFullscreenAppActive().then((active) => {
        if (!cancelled) setAutoFullscreenDnd(Boolean(active));
      });
    };
    poll();
    const id = window.setInterval(poll, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [capsuleDndBarrierEnabled, capsuleDndAutoFullscreen]);

  // Track AI events during DND and surface a restrained summary on exit (#46)
  useEffect(() => {
    const wasDnd = prevDndRef.current;
    prevDndRef.current = presentationDnd;
    if (!wasDnd && presentationDnd) {
      dndDigestRef.current = {
        aiCompleted: 0,
        aiNeedsApproval: 0,
        aiFailed: 0,
        taskReminders: 0,
      };
      setDndExitSummary(null);
      return;
    }
    if (wasDnd && !presentationDnd) {
      const summary = formatDndSummaryText(dndDigestRef.current, locale);
      if (summary) setDndExitSummary(summary);
      dndDigestRef.current = {
        aiCompleted: 0,
        aiNeedsApproval: 0,
        aiFailed: 0,
        taskReminders: 0,
      };
    }
  }, [presentationDnd, locale]);

  useEffect(() => {
    ambientSound.setDndSuppressed(presentationDnd);
  }, [presentationDnd]);

  useEffect(() => {
    if (!isTauriEnv()) return;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/event').then(({ listen }) =>
      listen<boolean>('presentation-dnd-changed', (ev) => {
        setManualPresentationDnd(Boolean(ev.payload));
      }).then((fn) => {
        unlisten = fn;
      }),
    );
    return () => {
      unlisten?.();
    };
  }, []);

  // First-launch playable onboarding starter tasks (only when DB has 0 historical tasks)
  useEffect(() => {
    if (!snapshot || onboardingCheckedRef.current || isOnboardingSeeded()) return;
    onboardingCheckedRef.current = true;
    if (snapshot.todayTasks.length > 0 || snapshot.rolloverTasks.length > 0) {
      markOnboardingSeeded();
      return;
    }
    void (async () => {
      const history = await api.getHistoryTasks(365);
      if (history.length > 0) {
        markOnboardingSeeded();
        return;
      }
      const seeds = getOnboardingSeeds(locale);
      for (const seed of seeds) {
        const created = await api.createTask({
          title: seed.title,
          priority: seed.priority,
          estimatedMin: seed.estimatedMin,
          notes: seed.notes,
          scheduledDate: snapshot.logicalToday,
          recurrence: seed.recurrence,
          sourceApp: ONBOARDING_SOURCE_APP,
        });
        for (const sub of seed.subtasks) {
          await api.addSubtask(created.id, sub);
        }
      }
      markOnboardingSeeded();
      await refresh();
    })();
  }, [snapshot, locale]);

  const handleTogglePresentationDnd = async () => {
    const next = !presentationDnd;
    setManualPresentationDnd(next);
    if (!next) setAutoFullscreenDnd(false);
    await api.setPresentationDnd(next);
  };

  const handleClearOnboardingTasks = async () => {
    if (!snapshot) return;
    const targets = snapshot.todayTasks.filter((t) => t.sourceApp === ONBOARDING_SOURCE_APP);
    if (targets.length === 0) return;
    try {
      for (const item of targets) {
        await api.softDeleteTask(item.id);
      }
      await refresh();
      const ids = targets.map((t) => t.id);
      const label =
        locale === 'en'
          ? `Cleared ${ids.length} starter tasks`
          : `已清空 ${ids.length} 条新手示范任务`;
      showUndo('delete', label, label, async () => {
        for (const id of ids) {
          await api.restoreTask(id);
        }
        await refresh();
      });
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err), handleClearOnboardingTasks);
    }
  };

  const handleReplayOnboardingTasks = async () => {
    if (!snapshot) return;
    const seeds = getOnboardingSeeds(locale);
    for (const seed of seeds) {
      const created = await api.createTask({
        title: seed.title,
        priority: seed.priority,
        estimatedMin: seed.estimatedMin,
        notes: seed.notes,
        scheduledDate: snapshot.logicalToday,
        recurrence: seed.recurrence,
        sourceApp: ONBOARDING_SOURCE_APP,
      });
      for (const sub of seed.subtasks) {
        await api.addSubtask(created.id, sub);
      }
    }
    await refresh();
  };

  const handleToggleCompleteWithUndo = async (task: Task) => {
    const prevSnapshot = snapshot;
    const completing = task.status === 'pending';
    const nowIso = new Date().toISOString();
    patchTaskInSnapshot(task.id, (t) => {
      const extraSec =
        t.isFocused && t.focusStartedAt
          ? Math.max(0, Math.floor((Date.now() - Date.parse(t.focusStartedAt)) / 1000))
          : 0;
      return {
        ...t,
        status: completing ? 'completed' : 'pending',
        isFocused: completing ? false : t.isFocused,
        focusStartedAt: completing ? null : t.focusStartedAt,
        actualSec: t.actualSec + extraSec,
        completedAt: completing ? nowIso : null,
        updatedAt: nowIso,
      };
    });
    if (completing) {
      hudStore.triggerSurge(1.1, 'complete');
      const { newlyUnlocked } = earnPetRippleEnergy(2);
      const remainingPending = (prevSnapshot?.todayTasks ?? []).filter(
        (t) => t.status === 'pending' && t.id !== task.id,
      ).length;
      if (remainingPending === 0) {
        dispatchPetEvent({ kind: 'all_done', taskTitle: task.title, rippleGain: 2 });
      } else {
        dispatchPetEvent({ kind: 'task_done', taskTitle: task.title, rippleGain: 2 });
      }
      if (newlyUnlocked.length > 0) {
        window.setTimeout(() => {
          dispatchPetEvent({ kind: 'accessory_unlocked', accessoryId: newlyUnlocked[0] });
        }, 2000);
      }
    }
    if (completing && prevSnapshot?.settings.soundEnabled && !presentationDnd) {
      playCompletionSound();
    }

    try {
      await api.toggleComplete(task.id);
      await refresh();
      if (completing) {
        const recRule = normalizeRecurrence(task.recurrence);
        const todayYmd = prevSnapshot?.logicalToday ?? task.scheduledDate;
        const undoLabel = recRule
          ? locale === 'en'
            ? `Completed "${task.title}" · Next scheduled for ${formatNextDateFriendly(
                computeNextOccurrenceDate(task.scheduledDate, recRule, todayYmd),
                todayYmd,
                locale,
              )}`
            : `已完成「${task.title}」· 已自动排入 ${formatNextDateFriendly(
                computeNextOccurrenceDate(task.scheduledDate, recRule, todayYmd),
                todayYmd,
                locale,
              )}`
          : msg.app.completedUndo(task.title);
        showUndo('complete', task.title, undoLabel, async () => {
          await api.toggleComplete(task.id);
          await refresh();
        });
      }
    } catch (err) {
      if (prevSnapshot) setSnapshot(prevSnapshot);
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestoreDeletedTask = async (taskId: string) => {
    await api.restoreTask(taskId);
    setRecentDeleted((prev) => {
      const next = prev.filter((item) => item.id !== taskId);
      saveRecentDeleted(next);
      return next;
    });
    await refresh();
  };

  const handleSoftDeleteWithUndo = async (task: Task) => {
    await api.softDeleteTask(task.id);
    const entry: RecentDeletedItem = {
      id: task.id,
      title: task.title,
      deletedAt: Date.now(),
    };
    setRecentDeleted((prev) => {
      const cutoff = Date.now() - RECENT_DELETED_TTL_MS;
      const next = [entry, ...prev.filter((i) => i.id !== task.id && i.deletedAt > cutoff)];
      saveRecentDeleted(next);
      return next;
    });
    await refresh();
    showUndo('delete', task.title, msg.app.deletedUndo(task.title), async () => {
      await handleRestoreDeletedTask(task.id);
    });
  };

  if (!snapshot) {
    return (
      <div className="h-full w-full p-1">
        <div
          className="h-full w-full rounded-[22px] glass-surface flex flex-col items-center justify-center gap-3 px-6 text-center text-xs"
          style={{ color: 'var(--fp-text-2)' }}
        >
          {loadError ? (
            <>
              <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--fp-rose)' }}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{msg.app.loadFailed}</span>
              </div>
              <p
                className="max-w-full break-words rounded-lg px-3 py-2 text-[11px] select-text"
                style={{
                  backgroundColor: 'var(--fp-rose-soft)',
                  border: '1px solid var(--fp-rose-border)',
                  color: 'var(--fp-text)',
                }}
              >
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => {
                  retryCountRef.current = 0;
                  setLoadError(null);
                  void refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  border: '1px solid var(--fp-accent-border)',
                  color: 'var(--fp-accent)',
                }}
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

  const modeTransitionClass =
    modeTransition === 'to-capsule'
      ? 'h-full w-full fp-mode-exit-to-capsule'
      : modeTransition === 'to-panel'
        ? 'h-full w-full fp-mode-exit-to-panel'
        : modeEnterAnim === 'capsule'
          ? 'h-full w-full fp-liquid-enter-capsule'
          : modeEnterAnim === 'panel'
            ? 'h-full w-full fp-liquid-enter-panel'
            : 'h-full w-full';

  return (
    <div className="relative h-full w-full bg-transparent">
      <div className={modeTransitionClass}>
      {snapshot.settings.windowMode === 'ear' ? (
        <EarTab
          dockEdge={snapshot.settings.drawerDockEdge ?? 'right'}
          yRatio={snapshot.settings.drawerYRatio ?? 0.5}
          todayRemainingCount={
            snapshot.todayTasks.filter((t) => !t.deletedAt && t.status === 'pending').length
          }
          hoverOpen={Boolean(snapshot.settings.drawerHoverOpen)}
          locale={locale}
          embedded={!isTauriEnv()}
          activeTask={activeFocusedTask}
          todayPendingTasks={earTopTasks}
          logicalToday={snapshot.logicalToday}
          rolloverHour={rolloverHour}
          showTimer={snapshot.settings.showCapsuleTimer}
          onOpenDrawer={() => handleSwitchWindowMode('panel')}
          onChangeYRatio={handleEarYRatioChange}
          onToggleDockEdge={(edge) => void handleToggleDockEdge(edge)}
          onToggleHoverOpen={(next) => void handleToggleHoverOpen(next)}
          onOpenQuickCapture={() => openDemoQuickCapture('button')}
          shortcutToggleMode={snapshot.settings.shortcutToggleMode || DEFAULT_SHORTCUTS.toggleMode}
          shortcutQuickCapture={snapshot.settings.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture}
          hoverPreviewNonce={earHoverPreviewNonce}
          onConsumeHoverPreview={() => setEarHoverPreviewNonce(0)}
          onCompleteTask={(tk) => void handleToggleCompleteWithUndo(tk)}
          onToggleFocus={(id) => void handleToggleFocus(id)}
          onDeferTask={(tk, mode) => void handleEarDeferTask(tk, mode)}
          onQuickCreateTask={handleEarQuickCreateTask}
          onPinFocusStrip={() => void handlePinFocusStrip()}
        />
      ) : snapshot.settings.windowMode === 'capsule' ? (
        <div className={isTauriEnv() ? 'h-full w-full' : 'flex h-full w-full items-center justify-center'}>
          <FocusCapsule
            presentationDnd={presentationDnd}
            dndExitSummary={dndExitSummary}
            onDismissDndSummary={() => setDndExitSummary(null)}
            onTogglePresentationDnd={() => void handleTogglePresentationDnd()}
            focusedTasks={focusedTasks}
            todayAllTasks={snapshot.todayTasks}
            todayPendingTasks={earTopTasks}
            todayCompletedCount={snapshot.todayTasks.filter((t) => t.status === 'completed').length}
            todayFocusedSec={todayFocusedSec}
            settings={snapshot.settings}
            locale={locale}
            activePeriodicReminder={activePeriodic}
            activeTaskAlert={activeTaskAlert}
            onDismissPeriodic={handleDismissPeriodic}
            onSnoozePeriodic={handleSnoozePeriodic}
            onDismissTaskAlert={() => setActiveTaskAlert(null)}
            onFocusAlertTask={(id) => void handleFocusAlertTask(id)}
            onDeferAlertTask={(id) => void handleDeferAlertTask(id)}
            onExpandPanel={() => handleSwitchWindowMode('panel')}
            onOpenCapsuleSettings={() => {
              setPendingSettingsJump((prev) => ({ section: 'capsule', nonce: prev.nonce + 1 }));
              void handleSwitchWindowMode('panel');
            }}
            onToggleFocus={(id) => void handleToggleFocus(id)}
            onStopFocus={(id) => void handleStopFocus(id)}
            onToggleComplete={(id) => {
              const found = [
                ...snapshot.todayTasks,
                ...(snapshot.inboxTasks ?? []),
                ...snapshot.rolloverTasks,
              ].find((t) => t.id === id);
              if (found) void handleToggleCompleteWithUndo(found);
            }}
            onUndoComplete={(id) => {
              void api.toggleComplete(id).then(refresh);
            }}
            onToggleSubtask={(subtaskId) => void handleToggleSubtask(subtaskId)}
            onAddSubtask={async (taskId, title) => {
              await api.addSubtask(taskId, title);
              await refresh();
            }}
            onUpdateEstimate={handleUpdateEstimate}
            onSetFocusState={(id, st) => void handleSetFocusState(id, st)}
            onJumpToSource={(id) => void handleJumpToSource(id)}
            rolloverHour={rolloverHour}
            logicalToday={snapshot.logicalToday}
            onQuickCreateAndFocus={handleQuickCreateAndFocus}
            onTaskCompletedInCapsule={() => {}}
            embedded={!isTauriEnv()}
            dockEdge={snapshot.settings.drawerDockEdge ?? 'right'}
            yRatio={snapshot.settings.drawerYRatio ?? 0.5}
            onChangeYRatio={handleEarYRatioChange}
            onToggleDockEdge={(edge) => void handleToggleDockEdge(edge)}
            onUnpinToEar={() => void handleUnpinFocusStrip()}
          />
        </div>
      ) : (
        <MainPanel
          snapshot={snapshot}
          dataVersion={dataVersion}
          todayFocusedSec={todayFocusedSec}
          locale={locale}
          activePeriodicReminder={activePeriodic}
          activeTaskAlert={activeTaskAlert}
          aiActivities={aiActivities}
          activeAiRibbon={activeAiRibbon}
          aiHighlightedTaskIds={aiHighlightedTaskIds}
          onDismissTaskAlert={() => setActiveTaskAlert(null)}
          onFocusAlertTask={(id) => void handleFocusAlertTask(id)}
          onDeferAlertTask={(id) => void handleDeferAlertTask(id)}
          onDismissAiRibbon={() => setActiveAiRibbon(null)}
          onPauseAiRibbon={setAiRibbonPaused}
          onUndoAiActivity={(ev) => void handleUndoAiActivity(ev)}
          onPreviewPeriodic={handlePreviewPeriodic}
          onPreviewTaskAlert={handlePreviewTaskAlert}
          onDismissPeriodic={handleDismissPeriodic}
          onSnoozePeriodic={handleSnoozePeriodic}
          onRefresh={refresh}
          onSaveSettings={handleSaveSettings}
          focusRequestNonce={focusRequestNonce}
          quickCaptureRequestNonce={quickCaptureRequestNonce}
          onCollapseCapsule={handleCollapseToCompanion}
          onCollapseToEar={handleCollapseToCompanion}
          onTogglePin={() => void handleTogglePin()}
          onToggleDockEdge={(edge) => void handleToggleDockEdge(edge)}
          onMoveTaskToToday={handleMoveTaskToToday}
          onMoveTaskToInbox={handleMoveTaskToInbox}
          onRescheduleTask={handleRescheduleTask}
          onToggleCompleteWithUndo={handleToggleCompleteWithUndo}
          presentationDnd={presentationDnd}
          onTogglePresentationDnd={() => void handleTogglePresentationDnd()}
          onClearOnboardingTasks={() => void handleClearOnboardingTasks()}
          onReplayOnboardingTasks={() => void handleReplayOnboardingTasks()}
          recentDeletedTasks={recentDeleted}
          onRestoreDeletedTask={handleRestoreDeletedTask}
          onSoftDeleteWithUndo={handleSoftDeleteWithUndo}
          onToggleFocus={handleToggleFocus}
          onAddToFocusQueue={handleAddToFocusQueue}
          onStopFocus={handleStopFocus}
          onToggleSubtask={handleToggleSubtask}
          onReorderSubtasks={handleReorderSubtasks}
          onUpdateEstimate={handleUpdateEstimate}
          onSetFocusState={handleSetFocusState}
          onJumpToSource={handleJumpToSource}
          onPushUndo={showUndo}
          onReportError={(err, retry) =>
            showError(err instanceof Error ? err.message : String(err), retry)
          }
          externalSettingsJump={pendingSettingsJump}
        />
      )}
      </div>

      {/* Error Toast positioned above bottom capture dock with copy & retry (#22, #29, #101) */}
      {errorToast && snapshot.settings.windowMode === 'panel' && (
        <div
          role="alert"
          onMouseEnter={() => setErrorPaused(true)}
          onMouseLeave={() => setErrorPaused(false)}
          onFocus={() => setErrorPaused(true)}
          onBlur={() => setErrorPaused(false)}
          className="absolute top-[54px] left-3 right-3 z-40 rounded-2xl glass-surface px-3 py-2 flex items-start justify-between gap-2 text-xs shadow-xl fp-spring-enter"
          style={{
            borderColor: 'var(--fp-rose-border)',
            color: 'var(--fp-rose)',
          }}
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span className="break-words line-clamp-3 leading-snug select-text">
              {errorToast.message}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {errorToast.retry && (
              <button
                type="button"
                onClick={() => {
                  const fn = errorToast.retry;
                  setErrorToast(null);
                  if (fn) void fn();
                }}
                className="rounded-lg px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--fp-rose-soft)',
                  color: 'var(--fp-rose)',
                }}
              >
                {msg.app.retry}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(errorToast.message).then(() => {
                  setCopiedError(true);
                  window.setTimeout(() => setCopiedError(false), 1500);
                });
              }}
              className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: copiedError ? 'var(--fp-emerald)' : 'var(--fp-text-2)' }}
              title={locale === 'en' ? 'Copy error details' : '复制错误详情'}
              aria-label={locale === 'en' ? 'Copy error details' : '复制错误详情'}
            >
              {copiedError ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setErrorToast(null)}
              className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-3)' }}
              aria-label={locale === 'en' ? 'Dismiss error' : '关闭错误提示'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Undo Toast (in panel, or compact centered pill in Web Demo ear/strip mode) */}
      {undoToast && !errorToast && (snapshot.settings.windowMode === 'panel' || !isTauriEnv()) && (
        <div
          key={undoToast.id}
          role="status"
          aria-live="polite"
          onMouseEnter={() => setUndoPaused(true)}
          onMouseLeave={() => setUndoPaused(false)}
          onFocus={() => setUndoPaused(true)}
          onBlur={() => setUndoPaused(false)}
          className={`z-40 overflow-hidden rounded-2xl glass-surface px-3 py-2 flex items-center justify-between gap-2 text-xs shadow-xl fp-celebrate-pill ${
            snapshot.settings.windowMode === 'panel'
              ? 'absolute top-[54px] left-3 right-3'
              : 'absolute top-3 left-1/2 -translate-x-1/2 w-[min(320px,calc(100%-24px))]'
          }`}
          style={{
            borderColor:
              undoToast.kind === 'complete' ? 'var(--fp-emerald-border)' : 'var(--fp-border-strong)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {undoToast.kind === 'complete' && (
              <span className="relative flex items-center justify-center shrink-0">
                <SproutBadge size={20} />
                <CompletionSparks active />
              </span>
            )}
            {undoToast.kind === 'complete' && (
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-mono font-semibold"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  color: 'var(--fp-emerald)',
                }}
              >
                +1
              </span>
            )}
            <span
              className="truncate font-medium"
              style={{ color: 'var(--fp-text)' }}
              title={undoToast.label}
            >
              {undoToast.label}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const targetId = undoToast.id;
              const fn = undoToast.action;
              undoStackRef.current = undoStackRef.current.filter((u) => u.id !== targetId);
              setUndoToast(null);
              void fn().catch((err) => {
                showError(err instanceof Error ? err.message : String(err));
              });
            }}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              color: 'var(--fp-text)',
            }}
            title={locale === 'en' ? 'Undo (⌘Z / Ctrl+Z)' : '撤销 (⌘Z / Ctrl+Z)'}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{msg.app.undo}</span>
          </button>

          {!undoPaused && (
            <div
              className="absolute bottom-0 left-0 right-0 h-[2px] fp-toast-rail"
              style={
                {
                  backgroundColor:
                    undoToast.kind === 'complete' ? 'var(--fp-emerald)' : 'var(--fp-accent)',
                  '--toast-duration': '7000ms',
                } as React.CSSProperties
              }
            />
          )}
        </div>
      )}

      {/* Web Demo Spotlight Quick Capture overlay when docked as Ear Tab or Focus Strip */}
      {!isTauriEnv() &&
        snapshot.settings.windowMode !== 'panel' &&
        demoQuickCapturePresence.mounted && (
          <React.Suspense fallback={null}>
            <QuickCaptureModal
              open={demoQuickCapturePresence.mounted}
              exiting={demoQuickCapturePresence.exiting}
              locale={locale}
              rolloverHour={rolloverHour}
              logicalToday={snapshot.logicalToday}
              existingTasks={[...snapshot.todayTasks, ...(snapshot.upcomingTasks ?? [])]}
              dailyCapacityMin={snapshot.settings.dailyCapacityMin}
              shortcutLabel={snapshot.settings.shortcutQuickCapture || DEFAULT_SHORTCUTS.quickCapture}
              onClose={() => setDemoQuickCaptureOpen(false)}
              onCapture={handleDemoQuickCaptureSubmit}
            />
          </React.Suspense>
        )}
    </div>
  );
};
