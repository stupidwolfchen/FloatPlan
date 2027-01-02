import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Compass,
  ListTodo,
  Minimize2,
  Headphones,
  Inbox,
  LayoutGrid,
  List,
  Moon,
  PanelLeftClose,
  PanelRightClose,
  Pencil,
  Pin,
  PinOff,
  Repeat,
  Play,
  Power,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { AiActivityEvent, AppSnapshot, FocusState, InlineTaskAlert, PeriodicReminder, Priority, Settings, Task } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { useAnimatedPresence } from '../lib/useAnimatedPresence';
import {
  getPriorityOptions,
  isPrioritySelected,
  dispatchPetEvent,
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  resolveActivePetVariant,
  resolvePetCustomName,
  resolveActiveTheme,
  saveAppearancePrefs,
  subscribeAppearance,
  type AppearanceMode,
  type PetAccessoryId,
  type PetDailyGoalMin,
  type PetDisplayMode,
  type PetVariantId,
} from '../lib/appearance';
import {
  evaluatePetCareState,
  PET_REST_TIMER_SEC,
  PET_TEA_BREAK_SNOOZE_MS,
  resolvePetGrowthStage,
  resolvePetScenePhase,
} from '../lib/petState';
import { CompanionPetButton, CompanionPetVisual, resolveAutoPetMood } from './CompanionPet';
import { useImeGuard } from '../lib/ime';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import {
  formatCustomIntervalRule,
  formatRecurrenceLabel,
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
  parseCustomIntervalDays,
  RECURRENCE_OPTIONS,
} from '../lib/recurrence';
import { ambientSound, type AmbientSoundState } from '../lib/ambientSound';
import {
  getOnboardingSeeds,
  hasPendingOnboardingTasks,
  isAutostartNudgeDismissed,
  isFirstStyleChoiceDismissed,
  isV3UpgradeNoticeDismissed,
  markAutostartNudgeDismissed,
  markFirstStyleChoiceDismissed,
  markV3UpgradeNoticeDismissed,
  ONBOARDING_SOURCE_APP,
} from '../lib/onboarding';
import { useDialogFocusTrap } from '../lib/useDialogFocusTrap';
import type { UndoToastKind } from '../App';
import { AmbientSoundPopover } from './AmbientSoundPopover';
import { isRemindersMuted } from '../lib/reminders';
import {
  formatDueTime,
  formatMinutesToHoursInput,
  isTaskOverdue,
  isTaskUrgentSoon,
  computeCapacity,
  sortTasks,
} from '../lib/sorting';
const QuickCaptureModal = React.lazy(() =>
  import('./QuickCaptureModal').then((m) => ({ default: m.QuickCaptureModal })),
);
const SettingsDrawer = React.lazy(() =>
  import('./SettingsDrawer').then((m) => ({ default: m.SettingsDrawer })),
);
const QuickGuideModal = React.lazy(() =>
  import('./QuickGuideModal').then((m) => ({ default: m.QuickGuideModal })),
);
const ExitRitualModal = React.lazy(() =>
  import('./ExitRitualModal').then((m) => ({ default: m.ExitRitualModal })),
);
import {
  TimeRangePicker,
  toLocalDateStr,
  toLocalTimeStr,
} from './TimeRangePicker';
import {
  FloatPlanLogo,
  formatFocusedDuration,
  SproutBadge,
  SunriseEmptyIllustration,
} from './VisualFeedback';
const CalendarView = React.lazy(() =>
  import('./panel/CalendarView').then((m) => ({ default: m.CalendarView })),
);
import { CapacityBar } from './panel/CapacityBar';
import { EisenhowerMatrixView } from './panel/EisenhowerMatrixView';
import { FocusedStrip } from './panel/FocusedStrip';
import { RolloverBanner } from './panel/RolloverBanner';
import {
  collectMatrixTasks,
  loadTodoViewMode,
  saveTodoViewMode,
  type EisenhowerScope,
  type TodoViewMode,
} from '../lib/eisenhower';
import { resolveActiveFocusedTask } from '../lib/focusSelector';
import { parseQuickCaptureInput } from '../lib/nlp';
import { matchesShortcutEvent } from '../lib/shortcuts';
import { resolveTaskScheduleUpdate } from '../lib/taskSchedule';
import { PRIORITY_BADGE, TaskCard, type TaskEditDraft } from './panel/TaskCard';
import { PriorityBadge } from './panel/PriorityBadge';
import { TaskDurationText } from './panel/TaskMeta';
const TrajectoryView = React.lazy(() =>
  import('./panel/TrajectoryView').then((m) => ({ default: m.TrajectoryView })),
);

interface MainPanelProps {
  snapshot: AppSnapshot;
  dataVersion?: number;
  todayFocusedSec: number;
  locale: ResolvedLocale;
  activePeriodicReminder: PeriodicReminder | null;
  activeTaskAlert: InlineTaskAlert | null;
  aiActivities: AiActivityEvent[];
  activeAiRibbon: AiActivityEvent | null;
  aiHighlightedTaskIds: Set<string>;
  onDismissTaskAlert: () => void;
  onFocusAlertTask: (taskId: string) => void;
  onDeferAlertTask: (taskId: string) => void;
  onDismissAiRibbon: () => void;
  onPauseAiRibbon?: (paused: boolean) => void;
  onUndoAiActivity?: (ev: AiActivityEvent) => void;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onRefresh: () => Promise<void>;
  onSaveSettings: (next: Settings) => Promise<void>;
  focusRequestNonce?: number;
  quickCaptureRequestNonce?: number;
  onCollapseCapsule: () => void;
  onCollapseToEar?: () => void;
  onTogglePin?: () => void;
  onToggleDockEdge?: (edge: 'left' | 'right') => void;
  onMoveTaskToToday?: (taskId: string) => Promise<void>;
  onMoveTaskToInbox?: (taskId: string) => Promise<void>;
  onRescheduleTask?: (taskId: string, date: string) => Promise<void>;
  onToggleCompleteWithUndo: (task: Task) => Promise<void>;
  recentDeletedTasks: Array<{ id: string; title: string; deletedAt: number }>;
  onRestoreDeletedTask: (taskId: string) => Promise<void>;
  onSoftDeleteWithUndo: (task: Task) => Promise<void>;
  onToggleFocus: (taskId: string) => Promise<void>;
  onAddToFocusQueue: (taskId: string) => Promise<void>;
  onStopFocus: (taskId: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string) => Promise<void>;
  onReorderSubtasks: (taskId: string, orderedIds: string[]) => Promise<void>;
  onUpdateEstimate: (taskId: string, nextMin: number) => void;
  onSetFocusState: (taskId: string, state: FocusState) => Promise<void>;
  onJumpToSource: (taskId: string) => Promise<void>;
  presentationDnd?: boolean;
  onTogglePresentationDnd?: () => void;
  onClearOnboardingTasks?: () => void;
  onReplayOnboardingTasks?: () => void;
  onPushUndo?: (
    kind: UndoToastKind,
    title: string,
    label: string,
    action: () => Promise<void>,
  ) => void;
  onReportError?: (err: unknown, retry?: () => Promise<void>) => void;
  externalSettingsJump?: { section?: 'batchImport' | 'pet' | 'ai' | 'capsule'; nonce: number };
}


const EMPTY_EDIT_DRAFT: TaskEditDraft = {
  title: '',
  notes: '',
  priority: 'P1',
  estMin: null,
  hoursText: '',
  startDate: '',
  startTime: '',
  dueDate: '',
  dueTime: '',
  recurrence: null,
  autoFilledStartTime: false,
};

