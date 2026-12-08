import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Lock,
  Minimize2,
  Plus,
  Settings as SettingsIcon,
} from 'lucide-react';
import type { AppSnapshot, FocusState, PeriodicReminder, Priority, Settings, Task } from '../types';
import { api } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { parseQuickCaptureInput } from '../lib/nlp';
import { isRemindersMuted } from '../lib/reminders';
import { formatShortcutDisplay } from '../lib/shortcuts';
import {
  computeCapacity,
  formatMinutesCompact,
  formatMinutesToHoursInput,
  isTaskOverdue,
  isTaskUrgentSoon,
  parseHoursToMinutes,
  sortTasks,
} from '../lib/sorting';
import { SettingsDrawer } from './SettingsDrawer';
import {
  addMinutesToDateTime,
  buildIsoFromLocalDateTime,
  TimeRangePicker,
  toLocalDateStr,
  toLocalTimeStr,
} from './TimeRangePicker';
import { CapacityBar } from './panel/CapacityBar';
import { FocusedStrip } from './panel/FocusedStrip';
import { RolloverBanner } from './panel/RolloverBanner';
import { PRIORITY_BADGE, TaskCard, type TaskEditDraft } from './panel/TaskCard';

interface MainPanelProps {
  snapshot: AppSnapshot;
  locale: ResolvedLocale;
  clickThrough: boolean;
  activePeriodicReminder: PeriodicReminder | null;
  previewTaskAlert: { title: string; subtitle: string } | null;
  onClearPreviewTaskAlert: () => void;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onRefresh: () => Promise<void>;
  onSaveSettings: (next: Settings) => Promise<void>;
  onCollapseCapsule: () => void;
  onToggleCompleteWithUndo: (task: Task) => Promise<void>;
  onSoftDeleteWithUndo: (task: Task) => Promise<void>;
  onToggleFocus: (taskId: string) => Promise<void>;
  onStopFocus: (taskId: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string) => Promise<void>;
  onUpdateEstimate: (taskId: string, nextMin: number) => void;
  onSetFocusState: (taskId: string, state: FocusState) => Promise<void>;
  onJumpToSource: (taskId: string) => Promise<void>;
}

const ALL_PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];
const HOUR_PRESETS = [
  { label: '0.5h', min: 30 },
  { label: '1h', min: 60 },
  { label: '1.5h', min: 90 },
  { label: '2h', min: 120 },
];

const EMPTY_EDIT_DRAFT: TaskEditDraft = {
  priority: 'P2',
  estMin: null,
  hoursText: '',
  startDate: '',
  startTime: '',
  dueDate: '',
  dueTime: '',
};

