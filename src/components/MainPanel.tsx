import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  BellOff,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Compass,
  ListTodo,
  Lock,
  Minimize2,
  Headphones,
  Moon,
  Repeat,
  Play,
  Plus,
  Power,
  RotateCcw,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { AiActivityEvent, AppSnapshot, FocusState, InlineTaskAlert, PeriodicReminder, Priority, RecurrenceRule, Settings, Task } from '../types';
import { api } from '../lib/api';
import { useImeGuard } from '../lib/ime';
import { useAnimatedPresence } from '../lib/useAnimatedPresence';
import {
  loadAppearancePrefs,
  resolveActiveTheme,
  saveAppearancePrefs,
  subscribeAppearance,
  type AppearanceMode,
  getPriorityOptions,
  isPrioritySelected,
  type PetDisplayMode,
  type PetVariantId,
} from '../lib/appearance';
import { CompanionPetButton, resolveAutoPetMood } from './CompanionPet';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import {
  formatRecurrenceWithWeekday,
  getProjectedRecurringTasksForDate,
  getWeekdayIndex,
  RECURRENCE_OPTIONS,
  resolveDateForWeekday,
  WEEKDAY_OPTIONS,
} from '../lib/recurrence';
import { ambientSound, type AmbientSoundState } from '../lib/ambientSound';
import { hasPendingOnboardingTasks } from '../lib/onboarding';
import { AmbientSoundPopover } from './AmbientSoundPopover';
import {
  parseQuickCaptureInput,
  removeTimeTokensFromInput,
  replacePriorityTokenInInput,
} from '../lib/nlp';
import { isRemindersMuted } from '../lib/reminders';
import { formatShortcutDisplay, isMacPlatform } from '../lib/shortcuts';
import {
  formatDueTime,
  formatMinutesToHoursInput,
  isTaskOverdue,
  isTaskUrgentSoon,
  sortTasks,
  formatMinutesCompact,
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
  buildIsoFromLocalDateTime,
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
import { FocusedStrip } from './panel/FocusedStrip';
import { RolloverBanner } from './panel/RolloverBanner';
import { PRIORITY_BADGE, TaskCard, type TaskEditDraft } from './panel/TaskCard';
const TrajectoryView = React.lazy(() =>
  import('./panel/TrajectoryView').then((m) => ({ default: m.TrajectoryView })),
);

interface MainPanelProps {
  snapshot: AppSnapshot;
  todayFocusedSec: number;
  locale: ResolvedLocale;
  clickThrough: boolean;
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
  onSimulateAiActivity: () => void;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onRefresh: () => Promise<void>;
  onSaveSettings: (next: Settings) => Promise<void>;
  onCollapseCapsule: () => void;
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
}


const EMPTY_EDIT_DRAFT: TaskEditDraft = {
  priority: 'P2',
  estMin: null,
  hoursText: '',
  startDate: '',
  startTime: '',
  dueDate: '',
  dueTime: '',
  recurrence: null,
};

export const MainPanel: React.FC<MainPanelProps> = ({
  snapshot,
  todayFocusedSec,
  locale,
  clickThrough,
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
  onSimulateAiActivity,
  onPreviewPeriodic,
  onPreviewTaskAlert,
  onDismissPeriodic,
  onSnoozePeriodic,
  onRefresh,
  onSaveSettings,
  onCollapseCapsule,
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
}) => {
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';
  const [showSettings, setShowSettings] = useState(false);
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showExitRitual, setShowExitRitual] = useState(false);
  const [showAmbientPopover, setShowAmbientPopover] = useState(false);
  const [ambientState, setAmbientState] = useState<AmbientSoundState>(() => ambientSound.getState());
  useEffect(() => ambientSound.subscribe(setAmbientState), []);
  const [draftRecurrence, setDraftRecurrence] = useState<RecurrenceRule | null>(null);
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(
    () => loadAppearancePrefs().mode,
  );
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => resolveActiveTheme(loadAppearancePrefs()).isDark,
  );
  const [enableClickThroughLock, setEnableClickThroughLock] = useState<boolean>(
    () => loadAppearancePrefs().enableClickThroughLock,
  );
  const [showFocusStateBadges, setShowFocusStateBadges] = useState<boolean>(
    () => loadAppearancePrefs().showFocusStateBadges,
  );
  const [petMode, setPetMode] = useState<PetDisplayMode>(
    () => loadAppearancePrefs().petMode,
  );
  const [petVariant, setPetVariant] = useState<PetVariantId>(
    () => loadAppearancePrefs().petVariant,
  );
  const [showAiLog, setShowAiLog] = useState(false);
  const [showMuteMenu, setShowMuteMenu] = useState(false);
  const [activeView, setActiveView] = useState<'today' | 'calendar' | 'trajectory'>('today');
  const [historyTasks, setHistoryTasks] = useState<Task[]>([]);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [inspectedCompletedId, setInspectedCompletedId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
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
  const [extraCalendarTasks, setExtraCalendarTasks] = useState<Task[]>([]);

  const [inlineInput, setInlineInput] = useState('');
  const [showRangeOptions, setShowRangeOptions] = useState(false);
  const [draftPriority, setDraftPriority] = useState<Priority | null>(null);
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftStartTime, setDraftStartTime] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftDueTime, setDraftDueTime] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<TaskEditDraft>(EMPTY_EDIT_DRAFT);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [expandedSubtaskIds, setExpandedSubtaskIds] = useState<Set<string>>(new Set());
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [focusStripCollapsed, setFocusStripCollapsed] = useState(false);
  const [completedListOpen, setCompletedListOpen] = useState(false);
  const [upcomingListOpen, setUpcomingListOpen] = useState(true);
  const [deletedListOpen, setDeletedListOpen] = useState(false);
  const [recentlyMovedIds, setRecentlyMovedIds] = useState<Set<string>>(new Set());
  const [relayCandidate, setRelayCandidate] = useState<Task | null>(null);
  const [relayPaused, setRelayPaused] = useState(false);
  const relayTimerRef = useRef<number | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const inlineInputRef = useRef<HTMLInputElement>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();
  const aiLogRef = useRef<HTMLDivElement>(null);
  const muteMenuRef = useRef<HTMLDivElement>(null);
  const viewTabRefs = useRef<Record<'today' | 'calendar' | 'trajectory', HTMLButtonElement | null>>({
    today: null,
    calendar: null,
    trajectory: null,
  });
  const [viewPillStyle, setViewPillStyle] = useState<{ left: number; width: number }>({
    left: 2,
    width: 54,
  });

  const { settings, todayTasks, rolloverTasks, upcomingTasks = [], logicalToday, backupStatus } = snapshot;

  useEffect(() => {
    return subscribeAppearance((prefs, resolved) => {
      setAppearanceMode(prefs.mode);
      setIsDarkTheme(resolved.isDark);
      setEnableClickThroughLock(Boolean(prefs.enableClickThroughLock));
      setShowFocusStateBadges(Boolean(prefs.showFocusStateBadges));
      setPetMode(prefs.petMode);
      setPetVariant(prefs.petVariant);
    });
  }, []);

  const handleQuickToggleTheme = () => {
    saveAppearancePrefs({ mode: isDarkTheme ? 'light' : 'dark' });
  };

  // Cmd+K / Ctrl+K opens Spotlight Quick Capture Modal inside MainPanel
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickCaptureOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Close top-bar popovers (AI activity log & mute menu) on outside click or Escape
  useEffect(() => {
    if (!showAiLog && !showMuteMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showAiLog && aiLogRef.current && !aiLogRef.current.contains(target)) {
        setShowAiLog(false);
      }
      if (showMuteMenu && muteMenuRef.current && !muteMenuRef.current.contains(target)) {
        setShowMuteMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAiLog(false);
        setShowMuteMenu(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showAiLog, showMuteMenu]);

  // Measure active segmented view button for smooth sliding pill indicator
  useLayoutEffect(() => {
    if (showSettings) return;
    const btn = viewTabRefs.current[activeView];
    if (btn) {
      setViewPillStyle({ left: btn.offsetLeft, width: btn.offsetWidth });
    }
  }, [activeView, locale, showSettings]);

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

  const focusedTasks = useMemo(
    () => pendingTasks.filter((tk) => tk.isFocused),
    [pendingTasks],
  );

  const queuedTasks = useMemo(
    () => pendingTasks.filter((tk) => !tk.isFocused),
    [pendingTasks],
  );

  useEffect(() => {
    if (activeView !== 'trajectory' && activeView !== 'calendar') return;
    let cancelled = false;
    void api.getHistoryTasks(30).then((items) => {
      if (cancelled) return;
      setHistoryTasks(items);
      const itemIds = new Set(items.map((tk) => tk.id));
      setExtraCalendarTasks((prev) => prev.filter((tk) => !itemIds.has(tk.id)));
    });
    return () => {
      cancelled = true;
    };
  }, [activeView, todayTasks, rolloverTasks]);

  const trajectoryTasks = useMemo(() => {
    const byId = new Map<string, Task>();
    for (const tk of historyTasks) byId.set(tk.id, tk);
    for (const tk of rolloverTasks) byId.set(tk.id, tk);
    for (const tk of todayTasks) byId.set(tk.id, tk);
    return Array.from(byId.values());
  }, [historyTasks, rolloverTasks, todayTasks]);

  const calendarTasks = useMemo(() => {
    const byId = new Map<string, Task>();
    for (const tk of extraCalendarTasks) byId.set(tk.id, tk);
    for (const tk of historyTasks) byId.set(tk.id, tk);
    for (const tk of upcomingTasks) byId.set(tk.id, tk);
    for (const tk of rolloverTasks) byId.set(tk.id, tk);
    for (const tk of todayTasks) byId.set(tk.id, tk);
    return Array.from(byId.values());
  }, [historyTasks, upcomingTasks, todayTasks, rolloverTasks, extraCalendarTasks]);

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
      const projectedTasks = getProjectedRecurringTasksForDate(allKnown, dateStr);
      if (realTasks.length > 0 || projectedTasks.length > 0) {
        groups.push({ dateStr, label, realTasks, projectedTasks });
      }
    }
    return groups;
  }, [logicalToday, todayTasks, rolloverTasks, upcomingTasks, settings.sortMode, isZh]);

  const totalUpcomingCount = useMemo(
    () =>
      upcomingGroups.reduce(
        (sum, g) => sum + g.realTasks.length + g.projectedTasks.length,
        0,
      ),
    [upcomingGroups],
  );

  const muted = isRemindersMuted(settings);

  const urgentAlertTask = useMemo(
    () =>
      muted
        ? null
        : (pendingTasks.find(
            (tk) =>
              isTaskOverdue(tk) || (tk.priority === 'P0' && isTaskUrgentSoon(tk, new Date(), 10)),
          ) ?? null),
    [pendingTasks, muted],
  );

  // Visual rhythm bars (4-5 gentle bars representing daily accumulated focus without any cap anxiety)
  const focusMinutes = Math.max(0, Math.round(todayFocusedSec / 60));
  const ringProgress = Math.min(1, focusMinutes / 180); // soft visual fill (3h = full glow, no red cap)
  const miniRingCirc = 43.98; // r=7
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

  const inlineParsed = useMemo(
    () => parseQuickCaptureInput(inlineInput, new Date(), settings.rolloverHour, locale),
    [inlineInput, settings.rolloverHour, locale],
  );
  const hasInlinePriorityToken = inlineParsed.tokens.some((tok) => tok.kind === 'priority');
  const effectiveDraftPriority: Priority =
    draftPriority ?? (hasInlinePriorityToken ? inlineParsed.priority : 'P2');


  const inlineScheduleSummary = useMemo(() => {
    if (draftStartTime && draftDueTime) return `${draftStartTime}→${draftDueTime}`;
    if (draftStartTime) return `${draftStartDate && draftStartDate !== logicalToday ? `${draftStartDate.slice(5)} ` : ''}${draftStartTime}`;
    if (draftDueTime) return `${draftDueDate && draftDueDate !== logicalToday ? `${draftDueDate.slice(5)} ` : ''}${draftDueTime}`;
    const timeTok = inlineParsed.tokens.find((tok) => tok.kind === 'timeRange');
    const dateTok = inlineParsed.tokens.find((tok) => tok.kind === 'date');
    if (dateTok && timeTok) return `${dateTok.label} ${timeTok.label}`;
    if (timeTok) return timeTok.label;
    if (dateTok) return dateTok.label;
    return null;
  }, [draftStartDate, draftStartTime, draftDueDate, draftDueTime, logicalToday, inlineParsed.tokens]);

  const is1800Active =
    draftDueTime === '18:00' ||
    (!draftDueTime && inlineParsed.tokens.some((tok) => tok.kind === 'timeRange' && tok.label.includes('18:00')));

  const handleSelectDraftPriority = (target: Priority) => {
    const synced = replacePriorityTokenInInput(inlineInput, target);
    if (synced.replaced) {
      setInlineInput(synced.text);
      setDraftPriority(null);
    } else {
      setDraftPriority(target);
    }
    inlineInputRef.current?.focus();
  };

  const handleToggle1800 = () => {
    const hasInlineTime = inlineParsed.tokens.some((tok) => tok.kind === 'timeRange');
    if (is1800Active) {
      setDraftDueTime('');
      if (hasInlineTime) {
        setInlineInput(removeTimeTokensFromInput(inlineInput));
      }
    } else {
      if (hasInlineTime) {
        setInlineInput(removeTimeTokensFromInput(inlineInput));
      }
      setDraftDueTime('18:00');
      if (!draftDueDate) setDraftDueDate(draftStartDate || logicalToday);
    }
    inlineInputRef.current?.focus();
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isImeEvent()) return;
    const parsed = parseQuickCaptureInput(inlineInput, new Date(), settings.rolloverHour, locale);
    if (!parsed.title.trim()) return;

    const parsedHasPriority = parsed.tokens.some((tok) => tok.kind === 'priority');
    const effectivePriority = draftPriority ?? (parsedHasPriority ? parsed.priority : 'P2');
    const manualStartAt =
      draftStartTime.trim() !== ''
        ? buildIsoFromLocalDateTime(draftStartDate || logicalToday, draftStartTime)
        : null;
    const manualDueAt =
      draftDueTime.trim() !== ''
        ? buildIsoFromLocalDateTime(
            draftDueDate || draftStartDate || logicalToday,
            draftDueTime,
          )
        : null;
    const effectiveStartAt = manualStartAt ?? parsed.startAt;
    const effectiveDueAt = manualDueAt ?? parsed.dueAt;
    const effectiveScheduled =
      draftStartDate || (manualDueAt && draftDueDate ? draftDueDate : parsed.scheduledDate);

    const created = await api.createTask({
      title: parsed.title,
      priority: effectivePriority,
      estimatedMin: parsed.estimatedMin,
      startAt: effectiveStartAt,
      dueAt: effectiveDueAt,
      scheduledDate: effectiveScheduled,
      recurrence: draftRecurrence ?? parsed.recurrence,
    });
    if (created.scheduledDate !== logicalToday) {
      setExtraCalendarTasks((prev) => [...prev.filter((x) => x.id !== created.id), created]);
    }
    setInlineInput('');
    setDraftPriority(null);
    setDraftRecurrence(null);
    setDraftStartDate('');
    setDraftStartTime('');
    setDraftDueDate('');
    setDraftDueTime('');
    setShowRangeOptions(false);
    await onRefresh();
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

  const openTaskEditor = (task: Task) => {
    if (editingTaskId === task.id) {
      setEditingTaskId(null);
      return;
    }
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
    setEditingTaskId(task.id);
    setEditDraft({
      priority: task.priority,
      estMin: task.estimatedMin,
      hoursText: formatMinutesToHoursInput(task.estimatedMin),
      startDate,
      startTime,
      dueDate,
      dueTime,
      recurrence: task.recurrence ?? null,
    });
  };

  const handleSaveTaskEdit = async (task: Task) => {
    const nextStartAt =
      editDraft.startTime.trim() !== ''
        ? buildIsoFromLocalDateTime(
            editDraft.startDate || task.scheduledDate || logicalToday,
            editDraft.startTime,
          )
        : null;
    const nextDueAt =
      editDraft.dueTime.trim() !== ''
        ? buildIsoFromLocalDateTime(
            editDraft.dueDate || editDraft.startDate || task.scheduledDate || logicalToday,
            editDraft.dueTime,
          )
        : null;

    await api.updateTask({
      id: task.id,
      priority: editDraft.priority,
      estimatedMin: editDraft.estMin,
      startAt: nextStartAt,
      dueAt: nextDueAt,
      scheduledDate: editDraft.startDate || task.scheduledDate,
      recurrence: editDraft.recurrence,
    });
    setEditingTaskId(null);
    await onRefresh();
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

  const handleToggleFocusLinked = async (taskId: string) => {
    setRelayCandidate(null);
    flashMovedTask(taskId);
    await onToggleFocus(taskId);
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
    if (nextCandidate) {
      setRelayPaused(false);
      setRelayCandidate(nextCandidate);
    }
  };

  const handleRenameTaskTitle = async (taskId: string, nextTitle: string) => {
    await api.updateTask({ id: taskId, title: nextTitle });
    await onRefresh();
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
    await api.addSubtask(taskId, title);
    setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
    await onRefresh();
  };

  const handleManualDrop = async (targetId: string) => {
    if (!draggedId || draggedId === targetId || settings.sortMode !== 'manual') return;
    const ids = pendingTasks.map((tk) => tk.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedId);
    setDraggedId(null);
    await api.reorderTasks(ids);
    await onRefresh();
  };

  const toggleSortMode = () => {
    const nextMode = settings.sortMode === 'smart' ? 'manual' : 'smart';
    void onSaveSettings({ ...settings, sortMode: nextMode });
  };

  const handleCalendarQuickAdd = async (
    dateStr: string,
    title: string,
    kind: 'start' | 'due',
  ) => {
    const created = await api.createTask({
      title,
      priority: 'P2',
      scheduledDate: dateStr,
      startAt: kind === 'start' ? buildIsoFromLocalDateTime(dateStr, '09:00') : null,
      dueAt: kind === 'due' ? buildIsoFromLocalDateTime(dateStr, '18:00') : null,
    });
    setExtraCalendarTasks((prev) => [...prev.filter((x) => x.id !== created.id), created]);
    await onRefresh();
  };

  return (
    <div className="relative h-full w-full min-w-[392px] min-h-[520px] p-1 bg-transparent">
      <div
        id="fp-main-panel-card"
        className="relative h-full w-full rounded-[22px] glass-surface p-3 flex flex-col gap-2 overflow-hidden fp-surface-enter"
      >
        {/* Draggable Header */}
        <header
          onPointerDown={handleHeaderDrag}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onCollapseCapsule();
          }}
          className="flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing shrink-0 select-none"
          title={t.headerTitleTooltip}
        >
          <div className="flex items-center gap-1 min-w-0">
            <FloatPlanLogo size={20} />
            <h1
              className="font-display text-[14.5px] font-semibold tracking-tight whitespace-nowrap truncate"
              style={{ color: 'var(--fp-text)' }}
            >
              {isZh ? '微澜待办' : 'Floating Todo'}
            </h1>
            {petMode !== 'off' && !presentationDnd && (
              <CompanionPetButton
                variant={petVariant}
                mood={resolveAutoPetMood({
                  isFocusing: focusedTasks.some((t) => t.focusStartedAt !== null),
                  hasReminder: Boolean(activePeriodicReminder || activeTaskAlert),
                  allDoneToday: pendingTasks.length === 0 && completedTasks.length > 0,
                })}
                locale={locale}
                size={24}
                focusedSec={todayFocusedSec}
                showBubble
                bubbleAlign="left"
              />
            )}
            {(settings.aiApiEnabled || aiActivities.length > 0) && (
              <div ref={aiLogRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowMuteMenu(false);
                    setShowAiLog((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium transition-colors"
                  style={{
                    backgroundColor: activeAiRibbon ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                    border: `1px solid ${activeAiRibbon ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                    color: activeAiRibbon ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                  }}
                  title={isZh ? 'AI 动态' : 'AI Activity'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${activeAiRibbon ? 'motion-safe:animate-pulse' : ''}`}
                    style={{ backgroundColor: activeAiRibbon ? 'var(--fp-accent)' : 'var(--fp-emerald)' }}
                  />
                  <span>AI</span>
                </button>
                {showAiLog && (
                  <div className="absolute left-0 top-7 z-30 w-64 rounded-xl glass-surface p-2 shadow-xl space-y-1.5 text-[11px] fp-surface-enter">
                    <div className="flex items-center justify-between px-1">
                      <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
                        {isZh ? '最近 AI 协作动态' : 'Recent AI Activity'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAiLog(false)}
                        className="p-0.5 rounded hover:bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    {aiActivities.length === 0 ? (
                      <div className="px-1 py-2 text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                        {isZh ? 'AI 接口已就绪，暂无后台操作记录' : 'AI API ready · no recent changes'}
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-44 overflow-y-auto fp-scroll">
                        {aiActivities.slice(0, 5).map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg px-2 py-1.5 flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: 'var(--fp-card-subtle)',
                              border: '1px solid var(--fp-border)',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium" style={{ color: 'var(--fp-text)' }}>
                                {ev.detail || ev.title}
                              </div>
                              <div className="text-[9.5px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
                                {new Date(ev.timestamp).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                                {ev.sourceApp ? ` · ${ev.sourceApp}` : ''}
                              </div>
                            </div>
                            {onUndoAiActivity && (ev.kind === 'created' || ev.kind === 'completed') && ev.taskId && (
                              <button
                                type="button"
                                onClick={() => {
                                  onUndoAiActivity(ev);
                                  setShowAiLog(false);
                                }}
                                className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--fp-card)',
                                  color: 'var(--fp-accent)',
                                }}
                              >
                                {isZh ? '撤销' : 'Undo'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {(() => {
              const globalShortcut = formatShortcutDisplay(settings.shortcutQuickCapture, { compact: true });
              const inPanelShortcut = isMacPlatform() ? '⌘K' : 'Ctrl+K';
              const displayKey = globalShortcut || inPanelShortcut;
              return (
                <button
                  type="button"
                  onClick={() => setQuickCaptureOpen(true)}
                  className="p-1.5 rounded-lg transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-accent)' }}
                  title={
                    isZh
                      ? `快速录入 (${displayKey})`
                      : `Quick Capture (${displayKey})`
                  }
                  aria-label={isZh ? '快速录入' : 'Quick Capture'}
                >
                  <Zap className="w-3.5 h-3.5" />
                </button>
              );
            })()}
            {(enableClickThroughLock || clickThrough) && (
              <button
                type="button"
                onClick={() => void api.setClickThrough(!clickThrough)}
                className="p-1.5 rounded-lg transition-colors"
                style={{
                  backgroundColor: clickThrough ? 'var(--fp-rose-soft)' : 'transparent',
                  color: clickThrough ? 'var(--fp-rose)' : 'var(--fp-text-2)',
                }}
                title={t.clickThroughTitle(formatShortcutDisplay(settings.shortcutClickThrough))}
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
            <div ref={muteMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAiLog(false);
                  setShowMuteMenu((m) => !m);
                }}
                className="p-1.5 rounded-lg transition-colors"
                style={{
                  backgroundColor: muted ? 'var(--fp-rose-soft)' : 'transparent',
                  color: muted ? 'var(--fp-rose)' : 'var(--fp-text-2)',
                }}
                title={muted ? t.muteTitleMuted : t.muteTitleActive}
              >
                {muted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              </button>
              {showMuteMenu && (
                <div className="absolute right-0 top-8 z-30 w-36 rounded-xl glass-surface p-1.5 shadow-xl flex flex-col gap-0.5 text-[11px] fp-surface-enter">
                  <button
                    type="button"
                    onClick={() => applyQuickMute('1h')}
                    className="rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {t.mute1h}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('2h')}
                    className="rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {t.mute2h}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('today')}
                    className="rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {t.muteToday}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('forever')}
                    className="rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {t.muteForever}
                  </button>
                  {muted && (
                    <button
                      type="button"
                      onClick={() => applyQuickMute('off')}
                      className="rounded-lg px-2 py-1 text-left mt-0.5 font-medium"
                      style={{
                        backgroundColor: 'var(--fp-accent-soft)',
                        color: 'var(--fp-accent)',
                      }}
                    >
                      {t.muteOff}
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowAmbientPopover((v) => !v)}
              className="relative p-1.5 rounded-lg transition-colors hover:bg-[var(--fp-card-subtle)]"
              style={{
                backgroundColor: presentationDnd
                  ? 'var(--fp-amber-soft)'
                  : showAmbientPopover || ambientState.kind !== 'off'
                    ? 'var(--fp-emerald-soft)'
                    : 'transparent',
                color: presentationDnd
                  ? 'var(--fp-amber)'
                  : ambientState.kind !== 'off'
                    ? 'var(--fp-emerald)'
                    : 'var(--fp-text-2)',
              }}
              title={isZh ? '环境音与免打扰' : 'Ambient & DND'}
              aria-label={isZh ? '微澜待办沉浸' : 'Immersion'}
            >
              <Headphones className="w-3.5 h-3.5" />
              {presentationDnd ? (
                <span
                  className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fp-amber)' }}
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
              className="relative p-1.5 rounded-lg transition-colors hover:bg-[var(--fp-card-subtle)]"
              style={{
                color: isDarkTheme ? 'var(--fp-amber)' : 'var(--fp-accent)',
              }}
              title={isZh ? '切换主题' : 'Toggle theme'}
              aria-label={isZh ? '快速切换亮暗色' : 'Toggle light/dark theme'}
            >
              {isDarkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {appearanceMode === 'system' && (
                <span
                  className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fp-emerald)' }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className="p-1.5 rounded-lg transition-colors"
              style={{
                backgroundColor: showSettings ? 'var(--fp-accent-soft)' : 'transparent',
                color: showSettings ? 'var(--fp-accent)' : 'var(--fp-text-2)',
              }}
              title={t.settingsTitle}
            >
              <SettingsIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCollapseCapsule}
              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-medium transition-opacity hover:opacity-90 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                border: '1px solid var(--fp-accent-border)',
                color: 'var(--fp-accent)',
              }}
              title={t.collapseCapsuleTitle}
            >
              <Minimize2 className="w-3 h-3" />
              {t.collapseCapsule}
            </button>
            <span
              aria-hidden="true"
              className="w-px h-3.5 mx-0.5 shrink-0"
              style={{ backgroundColor: 'var(--fp-border-strong)' }}
            />
            <button
              type="button"
              onClick={() => setShowExitRitual(true)}
              className="p-1.5 rounded-lg transition-colors hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)]"
              style={{
                backgroundColor: showExitRitual ? 'var(--fp-rose-soft)' : 'transparent',
                color: showExitRitual ? 'var(--fp-rose)' : 'var(--fp-text-3)',
              }}
              title={isZh ? '收工 / 退出' : 'Wrap up & Quit'}
              aria-label={isZh ? '今日收工 / 退出微澜待办' : 'Wrap up & Quit'}
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {clickThrough && (
          <div
            className="rounded-xl px-2.5 py-1.5 text-[11px] shrink-0"
            style={{
              backgroundColor: 'var(--fp-rose-soft)',
              border: '1px solid var(--fp-rose-border)',
              color: 'var(--fp-rose)',
            }}
          >
            {t.clickThroughPrefix}
            <kbd className="font-mono">{formatShortcutDisplay(settings.shortcutClickThrough)}</kbd>
            {t.clickThroughSuffix}
          </div>
        )}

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
                className="shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-amber)' }}
              >
                {isZh ? '退出' : 'Exit'}
              </button>
            )}
          </div>
        )}

        {showSettings ? (
          <React.Suspense fallback={null}>
            <SettingsDrawer
              locale={locale}
              settings={settings}
              backupStatus={backupStatus}
              logicalToday={logicalToday}
              onSaveSettings={onSaveSettings}
              onClose={() => setShowSettings(false)}
              onImported={onRefresh}
              onPreviewPeriodic={onPreviewPeriodic}
              onPreviewTaskAlert={onPreviewTaskAlert}
              onSimulateAiActivity={onSimulateAiActivity}
              onOpenQuickGuide={() => setShowQuickGuide(true)}
            />
          </React.Suspense>
        ) : (
          <>
            {/* Navigation & Pure-Graphic Focus Rhythm Trigger Row */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
              {/* Today / Calendar / Trajectory Segmented Switch with Sliding Pill */}
              <div
                className="relative inline-flex items-center rounded-xl p-0.5"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  border: '1px solid var(--fp-border)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-lg"
                  style={{
                    width: `${viewPillStyle.width}px`,
                    transform: `translateX(${viewPillStyle.left}px)`,
                    transition:
                      'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), width 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                    backgroundColor: 'var(--fp-card)',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                  }}
                />
                <button
                  ref={(el) => {
                    viewTabRefs.current.today = el;
                  }}
                  type="button"
                  onClick={() => setActiveView('today')}
                  className="relative z-10 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    color: activeView === 'today' ? 'var(--fp-text)' : 'var(--fp-text-3)',
                  }}
                >
                  <ListTodo className="w-3 h-3" />
                  <span>{isZh ? '今日' : 'Today'}</span>
                </button>
                <button
                  ref={(el) => {
                    viewTabRefs.current.calendar = el;
                  }}
                  type="button"
                  onClick={() => setActiveView('calendar')}
                  className="relative z-10 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    color: activeView === 'calendar' ? 'var(--fp-text)' : 'var(--fp-text-3)',
                  }}
                >
                  <Calendar className="w-3 h-3" />
                  <span>{isZh ? '日历' : 'Calendar'}</span>
                </button>
                <button
                  ref={(el) => {
                    viewTabRefs.current.trajectory = el;
                  }}
                  type="button"
                  onClick={() => setActiveView('trajectory')}
                  className="relative z-10 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    color: activeView === 'trajectory' ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                  }}
                  title={isZh ? '查看你的专注节律、高光时刻与复盘' : 'View focus trajectory & insights'}
                >
                  <Compass className="w-3 h-3" />
                  <span>{isZh ? '轨迹' : 'Journey'}</span>
                </button>
              </div>
              {activeView === 'today' && (
                <button
                  type="button"
                  onClick={toggleSortMode}
                  className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[10.5px] font-medium transition-colors shrink-0 hover:bg-[var(--fp-accent-soft)]"
                  style={{
                    backgroundColor:
                      settings.sortMode === 'smart'
                        ? 'var(--fp-accent-soft)'
                        : 'var(--fp-card-subtle)',
                    border: `1px solid ${
                      settings.sortMode === 'smart'
                        ? 'var(--fp-accent-border)'
                        : 'var(--fp-border)'
                    }`,
                    color: settings.sortMode === 'smart' ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                  }}
                  title={t.sortTitle}
                  aria-label={t.sortTitle}
                >
                  <ArrowDownUp className="w-3 h-3" />
                  <span>
                    {settings.sortMode === 'smart'
                      ? isZh
                        ? '智能'
                        : 'Smart'
                      : isZh
                        ? '手动'
                        : 'Manual'}
                  </span>
                </button>
              )}
              </div>

              {/* Interactive Pure-Graphic Dual Trigger: Focus Ring + Wave | Completed Gems */}
              <button
                type="button"
                onClick={() => setRhythmOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1 transition-all"
                style={{
                  backgroundColor: rhythmOpen ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                  border: `1px solid ${rhythmOpen ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                }}
                aria-expanded={rhythmOpen}
                title={isZh ? '专注看板' : 'Focus Board'}
              >
                {/* Mini Luminous Focus Ring + 4-Bar Energy Wave */}
                <span className="inline-flex items-center gap-1.5">
                  <svg width="16" height="16" viewBox="0 0 18 18" className="-rotate-90">
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill="none"
                      stroke="var(--fp-border-strong)"
                      strokeWidth="2"
                    />
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill="none"
                      stroke="var(--fp-accent)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeDasharray={miniRingCirc}
                      strokeDashoffset={miniRingCirc * (1 - Math.max(0.08, ringProgress))}
                    />
                  </svg>
                  <span className="inline-flex items-end gap-[2px] h-3">
                    {rhythmBars.slice(0, 4).map((pct, i) => (
                      <span
                        key={i}
                        className="w-[2.5px] rounded-full transition-all duration-300"
                        style={{
                          height: `${Math.max(28, pct)}%`,
                          backgroundColor: 'var(--fp-accent)',
                          opacity: 0.55 + i * 0.12,
                        }}
                      />
                    ))}
                  </span>
                </span>

                <span className="w-[1px] h-3" style={{ backgroundColor: 'var(--fp-border-strong)' }} />

                {/* Growing Emerald Completion Gems */}
                <span className="inline-flex items-center gap-1">
                  {completedTasks.length === 0 ? (
                    <span
                      className="w-2 h-2 rounded-full border"
                      style={{ borderColor: 'var(--fp-border-strong)' }}
                    />
                  ) : (
                    completedTasks.slice(0, 5).map((ct) => (
                      <span
                        key={ct.id}
                        className="w-2 h-2 rounded-full"
                        style={{
                          backgroundColor: 'var(--fp-emerald)',
                          boxShadow: '0 0 6px var(--fp-emerald-border)',
                        }}
                      />
                    ))
                  )}
                  {completedTasks.length > 5 && (
                    <span
                      className="text-[9.5px] font-mono tabular-nums"
                      style={{ color: 'var(--fp-emerald)' }}
                    >
                      +{completedTasks.length - 5}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-200 ${rhythmOpen ? 'rotate-180' : ''}`}
                  style={{ color: rhythmOpen ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                />
              </button>
            </div>

            {/* Expandable 2-Tile Bento Rhythm Drawer (Daily Focused Duration + Completed Constellation) */}
            <div className="fp-accordion shrink-0" data-open={rhythmOpen ? 'true' : 'false'}>
              <div>
                <div className="grid grid-cols-2 gap-2 pb-0.5">
                  {/* Left Tile: Daily Focused Duration Ring + Rhythm Bars */}
                  <div
                    className="fp-bento-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5"
                    title={isZh ? '今日已专注时长' : 'Focused time today'}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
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
                          className="transition-all duration-500"
                        />
                      </svg>
                      <div className="flex-1 flex items-end justify-end gap-1.5 h-9 pr-1">
                        {rhythmBars.map((pct, idx) => (
                          <span
                            key={idx}
                            className="w-[6px] rounded-full transition-all duration-500"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: 'var(--fp-accent)',
                              opacity: 0.4 + idx * 0.14,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-[9.5px] truncate" style={{ color: 'var(--fp-text-3)' }}>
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
                      <span className="text-[10.5px] font-medium" style={{ color: 'var(--fp-text-2)' }}>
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
                        className="flex-1 flex items-center justify-center text-center text-[10px] leading-snug"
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
                              className="text-[10px] truncate"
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
                className="rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  border: '1px solid var(--fp-accent-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Coffee className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-medium" style={{ color: 'var(--fp-accent)' }}>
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

            {activeAiRibbon && (
              <div
                onMouseEnter={() => onPauseAiRibbon?.(true)}
                onMouseLeave={() => onPauseAiRibbon?.(false)}
                className="rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  border: '1px solid var(--fp-accent-border)',
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
                  <span className="text-[11px] truncate font-medium" style={{ color: 'var(--fp-text)' }}>
                    {activeAiRibbon.detail || activeAiRibbon.title}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onUndoAiActivity &&
                    (activeAiRibbon.kind === 'created' || activeAiRibbon.kind === 'completed') &&
                    activeAiRibbon.taskId && (
                      <button
                        type="button"
                        onClick={() => onUndoAiActivity(activeAiRibbon)}
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--fp-card)',
                          color: 'var(--fp-accent)',
                        }}
                      >
                        {isZh ? '撤销' : 'Undo'}
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={onDismissAiRibbon}
                    className="p-0.5 rounded-md hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text-3)' }}
                    aria-label="Dismiss AI notice"
                  >
                    <X className="w-3 h-3" />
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

            {activeView === 'today' && hasPendingOnboardingTasks(todayTasks) && (
              <div
                className="rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  border: '1px solid var(--fp-emerald-border)',
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-emerald)' }} />
                  <span className="text-[11px] truncate font-medium" style={{ color: 'var(--fp-text)' }}>
                    {isZh ? '新手体验 · 勾掉示范任务即可熟悉核心玩法' : 'Starter guide · Check off the sample tasks to explore'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuickGuide(true)}
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium"
                    style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-emerald)' }}
                  >
                    {isZh ? '速查卡' : 'Guide'}
                  </button>
                  {onClearOnboardingTasks && (
                    <button
                      type="button"
                      onClick={onClearOnboardingTasks}
                      className="rounded-md px-1.5 py-0.5 text-[10.5px]"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      {isZh ? '清空示例' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeView === 'calendar' ? (
              <div key="view-calendar" className="flex-1 min-h-0 flex flex-col fp-view-switch">
                <React.Suspense fallback={null}>
                  <CalendarView
                    tasks={calendarTasks}
                    logicalToday={logicalToday}
                    locale={locale}
                    onToggleComplete={(tk) => void onToggleCompleteWithUndo(tk)}
                    onRestoreTask={(tk) => void api.setTaskCompleted(tk.id, false).then(onRefresh)}
                    onToggleFocus={(id) => void onToggleFocus(id)}
                    onQuickAddForDate={handleCalendarQuickAdd}
                  />
                </React.Suspense>
              </div>
            ) : activeView === 'trajectory' ? (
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
                        <div className="text-[10.5px] font-medium" style={{ color: 'var(--fp-rose)' }}>
                          {isTaskOverdue(urgentAlertTask) ? t.taskOverdue : t.taskDueSoon}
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
                        onClick={() =>
                          void api.deferTask(urgentAlertTask.id, '+1h', logicalToday).then(onRefresh)
                        }
                        className="rounded-lg px-2 py-1 text-[11px] bg-[var(--fp-card-subtle)]"
                        style={{ color: 'var(--fp-text-2)' }}
                      >
                        {t.defer1h}
                      </button>
                    </div>
                  </div>
                )}

                <RolloverBanner
                  rolloverTasks={rolloverTasks}
                  locale={locale}
                  onMoveAll={() =>
                    void api
                      .rolloverTasks(
                        'move_all',
                        rolloverTasks.map((rt) => rt.id),
                        logicalToday,
                      )
                      .then(onRefresh)
                  }
                  onAbandonAll={() =>
                    void api
                      .rolloverTasks(
                        'abandon_all',
                        rolloverTasks.map((rt) => rt.id),
                        logicalToday,
                      )
                      .then(onRefresh)
                  }
                />

                <FocusedStrip
                  focusedTasks={focusedTasks}
                  locale={locale}
                  collapsed={focusStripCollapsed}
                  showFocusStateBadges={showFocusStateBadges}
                  highlightedTaskIds={combinedHighlightedIds}
                  onToggleCollapse={() => setFocusStripCollapsed((c) => !c)}
                  onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                  onToggleComplete={(task) => void handleCompleteLinked(task)}
                  onStopFocus={(id) => void handleStopFocusLinked(id)}
                  onSetFocusState={(id, st) => void onSetFocusState(id, st)}
                  onJumpToSource={(id) => void onJumpToSource(id)}
                  onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                  onAddSubtask={async (taskId, title) => {
                    await api.addSubtask(taskId, title);
                    await onRefresh();
                  }}
                />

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
                        <div className="text-[10px] font-medium" style={{ color: 'var(--fp-emerald)' }}>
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

                {/* Inline Capture with Persistent Hints Below Input */}
                <form onSubmit={handleInlineSubmit} className="space-y-1.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <div
                      className="flex-1 min-w-0 flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition-all"
                      style={{
                        backgroundColor: 'var(--fp-input-bg)',
                        border: `1px solid ${
                          effectiveDraftPriority === 'P0'
                            ? 'var(--fp-rose-border)'
                            : effectiveDraftPriority === 'P1'
                              ? 'var(--fp-amber-border)'
                              : effectiveDraftPriority === 'P2'
                                ? 'var(--fp-accent-border)'
                                : 'var(--fp-border-strong)'
                        }`,
                      }}
                    >
                      <input
                        ref={inlineInputRef}
                        type="text"
                        value={inlineInput}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          const nextParsed = parseQuickCaptureInput(
                            nextVal,
                            new Date(),
                            settings.rolloverHour,
                            locale,
                          );
                          const nextHasPriority = nextParsed.tokens.some(
                            (tok) => tok.kind === 'priority',
                          );
                          const nextHasTime = nextParsed.tokens.some(
                            (tok) => tok.kind === 'timeRange',
                          );
                          setInlineInput(nextVal);
                          if (!nextVal.trim() || nextHasPriority || hasInlinePriorityToken) {
                            setDraftPriority(null);
                          }
                          if (nextHasTime) {
                            setDraftStartTime('');
                            setDraftDueTime('');
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isImeEvent(e)) {
                            e.preventDefault();
                          }
                        }}
                        {...imeInputProps}
                        placeholder={isZh ? '记下一件要做的事…（支持 P0-P3 / 18:00 / 30m）' : 'Add a task… (try P0-P3 / 18:00 / 30m)'}
                        className="flex-1 min-w-0 bg-transparent py-0.5 text-xs focus:outline-none"
                        style={{ color: 'var(--fp-text)' }}
                      />
                      {inlineParsed.estimatedMin && (
                        <span
                          className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] fp-surface-enter"
                          style={{
                            backgroundColor: 'var(--fp-accent-soft)',
                            color: 'var(--fp-accent)',
                          }}
                        >
                          {formatMinutesCompact(inlineParsed.estimatedMin)}
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={!inlineInput.trim()}
                      className="shrink-0 rounded-xl p-2 disabled:opacity-40 transition-opacity"
                      style={{
                        backgroundColor: 'var(--fp-accent-soft)',
                        border: '1px solid var(--fp-accent-border)',
                        color: 'var(--fp-accent)',
                      }}
                      title={t.addTaskBtn}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Live Bidirectional Quick-Tag Bar (Input ↔ Tags stay in sync) */}
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 flex-wrap">
                      <div
                        className="inline-flex items-center gap-0.5 rounded-lg p-0.5"
                        style={{
                          backgroundColor: 'var(--fp-card-subtle)',
                          border: '1px solid var(--fp-border)',
                        }}
                        role="radiogroup"
                        aria-label={isZh ? '任务优先级' : 'Task priority'}
                      >
                        {getPriorityOptions('code', locale).map((opt) => {
                          const active = isPrioritySelected(
                            effectiveDraftPriority,
                            opt.value,
                            'code',
                          );
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => handleSelectDraftPriority(opt.value)}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-mono transition-all ${
                                active
                                  ? PRIORITY_BADGE[opt.value]
                                  : 'border-transparent text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)]'
                              }`}
                              title={opt.label}
                            >
                              {opt.short}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={handleToggle1800}
                        className="rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition-colors"
                        style={
                          is1800Active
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
                        18:00
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = draftRecurrence ?? inlineParsed.recurrence;
                          const idx = cur ? RECURRENCE_OPTIONS.indexOf(cur) : -1;
                          const nextRule =
                            idx === RECURRENCE_OPTIONS.length - 1 ? null : RECURRENCE_OPTIONS[idx + 1];
                          setDraftRecurrence(nextRule);
                          if (nextRule && !draftStartTime && !draftDueTime && !inlineParsed.startAt && !inlineParsed.dueAt) {
                            setDraftStartTime('09:30');
                            if (!draftStartDate) setDraftStartDate(inlineParsed.scheduledDate || logicalToday);
                          }
                        }}
                        className="inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] transition-colors"
                        style={
                          (draftRecurrence ?? inlineParsed.recurrence)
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
                        title={isZh ? '点击切换重复周期（每日 / 工作日 / 每周）' : 'Cycle repeat (Daily / Weekdays / Weekly)'}
                      >
                        <Repeat className="w-2.5 h-2.5" />
                        <span>
                          {(draftRecurrence ?? inlineParsed.recurrence)
                            ? formatRecurrenceWithWeekday(
                                draftRecurrence ?? inlineParsed.recurrence,
                                draftStartDate || inlineParsed.scheduledDate || logicalToday,
                                locale,
                              )
                            : isZh
                              ? '重复'
                              : 'Repeat'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRangeOptions((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] transition-colors"
                        style={
                          showRangeOptions || inlineScheduleSummary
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
                        <CalendarClock className="w-2.5 h-2.5" />
                        <span>{inlineScheduleSummary ?? (isZh ? '起止' : 'Schedule')}</span>
                      </button>
                    </div>
                    <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--fp-text-3)' }}>
                      ↵ {isZh ? '回车添加' : 'Enter'}
                    </span>
                  </div>

                  {(draftRecurrence ?? inlineParsed.recurrence) && (
                    <div
                      className="rounded-xl px-2.5 py-1.5 space-y-1.5"
                      style={{
                        backgroundColor: 'var(--fp-amber-soft)',
                        border: '1px solid var(--fp-amber-border)',
                      }}
                    >
                      {(draftRecurrence ?? inlineParsed.recurrence) === 'weekly' && (
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-medium shrink-0" style={{ color: 'var(--fp-text-2)' }}>
                            {isZh ? '每周提醒日' : 'Weekly day'}
                          </span>
                          <div className="inline-flex items-center gap-0.5">
                            {WEEKDAY_OPTIONS.map((wd) => {
                              const active =
                                getWeekdayIndex(draftStartDate || inlineParsed.scheduledDate || logicalToday) === wd.value;
                              return (
                                <button
                                  key={wd.value}
                                  type="button"
                                  onClick={() => {
                                    const nextDate = resolveDateForWeekday(logicalToday, wd.value);
                                    setDraftStartDate(nextDate);
                                    if (draftDueTime) setDraftDueDate(nextDate);
                                  }}
                                  className="w-5 h-5 rounded-md text-[10px] font-medium transition-colors"
                                  style={
                                    active
                                      ? {
                                          backgroundColor: 'var(--fp-amber)',
                                          color: 'var(--fp-on-amber)',
                                        }
                                      : {
                                          backgroundColor: 'var(--fp-card)',
                                          color: 'var(--fp-text-2)',
                                        }
                                  }
                                >
                                  {isZh ? wd.zh : wd.en.slice(0, 2)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-medium shrink-0" style={{ color: 'var(--fp-text-2)' }}>
                          {isZh ? '提醒时间' : 'Reminder'}
                        </span>
                        <div className="flex items-center gap-1">
                          {(['09:00', '14:00', '18:00'] as const).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setDraftStartTime(preset);
                                if (!draftStartDate) setDraftStartDate(logicalToday);
                              }}
                              className="rounded-md px-1.5 py-0.5 font-mono text-[9.5px] transition-colors"
                              style={{
                                backgroundColor:
                                  draftStartTime === preset ? 'var(--fp-amber)' : 'var(--fp-card)',
                                color: draftStartTime === preset ? 'var(--fp-on-amber)' : 'var(--fp-text-2)',
                              }}
                            >
                              {preset}
                            </button>
                          ))}
                          <input
                            type="time"
                            value={draftStartTime}
                            onChange={(e) => {
                              setDraftStartTime(e.target.value);
                              if (!draftStartDate) setDraftStartDate(logicalToday);
                            }}
                            className="rounded-md px-1.5 py-0.5 font-mono text-[10px] focus:outline-none"
                            style={{
                              backgroundColor: 'var(--fp-card)',
                              border: '1px solid var(--fp-border-strong)',
                              color: 'var(--fp-text)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {showRangeOptions && (
                    <div
                      className="rounded-xl p-2 space-y-1.5 text-[11px] fp-surface-enter"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        border: '1px solid var(--fp-border-strong)',
                      }}
                    >
                      <TimeRangePicker
                        locale={locale}
                        logicalToday={logicalToday}
                        startDate={draftStartDate}
                        startTime={draftStartTime}
                        dueDate={draftDueDate}
                        dueTime={draftDueTime}
                        estimatedMin={null}
                        onChangeRange={(next) => {
                          if (
                            (next.startTime || next.dueTime) &&
                            inlineParsed.tokens.some((tok) => tok.kind === 'timeRange')
                          ) {
                            setInlineInput(removeTimeTokensFromInput(inlineInput));
                          }
                          setDraftStartDate(next.startDate);
                          setDraftStartTime(next.startTime);
                          setDraftDueDate(next.dueDate);
                          setDraftDueTime(next.dueTime);
                        }}
                      />
                    </div>
                  )}
                </form>

                {/* Scrollable Queued Task List (Next — zero duplication with FocusedStrip) + Collapsible Completed */}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden fp-scroll space-y-1.5 pr-0.5">
                  {focusedTasks.length > 0 && queuedTasks.length > 0 && (
                    <div
                      className="flex items-center justify-between px-1 pt-0.5 text-[10.5px] font-medium"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      <span>{isZh ? `接下来 · ${queuedTasks.length}` : `Next · ${queuedTasks.length}`}</span>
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
                            onClick={() => setActiveView('trajectory')}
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
                          <div className="scale-90 -my-2">
                            <SunriseEmptyIllustration />
                          </div>
                          <div className="text-center space-y-0.5">
                            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--fp-text)' }}>
                              {isZh ? '轻记一件当下要做的事，开启今日微澜' : 'Jot down one thing to start your calm focus'}
                            </div>
                            <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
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
                                  setInlineInput(sample);
                                  inlineInputRef.current?.focus();
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-[var(--fp-card-hover)]"
                                style={{
                                  backgroundColor: 'var(--fp-card-subtle)',
                                  border: '1px solid var(--fp-border)',
                                  color: 'var(--fp-text-2)',
                                }}
                              >
                                <span className="truncate">{sample}</span>
                                <span className="shrink-0 text-[10px]" style={{ color: 'var(--fp-accent)' }}>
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
                                {isZh ? '体验 3 条示范任务' : 'Load 3 Starter Tasks'}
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
                    queuedTasks.map((task) => (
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
                        onDragStart={() => setDraggedId(task.id)}
                        onDrop={() => void handleManualDrop(task.id)}
                        onToggleComplete={(tk) => void handleCompleteLinked(tk)}
                        onToggleFocus={(id) => void handleToggleFocusLinked(id)}
                        onAddToFocusQueue={(id) => void handleAddToFocusQueueLinked(id)}
                        onDefer1h={(id) => void api.deferTask(id, '+1h', logicalToday).then(onRefresh)}
                        onMoveTomorrow={(id) =>
                          void api.deferTask(id, 'tomorrow', logicalToday).then((moved) => {
                            setExtraCalendarTasks((prev) => [
                              ...prev.filter((tk) => tk.id !== moved.id),
                              moved,
                            ]);
                            onRefresh();
                          })
                        }
                        onCopyTask={(tk) => void handleCopyTask(tk)}
                        onOpenEditor={openTaskEditor}
                        onChangeEditDraft={setEditDraft}
                        onCancelEdit={() => setEditingTaskId(null)}
                        onSaveEdit={(tk) => void handleSaveTaskEdit(tk)}
                        onToggleSubtaskDrawer={toggleSubtaskDrawer}
                        onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                        onReorderSubtasks={(taskId, orderedIds) => void onReorderSubtasks(taskId, orderedIds)}
                        onDeleteSubtask={(subId) => void api.deleteSubtask(subId).then(onRefresh)}
                        onChangeSubtaskDraft={(id, val) =>
                          setSubtaskDrafts((prev) => ({ ...prev, [id]: val }))
                        }
                        onAddSubtask={(id) => void handleAddSubtask(id)}
                        onSoftDelete={(tk) => void onSoftDeleteWithUndo(tk)}
                        onRenameTitle={handleRenameTaskTitle}
                        onWheelEstimate={onUpdateEstimate}
                      />
                    ))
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
                          <span className="font-medium">
                            {isZh
                              ? `未来 7 天规划 (${totalUpcomingCount})`
                              : `Upcoming 7 Days (${totalUpcomingCount})`}
                          </span>
                        </span>
                      </button>

                      {upcomingListOpen && (
                        <div className="mt-1.5 space-y-2 pl-1">
                          {upcomingGroups.map((group) => (
                            <div key={group.dateStr} className="space-y-1">
                              <div
                                className="px-1 text-[10px] font-medium"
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
                                        onClick={() => void onToggleCompleteWithUndo(ut)}
                                        className="w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors hover:border-[var(--fp-emerald)]"
                                        style={{ borderColor: 'var(--fp-border-strong)' }}
                                        title={isZh ? '标记完成' : 'Complete'}
                                      >
                                        <Check className="w-2.5 h-2.5 opacity-0 group-hover/upcoming:opacity-40" />
                                      </button>
                                      {(ut.priority === 'P0' || ut.priority === 'P1') && (
                                        <span
                                          className={`shrink-0 rounded px-1 py-0.5 text-[9.5px] font-semibold leading-none ${PRIORITY_BADGE[ut.priority]}`}
                                        >
                                          {ut.priority}
                                        </span>
                                      )}
                                      <span
                                        className="truncate"
                                        style={{ color: 'var(--fp-text)' }}
                                        title={ut.title}
                                      >
                                        {ut.title}
                                      </span>
                                      {timeLabel && (
                                        <span
                                          className="shrink-0 text-[10px] font-mono tabular-nums"
                                          style={{ color: 'var(--fp-text-3)' }}
                                        >
                                          {timeLabel}
                                        </span>
                                      )}
                                      {ut.recurrence && (
                                        <span
                                          className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] shrink-0"
                                          style={{
                                            backgroundColor: 'var(--fp-amber-soft)',
                                            color: 'var(--fp-amber)',
                                          }}
                                        >
                                          <Repeat className="w-2.5 h-2.5" />
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void api
                                          .updateTask({ id: ut.id, scheduledDate: logicalToday })
                                          .then(onRefresh)
                                      }
                                      className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-medium transition-opacity opacity-80 hover:opacity-100"
                                      style={{
                                        backgroundColor: 'var(--fp-accent-soft)',
                                        color: 'var(--fp-accent)',
                                      }}
                                    >
                                      {isZh ? '移到今天' : 'Today'}
                                    </button>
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
                                    className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-medium"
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
                      )}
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
                          <span>
                            {isZh
                              ? `今日已完成 (${completedTasks.length})`
                              : `Completed Today (${completedTasks.length})`}
                          </span>
                        </span>
                      </button>

                      {completedListOpen && (
                        <div className="mt-1 space-y-1 pl-1">
                          {completedTasks.map((ct) => (
                            <div
                              key={ct.id}
                              className="group/done flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors"
                              style={{
                                backgroundColor: 'var(--fp-card-subtle)',
                                border: '1px solid var(--fp-border)',
                              }}
                            >
                              <span
                                className="truncate line-through opacity-60"
                                style={{ color: 'var(--fp-text-2)' }}
                                title={ct.title}
                              >
                                {ct.title}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCompleteLinked(ct)}
                                className="shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] opacity-70 hover:opacity-100 transition-opacity"
                                style={{
                                  backgroundColor: 'var(--fp-card)',
                                  color: 'var(--fp-text-2)',
                                }}
                                title={t.restorePendingTitle}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>{isZh ? '恢复' : 'Restore'}</span>
                              </button>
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
                                    className="shrink-0 text-[9.5px] font-mono tabular-nums"
                                    style={{ color: 'var(--fp-text-3)' }}
                                  >
                                    {remainMin}m
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleRestoreDeletedLinked(dt.id)}
                                  className="shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-medium hover:opacity-90 transition-opacity"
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
              </div>
            )}
          </>
        )}
      </div>

      <AmbientSoundPopover
        open={showAmbientPopover}
        locale={locale}
        state={ambientState}
        presentationDnd={presentationDnd}
        onSelectKind={(k) => ambientSound.setKind(k)}
        onChangeVolume={(v) => ambientSound.setVolume(v)}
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
            onConfirmQuit={async () => {
              ambientSound.setKind('off');
              const running = focusedTasks.filter((t) => t.focusStartedAt !== null);
              for (const rt of running) {
                try {
                  await api.toggleFocus(rt.id);
                } catch {
                  // Ignore if already stopped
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

      {/* In-Panel Spotlight Quick Capture Modal (⌘K / Ctrl+K) */}
      {quickCapturePresence.mounted && (
        <React.Suspense fallback={null}>
          <QuickCaptureModal
            open={quickCapturePresence.mounted}
            exiting={quickCapturePresence.exiting}
        locale={locale}
        rolloverHour={settings.rolloverHour}
        logicalToday={logicalToday}
        shortcutLabel={settings.shortcutQuickCapture}
        onClose={() => setQuickCaptureOpen(false)}
        onCapture={async (payload) => {
          const created = await api.createTask({
            title: payload.title,
            priority: payload.priority,
            estimatedMin: payload.estimatedMin,
            startAt: payload.startAt,
            dueAt: payload.dueAt,
            scheduledDate: payload.scheduledDate,
            recurrence: payload.recurrence ?? null,
          });
          if (created.scheduledDate !== logicalToday) {
            setExtraCalendarTasks((prev) => [...prev.filter((x) => x.id !== created.id), created]);
          }
          await onRefresh();
          if (payload.focusImmediately && created.scheduledDate === logicalToday) {
            await onToggleFocus(created.id);
          }
        }}
      />
        </React.Suspense>
      )}
    </div>
  );
};