export const MainPanel: React.FC<MainPanelProps> = ({
  snapshot,
  dataVersion = 0,
  todayFocusedSec,
  locale,
  activePeriodicReminder,
  activeTaskAlert,
  aiActivities,
  activeAiRibbon,
  aiHighlightedTaskIds,
  onDismissTaskAlert,
  onFocusAlertTask,
  onDeferAlertTask,
  onDismissAiRibbon,
  onPauseAiRibbon,
  onUndoAiActivity,
  onPreviewPeriodic,
  onPreviewTaskAlert,
  onDismissPeriodic,
  onSnoozePeriodic,
  onRefresh,
  onSaveSettings,
  focusRequestNonce = 0,
  quickCaptureRequestNonce = 0,
  onCollapseCapsule,
  onCollapseToEar,
  onTogglePin,
  onToggleDockEdge,
  onMoveTaskToToday,
  onMoveTaskToInbox,
  onRescheduleTask,
  onToggleCompleteWithUndo,
  recentDeletedTasks,
  onRestoreDeletedTask,
  onSoftDeleteWithUndo,
  onToggleFocus,
  onAddToFocusQueue,
  onStopFocus,
  onToggleSubtask,
  onReorderSubtasks,
  onUpdateEstimate,
  onSetFocusState,
  onJumpToSource,
  presentationDnd = false,
  onTogglePresentationDnd,
  onClearOnboardingTasks,
  onReplayOnboardingTasks,
  onPushUndo,
  onReportError,
  externalSettingsJump,
}) => {
  void activeAiRibbon; void onDismissAiRibbon; void onPauseAiRibbon; void onUndoAiActivity;
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';
  const [activeTab, setActiveTab] = useState<'tasks' | 'calendar' | 'trajectory' | 'settings'>('tasks');
  const [settingsJump, setSettingsJump] = useState<{
    section?: 'batchImport' | 'pet' | 'ai' | 'capsule';
    nonce: number;
  }>({ section: undefined, nonce: 0 });
  const openSettingsSection = (section?: 'batchImport' | 'pet' | 'ai' | 'capsule') => {
    setSettingsJump((prev) => ({ section, nonce: prev.nonce + 1 }));
    setActiveTab('settings');
  };
  useEffect(() => {
    if (!externalSettingsJump?.nonce) return;
    openSettingsSection(externalSettingsJump.section);
  }, [externalSettingsJump?.nonce, externalSettingsJump?.section]);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showExitRitual, setShowExitRitual] = useState(false);
  const [showAmbientPopover, setShowAmbientPopover] = useState(false);
  const [ambientState, setAmbientState] = useState<AmbientSoundState>(() => ambientSound.getState());
  useEffect(() => ambientSound.subscribe(setAmbientState), []);
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(
    () => loadAppearancePrefs().mode,
  );
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => resolveActiveTheme(loadAppearancePrefs()).isDark,
  );
  const [petMode, setPetMode] = useState<PetDisplayMode>(
    () => loadAppearancePrefs().petMode,
  );
  const [petVariant, setPetVariant] = useState<PetVariantId>(
    () => resolveActivePetVariant(loadAppearancePrefs()),
  );
  const [taskSubView, setTaskSubView] = useState<'today' | 'inbox'>('today');
  const [todoViewMode, setTodoViewMode] = useState<TodoViewMode>(() => loadTodoViewMode());
  const [matrixScope, setMatrixScope] = useState<EisenhowerScope>('today');
  const isWebDemoHost =
    !isTauriEnv() &&
    typeof document !== 'undefined' &&
    Boolean(document.getElementById('lp-demo-frame'));
  const [demoFullscreen, setDemoFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.body.classList.contains('lp-fs-active') : false,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.fpTodoView = activeTab === 'tasks' ? todoViewMode : 'other';
    return () => {
      delete document.documentElement.dataset.fpTodoView;
    };
  }, [activeTab, todoViewMode]);

  useEffect(() => {
    if (!isWebDemoHost) return;
    const onFullscreenChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ open?: boolean }>).detail;
      setDemoFullscreen(Boolean(detail?.open));
    };
    window.addEventListener('floatplan-demo-fullscreen-changed', onFullscreenChanged);
    return () => {
      window.removeEventListener('floatplan-demo-fullscreen-changed', onFullscreenChanged);
    };
  }, [isWebDemoHost]);

  const handleChangeTodoViewMode = (next: TodoViewMode) => {
    setTodoViewMode(next);
    saveTodoViewMode(next);
  };

  const handleSelectTaskSubView = (next: 'today' | 'inbox') => {
    setTaskSubView(next);
    if (matrixScope !== 'all') {
      setMatrixScope(next);
    }
  };

  const handleChangeMatrixScope = (next: EisenhowerScope) => {
    setMatrixScope(next);
    if (next === 'today' || next === 'inbox') {
      setTaskSubView(next);
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Task[] | null>(null);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [styleChoiceDismissed, setStyleChoiceDismissed] = useState<boolean>(() => isFirstStyleChoiceDismissed());
  const [upgradeNoticeDismissed, setUpgradeNoticeDismissed] = useState<boolean>(() => isV3UpgradeNoticeDismissed());
  const [autostartNudgeDismissed, setAutostartNudgeDismissed] = useState<boolean>(() => isAutostartNudgeDismissed());
  const [firstActionDone, setFirstActionDone] = useState(false);
  const { imeInputProps: searchImeProps, isImeEvent: isSearchImeEvent } = useImeGuard();
  const [petName, setPetName] = useState<string>(() => {
    const p0 = loadAppearancePrefs();
    return resolvePetCustomName(p0);
  });
  const [petDailyGoalMin, setPetDailyGoalMin] = useState<PetDailyGoalMin>(
    () => loadAppearancePrefs().petDailyGoalMin ?? 120,
  );
  const [petTeaSnoozedUntilMs, setPetTeaSnoozedUntilMs] = useState<number | null>(null);
  const [petRestEndsAtMs, setPetRestEndsAtMs] = useState<number | null>(null);
  const [petRestCompletedAcked, setPetRestCompletedAcked] = useState(false);
  const [petRestTaskId, setPetRestTaskId] = useState<string | null>(null);
  const [petNowMs, setPetNowMs] = useState<number>(() => Date.now());
  const [petAccessory, setPetAccessory] = useState<PetAccessoryId>(() => {
    const p0 = loadAppearancePrefs();
    const unlocked = getUnlockedPetAccessories(p0.petRippleEnergy || 0);
    return unlocked.includes(p0.petAccessory) ? p0.petAccessory : 'none';
  });
  const [showMuteMenu, setShowMuteMenu] = useState(false);
  const [historyTasks, setHistoryTasks] = useState<Task[]>([]);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [inspectedCompletedId, setInspectedCompletedId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [calendarSelectedDate, setCalendarSelectedDate] = useState(snapshot.logicalToday);
  const exitRitualPresence = useAnimatedPresence(showExitRitual, 165);
  const quickGuidePresence = useAnimatedPresence(showQuickGuide, 165);
  const quickCapturePresence = useAnimatedPresence(quickCaptureOpen, 165);

  // Warm lazy chunks during idle time so first-click switching to Calendar, Trajectory, or modals has zero white flash
  useEffect(() => {
    const warmChunks = () => {
      void import('./panel/CalendarView');
      void import('./panel/TrajectoryView');
      void import('./SettingsDrawer');
      void import('./QuickGuideModal');
      void import('./ExitRitualModal');
      void import('./QuickCaptureModal');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warmChunks, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(warmChunks, 650);
    return () => window.clearTimeout(tid);
  }, []);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<TaskEditDraft>(EMPTY_EDIT_DRAFT);
  const [modalEditingTask, setModalEditingTask] = useState<Task | null>(null);
  const modalEditDialogRef = useRef<HTMLDivElement>(null);
  const savedEditDraftsRef = useRef<Map<string, TaskEditDraft>>(new Map());
  const taskListScrollRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(Boolean(modalEditingTask), modalEditDialogRef, () => {
    setModalEditingTask(null);
  });
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [expandedSubtaskIds, setExpandedSubtaskIds] = useState<Set<string>>(new Set());
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [focusStripCollapsed, setFocusStripCollapsed] = useState(false);
  const [dismissedUrgentIds, setDismissedUrgentIds] = useState<Set<string>>(new Set());
  const [completedListOpen, setCompletedListOpen] = useState(false);
  const [upcomingListOpen, setUpcomingListOpen] = useState(false);
  const [deletedListOpen, setDeletedListOpen] = useState(false);
  const [recentlyMovedIds, setRecentlyMovedIds] = useState<Set<string>>(new Set());
  const [relayCandidate, setRelayCandidate] = useState<Task | null>(null);
  const [relayPaused, setRelayPaused] = useState(false);
  const relayTimerRef = useRef<number | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const [inlinePrefill, setInlinePrefill] = useState<{ text: string; nonce: number } | null>(null);
  const muteMenuRef = useRef<HTMLDivElement>(null);

  const { settings, todayTasks, rolloverTasks, inboxTasks = [], upcomingTasks = [], logicalToday, backupStatus } = snapshot;

  useEffect(() => {
    return subscribeAppearance((prefs, resolved) => {
      setAppearanceMode(prefs.mode);
      setIsDarkTheme(resolved.isDark);
      setPetMode(prefs.petMode);
      setPetVariant(resolveActivePetVariant(prefs));
      setPetName(resolvePetCustomName(prefs));
      setPetDailyGoalMin(prefs.petDailyGoalMin ?? 120);
      const unlocked = getUnlockedPetAccessories(prefs.petRippleEnergy || 0);
      setPetAccessory(unlocked.includes(prefs.petAccessory) ? prefs.petAccessory : 'none');
    });
  }, []);

  const handleQuickToggleTheme = () => {
    saveAppearancePrefs({ mode: isDarkTheme ? 'light' : 'dark' });
  };

  // Existing-user 15s upgrade notice auto-dismiss
  const hasExistingUserTasks = useMemo(
    () => todayTasks.some((tk) => !tk.deletedAt && tk.sourceApp !== ONBOARDING_SOURCE_APP),
    [todayTasks],
  );
  const showUpgradeNotice = hasExistingUserTasks && !upgradeNoticeDismissed;
  useEffect(() => {
    if (!showUpgradeNotice) return;
    const tid = window.setTimeout(() => {
      markV3UpgradeNoticeDismissed();
      setUpgradeNoticeDismissed(true);
    }, 15_000);
    return () => window.clearTimeout(tid);
  }, [showUpgradeNotice]);

  // Debounced IME-safe task search across Today / Inbox / Completed
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    let cancelled = false;
    const tid = window.setTimeout(() => {
      void api
        .searchTasks(trimmed, activeTagFilter)
        .then((items) => {
          if (!cancelled) setSearchResults(items);
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(tid);
    };
  }, [searchQuery, activeTagFilter, dataVersion]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const tk of [...todayTasks, ...inboxTasks]) {
      if (tk.deletedAt || tk.status !== 'pending') continue;
      for (const rawTag of tk.tags ?? []) {
        const clean = rawTag.replace(/^#+/, '').trim();
        if (clean) set.add(clean);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [todayTasks, inboxTasks]);

  const filteredInboxTasks = useMemo(() => {
    const pending = inboxTasks.filter((tk) => !tk.deletedAt && tk.status === 'pending');
    if (!activeTagFilter) return pending;
    const target = activeTagFilter.toLowerCase();
    return pending.filter((tk) =>
      (tk.tags ?? []).some((t) => t.replace(/^#+/, '').trim().toLowerCase() === target),
    );
  }, [inboxTasks, activeTagFilter]);

  const matrixTasks = useMemo(
    () => collectMatrixTasks(snapshot, matrixScope, activeTagFilter),
    [snapshot, matrixScope, activeTagFilter],
  );

  const handleChangeTaskPriority = async (taskId: string, nextPriority: Priority) => {
    try {
      await api.updateTask({ id: taskId, priority: nextPriority });
      await onRefresh();
    } catch (err) {
      onReportError?.(err);
    }
  };

  const handleQuickCreateInQuadrant = async (priority: Priority, rawInput: string) => {
    const parsed = parseQuickCaptureInput(rawInput, new Date(), settings.rolloverHour, locale);
    if (!parsed.title.trim()) return;
    try {
      await api.createTask({
        title: parsed.title.trim(),
        priority,
        estimatedMin: parsed.estimatedMin,
        startAt: parsed.startAt,
        dueAt: parsed.dueAt,
        scheduledDate: matrixScope === 'inbox' ? '' : (parsed.scheduledDate || logicalToday),
        tags: parsed.tags,
        recurrence: parsed.recurrence,
      });
      await onRefresh();
    } catch (err) {
      onReportError?.(err);
    }
  };

  const handleUnifiedCapture = async (
    payload: Omit<UnifiedCapturePayload, 'recurrence'> & {
      recurrence?: UnifiedCapturePayload['recurrence'];
    },
  ) => {
    const created = await api.createTask({
      title: payload.title,
      priority: payload.priority,
      estimatedMin: payload.estimatedMin,
      startAt: payload.startAt,
      dueAt: payload.dueAt,
      scheduledDate: payload.scheduledDate,
      recurrence: payload.recurrence ?? null,
      notes: payload.note ?? null,
      tags: payload.tags,
    });
    const showPlacementToast = loadAppearancePrefs().capturePlacementPreview !== false;
    if (created.scheduledDate && created.scheduledDate > logicalToday) {
      setUpcomingListOpen(true);
    }
    if (showPlacementToast || created.scheduledDate === '' || created.scheduledDate > logicalToday) {
      const timePart = formatDueTime(created.startAt ?? created.dueAt);
      const datePart = created.scheduledDate ? created.scheduledDate.slice(5) : '';
      const fallbackSummary = created.scheduledDate === ''
        ? (isZh ? `已收入收集箱「${created.title}」` : `Added to Inbox: ${created.title}`)
        : isZh
          ? `已安排 ${datePart}${timePart ? ` ${timePart}` : ''}「${created.title}」`
          : `Scheduled ${datePart}${timePart ? ` ${timePart}` : ''}: ${created.title}`;
      onPushUndo?.(
        'action',
        created.title,
        created.scheduledDate !== '' && payload.placementSummary
          ? (isZh
              ? payload.placementSummary.replace(/^将记到/, '已记到').replace(/^将创建：?/, '已创建：')
              : payload.placementSummary.replace(/^Will add/, 'Added'))
          : fallbackSummary,
        async () => {
          await api.softDeleteTask(created.id);
          await onRefresh();
        },
      );
    }
    await onRefresh();
    if (payload.focusImmediately && created.scheduledDate === logicalToday) {
      await onToggleFocus(created.id);
    }
  };

  // Cmd+K / Ctrl+K opens unified Spotlight Quick Capture
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (matchesShortcutEvent(e, 'Mod+KeyK')) {
        e.preventDefault();
        if (isTauriEnv()) {
          void api.openQuickCapture({
            defaultScheduledDate: activeTab === 'calendar' ? calendarSelectedDate : undefined,
          });
        } else {
          setQuickCaptureOpen((open) => !open);
          try {
            window.dispatchEvent(
              new CustomEvent('floatplan-shortcut-triggered', {
                detail: { action: 'quickCapture', shortcut: 'Mod+KeyK', source: 'keyboard' },
              }),
            );
          } catch {
            // Ignore
          }
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeTab, calendarSelectedDate]);

  useEffect(() => {
    if (quickCaptureRequestNonce > 0) {
      setQuickCaptureOpen((open) => !open);
    }
  }, [quickCaptureRequestNonce]);

  // Close top-bar popovers (AI activity log & mute menu) on outside click or Escape
  useEffect(() => {
    if (!showMuteMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showMuteMenu && muteMenuRef.current && !muteMenuRef.current.contains(target)) {
        setShowMuteMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowMuteMenu(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showMuteMenu]);

  const pendingTasks = useMemo(
    () =>
      sortTasks(
        todayTasks.filter((tk) => tk.status === 'pending'),
        settings.sortMode,
      ),
    [todayTasks, settings.sortMode],
  );

  const completedTasks = useMemo(
    () => todayTasks.filter((tk) => tk.status === 'completed'),
    [todayTasks],
  );

  const activeFocusedTask = useMemo(() => resolveActiveFocusedTask(snapshot), [snapshot]);

  const focusedTasks = useMemo(
    () => (activeFocusedTask ? [activeFocusedTask] : []),
    [activeFocusedTask],
  );

  const prevRunningRef = useRef(false);
  const isAnyFocusRunning = focusedTasks.some((t) => t.focusStartedAt !== null);
  useEffect(() => {
    if (prevRunningRef.current && !isAnyFocusRunning && focusedTasks.length > 0) {
      dispatchPetEvent({ kind: 'paused' });
    }
    prevRunningRef.current = isAnyFocusRunning;
  }, [isAnyFocusRunning, focusedTasks.length]);

  const queuedTasks = useMemo(
    () =>
      pendingTasks.filter((tk) => {
        if (tk.id === activeFocusedTask?.id || tk.isFocused || tk.scheduledDate > logicalToday) {
          return false;
        }
        if (!activeTagFilter) return true;
        const target = activeTagFilter.toLowerCase();
        return (tk.tags ?? []).some((tag) => tag.replace(/^#+/, '').trim().toLowerCase() === target);
      }),
    [pendingTasks, activeFocusedTask?.id, logicalToday, activeTagFilter],
  );

  useEffect(() => {
    if (activeTab !== 'trajectory' && activeTab !== 'calendar') return;
    let cancelled = false;
    // Pass 0 to load full non-deleted history for Monthly Archive & search
    void api.getHistoryTasks(0).then((items) => {
      if (cancelled) return;
      setHistoryTasks(items);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, dataVersion, todayTasks, rolloverTasks, upcomingTasks]);

  const trajectoryTasks = useMemo(() => {
    const byId = new Map<string, Task>();
    for (const tk of historyTasks) byId.set(tk.id, tk);
    for (const tk of rolloverTasks) byId.set(tk.id, tk);
    for (const tk of todayTasks) byId.set(tk.id, tk);
    return Array.from(byId.values());
  }, [historyTasks, rolloverTasks, todayTasks]);

  const calendarTasks = useMemo(() => {
    const byId = new Map<string, Task>();
    for (const tk of historyTasks) byId.set(tk.id, tk);
    for (const tk of upcomingTasks) byId.set(tk.id, tk);
    for (const tk of rolloverTasks) byId.set(tk.id, tk);
    for (const tk of todayTasks) byId.set(tk.id, tk);
    return Array.from(byId.values());
  }, [historyTasks, upcomingTasks, todayTasks, rolloverTasks]);

  const upcomingGroups = useMemo(() => {
    const [y, m, d] = logicalToday.split('-').map(Number);
    if (!y || !m || !d) return [];
    const baseDate = new Date(y, m - 1, d, 12, 0, 0);
    const knownById = new Map<string, Task>();
    for (const tk of todayTasks) knownById.set(tk.id, tk);
    for (const tk of rolloverTasks) knownById.set(tk.id, tk);
    for (const tk of upcomingTasks) knownById.set(tk.id, tk);
    const allKnown = Array.from(knownById.values());

    const byDate = new Map<string, Task[]>();
    for (const tk of upcomingTasks) {
      if (tk.deletedAt || tk.status !== 'pending') continue;
      const list = byDate.get(tk.scheduledDate) ?? [];
      list.push(tk);
      byDate.set(tk.scheduledDate, list);
    }

    const weekdayZh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const weekdayEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const groups: Array<{
      dateStr: string;
      label: string;
      realTasks: Task[];
      projectedTasks: Task[];
    }> = [];

    for (let offset = 1; offset <= 7; offset++) {
      const dt = new Date(baseDate);
      dt.setDate(dt.getDate() + offset);
      const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const mmdd = dateStr.slice(5);
      let label: string;
      if (offset === 1) {
        label = isZh ? `明天 ${mmdd}` : `Tomorrow ${mmdd}`;
      } else if (offset === 2 && isZh) {
        label = `后天 ${mmdd}`;
      } else {
        const wd = dt.getDay();
        label = isZh ? `${weekdayZh[wd]} ${mmdd}` : `${weekdayEn[wd]} ${mmdd}`;
      }
      const realTasks = sortTasks(byDate.get(dateStr) ?? [], settings.sortMode);
      const projectedTasks = getProjectedRecurringTasksForDate(allKnown, dateStr, {
        respectCnHolidays: Boolean(settings.respectCnHolidays),
      });
      if (realTasks.length > 0 || projectedTasks.length > 0) {
        groups.push({ dateStr, label, realTasks, projectedTasks });
      }
    }
    return groups;
  }, [logicalToday, todayTasks, rolloverTasks, upcomingTasks, settings.sortMode, settings.respectCnHolidays, isZh]);

  const totalUpcomingCount = useMemo(
    () =>
      upcomingGroups.reduce(
        (sum, g) => sum + g.realTasks.length + g.projectedTasks.length,
        0,
      ),
    [upcomingGroups],
  );

  const muted = isRemindersMuted(settings);

  const { urgentAlertTask, urgentPendingCount } = useMemo(() => {
    if (muted) return { urgentAlertTask: null as Task | null, urgentPendingCount: 0 };
    const now = new Date();
    const isUrgent = (tk: Task) =>
      isTaskOverdue(tk, now) || (tk.priority === 'P0' && isTaskUrgentSoon(tk, now, 10));
    // Quiet the banner while user is already actively focusing an overdue/urgent task (prevents ping-ponging)
    const alreadyFocusingUrgent = focusedTasks.some(
      (tk) => tk.focusStartedAt !== null && isUrgent(tk),
    );
    if (alreadyFocusingUrgent) {
      return { urgentAlertTask: null as Task | null, urgentPendingCount: 0 };
    }
    // Exclude tasks already in FocusedStrip (running or paused) or dismissed
    const candidates = pendingTasks.filter(
      (tk) => !tk.isFocused && !dismissedUrgentIds.has(tk.id) && isUrgent(tk),
    );
    return {
      urgentAlertTask: candidates[0] ?? null,
      urgentPendingCount: candidates.length,
    };
  }, [pendingTasks, focusedTasks, dismissedUrgentIds, muted]);

  // Visual rhythm bars (4-5 gentle bars representing daily accumulated focus without any cap anxiety)
  const focusMinutes = Math.max(0, Math.round(todayFocusedSec / 60));
  const dailyCapacity = useMemo(
    () =>
      computeCapacity(
        todayTasks.filter((tk) => tk.sourceApp !== ONBOARDING_SOURCE_APP),
        settings.dailyCapacityMin,
      ),
    [todayTasks, settings.dailyCapacityMin],
  );
  const ringProgress = Math.min(1, focusMinutes / 180); // soft visual fill (3h = full glow, no red cap)
  const drawerRingCirc = 113.1; // r=18
  const rhythmBars = useMemo(() => {
    const weights = [0.42, 0.72, 0.95, 0.65, 0.84];
    const scale = Math.min(1, Math.max(0.18, focusMinutes / 90));
    return weights.map((w) => Math.max(20, Math.round(w * scale * 100)));
  }, [focusMinutes]);

  const inspectedCompleted =
    completedTasks.find((c) => c.id === inspectedCompletedId) ?? completedTasks[0] ?? null;

  const handleHeaderDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea, select, [data-no-drag="true"]')) return;
    void api.startWindowDrag();
  };

  const applyQuickMute = (mode: '1h' | '2h' | 'today' | 'forever' | 'off') => {
    const now = new Date();
    setShowMuteMenu(false);
    if (mode === 'off') {
      void onSaveSettings({ ...settings, remindersMuted: false, remindersMutedUntil: null });
    } else if (mode === 'forever') {
      void onSaveSettings({ ...settings, remindersMuted: true, remindersMutedUntil: null });
    } else if (mode === '1h') {
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: new Date(now.getTime() + 3_600_000).toISOString(),
      });
    } else if (mode === '2h') {
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: new Date(now.getTime() + 7_200_000).toISOString(),
      });
    } else {
      const endOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
      ).toISOString();
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: endOfToday,
      });
    }
  };

  const handleCopyTask = async (task: Task) => {
    const lines = [task.title];
    if (task.subtasks.length > 0) {
      for (const s of task.subtasks) {
        lines.push(`- [${s.completed ? 'x' : ' '}] ${s.title}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTaskId(task.id);
      window.setTimeout(() => {
        setCopiedTaskId((cur) => (cur === task.id ? null : cur));
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const buildEditDraftFromTask = (task: Task): TaskEditDraft => {
    let startDate = task.scheduledDate || logicalToday;
    let startTime = '';
    if (task.startAt) {
      const sd = new Date(task.startAt);
      if (!Number.isNaN(sd.getTime())) {
        startDate = toLocalDateStr(sd);
        startTime = toLocalTimeStr(sd);
      }
    }
    let dueDate = task.scheduledDate || logicalToday;
    let dueTime = '';
    if (task.dueAt) {
      const d = new Date(task.dueAt);
      if (!Number.isNaN(d.getTime())) {
        dueDate = toLocalDateStr(d);
        dueTime = toLocalTimeStr(d);
      }
    }
    return {
      title: task.title,
      notes: task.notes ?? '',
      priority: task.priority,
      estMin: task.estimatedMin,
      hoursText: formatMinutesToHoursInput(task.estimatedMin),
      startDate,
      startTime,
      dueDate,
      dueTime,
      recurrence: task.recurrence ?? null,
      autoFilledStartTime: false,
    };
  };

  const openTaskEditor = (task: Task) => {
    if (editingTaskId === task.id) {
      savedEditDraftsRef.current.set(task.id, editDraft);
      setEditingTaskId(null);
      return;
    }
    // Preserve unsaved draft when switching to another task (#27)
    if (editingTaskId) {
      savedEditDraftsRef.current.set(editingTaskId, editDraft);
    }
    const restored = savedEditDraftsRef.current.get(task.id);
    setEditingTaskId(task.id);
    setEditDraft(restored ?? buildEditDraftFromTask(task));
  };

  const openFutureTaskEditor = (task: Task) => {
    const restored = savedEditDraftsRef.current.get(task.id);
    setEditDraft(restored ?? buildEditDraftFromTask(task));
    setModalEditingTask(task);
  };

  const handleSaveTaskEdit = async (task: Task) => {
    const draftSnapshot = { ...editDraft };
    const resolved = resolveTaskScheduleUpdate(
      task,
      {
        startDate: draftSnapshot.startDate,
        startTime: draftSnapshot.startTime,
        dueDate: draftSnapshot.dueDate,
        dueTime: draftSnapshot.dueTime,
      },
      logicalToday,
    );
    const trimmedTitle = draftSnapshot.title.trim() || task.title;
    const trimmedNotes = draftSnapshot.notes.trim();

    try {
      const updated = await api.updateTask({
        id: task.id,
        title: trimmedTitle,
        notes: trimmedNotes ? trimmedNotes : null,
        priority: draftSnapshot.priority,
        estimatedMin: draftSnapshot.estMin,
        startAt: resolved.startAt,
        dueAt: resolved.dueAt,
        scheduledDate: resolved.scheduledDate,
        recurrence: draftSnapshot.recurrence,
      });
      savedEditDraftsRef.current.delete(task.id);
      setEditingTaskId((cur) => (cur === task.id ? null : cur));
      setModalEditingTask((cur) => (cur?.id === task.id ? null : cur));
      setHistoryTasks((prev) =>
        prev.some((tk) => tk.id === updated.id)
          ? prev.map((tk) => (tk.id === updated.id ? updated : tk))
          : prev,
      );
      if (updated.scheduledDate > logicalToday) {
        setUpcomingListOpen(true);
      }
      await onRefresh();
    } catch (err) {
      onReportError?.(err, () => handleSaveTaskEdit(task));
    }
  };

  const flashMovedTask = (taskId: string) => {
    setRecentlyMovedIds((prev) => {
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
    window.setTimeout(() => {
      setRecentlyMovedIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }, 1750);
  };

  useEffect(() => {
    if (!relayCandidate) return;
    if (relayPaused) {
      if (relayTimerRef.current) {
        window.clearTimeout(relayTimerRef.current);
        relayTimerRef.current = null;
      }
      return;
    }
    if (relayTimerRef.current) {
      window.clearTimeout(relayTimerRef.current);
    }
    relayTimerRef.current = window.setTimeout(() => {
      setRelayCandidate(null);
    }, 6200);
    return () => {
      if (relayTimerRef.current) {
        window.clearTimeout(relayTimerRef.current);
        relayTimerRef.current = null;
      }
    };
  }, [relayCandidate, relayPaused]);

  const combinedHighlightedIds = useMemo(() => {
    const merged = new Set<string>(aiHighlightedTaskIds);
    for (const id of recentlyMovedIds) merged.add(id);
    return merged;
  }, [aiHighlightedTaskIds, recentlyMovedIds]);

  // Prevent half-clipped top task card after list mutations (#32)
  const stabilizeTaskListScroll = () => {
    window.requestAnimationFrame(() => {
      const container = taskListScrollRef.current;
      if (!container || container.scrollTop <= 0) return;
      const containerTop = container.getBoundingClientRect().top;
      const cards = container.querySelectorAll<HTMLElement>('[id^="task-card-"]');
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.bottom > containerTop + 4) {
          if (rect.top < containerTop - 4) {
            container.scrollTop = Math.max(0, container.scrollTop + (rect.top - containerTop) - 6);
          }
          break;
        }
      }
    });
  };

  const handleToggleFocusLinked = async (taskId: string) => {
    setRelayCandidate(null);
    flashMovedTask(taskId);
    await onToggleFocus(taskId);
    stabilizeTaskListScroll();
  };

  const handleAddToFocusQueueLinked = async (taskId: string) => {
    flashMovedTask(taskId);
    await onAddToFocusQueue(taskId);
  };

  const handleRestoreDeletedLinked = async (taskId: string) => {
    await onRestoreDeletedTask(taskId);
    flashMovedTask(taskId);
  };

  const handleStopFocusLinked = async (taskId: string) => {
    flashMovedTask(taskId);
    await onStopFocus(taskId);
  };

  const handleCompleteLinked = async (task: Task) => {
    const wasLastFocused =
      task.status === 'pending' && task.isFocused && focusedTasks.length === 1;
    const nextCandidate = wasLastFocused ? (queuedTasks[0] ?? null) : null;
    if (task.status === 'completed') {
      flashMovedTask(task.id);
    }
    await onToggleCompleteWithUndo(task);
    if (task.status === 'pending') {
      setFirstActionDone(true);
    }
    stabilizeTaskListScroll();
    if (nextCandidate) {
      setRelayPaused(false);
      setRelayCandidate(nextCandidate);
    }
  };

  const handleRenameTaskTitle = async (taskId: string, nextTitle: string) => {
    try {
      await api.updateTask({ id: taskId, title: nextTitle });
      await onRefresh();
    } catch (err) {
      onReportError?.(err, () => handleRenameTaskTitle(taskId, nextTitle));
    }
  };

  const toggleSubtaskDrawer = (taskId: string) => {
    setExpandedSubtaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleAddSubtask = async (taskId: string) => {
    const title = (subtaskDrafts[taskId] ?? '').trim();
    if (!title) return;
    try {
      await api.addSubtask(taskId, title);
      setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
      await onRefresh();
    } catch (err) {
      onReportError?.(err, () => handleAddSubtask(taskId));
    }
  };

  const handleDeferTaskWithUndo = async (task: Task, mode: '+1h' | 'tomorrow') => {
    const prevSchedule = {
      startAt: task.startAt,
      dueAt: task.dueAt,
      scheduledDate: task.scheduledDate,
    };
    try {
      await api.deferTask(task.id, mode, logicalToday);
      if (mode === 'tomorrow') {
        setUpcomingListOpen(true);
      }
      await onRefresh();
      stabilizeTaskListScroll();
      const label =
        mode === 'tomorrow'
          ? isZh
            ? `已将「${task.title}」移至明天`
            : `Moved "${task.title}" to tomorrow`
          : isZh
            ? `已将「${task.title}」顺延 1 小时`
            : `Deferred "${task.title}" by 1 hour`;
      onPushUndo?.('action', task.title, label, async () => {
        await api.updateTask({
          id: task.id,
          startAt: prevSchedule.startAt,
          dueAt: prevSchedule.dueAt,
          scheduledDate: prevSchedule.scheduledDate,
        });
        await onRefresh();
      });
    } catch (err) {
      onReportError?.(err, () => handleDeferTaskWithUndo(task, mode));
    }
  };

  const handleDeleteSubtaskWithUndo = async (task: Task, subtaskId: string) => {
    const sub = task.subtasks.find((s) => s.id === subtaskId);
    try {
      await api.deleteSubtask(subtaskId);
      await onRefresh();
      if (sub) {
        const label = isZh
          ? `已删除子步骤「${sub.title}」`
          : `Deleted step "${sub.title}"`;
        onPushUndo?.('delete', sub.title, label, async () => {
          await api.addSubtask(task.id, sub.title);
          await onRefresh();
        });
      }
    } catch (err) {
      onReportError?.(err, () => handleDeleteSubtaskWithUndo(task, subtaskId));
    }
  };

  const handleManualDrop = async (targetId: string) => {
    if (!draggedId || draggedId === targetId || settings.sortMode !== 'manual') return;
    const prevIds = pendingTasks.map((tk) => tk.id);
    const ids = [...prevIds];
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedId);
    const movedTitle = pendingTasks[fromIdx]?.title ?? '';
    setDraggedId(null);
    try {
      await api.reorderTasks(ids);
      await onRefresh();
      onPushUndo?.(
        'action',
        movedTitle,
        isZh ? `已调整「${movedTitle}」排序` : `Reordered "${movedTitle}"`,
        async () => {
          await api.reorderTasks(prevIds);
          await onRefresh();
        },
      );
    } catch (err) {
      onReportError?.(err, async () => {
        await api.reorderTasks(ids);
        await onRefresh();
      });
    }
  };

  const handleManualStep = async (taskId: string, delta: -1 | 1) => {
    if (settings.sortMode !== 'manual') return;
    const prevIds = pendingTasks.map((tk) => tk.id);
    const ids = [...prevIds];
    const idx = ids.indexOf(taskId);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= ids.length) return;
    const movedTitle = pendingTasks[idx]?.title ?? '';
    ids.splice(idx, 1);
    ids.splice(nextIdx, 0, taskId);
    try {
      await api.reorderTasks(ids);
      await onRefresh();
      onPushUndo?.(
        'action',
        movedTitle,
        isZh ? `已调整「${movedTitle}」排序` : `Reordered "${movedTitle}"`,
        async () => {
          await api.reorderTasks(prevIds);
          await onRefresh();
        },
      );
    } catch (err) {
      onReportError?.(err, () => handleManualStep(taskId, delta));
    }
  };

  const toggleSortMode = () => {
    const nextMode = settings.sortMode === 'smart' ? 'manual' : 'smart';
    void onSaveSettings({ ...settings, sortMode: nextMode });
  };

  // Sync live focus/paused/AI status to any host demo edge-capsule (single source of truth, #77)
  const hasFocusingTask = focusedTasks.some((t) => t.focusStartedAt !== null);
  const hasPausedTask =
    focusedTasks.length > 0 && focusedTasks.every((t) => t.focusStartedAt === null);
  const attentionFocusedTasks = useMemo(
    () => focusedTasks.filter((t) => t.focusState === 'needs_attention'),
    [focusedTasks],
  );
  const hasAiWaitingTask = attentionFocusedTasks.length > 0;

  const isPetResting = petRestEndsAtMs !== null && petRestEndsAtMs > petNowMs;
  useEffect(() => {
    const intervalMs = isPetResting ? 1_000 : 30_000;
    const tid = window.setInterval(() => {
      setPetNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(tid);
  }, [isPetResting]);

  const activeRunningKey =
    activeFocusedTask && activeFocusedTask.focusStartedAt
      ? `${activeFocusedTask.id}:${activeFocusedTask.focusStartedAt}`
      : null;
  const prevRunningKeyRef = useRef<string | null>(activeRunningKey);
  useEffect(() => {
    if (activeRunningKey && activeRunningKey !== prevRunningKeyRef.current) {
      setPetRestEndsAtMs(null);
      setPetRestCompletedAcked(false);
      setPetRestTaskId(null);
    }
    prevRunningKeyRef.current = activeRunningKey;
  }, [activeRunningKey]);

  const runningTask = focusedTasks.find((t) => t.focusStartedAt !== null) ?? null;
  const sessionElapsedSec = useMemo(() => {
    if (!runningTask?.focusStartedAt) return 0;
    const startedMs = Date.parse(runningTask.focusStartedAt);
    if (Number.isNaN(startedMs)) return 0;
    return Math.max(0, Math.floor((petNowMs - startedMs) / 1000));
  }, [runningTask?.focusStartedAt, petNowMs]);
  const isTaskOverEstimate = Boolean(
    runningTask?.estimatedMin &&
      runningTask.actualSec + sessionElapsedSec > runningTask.estimatedMin * 60,
  );
  const petScenePhase = resolvePetScenePhase(new Date(petNowMs));
  const petGrowthStage = resolvePetGrowthStage(todayFocusedSec);
  const careEvaluation = evaluatePetCareState({
    isFocusing: hasFocusingTask,
    sessionElapsedSec,
    isTaskOverEstimate,
    snoozedUntilMs: petTeaSnoozedUntilMs,
    restEndsAtMs: petRestEndsAtMs,
    restCompletedAcked: petRestCompletedAcked,
    nowMs: petNowMs,
  });

  const handlePetTakeBreak = () => {
    const now = Date.now();
    setPetRestTaskId(runningTask?.id ?? activeFocusedTask?.id ?? null);
    if (runningTask) {
      void onToggleFocus(runningTask.id);
    }
    setPetRestEndsAtMs(now + PET_REST_TIMER_SEC * 1000);
    setPetRestCompletedAcked(false);
    setPetNowMs(now);
  };

  const handlePetSnoozeBreak = () => {
    const now = Date.now();
    setPetTeaSnoozedUntilMs(now + PET_TEA_BREAK_SNOOZE_MS);
    setPetNowMs(now);
  };

  const handlePetResumeFocus = () => {
    const now = Date.now();
    setPetRestEndsAtMs(null);
    setPetRestCompletedAcked(true);
    const targetId = petRestTaskId ?? (hasPausedTask ? activeFocusedTask?.id ?? null : null);
    setPetRestTaskId(null);
    setPetNowMs(now);
    const targetPending =
      targetId !== null &&
      (activeFocusedTask?.id === targetId ||
        todayTasks.some((tk) => tk.id === targetId && tk.status === 'pending' && !tk.deletedAt) ||
        rolloverTasks.some((tk) => tk.id === targetId && tk.status === 'pending' && !tk.deletedAt) ||
        inboxTasks.some((tk) => tk.id === targetId && tk.status === 'pending' && !tk.deletedAt));
    if (targetId && targetPending && runningTask?.id !== targetId) {
      void onToggleFocus(targetId);
    }
  };

  const panelPetMood = resolveAutoPetMood({
    isFocusing: hasFocusingTask,
    isPaused: hasPausedTask,
    hasOverdue: focusedTasks.some(
      (t) =>
        (t.estimatedMin && t.actualSec > t.estimatedMin * 60) ||
        (t.dueAt ? Date.parse(t.dueAt) < Date.now() : false),
    ),
    hasAiWaiting: hasAiWaitingTask,
    hasReminder: Boolean(activePeriodicReminder || activeTaskAlert),
    allDoneToday: pendingTasks.length === 0 && completedTasks.length > 0,
  });

  const headerDateLabel = useMemo(() => {
    const [y, m, d] = logicalToday.split('-').map(Number);
    const dt = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
    if (isZh) {
      const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()];
      return `${dt.getMonth() + 1}月${dt.getDate()}日 ${wd}`;
    }
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }, [logicalToday, isZh]);
  const activeFocusedMin = Math.max(
    1,
    Math.round(
      (focusedTasks[0]?.actualSec ?? todayFocusedSec ?? 0) / 60,
    ),
  );

  useEffect(() => {
    const status = hasAiWaitingTask
      ? 'ai_waiting'
      : hasFocusingTask
        ? 'focusing'
        : hasPausedTask
          ? 'paused'
          : 'idle';
    window.dispatchEvent(
      new CustomEvent('floatplan-focus-status-updated', {
        detail: {
          status,
          focusedMin: activeFocusedMin,
          taskTitle: focusedTasks[0]?.title ?? '',
        },
      }),
    );
  }, [hasAiWaitingTask, hasFocusingTask, hasPausedTask, activeFocusedMin, focusedTasks]);


  const showPetInPanel = petMode !== 'off';
  const dockEdge = settings.drawerDockEdge ?? 'right';
  const isPinned = Boolean(settings.drawerPinned);

  return (
    <div
      className={`relative h-full w-full min-w-[360px] min-h-[500px] bg-transparent flex flex-col ${
        isTauriEnv() ? 'px-2 pb-2 pt-1' : 'p-1'
      }`}
    >
      <div className="relative flex-1 min-h-0 w-full overflow-visible">
        <div
          id="fp-main-panel-card"
          className={`relative z-10 h-full w-full rounded-[24px] glass-surface fp-panel-watercolor fp-bezel-panel fp-liquid-panel-card ${
            focusedTasks.some((t) => t.focusStartedAt !== null) ? 'fp-panel-focus-active' : ''
          } p-3 flex flex-col gap-2 overflow-hidden fp-surface-enter`}
        >
        {/* Draggable Companion Stats Header (#101) */}
        <header
          onPointerDown={handleHeaderDrag}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onCollapseCapsule();
          }}
          className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0 select-none"
          title={t.headerTitleTooltip}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!showPetInPanel ? (
              <button
                type="button"
                onClick={() => openSettingsSection('pet')}
                className="w-[42px] h-[42px] rounded-[12px] flex items-center justify-center shrink-0 transition-transform hover:scale-105"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  border: '1px solid var(--fp-border)',
                }}
                title={isZh ? '打开萌宠与外观设置' : 'Open companion & appearance settings'}
                aria-label={isZh ? '打开萌宠与外观设置' : 'Open companion & appearance settings'}
              >
                <FloatPlanLogo size={22} />
              </button>
            ) : (
              <div
                className="w-[42px] h-[42px] rounded-[12px] flex items-center justify-center shrink-0 overflow-visible"
                style={{
                  backgroundColor: 'var(--accent-wash)',
                  border: '1px solid transparent',
                }}
              >
                <CompanionPetButton
                  variant={petVariant}
                  mood={panelPetMood}
                  locale={locale}
                  scenePhase={petScenePhase}
                  growthStage={petGrowthStage}
                  dailyGoalMin={petDailyGoalMin}
                  isFocusing={hasFocusingTask}
                  canResumeFocus={hasPausedTask || Boolean(petRestTaskId)}
                  careState={careEvaluation.state}
                  restRemainingSec={careEvaluation.restRemainingSec}
                  accessory={petAccessory}
                  petName={petName}
                  focusedSec={todayFocusedSec}
                  showBubble={false}
                  bubbleAlign="left"
                  quiet
                  onTakeBreak={handlePetTakeBreak}
                  onSnoozeBreak={handlePetSnoozeBreak}
                  onResumeFocus={handlePetResumeFocus}
                  onOpenSettings={() => openSettingsSection('pet')}
                />
              </div>
            )}

            <div className="min-w-0 flex flex-col">
              <span
                className="font-display text-[13.5px] font-semibold tracking-tight leading-tight whitespace-nowrap truncate"
                style={{ color: 'var(--fp-text)' }}
              >
                {headerDateLabel}
              </span>
              <button
                type="button"
                onClick={() => setRhythmOpen((o) => !o)}
                aria-expanded={rhythmOpen}
                className="-ml-1 mt-0.5 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-mono tabular-nums transition-colors hover:bg-[var(--fp-card-subtle)] w-fit"
                style={{
                  backgroundColor: rhythmOpen ? 'var(--fp-card-subtle)' : 'transparent',
                  color:
                    completedTasks.length > 0 && completedTasks.length === todayTasks.length
                      ? 'var(--fp-emerald)'
                      : 'var(--fp-text-2)',
                }}
                title={
                  dailyCapacity.overloadMin > 0
                    ? isZh
                      ? `今日已完成 ${completedTasks.length}/${todayTasks.length} · 已专注 ${formatFocusedDuration(todayFocusedSec, locale)}（工时超负荷，点击展开看板）`
                      : `Done ${completedTasks.length}/${todayTasks.length} · Focused ${formatFocusedDuration(todayFocusedSec, locale)} (Overload)`
                    : isZh
                      ? `今日已完成 ${completedTasks.length}/${todayTasks.length} · 已专注 ${formatFocusedDuration(todayFocusedSec, locale)}（点击展开看板）`
                      : `Done ${completedTasks.length}/${todayTasks.length} · Focused ${formatFocusedDuration(todayFocusedSec, locale)}`
                }
              >
                <span>
                  {completedTasks.length}/{todayTasks.length}
                </span>
                <span style={{ color: 'var(--fp-text-3)' }}>·</span>
                <span style={{ color: 'var(--fp-text-3)' }}>
                  {formatFocusedDuration(todayFocusedSec, locale)}
                </span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-200 ${rhythmOpen ? 'rotate-180' : ''}`}
                  style={{ color: rhythmOpen ? 'var(--fp-text)' : 'var(--fp-text-3)' }}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                        setShowAmbientPopover((v) => !v);
              }}
              className="relative fp-btn-icon"
              style={{
                backgroundColor: presentationDnd
                  ? 'var(--fp-amber-soft)'
                  : muted
                    ? 'var(--fp-rose-soft)'
                    : showAmbientPopover || ambientState.kind !== 'off'
                      ? 'var(--fp-emerald-soft)'
                      : 'transparent',
                color: presentationDnd
                  ? 'var(--fp-amber)'
                  : muted
                    ? 'var(--fp-rose)'
                    : ambientState.kind !== 'off'
                      ? 'var(--fp-emerald)'
                      : 'var(--fp-text-2)',
              }}
              title={
                muted
                  ? isZh
                    ? '专注氛围与免打扰（提醒已静音）'
                    : 'Ambient & Quiet Mode (Alerts muted)'
                  : isZh
                    ? '专注氛围、提醒静音与投屏免打扰'
                    : 'Ambient sound, quiet mode & DND'
              }
              aria-label={isZh ? '专注氛围与免打扰' : 'Ambient & DND'}
            >
              <Headphones className="w-3.5 h-3.5" />
              {presentationDnd ? (
                <span
                  className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fp-amber)' }}
                />
              ) : muted ? (
                <span
                  className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fp-rose)' }}
                />
              ) : ambientState.kind !== 'off' && !ambientState.mutedByDnd ? (
                <span
                  className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full animate-pulse"
                  style={{ backgroundColor: 'var(--fp-emerald)' }}
                />
              ) : null}
            </button>
            <button
              type="button"
              onClick={handleQuickToggleTheme}
              onContextMenu={(e) => {
                e.preventDefault();
                saveAppearancePrefs({ mode: 'system' });
              }}
              className="relative fp-btn-icon"
              style={{
                color: 'var(--fp-text-2)',
              }}
              title={
                appearanceMode === 'system'
                  ? isZh
                    ? '切换深浅色（当前跟随系统，右键重置）'
                    : 'Toggle theme (Following system)'
                  : isZh
                    ? '切换深浅色（右键恢复跟随系统）'
                    : 'Toggle theme (Right-click for system)'
              }
              aria-label={isZh ? '快速切换亮暗色' : 'Toggle light/dark theme'}
            >
              {isDarkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            {onTogglePin && (
              <button
                type="button"
                data-testid="drawer-pin-toggle"
                onClick={onTogglePin}
                className="relative fp-btn-icon"
                style={{
                  backgroundColor: isPinned ? 'var(--accent-wash)' : 'transparent',
                  color: isPinned ? 'var(--brand-primary)' : 'var(--fp-text-2)',
                }}
                title={
                  isPinned
                    ? (isZh ? '取消图钉（失焦自动收起）' : 'Unpin drawer (auto-collapse on blur)')
                    : (isZh ? '图钉常驻（失焦不收起）' : 'Pin drawer (keep open on blur)')
                }
                aria-label={isPinned ? (isZh ? '取消图钉' : 'Unpin drawer') : (isZh ? '图钉常驻' : 'Pin drawer')}
                aria-pressed={isPinned}
              >
                {isPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              data-testid="collapse-to-ear-btn"
              onClick={() => {
                setFirstActionDone(true);
                if (onCollapseToEar) onCollapseToEar();
                else onCollapseCapsule();
              }}
              className="relative fp-btn-icon"
              style={{ color: 'var(--fp-text-2)' }}
              title={
                onCollapseToEar
                  ? settings.earFocusStripPinned
                    ? (isZh ? '收起为贴边盯紧横条' : 'Collapse to pinned focus strip')
                    : (isZh ? '收起为边缘耳签' : 'Collapse to ear tab')
                  : t.collapseCapsuleTitle
              }
              aria-label={
                onCollapseToEar
                  ? settings.earFocusStripPinned
                    ? (isZh ? '收起为贴边盯紧横条' : 'Collapse to pinned focus strip')
                    : (isZh ? '收起为边缘耳签' : 'Collapse to ear tab')
                  : t.collapseCapsule
              }
            >
              {onCollapseToEar ? (
                dockEdge === 'left' ? (
                  <PanelLeftClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelRightClose className="w-3.5 h-3.5" />
                )
              ) : (
                <Minimize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <span
              aria-hidden="true"
              className="w-px h-3.5 mx-0.5 shrink-0"
              style={{ backgroundColor: 'var(--fp-border-strong)' }}
            />
            <button
              type="button"
              onClick={() => setShowExitRitual(true)}
              className="fp-btn-icon fp-btn-icon-hover-danger"
              style={showExitRitual ? { backgroundColor: 'var(--fp-rose-soft)', color: 'var(--fp-rose)' } : { color: 'var(--fp-text-3)' }}
              title={isZh ? '收工 / 退出' : 'Wrap up & Quit'}
              aria-label={isZh ? '今日收工 / 退出微澜待办' : 'Wrap up & Quit'}
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {presentationDnd && (
          <div
            className="rounded-xl px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 shrink-0"
            style={{
              backgroundColor: 'var(--fp-amber-soft)',
              border: '1px solid var(--fp-amber-border)',
              color: 'var(--fp-amber)',
            }}
          >
            <span className="truncate font-medium">
              {isZh ? '投屏免打扰已开启 · 已静音提醒与环境音' : 'Presentation DND active · Alerts & audio muted'}
            </span>
            {onTogglePresentationDnd && (
              <button
                type="button"
                onClick={onTogglePresentationDnd}
                className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-amber)' }}
              >
                {isZh ? '退出' : 'Exit'}
              </button>
            )}
          </div>
        )}

        {/* Constant 4-Tab Primary Navigation: 任务 / 日历 / 轨迹 / 设置 (#101) */}
        <div
          role="tablist"
          aria-label={isZh ? '主导航' : 'Primary navigation'}
          className="grid grid-cols-4 gap-0.5 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5 shrink-0"
        >
          {(
            [
              { id: 'tasks', label: isZh ? '待办' : 'Todo', icon: ListTodo },
              { id: 'calendar', label: isZh ? '日历' : 'Calendar', icon: Calendar },
              { id: 'trajectory', label: isZh ? '轨迹' : 'Journey', icon: Compass },
              { id: 'settings', label: isZh ? '设置' : 'Settings', icon: SettingsIcon },
            ] as const
          ).map((tab, tabIdx, allTabs) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-tab-id={tab.id}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => {
                  const nextIdx =
                    e.key === 'ArrowRight'
                      ? (tabIdx + 1) % allTabs.length
                      : e.key === 'ArrowLeft'
                        ? (tabIdx - 1 + allTabs.length) % allTabs.length
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? allTabs.length - 1
                            : -1;
                  if (nextIdx !== -1) {
                    e.preventDefault();
                    setActiveTab(allTabs[nextIdx].id);
                    const btns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                    btns?.[nextIdx]?.focus();
                  }
                }}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1 text-[11.5px] transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                    : 'bg-transparent text-[var(--fp-text-3)] font-medium hover:text-[var(--fp-text-2)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Expandable 2-Tile Bento Rhythm Drawer (toggled from Header stats) */}
        <div
          className="fp-accordion shrink-0"
          data-open={rhythmOpen ? 'true' : 'false'}
          inert={!rhythmOpen}
          aria-hidden={!rhythmOpen}
        >
          <div className="space-y-1.5">
            <CapacityBar capacity={dailyCapacity} locale={locale} />
                <div className="grid grid-cols-2 gap-2 pb-0.5">
                  {/* Left Tile: Daily Focused Duration Ring + Rhythm Bars */}
                  <div
                    className="fp-bento-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5"
                    title={isZh ? '今日已专注时长' : 'Focused time today'}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                        {isZh ? '已专注时长' : 'Focused Time'}
                      </span>
                      <span
                        className="text-[11.5px] font-mono font-semibold tabular-nums"
                        style={{ color: 'var(--fp-accent)' }}
                      >
                        {formatFocusedDuration(todayFocusedSec, locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <svg width="42" height="42" viewBox="0 0 44 44" className="-rotate-90 shrink-0">
                        <circle
                          cx="22"
                          cy="22"
                          r="18"
                          fill="none"
                          stroke="var(--fp-border-strong)"
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="22"
                          cy="22"
                          r="18"
                          fill="none"
                          stroke="var(--fp-accent)"
                          strokeWidth="3.8"
                          strokeLinecap="round"
                          strokeDasharray={drawerRingCirc}
                          strokeDashoffset={drawerRingCirc * (1 - Math.max(0.06, ringProgress))}
                          className="transition-[stroke-dashoffset,height,background-color] duration-500"
                        />
                      </svg>
                      <div className="flex-1 flex items-end justify-end gap-1.5 h-9 pr-1">
                        {rhythmBars.map((pct, idx) => (
                          <span
                            key={idx}
                            className="w-[6px] rounded-full transition-[stroke-dashoffset,height,background-color] duration-500"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: 'var(--fp-accent)',
                              opacity: 0.4 + idx * 0.14,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                      {focusMinutes === 0
                        ? isZh
                          ? '开始专注即自动累计'
                          : 'Auto-tracks while focusing'
                        : isZh
                          ? '按自己的节奏稳步累积'
                          : 'Steady pace · no daily cap'}
                    </div>
                  </div>

                  {/* Right Tile: Completed Sprout Constellation (Click to Inspect & Restore) */}
                  <div
                    className="fp-bento-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5"
                    title={isZh ? '已完成看板' : 'Completed board'}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
                        {isZh ? '已专注看板' : 'Done Board'}
                      </span>
                      <span
                        className="text-[11px] font-mono font-semibold tabular-nums"
                        style={{ color: 'var(--fp-emerald)' }}
                      >
                        {isZh ? `${completedTasks.length} 项` : completedTasks.length}
                      </span>
                    </div>

                    {completedTasks.length === 0 ? (
                      <div
                        className="flex-1 flex items-center justify-center text-center text-[11px] leading-snug"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        {isZh ? '完成 1 项即点亮 1 颗嫩芽' : 'Finish a task to light a sprout'}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1 flex-wrap">
                          {completedTasks.slice(0, 8).map((ct) => {
                            const selected = inspectedCompleted?.id === ct.id;
                            return (
                              <button
                                key={ct.id}
                                type="button"
                                onClick={() => setInspectedCompletedId(ct.id)}
                                className="rounded-full p-0.5 transition-transform hover:scale-110"
                                style={{
                                  outline: selected ? '1.5px solid var(--fp-emerald)' : 'none',
                                }}
                                title={ct.title}
                              >
                                <SproutBadge size={18} />
                              </button>
                            );
                          })}
                        </div>
                        {inspectedCompleted && (
                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <span
                              className="text-[11px] truncate"
                              style={{ color: 'var(--fp-text-2)' }}
                              title={inspectedCompleted.title}
                            >
                              {inspectedCompleted.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => void onToggleCompleteWithUndo(inspectedCompleted)}
                              className="shrink-0 p-1 rounded-md hover:bg-[var(--fp-card-subtle)]"
                              style={{ color: 'var(--fp-text-3)' }}
                              title={t.restorePendingTitle}
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {activePeriodicReminder && (
              <div
                className="rounded-[16px] px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  backgroundImage: 'linear-gradient(var(--accent-wash), var(--accent-wash))',
                  border: '1px solid var(--fp-accent-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Coffee className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fp-accent)' }}>
                      {t.periodicLabel(activePeriodicReminder.intervalMin)}
                    </div>
                    <div className="text-xs truncate" style={{ color: 'var(--fp-text)' }}>
                      {activePeriodicReminder.title}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onDismissPeriodic}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--fp-card)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    {t.gotIt}
                  </button>
                  <button
                    type="button"
                    onClick={onSnoozePeriodic}
                    className="rounded-lg px-2 py-1 text-[11px] bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text-2)' }}
                  >
                    {t.snooze10m}
                  </button>
                </div>
              </div>
            )}



            {activeTaskAlert && (
              <div
                className="rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-rose-soft)',
                  border: '1px solid var(--fp-rose-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-rose)' }} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--fp-rose)' }}>
                      {activeTaskAlert.subtitle}
                    </div>
                    <div className="text-xs truncate" style={{ color: 'var(--fp-text)' }}>
                      {activeTaskAlert.title}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {activeTaskAlert.taskId && (
                    <button
                      type="button"
                      onClick={() => onFocusAlertTask(activeTaskAlert.taskId!)}
                      className="rounded-lg px-2 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        color: 'var(--fp-rose)',
                      }}
                    >
                      {t.focusNow}
                    </button>
                  )}
                  {activeTaskAlert.taskId && (
                    <button
                      type="button"
                      onClick={() => onDeferAlertTask(activeTaskAlert.taskId!)}
                      className="rounded-lg px-1.5 py-1 text-[11px] bg-[var(--fp-card-subtle)]"
                      style={{ color: 'var(--fp-text-2)' }}
                    >
                      {t.defer1h}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissTaskAlert}
                    className="shrink-0 rounded-lg px-2 py-1 text-[11px] bg-[var(--fp-card)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {activeTaskAlert.isPreview ? t.closePreview : t.gotIt}
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'tasks' && todoViewMode === 'list' && hasPendingOnboardingTasks(todayTasks) && (
              <div
                className="rounded-[12px] px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  backgroundImage: 'linear-gradient(var(--accent-wash), var(--accent-wash))',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-text)' }} />
                  <span className="text-[11px] truncate font-medium" style={{ color: 'var(--fp-text)' }}>
                    {isZh ? '新手体验 · 勾掉示范任务即可熟悉核心玩法' : 'Starter guide · Check off the sample tasks to explore'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickGuide(true)}
                    className="fp-btn-secondary px-2 py-0.5 text-[11px]"
                  >
                    {isZh ? '速查卡' : 'Guide'}
                  </button>
                  {onClearOnboardingTasks && (
                    <button
                      type="button"
                      onClick={onClearOnboardingTasks}
                      className="fp-btn-ghost px-1.5 py-0.5 text-[11px]"
                    >
                      {isZh ? '清空示例' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'settings' ? (
              <div key="view-settings" className="flex-1 min-h-0 flex flex-col fp-view-switch">
                <React.Suspense fallback={null}>
                  <SettingsDrawer
                    embedded
                    locale={locale}
                    settings={settings}
                    backupStatus={backupStatus}
                    logicalToday={logicalToday}
                    presentationDnd={presentationDnd}
                    onTogglePresentationDnd={onTogglePresentationDnd}
                    onSaveSettings={onSaveSettings}
                    onImported={onRefresh}
                    onPreviewPeriodic={onPreviewPeriodic}
                    onPreviewTaskAlert={onPreviewTaskAlert}
                    onOpenQuickGuide={() => setShowQuickGuide(true)}
                    activePreviewTaskTitle={focusedTasks[0]?.title ?? pendingTasks[0]?.title}
                    initialSection={settingsJump.section}
                    initialSectionNonce={settingsJump.nonce}
                  />
                </React.Suspense>
              </div>
            ) : activeTab === 'calendar' ? (
              <div key="view-calendar" className="flex-1 min-h-0 flex flex-col fp-view-switch">
                <React.Suspense fallback={null}>
                  <CalendarView
                    tasks={calendarTasks}
                    logicalToday={logicalToday}
                    locale={locale}
                    sortMode={settings.sortMode}
                    dailyCapacityMin={settings.dailyCapacityMin}
                    respectCnHolidays={Boolean(settings.respectCnHolidays)}
                    onSelectedDateChange={setCalendarSelectedDate}
                    onToggleComplete={(tk) => void onToggleCompleteWithUndo(tk)}
                    onRestoreTask={(tk) =>
                      void api
                        .setTaskCompleted(tk.id, false)
                        .then(onRefresh)
                        .catch((err) => onReportError?.(err))
                    }
                    onToggleFocus={(id) => void onToggleFocus(id)}
                    onEditTask={openFutureTaskEditor}
                    onRefresh={onRefresh}
                  />
                </React.Suspense>
              </div>
            ) : activeTab === 'trajectory' ? (
              <div key="view-trajectory" className="flex-1 min-h-0 flex flex-col fp-view-switch">
                <React.Suspense fallback={null}>
                  <TrajectoryView
                    tasks={trajectoryTasks}
                    logicalToday={logicalToday}
                    rolloverHour={settings.rolloverHour}
                    locale={locale}
                    aiActivityCount={aiActivities.length}
                    aiActivities={aiActivities}
                  />
                </React.Suspense>
              </div>
            ) : (
              <div key="view-today" className="flex-1 min-h-0 flex flex-col gap-2 fp-view-switch">
                {/* Existing-user 15s upgrade notice */}
                {todoViewMode === 'list' && showUpgradeNotice && (
                  <div
                    data-testid="v3-upgrade-notice"
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--fp-accent-border)] bg-[var(--fp-card)] px-2.5 py-1.5 text-[11px] shrink-0"
                  >
                    <span className="min-w-0 truncate text-[var(--fp-text-2)]">
                      {isZh
                        ? '新版已切换为贴边耳签与抽屉，失焦自动收起'
                        : 'New: edge ear tab & auto-collapsing drawer'}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {onTogglePin && !isPinned && (
                        <button
                          type="button"
                          onClick={() => {
                            onTogglePin();
                            markV3UpgradeNoticeDismissed();
                            setUpgradeNoticeDismissed(true);
                          }}
                          className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 font-medium text-[var(--fp-accent)] hover:opacity-90"
                        >
                          {isZh ? '图钉锁定' : 'Pin'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          markV3UpgradeNoticeDismissed();
                          setUpgradeNoticeDismissed(true);
                        }}
                        className="rounded-md p-0.5 text-[var(--fp-text-3)] hover:bg-[var(--fp-card-subtle)]"
                        aria-label={isZh ? '关闭提示' : 'Dismiss'}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {/* First-launch Minimal vs Static Companion choice */}
                {todoViewMode === 'list' && !styleChoiceDismissed && (
                  <div
                    data-testid="first-style-choice"
                    className="fp-bento-card rounded-2xl p-2.5 space-y-2 shrink-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-[var(--fp-text)]">
                        {isZh ? '选择你的陪伴风格（随时可在设置更改）' : 'Pick your companion style (changeable anytime)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          markFirstStyleChoiceDismissed();
                          setStyleChoiceDismissed(true);
                        }}
                        className="p-0.5 rounded-md text-[var(--fp-text-3)] hover:bg-[var(--fp-card-subtle)]"
                        aria-label={isZh ? '跳过' : 'Skip'}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          saveAppearancePrefs({ petMode: 'off', petActivity: 'quiet' });
                          markFirstStyleChoiceDismissed();
                          setStyleChoiceDismissed(true);
                        }}
                        className="flex items-center gap-2 rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--fp-card-hover)]"
                      >
                        <FloatPlanLogo size={22} />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-[var(--fp-text)]">
                            {isZh ? '极简纯粹' : 'Minimal'}
                          </div>
                          <div className="text-[10px] text-[var(--fp-text-3)] truncate">
                            {isZh ? '专注零装饰' : 'Zero distraction'}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          saveAppearancePrefs({ petMode: 'panel', petActivity: 'quiet' });
                          markFirstStyleChoiceDismissed();
                          setStyleChoiceDismissed(true);
                        }}
                        className="flex items-center gap-2 rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--fp-card-hover)]"
                      >
                        <CompanionPetVisual
                          variant="dewdrop"
                          mood="idle"
                          scenePhase={petScenePhase}
                          growthStage={petGrowthStage}
                          size={38}
                          quiet
                        />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-[var(--fp-text)]">
                            {isZh ? '绘本陪伴' : 'Storybook Pet'}
                          </div>
                          <div className="text-[10px] text-[var(--fp-text-3)] truncate">
                            {isZh ? '青团 · 水彩小肥啾' : 'Pip · Watercolor Tit'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* Today / Inbox Sub-Switch (list mode only) + Inline Search + List/Matrix Toggle */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {todoViewMode === 'list' && (
                    <div
                      className="inline-flex h-[28px] shrink-0 items-center rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5"
                      role="tablist"
                      aria-label={isZh ? '清单切换' : 'List switcher'}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={taskSubView === 'today'}
                        onClick={() => handleSelectTaskSubView('today')}
                        className={`inline-flex h-full items-center gap-1 rounded-lg px-2 text-[11px] transition-colors whitespace-nowrap ${
                          taskSubView === 'today'
                            ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                            : 'text-[var(--fp-text-3)] font-medium hover:text-[var(--fp-text-2)]'
                        }`}
                      >
                        <span>{isZh ? '今日' : 'Today'}</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-75">
                          {pendingTasks.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={taskSubView === 'inbox'}
                        onClick={() => handleSelectTaskSubView('inbox')}
                        className={`inline-flex h-full items-center gap-1 rounded-lg px-2 text-[11px] transition-colors whitespace-nowrap ${
                          taskSubView === 'inbox'
                            ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                            : 'text-[var(--fp-text-3)] font-medium hover:text-[var(--fp-text-2)]'
                        }`}
                      >
                        <Inbox className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{isZh ? '收集箱' : 'Inbox'}</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-75">
                          {inboxTasks.filter((tk) => !tk.deletedAt && tk.status === 'pending').length}
                        </span>
                      </button>
                    </div>
                  )}
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--fp-text-3)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (isSearchImeEvent(e)) return;
                        if (e.key === 'Escape' && searchQuery) {
                          e.stopPropagation();
                          setSearchQuery('');
                        }
                      }}
                      {...searchImeProps}
                      placeholder={isZh ? '搜索待办…' : 'Search…'}
                      aria-label={isZh ? '搜索待办' : 'Search tasks'}
                      className={`h-[28px] w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] pl-6 ${searchQuery ? 'pr-6' : 'pr-2'} text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:border-[var(--brand-primary)] focus:bg-[var(--fp-card)] focus:outline-none`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={isZh ? '清除搜索' : 'Clear search'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--fp-text-3)] hover:bg-[var(--fp-card-hover)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div
                    data-testid="todo-view-mode-toggle"
                    role="group"
                    aria-label={isZh ? '视图模式' : 'View mode'}
                    className="inline-flex h-[28px] shrink-0 items-center rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={todoViewMode === 'list'}
                      aria-label={isZh ? '清单视图' : 'List view'}
                      onClick={() => handleChangeTodoViewMode('list')}
                      title={isZh ? '清单视图' : 'List view'}
                      className={`inline-flex h-full items-center ${todoViewMode === 'list' ? 'px-1.5' : 'gap-1 px-1.5'} rounded-lg text-[11px] transition-colors whitespace-nowrap ${
                        todoViewMode === 'list'
                          ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                          : 'text-[var(--fp-text-3)] font-medium hover:text-[var(--fp-text-2)]'
                      }`}
                    >
                      <List className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className={todoViewMode === 'list' ? 'sr-only' : ''}>
                        {isZh ? '清单' : 'List'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={todoViewMode === 'matrix'}
                      aria-label={isZh ? '四象限矩阵' : 'Eisenhower matrix'}
                      onClick={() => handleChangeTodoViewMode('matrix')}
                      title={isZh ? '四象限矩阵' : 'Eisenhower matrix'}
                      className={`inline-flex h-full items-center ${todoViewMode === 'list' ? 'px-1.5' : 'gap-1 px-1.5'} rounded-lg text-[11px] transition-colors whitespace-nowrap ${
                        todoViewMode === 'matrix'
                          ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                          : 'text-[var(--fp-text-3)] font-medium hover:text-[var(--fp-text-2)]'
                      }`}
                    >
                      <LayoutGrid className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className={todoViewMode === 'list' ? 'sr-only' : ''}>
                        {isZh ? '四象限' : 'Matrix'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Clickable #tag Filter Strip */}
                {(availableTags.length > 0 || activeTagFilter) && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 shrink-0">
                    {availableTags.map((tag) => {
                      const active = activeTagFilter === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setActiveTagFilter((cur) => (cur === tag ? null : tag))}
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] transition-colors ${
                            active
                              ? 'border-[var(--brand-primary)] bg-[var(--accent-wash)] text-[var(--brand-text)]'
                              : 'border-transparent bg-[var(--fp-card-subtle)] text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)]'
                          }`}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                    {activeTagFilter && (
                      <button
                        type="button"
                        onClick={() => setActiveTagFilter(null)}
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
                      >
                        {isZh ? '清除筛选' : 'Clear'}
                      </button>
                    )}
                  </div>
                )}

                {/* Inline Search Results View */}
                {searchQuery.trim() && (
                  <div
                    data-testid="search-results-panel"
                    className="flex-1 min-h-0 overflow-y-auto fp-bento-card rounded-2xl p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10.5px] text-[var(--fp-text-3)] px-1">
                      <span>
                        {searchResults === null
                          ? (isZh ? '搜索中…' : 'Searching…')
                          : isZh
                            ? `找到 ${searchResults.length} 项匹配`
                            : `${searchResults.length} matched`}
                      </span>
                    </div>
                    {searchResults && searchResults.length === 0 ? (
                      <div className="py-6 text-center text-[11px] text-[var(--fp-text-3)]">
                        {isZh ? '没有找到匹配的任务' : 'No matching tasks'}
                      </div>
                    ) : (
                      (searchResults ?? []).map((item) => {
                        const isInbox = item.scheduledDate === '';
                        const isDone = item.status === 'completed';
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)] transition-colors px-2.5 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className={`truncate text-[12.5px] font-medium ${isDone ? 'line-through text-[var(--fp-text-3)]' : 'text-[var(--fp-text)]'}`}>
                                {item.title}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--fp-text-3)]">
                                <span>
                                  {isDone
                                    ? (isZh ? '已完成' : 'Done')
                                    : isInbox
                                      ? (isZh ? '收集箱' : 'Inbox')
                                      : item.scheduledDate}
                                </span>
                                {(item.tags ?? []).map((tg) => (
                                  <span key={tg} className="text-[var(--fp-violet)]">#{tg}</span>
                                ))}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {!isDone && isInbox && onMoveTaskToToday && (
                                <button
                                  type="button"
                                  onClick={() => void onMoveTaskToToday(item.id)}
                                  className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)]"
                                >
                                  {isZh ? '移入今日' : 'Today'}
                                </button>
                              )}
                              {!isDone && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleFocusLinked(item.id)}
                                  className="rounded-md p-1 text-[var(--fp-text-2)] hover:bg-[var(--fp-card)]"
                                  title={isZh ? '开始专注' : 'Focus'}
                                >
                                  <Play className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCompleteLinked(item)}
                                className="rounded-md p-1 text-[var(--fp-emerald)] hover:bg-[var(--fp-card)]"
                                title={isDone ? (isZh ? '恢复' : 'Reopen') : (isZh ? '完成' : 'Complete')}
                              >
                                <Check className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {!searchQuery.trim() && todoViewMode === 'list' && taskSubView === 'inbox' && (
                  <div
                    data-testid="inbox-list-panel"
                    className="flex-1 min-h-0 overflow-y-auto fp-scroll pr-0.5 pb-3"
                  >
                    {filteredInboxTasks.length === 0 ? (
                      <div className="fp-bento-card rounded-2xl flex flex-col items-center justify-center py-8 px-4 gap-2.5 text-center">
                        {showPetInPanel ? (
                          <CompanionPetVisual
                            variant={petVariant}
                            mood="idle"
                            scenePhase={petScenePhase}
                            growthStage={petGrowthStage}
                            size={64}
                            quiet
                          />
                        ) : (
                          <Inbox className="h-6 w-6 text-[var(--fp-text-3)] opacity-60" />
                        )}
                        <div className="text-[12px] font-medium text-[var(--fp-text-2)]">
                          {activeTagFilter
                            ? (isZh ? `收集箱中没有 #${activeTagFilter} 的事项` : `No inbox items with #${activeTagFilter}`)
                            : (isZh ? '收集箱是空的' : 'Inbox is empty')}
                        </div>
                        <div className="text-[11px] text-[var(--fp-text-3)]">
                          {isZh ? '在底部直接记下灵光一闪，不会被计入过期' : 'Jot quick ideas below — never marked overdue'}
                        </div>
                      </div>
                    ) : (
                      <div className="fp-bento-card rounded-2xl p-2.5 space-y-1.5">
                        {filteredInboxTasks.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            locale={locale}
                            logicalToday={logicalToday}
                            sortMode={settings.sortMode}
                            isEditing={editingTaskId === task.id}
                            editDraft={editDraft}
                            isSubtasksExpanded={expandedSubtaskIds.has(task.id)}
                            subtaskDraft={subtaskDrafts[task.id] ?? ''}
                            copied={copiedTaskId === task.id}
                            aiHighlighted={aiHighlightedTaskIds.has(task.id)}
                            landingHighlighted={recentlyMovedIds.has(task.id)}
                            onDragStart={() => {}}
                            onDrop={() => {}}
                            onToggleComplete={(tk) => void handleCompleteLinked(tk)}
                            onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                            onDefer1h={() => void handleDeferTaskWithUndo(task, '+1h')}
                            onMoveTomorrow={() => void handleDeferTaskWithUndo(task, 'tomorrow')}
                            onCopyTask={(tk) => void handleCopyTask(tk)}
                            onOpenEditor={openTaskEditor}
                            onChangeEditDraft={setEditDraft}
                            onCancelEdit={() => {
                              savedEditDraftsRef.current.delete(task.id);
                              setEditingTaskId(null);
                            }}
                            onSaveEdit={(tk) => void handleSaveTaskEdit(tk)}
                            onToggleSubtaskDrawer={toggleSubtaskDrawer}
                            onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                            onRenameSubtask={async (subId, nextTitle) => {
                              try {
                                await api.renameSubtask(subId, nextTitle);
                                await onRefresh();
                              } catch (err) {
                                onReportError?.(err);
                              }
                            }}
                            onReorderSubtasks={(taskId, orderedIds) => void onReorderSubtasks(taskId, orderedIds)}
                            onDeleteSubtask={(subId) => void handleDeleteSubtaskWithUndo(task, subId)}
                            onChangeSubtaskDraft={(id, val) =>
                              setSubtaskDrafts((prev) => ({ ...prev, [id]: val }))
                            }
                            onAddSubtask={(id) => void handleAddSubtask(id)}
                            onSoftDelete={(tk) => {
                              void onSoftDeleteWithUndo(tk).then(stabilizeTaskListScroll);
                            }}
                            onRenameTitle={handleRenameTaskTitle}
                            onWheelEstimate={onUpdateEstimate}
                            onClickTag={(tg) => setActiveTagFilter((cur) => (cur === tg ? null : tg))}
                            onMoveToToday={
                              onMoveTaskToToday
                                ? (id) => void onMoveTaskToToday(id)
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {urgentAlertTask && !activeTaskAlert && (
                  <div
                    className="rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shrink-0"
                    style={{
                      backgroundColor: 'var(--fp-rose-soft)',
                      border: '1px solid var(--fp-rose-border)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-rose)' }} />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium" style={{ color: 'var(--fp-rose)' }}>
                          {isTaskOverdue(urgentAlertTask) ? t.taskOverdue : t.taskDueSoon}
                          {urgentPendingCount > 1
                            ? isZh
                              ? `（共 ${urgentPendingCount} 项）`
                              : ` (${urgentPendingCount} total)`
                            : ''}
                        </div>
                        <div className="text-xs truncate" style={{ color: 'var(--fp-text)' }}>
                          {urgentAlertTask.title}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleFocus(urgentAlertTask.id)}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-rose)',
                        }}
                      >
                        {t.focusNow}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeferTaskWithUndo(urgentAlertTask, '+1h')}
                        className="fp-hit-target rounded-lg px-2 py-1 text-[11px] bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-2)' }}
                      >
                        {t.defer1h}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDismissedUrgentIds((prev) => {
                            const next = new Set(prev);
                            next.add(urgentAlertTask.id);
                            return next;
                          })
                        }
                        className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
                        style={{ color: 'var(--fp-text-3)' }}
                        title={isZh ? '暂时收起此提醒' : 'Dismiss alert'}
                        aria-label={isZh ? '暂时收起此提醒' : 'Dismiss alert'}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                {!searchQuery.trim() && (todoViewMode === 'matrix' || taskSubView === 'today') && (
                <>
                <RolloverBanner
                  rolloverTasks={rolloverTasks}
                  logicalToday={logicalToday}
                  locale={locale}
                  onMoveAll={() =>
                    void api
                      .rolloverTasks(
                        'move_all',
                        rolloverTasks.map((rt) => rt.id),
                        logicalToday,
                      )
                      .then(onRefresh)
                      .catch((err) => onReportError?.(err))
                  }
                  onMoveAllToInbox={() =>
                    void api
                      .rolloverTasks(
                        'move_to_inbox',
                        rolloverTasks.map((rt) => rt.id),
                        logicalToday,
                      )
                      .then(onRefresh)
                      .catch((err) => onReportError?.(err))
                  }
                  onAbandonAll={() =>
                    void api
                      .rolloverTasks(
                        'abandon_all',
                        rolloverTasks.map((rt) => rt.id),
                        logicalToday,
                      )
                      .then(onRefresh)
                      .catch((err) => onReportError?.(err))
                  }
                  onMoveOneToToday={(id) =>
                    void api
                      .rolloverTasks('move_all', [id], logicalToday)
                      .then(onRefresh)
                      .catch((err) => onReportError?.(err))
                  }
                  onMoveOneToInbox={(id) =>
                    void (onMoveTaskToInbox
                      ? onMoveTaskToInbox(id)
                      : api.rolloverTasks('move_to_inbox', [id], logicalToday).then(onRefresh))
                      .catch((err) => onReportError?.(err))
                  }
                  onRescheduleOne={(id, date) =>
                    void (onRescheduleTask
                      ? onRescheduleTask(id, date)
                      : api.updateTask({ id, scheduledDate: date }).then(onRefresh))
                      .catch((err) => onReportError?.(err))
                  }
                  onAbandonOne={(id) =>
                    void api
                      .rolloverTasks('abandon_all', [id], logicalToday)
                      .then(onRefresh)
                      .catch((err) => onReportError?.(err))
                  }
                />

                <FocusedStrip
                  focusedTasks={focusedTasks}
                  locale={locale}
                  collapsed={focusStripCollapsed}
                  highlightedTaskIds={combinedHighlightedIds}
                  onToggleCollapse={() => setFocusStripCollapsed((c) => !c)}
                  onCollapseToCompanion={onCollapseToEar}
                  companionLabel={
                    settings.earFocusStripPinned
                      ? (isZh ? '回盯紧条' : 'Focus Strip')
                      : (isZh ? '收至耳签' : 'Ear Tab')
                  }
                  onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                  onToggleComplete={(task) => void handleCompleteLinked(task)}
                  onStopFocus={(id) => void handleStopFocusLinked(id)}
                  onDelete={(task) => void onSoftDeleteWithUndo(task)}
                  onSetFocusState={(id, st) => void onSetFocusState(id, st)}
                  onJumpToSource={(id) => void onJumpToSource(id)}
                  onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                  onAddSubtask={async (taskId, title) => {
                    try {
                      await api.addSubtask(taskId, title);
                      await onRefresh();
                    } catch (err) {
                      onReportError?.(err);
                    }
                  }}
                />

                {todoViewMode === 'matrix' ? (
                  <EisenhowerMatrixView
                    tasks={matrixTasks}
                    completedTasks={matrixScope === 'today' ? completedTasks : []}
                    scope={matrixScope}
                    sortMode={settings.sortMode}
                    locale={locale}
                    logicalToday={logicalToday}
                    onChangeScope={handleChangeMatrixScope}
                    onToggleComplete={(tk) => void handleCompleteLinked(tk)}
                    onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                    onChangePriority={handleChangeTaskPriority}
                    onQuickCreateInQuadrant={handleQuickCreateInQuadrant}
                    onOpenEditTask={openFutureTaskEditor}
                    isDemoFullscreen={isWebDemoHost ? demoFullscreen : undefined}
                    onToggleDemoFullscreen={
                      isWebDemoHost
                        ? () => {
                            window.dispatchEvent(new CustomEvent('floatplan-demo-toggle-fullscreen'));
                          }
                        : undefined
                    }
                    renderFullTaskCard={(task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        locale={locale}
                        logicalToday={logicalToday}
                        sortMode={settings.sortMode}
                        isEditing={editingTaskId === task.id}
                        editDraft={editDraft}
                        isSubtasksExpanded={expandedSubtaskIds.has(task.id)}
                        subtaskDraft={subtaskDrafts[task.id] ?? ''}
                        copied={copiedTaskId === task.id}
                        aiHighlighted={aiHighlightedTaskIds.has(task.id)}
                        landingHighlighted={recentlyMovedIds.has(task.id)}
                        onDragStart={() => {}}
                        onDrop={() => {}}
                        onToggleComplete={(tk) => void handleCompleteLinked(tk)}
                        onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                        onAddToFocusQueue={(id) => void handleAddToFocusQueueLinked(id)}
                        onDefer1h={() => void handleDeferTaskWithUndo(task, '+1h')}
                        onMoveTomorrow={() => void handleDeferTaskWithUndo(task, 'tomorrow')}
                        onCopyTask={(tk) => void handleCopyTask(tk)}
                        onOpenEditor={openTaskEditor}
                        onChangeEditDraft={setEditDraft}
                        onCancelEdit={() => {
                          savedEditDraftsRef.current.delete(task.id);
                          setEditingTaskId(null);
                        }}
                        onSaveEdit={(tk) => void handleSaveTaskEdit(tk)}
                        onToggleSubtaskDrawer={toggleSubtaskDrawer}
                        onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                        onRenameSubtask={async (subId, nextTitle) => {
                          try {
                            await api.renameSubtask(subId, nextTitle);
                            await onRefresh();
                          } catch (err) {
                            onReportError?.(err);
                          }
                        }}
                        onReorderSubtasks={(taskId, orderedIds) => void onReorderSubtasks(taskId, orderedIds)}
                        onDeleteSubtask={(subId) => void handleDeleteSubtaskWithUndo(task, subId)}
                        onChangeSubtaskDraft={(id, val) =>
                          setSubtaskDrafts((prev) => ({ ...prev, [id]: val }))
                        }
                        onAddSubtask={(id) => void handleAddSubtask(id)}
                        onSoftDelete={(tk) => {
                          void onSoftDeleteWithUndo(tk).then(stabilizeTaskListScroll);
                        }}
                        onRenameTitle={handleRenameTaskTitle}
                        onWheelEstimate={onUpdateEstimate}
                        onClickTag={(tg) => setActiveTagFilter((cur) => (cur === tg ? null : tg))}
                        onMoveToToday={
                          task.scheduledDate === '' && onMoveTaskToToday
                            ? (id) => void onMoveTaskToToday(id)
                            : undefined
                        }
                      />
                    )}
                  />
                ) : (
                <>
                {focusedTasks.length === 0 && relayCandidate && queuedTasks.some((q) => q.id === relayCandidate.id) && (
                  <div
                    onMouseEnter={() => setRelayPaused(true)}
                    onMouseLeave={() => setRelayPaused(false)}
                    className="rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter"
                    style={{
                      backgroundColor: 'var(--fp-emerald-soft)',
                      border: '1px solid var(--fp-emerald-border)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <SproutBadge size={16} />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium" style={{ color: 'var(--fp-emerald)' }}>
                          {isZh ? '刚完成 1 项 · 顺手开始下一件？' : 'Done! Start the next one?'}
                        </div>
                        <div className="text-xs font-medium truncate" style={{ color: 'var(--fp-text)' }}>
                          {relayCandidate.title}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleFocusLinked(relayCandidate.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-accent)',
                          border: '1px solid var(--fp-accent-border)',
                        }}
                      >
                        <Play className="w-2.5 h-2.5" />
                        <span>{isZh ? '立即开始' : 'Start'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRelayCandidate(null)}
                        className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-3)' }}
                        aria-label="Dismiss relay"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Scrollable Queued Task List (Next — zero duplication with FocusedStrip) + Collapsible Completed */}
                <div
                  ref={taskListScrollRef}
                  className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden fp-scroll space-y-2 pr-0.5 pb-3"
                >
                  {queuedTasks.length > 0 && (
                    <div
                      className="flex items-center justify-between px-1 pt-1 pb-0.5"
                    >
                      <span className="fp-section-label">
                        {focusedTasks.length > 0
                          ? isZh
                            ? `接下来 · ${queuedTasks.length}`
                            : `Next · ${queuedTasks.length}`
                          : isZh
                            ? `待办 · ${queuedTasks.length}`
                            : `Queue · ${queuedTasks.length}`}
                      </span>
                      <div
                        className="inline-flex items-center gap-0.5"
                        role="group"
                        aria-label={isZh ? '排序方式' : 'Sort mode'}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (settings.sortMode !== 'smart') toggleSortMode();
                          }}
                          className="fp-hit-target w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors hover:bg-[var(--fp-card-subtle)]"
                          style={{
                            backgroundColor: settings.sortMode === 'smart' ? 'var(--fp-card-subtle)' : 'transparent',
                            color: settings.sortMode === 'smart' ? 'var(--fp-text)' : 'var(--fp-text-3)',
                          }}
                          title={isZh ? '智能排序（按截止时间与优先级自动排布）' : 'Smart sort (by urgency & priority)'}
                          aria-label={isZh ? '智能排序' : 'Smart sort'}
                          aria-pressed={settings.sortMode === 'smart'}
                        >
                          <Sparkles className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (settings.sortMode !== 'manual') toggleSortMode();
                          }}
                          className="fp-hit-target w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors hover:bg-[var(--fp-card-subtle)]"
                          style={{
                            backgroundColor: settings.sortMode === 'manual' ? 'var(--fp-card-subtle)' : 'transparent',
                            color: settings.sortMode === 'manual' ? 'var(--fp-text)' : 'var(--fp-text-3)',
                          }}
                          title={isZh ? '手动排序（支持拖拽或上移/下移调整顺序）' : 'Manual sort (drag or move up/down)'}
                          aria-label={isZh ? '手动排序' : 'Manual sort'}
                          aria-pressed={settings.sortMode === 'manual'}
                        >
                          <ArrowDownUp className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {queuedTasks.length === 0 ? (
                    focusedTasks.length === 0 ? (
                      completedTasks.length > 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 gap-2.5 fp-surface-enter">
                          <SunriseEmptyIllustration />
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--fp-emerald-soft)',
                              border: '1px solid var(--fp-emerald-border)',
                              color: 'var(--fp-emerald)',
                            }}
                          >
                            <SproutBadge size={15} />
                            {isZh ? `今日清空 · 已完成 ${completedTasks.length} 项` : `All Clear · ${completedTasks.length} done`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab('trajectory')}
                            className="text-[11px] px-2.5 py-1 rounded-lg transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: 'var(--fp-accent-soft)',
                              color: 'var(--fp-accent)',
                            }}
                          >
                            {isZh ? '去「轨迹」看今日微澜回声 →' : 'View today in Trajectory →'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center py-5 px-3 gap-3 fp-surface-enter">
                          <div className="flex items-center justify-center">
                            {showPetInPanel ? (
                              <CompanionPetVisual
                                variant={petVariant}
                                mood="idle"
                                scenePhase={petScenePhase}
                                growthStage={petGrowthStage}
                                size={68}
                                quiet
                              />
                            ) : (
                              <SunriseEmptyIllustration />
                            )}
                          </div>
                          <div className="text-center space-y-0.5">
                            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--fp-text)' }}>
                              {isZh ? '轻记一件当下要做的事，开启今日微澜' : 'Jot down one thing to start your calm focus'}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--fp-text-3)' }}>
                              {isZh ? '点下方示例可直接试填，回车即可创建并自动识别时间与周期' : 'Tap an example below to try smart parsing right away'}
                            </div>
                          </div>
                          <div className="w-full space-y-1.5 max-w-[328px]">
                            {(isZh
                              ? [
                                  'P0 18:00 完成今日核心方案 1h',
                                  '工作日 写工作日报 15m',
                                  '明天9点 复盘本周进度',
                                ]
                              : [
                                  'P0 18:00 Finish core proposal 1h',
                                  'weekdays Daily standup notes 15m',
                                  'tomorrow 9:00 Weekly review',
                                ]
                            ).map((sample) => (
                              <button
                                key={sample}
                                type="button"
                                onClick={() => {
                                  setInlinePrefill({ text: sample, nonce: Date.now() });
                                  window.setTimeout(() => captureInputRef.current?.focus(), 20);
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-[var(--fp-card-hover)]"
                                style={{
                                  backgroundColor: 'var(--fp-card-subtle)',
                                  border: '1px solid var(--fp-border)',
                                  color: 'var(--fp-text-2)',
                                }}
                              >
                                <span className="truncate">{sample}</span>
                                <span className="shrink-0 text-[11px]" style={{ color: 'var(--fp-accent)' }}>
                                  {isZh ? '试填' : 'Try'}
                                </span>
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            {onReplayOnboardingTasks && (
                              <button
                                type="button"
                                onClick={onReplayOnboardingTasks}
                                className="rounded-lg px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--fp-emerald-soft)',
                                  border: '1px solid var(--fp-emerald-border)',
                                  color: 'var(--fp-emerald)',
                                }}
                              >
                                {isZh
                                  ? `体验 ${getOnboardingSeeds(locale).length} 条示范任务`
                                  : `Load ${getOnboardingSeeds(locale).length} Starter Tasks`}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowQuickGuide(true)}
                              className="rounded-lg px-2.5 py-1 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
                              style={{
                                border: '1px solid var(--fp-border)',
                                color: 'var(--fp-text-2)',
                              }}
                            >
                              {isZh ? '30 秒速查卡' : '30s Quick Guide'}
                            </button>
                          </div>
                        </div>
                      )
                    ) : (
                      <div
                        className="rounded-2xl px-3 py-4 text-center text-[11px]"
                        style={{
                          backgroundColor: 'var(--fp-card-subtle)',
                          border: '1px dashed var(--fp-border)',
                          color: 'var(--fp-text-3)',
                        }}
                      >
                        {isZh
                          ? '今日待办均已进入上方专注区，安心推进即可'
                          : 'All pending tasks are in Focus above'}
                      </div>
                    )
                  ) : (
                    <div className="fp-bento-card rounded-2xl p-2.5 space-y-1.5">
                      {queuedTasks.map((task, qIdx) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          locale={locale}
                          logicalToday={logicalToday}
                          sortMode={settings.sortMode}
                          isEditing={editingTaskId === task.id}
                          editDraft={editDraft}
                          isSubtasksExpanded={expandedSubtaskIds.has(task.id)}
                          subtaskDraft={subtaskDrafts[task.id] ?? ''}
                          copied={copiedTaskId === task.id}
                          aiHighlighted={aiHighlightedTaskIds.has(task.id)}
                          landingHighlighted={recentlyMovedIds.has(task.id)}
                          canMoveUp={qIdx > 0}
                          canMoveDown={qIdx < queuedTasks.length - 1}
                          onMoveUp={() => void handleManualStep(task.id, -1)}
                          onMoveDown={() => void handleManualStep(task.id, 1)}
                          onDragStart={() => setDraggedId(task.id)}
                          onDrop={() => void handleManualDrop(task.id)}
                          onToggleComplete={(tk) => void handleCompleteLinked(tk)}
                          onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                          onAddToFocusQueue={(id) => void handleAddToFocusQueueLinked(id)}
                          onDefer1h={() => void handleDeferTaskWithUndo(task, '+1h')}
                          onMoveTomorrow={() => void handleDeferTaskWithUndo(task, 'tomorrow')}
                          onCopyTask={(tk) => void handleCopyTask(tk)}
                          onOpenEditor={openTaskEditor}
                          onChangeEditDraft={setEditDraft}
                          onCancelEdit={() => {
                            savedEditDraftsRef.current.delete(task.id);
                            setEditingTaskId(null);
                          }}
                          onSaveEdit={(tk) => void handleSaveTaskEdit(tk)}
                          onToggleSubtaskDrawer={toggleSubtaskDrawer}
                          onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                          onRenameSubtask={async (subId, nextTitle) => {
                            try {
                              await api.renameSubtask(subId, nextTitle);
                              await onRefresh();
                            } catch (err) {
                              onReportError?.(err);
                            }
                          }}
                          onReorderSubtasks={(taskId, orderedIds) => void onReorderSubtasks(taskId, orderedIds)}
                          onDeleteSubtask={(subId) => void handleDeleteSubtaskWithUndo(task, subId)}
                          onChangeSubtaskDraft={(id, val) =>
                            setSubtaskDrafts((prev) => ({ ...prev, [id]: val }))
                          }
                          onAddSubtask={(id) => void handleAddSubtask(id)}
                          onSoftDelete={(tk) => {
                            void onSoftDeleteWithUndo(tk).then(stabilizeTaskListScroll);
                          }}
                          onRenameTitle={handleRenameTaskTitle}
                          onWheelEstimate={onUpdateEstimate}
                          onClickTag={(tg) => setActiveTagFilter((cur) => (cur === tg ? null : tg))}
                        />
                      ))}
                    </div>
                  )}

                  {upcomingGroups.length > 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setUpcomingListOpen((o) => !o)}
                        className="w-full flex items-center justify-between rounded-xl px-2 py-1.5 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-2)' }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {upcomingListOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <CalendarClock className="w-3.5 h-3.5" style={{ color: 'var(--fp-accent)' }} />
                          <span className="fp-section-label">
                            {isZh
                              ? `未来 7 天 · ${totalUpcomingCount}`
                              : `Upcoming 7d · ${totalUpcomingCount}`}
                          </span>
                        </span>
                      </button>

                      <div
                        className="fp-disclosure"
                        data-open={upcomingListOpen ? 'true' : 'false'}
                        inert={!upcomingListOpen}
                        aria-hidden={!upcomingListOpen}
                      >
                        <div className="fp-disclosure-inner">
                        <div className="mt-1.5 space-y-2 pl-1">
                          {upcomingGroups.map((group) => (
                            <div key={group.dateStr} className="space-y-1">
                              <div
                                className="px-1 text-[11px] font-medium"
                                style={{ color: 'var(--fp-text-3)' }}
                              >
                                {group.label}
                              </div>
                              {group.realTasks.map((ut) => {
                                const timeLabel = formatDueTime(ut.startAt ?? ut.dueAt);
                                return (
                                  <div
                                    key={ut.id}
                                    className="group/upcoming flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors"
                                    style={{
                                      backgroundColor: 'var(--fp-card-subtle)',
                                      border: '1px solid var(--fp-border)',
                                    }}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void onToggleCompleteWithUndo(ut);
                                        }}
                                        className="fp-hit-target w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors hover:border-[var(--fp-emerald)]"
                                        style={{ borderColor: 'var(--fp-border-strong)' }}
                                        title={isZh ? '标记完成' : 'Complete'}
                                        aria-label={isZh ? `完成任务：${ut.title}` : `Complete task: ${ut.title}`}
                                      >
                                        <Check className="w-2.5 h-2.5 fp-check-icon opacity-0 group-hover/upcoming:opacity-40" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openFutureTaskEditor(ut)}
                                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left rounded-md py-0.5 hover:text-[var(--fp-accent)] transition-colors"
                                        title={isZh ? `${ut.title}（点击编辑时间与优先级）` : `${ut.title} (click to edit)`}
                                      >
                                        <span className="truncate" style={{ color: 'var(--fp-text)' }}>
                                          {ut.title}
                                        </span>
                                        <PriorityBadge priority={ut.priority} locale={locale} />
                                        {timeLabel && (
                                          <span
                                            className="shrink-0 text-[10.5px] font-mono tabular-nums"
                                            style={{ color: 'var(--fp-text-3)' }}
                                          >
                                            {timeLabel}
                                          </span>
                                        )}
                                        {ut.estimatedMin && ut.estimatedMin > 0 && (
                                          <TaskDurationText minutes={ut.estimatedMin} className="shrink-0 text-[10.5px]" />
                                        )}
                                        {ut.recurrence && (
                                          <span
                                            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] shrink-0"
                                            style={{
                                              backgroundColor: 'var(--fp-amber-soft)',
                                              color: 'var(--fp-amber)',
                                            }}
                                          >
                                            <Repeat className="w-2.5 h-2.5" />
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => openFutureTaskEditor(ut)}
                                        className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card)] transition-colors"
                                        style={{ color: 'var(--fp-text-2)' }}
                                        title={isZh ? '编辑任务' : 'Edit task'}
                                        aria-label={isZh ? `编辑任务：${ut.title}` : `Edit task: ${ut.title}`}
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void api
                                            .updateTask({ id: ut.id, scheduledDate: logicalToday })
                                            .then(onRefresh)
                                            .catch((err) => onReportError?.(err))
                                        }
                                        className="shrink-0 rounded-lg px-1.5 py-0.5 text-[11px] font-medium transition-opacity opacity-80 hover:opacity-100"
                                        style={{
                                          backgroundColor: 'var(--fp-accent-soft)',
                                          color: 'var(--fp-accent)',
                                        }}
                                      >
                                        {isZh ? '移到今天' : 'Today'}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                              {group.projectedTasks.map((pt) => (
                                <div
                                  key={`up-proj-${pt.id}-${group.dateStr}`}
                                  className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs"
                                  style={{
                                    backgroundColor: 'var(--fp-card-subtle)',
                                    border: '1px dashed var(--fp-border-strong)',
                                  }}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0"
                                      style={{
                                        backgroundColor: 'var(--fp-amber-soft)',
                                        color: 'var(--fp-amber)',
                                      }}
                                    >
                                      <Repeat className="w-2.5 h-2.5" />
                                    </span>
                                    <span
                                      className="truncate"
                                      style={{ color: 'var(--fp-text-2)' }}
                                      title={pt.title}
                                    >
                                      {pt.title}
                                    </span>
                                  </div>
                                  <span
                                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
                                    style={{
                                      backgroundColor: 'var(--fp-amber-soft)',
                                      color: 'var(--fp-amber)',
                                    }}
                                  >
                                    {formatRecurrenceWithWeekday(pt.recurrence, pt.scheduledDate, locale)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {completedTasks.length > 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setCompletedListOpen((o) => !o)}
                        className="w-full flex items-center justify-between rounded-xl px-2 py-1.5 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {completedListOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <SproutBadge size={14} />
                          <span className="fp-section-label">
                            {isZh
                              ? `今日已完成 · ${completedTasks.length}`
                              : `Completed · ${completedTasks.length}`}
                          </span>
                        </span>
                      </button>

                      {completedListOpen && (
                        <div className="mt-1.5 fp-bento-card rounded-2xl p-2.5 space-y-1.5">
                          {completedTasks.map((ct) => (
                            <div
                              key={ct.id}
                              className="group/done flex items-center justify-between gap-2 rounded-xl bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)] px-2.5 py-1.5 text-xs transition-colors"
                            >
                              <span
                                className="truncate line-through opacity-55"
                                style={{ color: 'var(--fp-text-2)' }}
                                title={ct.title}
                              >
                                {ct.title}
                              </span>
                              <div className="shrink-0 inline-flex items-center gap-0.5 invisible opacity-0 group-hover/done:visible group-hover/done:opacity-100 focus-within:visible focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => void handleCompleteLinked(ct)}
                                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] hover:bg-[var(--fp-card)] transition-colors"
                                  style={{ color: 'var(--fp-text-2)' }}
                                  title={t.restorePendingTitle}
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>{isZh ? '恢复' : 'Restore'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onSoftDeleteWithUndo(ct)}
                                  className="inline-flex items-center justify-center rounded-md p-1 hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-colors"
                                  style={{ color: 'var(--fp-text-3)' }}
                                  title={isZh ? '删除该已完成任务' : 'Delete completed task'}
                                  aria-label={isZh ? `删除 ${ct.title}` : `Delete ${ct.title}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {recentDeletedTasks.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setDeletedListOpen((o) => !o)}
                        className="w-full flex items-center justify-between rounded-xl px-2 py-1.5 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {deletedListOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <Trash2 className="w-3 h-3 opacity-75" />
                          <span>
                            {isZh
                              ? `最近删除 (${recentDeletedTasks.length}) · 1小时内可撤回`
                              : `Recently Deleted (${recentDeletedTasks.length}) · 1h undo`}
                          </span>
                        </span>
                      </button>

                      {deletedListOpen && (
                        <div className="mt-1 space-y-1 pl-1">
                          {recentDeletedTasks.map((dt) => {
                            const remainMin = Math.max(
                              1,
                              Math.ceil((dt.deletedAt + 60 * 60 * 1000 - Date.now()) / 60000),
                            );
                            return (
                              <div
                                key={dt.id}
                                className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors"
                                style={{
                                  backgroundColor: 'var(--fp-card-subtle)',
                                  border: '1px solid var(--fp-border)',
                                }}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="truncate opacity-65"
                                    style={{ color: 'var(--fp-text-2)' }}
                                    title={dt.title}
                                  >
                                    {dt.title}
                                  </span>
                                  <span
                                    className="shrink-0 text-[11px] font-mono tabular-nums"
                                    style={{ color: 'var(--fp-text-3)' }}
                                  >
                                    {remainMin}m
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleRestoreDeletedLinked(dt.id)}
                                  className="shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                                  style={{
                                    backgroundColor: 'var(--fp-accent-soft)',
                                    color: 'var(--fp-accent)',
                                  }}
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>{isZh ? '撤回' : 'Restore'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                </>
                )}
                </>
                )}
              </div>
            )}

        {/* Post-first-action gentle Autostart nudge */}
        {activeTab !== 'settings' && firstActionDone && !settings.autostartEnabled && !autostartNudgeDismissed && (
          <div
            data-testid="autostart-nudge"
            className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-1.5 text-[11px] shrink-0"
          >
            <span className="text-[var(--fp-text-2)]">
              {isZh ? '开机自启后常驻屏幕边缘，随时随地记一笔' : 'Launch at login to keep your edge tab handy'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void onSaveSettings({ ...settings, autostartEnabled: true });
                  markAutostartNudgeDismissed();
                  setAutostartNudgeDismissed(true);
                }}
                className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 font-medium text-[var(--fp-accent)] hover:opacity-90"
              >
                {isZh ? '开启开机自启' : 'Enable'}
              </button>
              {onToggleDockEdge && (
                <button
                  type="button"
                  onClick={() => onToggleDockEdge(dockEdge === 'left' ? 'right' : 'left')}
                  className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-0.5 text-[var(--fp-text-2)] hover:bg-[var(--fp-card-hover)]"
                >
                  {dockEdge === 'left' ? (isZh ? '停靠右侧' : 'Dock right') : (isZh ? '停靠左侧' : 'Dock left')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  markAutostartNudgeDismissed();
                  setAutostartNudgeDismissed(true);
                }}
                className="px-1.5 py-0.5 text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
              >
                {isZh ? '暂不需要' : 'Later'}
              </button>
            </div>
          </div>
        )}

        {/* Persistent Docked Quick-Capture Bar */}
        {activeTab !== 'settings' && (
          <div className="fp-capture-dock relative z-[3] shrink-0 -mx-3.5 -mb-3.5 mt-0.5 px-3.5 pt-2 pb-3">
            <TaskCaptureBar
              variant="inline"
              expandDirection="up"
              collapsibleControls
              inputRef={captureInputRef}
              focusRequestNonce={focusRequestNonce}
              locale={locale}
              rolloverHour={settings.rolloverHour}
              logicalToday={logicalToday}
              defaultScheduledDate={
                activeTab === 'tasks' &&
                ((todoViewMode === 'list' && taskSubView === 'inbox') ||
                  (todoViewMode === 'matrix' && matrixScope === 'inbox'))
                  ? ''
                  : activeTab === 'calendar'
                    ? calendarSelectedDate
                    : undefined
              }
              existingTasks={[...todayTasks, ...upcomingTasks]}
              dailyCapacityMin={settings.dailyCapacityMin}
              submitLabel={isZh ? '记下' : 'Save'}
              placeholder={
                activeTab === 'tasks' &&
                ((todoViewMode === 'list' && taskSubView === 'inbox') ||
                  (todoViewMode === 'matrix' && matrixScope === 'inbox'))
                  ? isZh
                    ? '收入收集箱…（不计过期，可用 #标签）'
                    : 'Capture to Inbox… (use #tag)'
                  : isZh
                    ? '记下一件事…（P0 / 18:00 / #标签）'
                    : 'Jot a task… (P0 / 18:00 / #tag)'
              }
              draftKey="main-panel-dock"
              prefillRequest={inlinePrefill}
              onCapture={handleUnifiedCapture}
            />
          </div>
        )}
        </div>
      </div>

      <AmbientSoundPopover
        open={showAmbientPopover}
        locale={locale}
        state={ambientState}
        muted={muted}
        remindersMuted={settings.remindersMuted}
        remindersMutedUntil={settings.remindersMutedUntil}
        presentationDnd={presentationDnd}
        onSelectKind={(k) => ambientSound.setKind(k)}
        onChangeVolume={(v) => ambientSound.setVolume(v)}
        onApplyQuickMute={(preset) => {
          applyQuickMute(preset);
          setShowAmbientPopover(false);
        }}
        onTogglePresentationDnd={onTogglePresentationDnd}
        onOpenQuickGuide={() => setShowQuickGuide(true)}
        onClose={() => setShowAmbientPopover(false)}
      />

      {exitRitualPresence.mounted && (
        <React.Suspense fallback={null}>
          <ExitRitualModal
            exiting={exitRitualPresence.exiting}
            locale={locale}
            completedCount={completedTasks.length}
            pendingCount={pendingTasks.length}
            todayFocusedSec={todayFocusedSec}
            hasRunningFocus={focusedTasks.some((t) => t.focusStartedAt !== null)}
            onStay={() => setShowExitRitual(false)}
            onSwitchToCapsule={() => {
              setShowExitRitual(false);
              onCollapseCapsule();
            }}
            onConfirmQuit={async (opts) => {
              ambientSound.setKind('off');
              const running = focusedTasks.filter((t) => t.focusStartedAt !== null);
              for (const rt of running) {
                try {
                  await api.toggleFocus(rt.id);
                } catch {
                  // Ignore if already stopped
                }
              }
              if (opts?.deferPending) {
                for (const pt of pendingTasks) {
                  try {
                    await api.deferTask(pt.id, 'tomorrow', logicalToday);
                  } catch {
                    // Best-effort defer before exit
                  }
                }
              }
              await api.quitApp();
            }}
          />
        </React.Suspense>
      )}

      {quickGuidePresence.mounted && (
        <React.Suspense fallback={null}>
          <QuickGuideModal
            open={quickGuidePresence.mounted}
            exiting={quickGuidePresence.exiting}
            locale={locale}
            shortcutQuickCapture={settings.shortcutQuickCapture}
            shortcutToggleMode={settings.shortcutToggleMode}
            onClose={() => setShowQuickGuide(false)}
            onReplayOnboarding={onReplayOnboardingTasks}
          />
        </React.Suspense>
      )}

      {/* Floating '+' FAB removed in #101 in favor of docked quick-capture bar */}

      {/* Unified Task Property Editor Modal for Future & Calendar Tasks (#30) */}
      {modalEditingTask && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center p-3 fp-backdrop-enter"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.48)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalEditingTask(null);
          }}
        >
          <div
            ref={modalEditDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={isZh ? '编辑任务详情' : 'Edit task details'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSaveTaskEdit(modalEditingTask);
              }
            }}
            className="w-full max-w-[380px] max-h-full flex flex-col rounded-[16px] fp-bezel-surface shadow-2xl overflow-hidden fp-surface-enter focus:outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div
              className="flex items-center justify-between px-3.5 py-2.5 shrink-0"
              style={{ borderBottom: '1px solid var(--fp-border)' }}
            >
              <span className="text-[12.5px] font-semibold" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '编辑任务' : 'Edit Task'}
              </span>
              <button
                type="button"
                onClick={() => setModalEditingTask(null)}
                className="fp-btn-ghost p-1"
                aria-label={isZh ? '关闭编辑器' : 'Close editor'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto fp-scroll fp-scroll-shadow p-3 space-y-2.5 text-[11px]">
              <input
                type="text"
                value={editDraft.title}
                onChange={(e) => setEditDraft((prev) => ({ ...prev, title: e.target.value }))}
                aria-label={isZh ? '任务标题' : 'Task title'}
                placeholder={isZh ? '任务标题…' : 'Task title…'}
                className="w-full rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium focus:outline-none focus:ring-1 focus:ring-[var(--fp-accent)]"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  border: '1px solid var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
              <textarea
                rows={2}
                value={editDraft.notes}
                onChange={(e) => setEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
                aria-label={isZh ? '任务备注或链接' : 'Task notes or URL'}
                placeholder={isZh ? '备注或相关链接（可选）…' : 'Notes or link (optional)…'}
                className="w-full resize-none rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[var(--fp-accent)]"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  border: '1px solid var(--fp-border)',
                  color: 'var(--fp-text-2)',
                }}
              />
              <div className="flex items-center gap-1 flex-wrap">
                <span style={{ color: 'var(--fp-text-3)' }}>{t.priorityLabel}</span>
                {getPriorityOptions('code', locale).map((opt) => {
                  const selected = isPrioritySelected(editDraft.priority, opt.value, 'code');
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEditDraft((prev) => ({ ...prev, priority: opt.value }))}
                      className={`rounded-md border px-1.5 py-0.5 text-[11px] font-mono whitespace-nowrap transition-colors ${
                        selected
                          ? PRIORITY_BADGE[opt.value]
                          : 'border-transparent bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <TimeRangePicker
                locale={locale}
                logicalToday={logicalToday}
                startDate={editDraft.startDate}
                startTime={editDraft.startTime}
                dueDate={editDraft.dueDate}
                dueTime={editDraft.dueTime}
                estimatedMin={editDraft.estMin}
                onChangeRange={(next) => {
                  setEditDraft((prev) => ({
                    ...prev,
                    startDate: next.startDate,
                    startTime: next.startTime,
                    dueDate: next.dueDate,
                    dueTime: next.dueTime,
                    estMin: next.estimatedMin !== undefined ? next.estimatedMin : prev.estMin,
                    hoursText:
                      next.estimatedMin !== undefined
                        ? formatMinutesToHoursInput(next.estimatedMin)
                        : prev.hoursText,
                  }));
                }}
              />
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--fp-text-3)' }}>
                  <Repeat className="w-3 h-3" />
                  {isZh ? '重复周期' : 'Repeat'}
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditDraft((prev) => ({ ...prev, recurrence: null }))}
                    className="rounded-md px-1.5 py-0.5 text-[11px] border transition-colors"
                    style={
                      !editDraft.recurrence
                        ? {
                            backgroundColor: 'var(--fp-accent-soft)',
                            borderColor: 'var(--fp-accent-border)',
                            color: 'var(--fp-accent)',
                            fontWeight: 500,
                          }
                        : {
                            backgroundColor: 'var(--fp-card-subtle)',
                            borderColor: 'transparent',
                            color: 'var(--fp-text-3)',
                          }
                    }
                  >
                    {isZh ? '不重复' : 'None'}
                  </button>
                  {RECURRENCE_OPTIONS.map((rule) => {
                    const active = editDraft.recurrence === rule;
                    return (
                      <button
                        key={rule}
                        type="button"
                        onClick={() =>
                          setEditDraft((prev) => ({
                            ...prev,
                            recurrence: rule,
                            startDate: prev.startDate || modalEditingTask.scheduledDate || logicalToday,
                            startTime: prev.startTime || prev.dueTime || '09:30',
                          }))
                        }
                        className="rounded-md px-1.5 py-0.5 text-[11px] border transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--fp-amber-soft)',
                                borderColor: 'var(--fp-amber-border)',
                                color: 'var(--fp-amber)',
                                fontWeight: 500,
                              }
                            : {
                                backgroundColor: 'var(--fp-card-subtle)',
                                borderColor: 'transparent',
                                color: 'var(--fp-text-3)',
                              }
                        }
                      >
                        {formatRecurrenceLabel(rule, locale)}
                      </button>
                    );
                  })}
                  {(() => {
                    const customDays = parseCustomIntervalDays(editDraft.recurrence);
                    const isCustomActive =
                      customDays !== null && !RECURRENCE_OPTIONS.includes(editDraft.recurrence!);
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft((prev) => ({
                            ...prev,
                            recurrence: isCustomActive ? null : formatCustomIntervalRule(3),
                            startDate: prev.startDate || modalEditingTask.scheduledDate || logicalToday,
                            startTime: prev.startTime || prev.dueTime || '09:30',
                          }))
                        }
                        className="rounded-md px-1.5 py-0.5 text-[11px] border transition-colors"
                        style={
                          isCustomActive
                            ? {
                                backgroundColor: 'var(--fp-amber-soft)',
                                borderColor: 'var(--fp-amber-border)',
                                color: 'var(--fp-amber)',
                                fontWeight: 500,
                              }
                            : {
                                backgroundColor: 'var(--fp-card-subtle)',
                                borderColor: 'transparent',
                                color: 'var(--fp-text-3)',
                              }
                        }
                      >
                        {isCustomActive && customDays
                          ? isZh
                            ? `每${customDays}天`
                            : `Every ${customDays}d`
                          : isZh
                            ? '自定义'
                            : 'Custom'}
                      </button>
                    );
                  })()}
                </div>
                {(() => {
                  const customDays = parseCustomIntervalDays(editDraft.recurrence);
                  if (customDays === null || RECURRENCE_OPTIONS.includes(editDraft.recurrence!)) {
                    return null;
                  }
                  return (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] rounded-xl border border-[var(--fp-amber-border)] bg-[var(--fp-amber-soft)] px-2 py-1.5">
                      <span style={{ color: 'var(--fp-text-2)' }}>
                        {isZh ? '自定义间隔天数' : 'Interval days'}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <span style={{ color: 'var(--fp-text-3)' }}>{isZh ? '每' : 'Every'}</span>
                        <input
                          type="number"
                          min={2}
                          max={365}
                          value={customDays}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            setEditDraft((prev) => ({
                              ...prev,
                              recurrence: formatCustomIntervalRule(Math.max(2, Math.min(365, Math.round(val)))),
                            }));
                          }}
                          className="h-6 w-14 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-1.5 text-center font-mono text-[11px] text-[var(--fp-text)] focus:border-[var(--brand-primary)] focus:outline-none"
                        />
                        <span style={{ color: 'var(--fp-text-3)' }}>{isZh ? '天' : 'd'}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
            <div
              className="flex items-center justify-end gap-1.5 px-3.5 py-2.5 shrink-0"
              style={{ borderTop: '1px solid var(--fp-border)' }}
            >
              <button
                type="button"
                onClick={() => {
                  savedEditDraftsRef.current.delete(modalEditingTask.id);
                  setModalEditingTask(null);
                }}
                className="fp-btn-ghost px-2.5 py-1 text-[11.5px]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveTaskEdit(modalEditingTask)}
                className="fp-btn-primary px-3 py-1 text-[11.5px]"
              >
                {t.save}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* In-Panel Spotlight Quick Capture Modal (⌘K / Ctrl+K & Floating '+' FAB) */}
      {quickCapturePresence.mounted && (
        <React.Suspense fallback={null}>
          <QuickCaptureModal
            open={quickCapturePresence.mounted}
            exiting={quickCapturePresence.exiting}
            backdropClassName={
              isTauriEnv()
                ? 'inset-x-2 top-1 bottom-2 rounded-[24px]'
                : 'inset-1 rounded-[24px]'
            }
            locale={locale}
            rolloverHour={settings.rolloverHour}
            logicalToday={logicalToday}
            defaultScheduledDate={activeTab === 'calendar' ? calendarSelectedDate : undefined}
            existingTasks={[...todayTasks, ...upcomingTasks]}
            dailyCapacityMin={settings.dailyCapacityMin}
            shortcutLabel={settings.shortcutQuickCapture}
            prefillRequest={inlinePrefill}
            onClose={() => setQuickCaptureOpen(false)}
            onOpenBatchImport={() => openSettingsSection('batchImport')}
            onCapture={handleUnifiedCapture}
          />
        </React.Suspense>
      )}
    </div>
  );
};