export const MainPanel: React.FC<MainPanelProps> = ({
  snapshot,
  locale,
  clickThrough,
  activePeriodicReminder,
  previewTaskAlert,
  onClearPreviewTaskAlert,
  onPreviewPeriodic,
  onPreviewTaskAlert,
  onDismissPeriodic,
  onSnoozePeriodic,
  onRefresh,
  onSaveSettings,
  onCollapseCapsule,
  onToggleCompleteWithUndo,
  onSoftDeleteWithUndo,
  onToggleFocus,
  onStopFocus,
  onToggleSubtask,
  onUpdateEstimate,
  onSetFocusState,
  onJumpToSource,
}) => {
  const t = getMessages(locale).panel;
  const [showSettings, setShowSettings] = useState(false);
  const [showMuteMenu, setShowMuteMenu] = useState(false);
  const [inlineInput, setInlineInput] = useState('');
  const [draftFocused, setDraftFocused] = useState(false);
  const [draftPriority, setDraftPriority] = useState<Priority | null>(null);
  const [draftEstMin, setDraftEstMin] = useState<number | null>(null);
  const [draftHoursText, setDraftHoursText] = useState('');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftStartTime, setDraftStartTime] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftDueTime, setDraftDueTime] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<TaskEditDraft>(EMPTY_EDIT_DRAFT);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [expandedSubtaskIds, setExpandedSubtaskIds] = useState<Set<string>>(new Set());
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [showCompleted, setShowCompleted] = useState(false);
  const [focusStripCollapsed, setFocusStripCollapsed] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const { settings, todayTasks, rolloverTasks, logicalToday, backupStatus } = snapshot;

  const pendingTasks = useMemo(
    () =>
      sortTasks(
        todayTasks.filter((t) => t.status === 'pending'),
        settings.sortMode,
      ),
    [todayTasks, settings.sortMode],
  );

  const completedTasks = useMemo(
    () => todayTasks.filter((t) => t.status === 'completed'),
    [todayTasks],
  );

  const focusedTasks = useMemo(
    () => pendingTasks.filter((t) => t.isFocused),
    [pendingTasks],
  );

  const muted = isRemindersMuted(settings);

  const urgentAlertTask = useMemo(
    () =>
      muted
        ? null
        : (pendingTasks.find(
            (t) =>
              isTaskOverdue(t) || (t.priority === 'P0' && isTaskUrgentSoon(t, new Date(), 10)),
          ) ?? null),
    [pendingTasks, muted],
  );

  const [capNow, setCapNow] = useState<Date>(() => new Date());
  const hasActiveFocusTimer = useMemo(
    () => pendingTasks.some((t) => t.isFocused && t.focusStartedAt !== null),
    [pendingTasks],
  );

  useEffect(() => {
    setCapNow(new Date());
    if (!hasActiveFocusTimer) return;
    const id = window.setInterval(() => setCapNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [hasActiveFocusTimer, todayTasks]);

  const capacity = useMemo(
    () => computeCapacity(todayTasks, settings.dailyCapacityMin, capNow),
    [todayTasks, settings.dailyCapacityMin, capNow],
  );

  const handleHeaderDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    void api.startWindowDrag();
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseQuickCaptureInput(inlineInput, new Date(), settings.rolloverHour, locale);
    if (!parsed.title.trim()) return;

    const effectivePriority = draftPriority ?? parsed.priority;
    const effectiveEst = draftEstMin ?? parsed.estimatedMin;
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

    await api.createTask({
      title: parsed.title,
      priority: effectivePriority,
      estimatedMin: effectiveEst,
      startAt: effectiveStartAt,
      dueAt: effectiveDueAt,
      scheduledDate: effectiveScheduled,
    });
    setInlineInput('');
    setDraftPriority(null);
    setDraftEstMin(null);
    setDraftHoursText('');
    setDraftStartDate('');
    setDraftStartTime('');
    setDraftDueDate('');
    setDraftDueTime('');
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
      // Clipboard may be unavailable in restricted contexts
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
    });
    setEditingTaskId(null);
    await onRefresh();
  };

  const updateDraftEstimate = (nextMin: number | null, nextHoursText?: string) => {
    setDraftEstMin(nextMin);
    setDraftHoursText(nextHoursText ?? formatMinutesToHoursInput(nextMin));
    if (nextMin && draftStartTime) {
      const computed = addMinutesToDateTime(draftStartDate || logicalToday, draftStartTime, nextMin);
      if (computed) {
        if (!draftStartDate) setDraftStartDate(logicalToday);
        setDraftDueDate(computed.date);
        setDraftDueTime(computed.time);
      }
    }
  };

  const showDraftToolbar =
    draftFocused ||
    inlineInput.trim().length > 0 ||
    draftPriority !== null ||
    draftEstMin !== null ||
    draftStartTime !== '' ||
    draftDueTime !== '';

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
    const ids = pendingTasks.map((t) => t.id);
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

  return (
    <div className="h-full w-full p-1 bg-transparent">
      <div className="h-full w-full rounded-[22px] glass-surface p-3 flex flex-col gap-2 overflow-hidden fp-surface-enter">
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
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.65)] shrink-0" />
            <h1 className="font-display text-[15px] font-semibold tracking-tight text-slate-50 whitespace-nowrap">
              FloatPlan
            </h1>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
              {logicalToday.slice(5)}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleSortMode}
              className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] whitespace-nowrap transition-colors ${
                settings.sortMode === 'smart'
                  ? 'bg-sky-400/15 text-sky-200 border border-sky-400/30'
                  : 'bg-white/10 text-slate-200 border border-white/15'
              }`}
              title={t.sortTitle}
            >
              <ArrowDownUp className="w-3 h-3" />
              {settings.sortMode === 'smart' ? t.sortSmart : t.sortManual}
            </button>
            <button
              type="button"
              onClick={() => void api.setClickThrough(!clickThrough)}
              className={`p-1.5 rounded-lg transition-colors ${
                clickThrough
                  ? 'bg-red-500/25 text-red-200'
                  : 'hover:bg-white/10 text-slate-300'
              }`}
              title={t.clickThroughTitle(formatShortcutDisplay(settings.shortcutClickThrough))}
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMuteMenu((m) => !m)}
                className={`p-1.5 rounded-lg transition-colors ${
                  muted
                    ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                    : 'hover:bg-white/10 text-slate-300'
                }`}
                title={muted ? t.muteTitleMuted : t.muteTitleActive}
              >
                {muted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              </button>
              {showMuteMenu && (
                <div className="absolute right-0 top-8 z-30 w-36 rounded-xl glass-surface p-1.5 shadow-xl flex flex-col gap-0.5 text-[11px] fp-surface-enter">
                  <button
                    type="button"
                    onClick={() => applyQuickMute('1h')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    {t.mute1h}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('2h')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    {t.mute2h}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('today')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    {t.muteToday}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('forever')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    {t.muteForever}
                  </button>
                  {muted && (
                    <button
                      type="button"
                      onClick={() => applyQuickMute('off')}
                      className="rounded-lg px-2 py-1 text-left text-sky-200 bg-sky-400/15 hover:bg-sky-400/25 mt-0.5"
                    >
                      {t.muteOff}
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className={`p-1.5 rounded-lg transition-colors ${
                showSettings ? 'bg-sky-400/20 text-sky-200' : 'hover:bg-white/10 text-slate-300'
              }`}
              title={t.settingsTitle}
            >
              <SettingsIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCollapseCapsule}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-400/15 px-1.5 py-1 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/25 transition-colors whitespace-nowrap"
              title={t.collapseCapsuleTitle}
            >
              <Minimize2 className="w-3 h-3" />
              {t.collapseCapsule}
            </button>
          </div>
        </header>

        {clickThrough && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] text-red-100 shrink-0">
            {t.clickThroughPrefix}
            <kbd className="font-mono">{formatShortcutDisplay(settings.shortcutClickThrough)}</kbd>
            {t.clickThroughSuffix}
          </div>
        )}

        {showSettings ? (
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
          />
        ) : (
          <>
            {activePeriodicReminder && (
              <div className="rounded-xl border border-sky-400/40 bg-sky-400/15 px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter">
                <div className="flex items-center gap-2 min-w-0">
                  <Coffee className="w-4 h-4 text-sky-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-sky-200">
                      {t.periodicLabel(activePeriodicReminder.intervalMin)}
                    </div>
                    <div className="text-xs text-slate-50 truncate">
                      {activePeriodicReminder.title}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onDismissPeriodic}
                    className="rounded-lg border border-sky-400/45 bg-sky-400/20 px-2 py-1 text-[11px] font-medium text-sky-100 hover:bg-sky-400/30"
                  >
                    {t.gotIt}
                  </button>
                  <button
                    type="button"
                    onClick={onSnoozePeriodic}
                    className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                  >
                    {t.snooze10m}
                  </button>
                </div>
              </div>
            )}

            {previewTaskAlert && (
              <div className="rounded-xl border border-red-400/45 bg-red-500/18 px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-red-200">
                      {previewTaskAlert.subtitle}
                    </div>
                    <div className="text-xs text-red-50 truncate">{previewTaskAlert.title}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearPreviewTaskAlert}
                  className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-slate-100 hover:bg-white/15"
                >
                  {t.closePreview}
                </button>
              </div>
            )}

            {urgentAlertTask && !previewTaskAlert && (
              <div className="rounded-xl border border-red-400/45 bg-red-500/18 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-red-200">
                      {isTaskOverdue(urgentAlertTask) ? t.taskOverdue : t.taskDueSoon}
                    </div>
                    <div className="text-xs text-red-50 truncate">{urgentAlertTask.title}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onToggleFocus(urgentAlertTask.id)}
                    className="rounded-lg border border-red-300/45 bg-red-500/25 px-2 py-1 text-[11px] font-medium text-red-50 hover:bg-red-500/35"
                  >
                    {t.focusNow}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void api.deferTask(urgentAlertTask.id, '+1h', logicalToday).then(onRefresh)
                    }
                    className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"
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
              onToggleCollapse={() => setFocusStripCollapsed((c) => !c)}
              onCollapseCapsule={onCollapseCapsule}
              onToggleFocus={(id) => void onToggleFocus(id)}
              onToggleComplete={(task) => void onToggleCompleteWithUndo(task)}
              onStopFocus={(id) => void onStopFocus(id)}
              onSetFocusState={(id, st) => void onSetFocusState(id, st)}
              onJumpToSource={(id) => void onJumpToSource(id)}
            />

            {/* Inline Quick Capture */}
            <form onSubmit={handleInlineSubmit} className="space-y-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={inlineInput}
                  onFocus={() => setDraftFocused(true)}
                  onChange={(e) => setInlineInput(e.target.value)}
                  placeholder={t.inlinePlaceholder}
                  className="flex-1 rounded-xl border border-white/15 bg-[#282E3A]/75 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-400/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!inlineInput.trim()}
                  className="shrink-0 rounded-xl border border-sky-400/45 bg-sky-400/20 p-2 text-sky-100 hover:bg-sky-400/30 disabled:opacity-40"
                  title={t.addTaskBtn}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {showDraftToolbar && (
                <div className="rounded-xl border border-white/10 bg-[#282E3A]/70 p-2 space-y-1.5 text-[11px] fp-surface-enter">
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-[10.5px]">{t.priorityLabel}</span>
                      {ALL_PRIORITIES.map((p) => {
                        const active = (draftPriority ?? 'P2') === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setDraftPriority(draftPriority === p ? null : p)}
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] transition-colors ${
                              active && draftPriority !== null
                                ? PRIORITY_BADGE[p]
                                : active
                                  ? 'border-sky-400/30 bg-sky-400/10 text-sky-200'
                                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-[10.5px]">{t.durationLabel}</span>
                      {HOUR_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            const next = draftEstMin === preset.min ? null : preset.min;
                            updateDraftEstimate(next);
                          }}
                          className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] transition-colors ${
                            draftEstMin === preset.min
                              ? 'border-sky-400/45 bg-sky-400/20 text-sky-100'
                              : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                      <div className="inline-flex items-center rounded-md border border-white/10 bg-[#303745]/80 px-1.5 py-0.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={t.durationPlaceholder}
                          value={draftHoursText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateDraftEstimate(parseHoursToMinutes(raw), raw);
                          }}
                          className="w-10 bg-transparent text-center font-mono text-[10.5px] text-sky-200 placeholder:text-slate-500 focus:outline-none"
                        />
                        <span className="text-[10px] font-mono text-slate-400">h</span>
                      </div>
                    </div>
                  </div>

                  <TimeRangePicker
                    locale={locale}
                    logicalToday={logicalToday}
                    startDate={draftStartDate}
                    startTime={draftStartTime}
                    dueDate={draftDueDate}
                    dueTime={draftDueTime}
                    estimatedMin={draftEstMin}
                    onChangeRange={(next) => {
                      setDraftStartDate(next.startDate);
                      setDraftStartTime(next.startTime);
                      setDraftDueDate(next.dueDate);
                      setDraftDueTime(next.dueTime);
                      if (next.estimatedMin !== undefined) {
                        setDraftEstMin(next.estimatedMin);
                        setDraftHoursText(formatMinutesToHoursInput(next.estimatedMin));
                      }
                    }}
                  />

                  <div className="flex justify-end pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFocused(false);
                        setDraftPriority(null);
                        setDraftEstMin(null);
                        setDraftHoursText('');
                        setDraftStartDate('');
                        setDraftStartTime('');
                        setDraftDueDate('');
                        setDraftDueTime('');
                      }}
                      className="text-[10.5px] text-slate-400 hover:text-slate-200"
                    >
                      {t.collapseOptions}
                    </button>
                  </div>
                </div>
              )}
            </form>

            <CapacityBar capacity={capacity} locale={locale} />

            {/* Scrollable Task List */}
            <div className="flex-1 min-h-0 overflow-y-auto fp-scroll space-y-1.5 pr-0.5">
              {pendingTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-xs text-slate-400">
                  {t.emptyListPrefix}
                  <kbd className="font-mono text-slate-300">
                    {formatShortcutDisplay(settings.shortcutQuickCapture)}
                  </kbd>
                  {t.emptyListSuffix}
                </div>
              ) : (
                pendingTasks.map((task) => (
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
                    onDragStart={() => setDraggedId(task.id)}
                    onDrop={() => void handleManualDrop(task.id)}
                    onToggleComplete={(tk) => void onToggleCompleteWithUndo(tk)}
                    onToggleFocus={(id) => void onToggleFocus(id)}
                    onDefer1h={(id) => void api.deferTask(id, '+1h', logicalToday).then(onRefresh)}
                    onMoveTomorrow={(id) =>
                      void api.deferTask(id, 'tomorrow', logicalToday).then(onRefresh)
                    }
                    onCopyTask={(tk) => void handleCopyTask(tk)}
                    onOpenEditor={openTaskEditor}
                    onChangeEditDraft={setEditDraft}
                    onCancelEdit={() => setEditingTaskId(null)}
                    onSaveEdit={(tk) => void handleSaveTaskEdit(tk)}
                    onToggleSubtaskDrawer={toggleSubtaskDrawer}
                    onToggleSubtask={(subId) => void onToggleSubtask(subId)}
                    onDeleteSubtask={(subId) => void api.deleteSubtask(subId).then(onRefresh)}
                    onChangeSubtaskDraft={(id, val) =>
                      setSubtaskDrafts((prev) => ({ ...prev, [id]: val }))
                    }
                    onAddSubtask={(id) => void handleAddSubtask(id)}
                    onSoftDelete={(tk) => void onSoftDeleteWithUndo(tk)}
                    onWheelEstimate={onUpdateEstimate}
                  />
                ))
              )}

              {/* Collapsible Completed Section */}
              {completedTasks.length > 0 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCompleted((v) => !v)}
                    className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 py-1"
                  >
                    {showCompleted ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    {t.completedTitle(completedTasks.length)}
                  </button>
                  {showCompleted && (
                    <div className="space-y-1 mt-1">
                      {completedTasks.map((ct) => {
                        const actualMin = Math.round(ct.actualSec / 60);
                        return (
                          <div
                            key={ct.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#282E3A]/45 border border-white/5 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => void onToggleCompleteWithUndo(ct)}
                                className="w-3.5 h-3.5 rounded bg-sky-400/25 border border-sky-400/45 flex items-center justify-center shrink-0"
                                title={t.restorePendingTitle}
                              >
                                <Check className="w-2.5 h-2.5 text-sky-200" />
                              </button>
                              <span className="line-through text-slate-400 truncate select-text cursor-text">
                                {ct.title}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                              {t.actualLabel(
                                formatMinutesCompact(actualMin),
                                ct.estimatedMin ? formatMinutesCompact(ct.estimatedMin) : null,
                              )}
                            </span>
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
      </div>
    </div>
  );
};
