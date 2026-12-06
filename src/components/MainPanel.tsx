import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  BellOff,
  CalendarArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  GripVertical,
  History,
  ListPlus,
  Lock,
  Minimize2,
  Pause,
  Play,
  Plus,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSnapshot, PeriodicReminder, Priority, Settings, Task } from '../types';
import { api } from '../lib/api';
import { parseQuickCaptureInput } from '../lib/nlp';
import { isRemindersMuted } from '../lib/reminders';
import { formatShortcutDisplay } from '../lib/shortcuts';
import {
  computeCapacity,
  formatDateTimeShort,
  formatMinutesCompact,
  formatMinutesToHoursInput,
  getTaskSpanInfo,
  isTaskOverdue,
  isTaskUrgentSoon,
  parseHoursToMinutes,
  sortTasks,
} from '../lib/sorting';
import { SettingsDrawer } from './SettingsDrawer';

interface MainPanelProps {
  snapshot: AppSnapshot;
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
}

const PRIORITY_BADGE: Record<Priority, string> = {
  P0: 'bg-red-500/25 border-red-400/50 text-red-200',
  P1: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
  P2: 'bg-sky-400/20 border-sky-400/40 text-sky-100',
  P3: 'bg-slate-400/15 border-slate-300/25 text-slate-300',
};

const ALL_PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];
const HOUR_PRESETS = [
  { label: '0.5h', min: 30 },
  { label: '1h', min: 60 },
  { label: '1.5h', min: 90 },
  { label: '2h', min: 120 },
];

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function buildIsoFromLocalDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr) return null;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function offsetDaysDate(baseDateStr: string, deltaDays: number): string {
  const d = new Date(`${baseDateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

export const MainPanel: React.FC<MainPanelProps> = ({
  snapshot,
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
}) => {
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
  const [editPriority, setEditPriority] = useState<Priority>('P2');
  const [editEstMin, setEditEstMin] = useState<number | null>(null);
  const [editHoursText, setEditHoursText] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editDueTime, setEditDueTime] = useState('');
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

  const capacity = useMemo(
    () => computeCapacity(todayTasks, settings.dailyCapacityMin),
    [todayTasks, settings.dailyCapacityMin],
  );

  const handleHeaderDrag = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    void api.startWindowDrag();
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseQuickCaptureInput(inlineInput, new Date(), settings.rolloverHour);
    if (!parsed.title.trim()) return;

    const effectivePriority = draftPriority ?? parsed.priority;
    const effectiveEst = draftEstMin ?? parsed.estimatedMin;
    const manualStartAt =
      draftStartTime.trim() !== ''
        ? buildIsoFromLocalDateTime(draftStartDate || logicalToday, draftStartTime)
        : null;
    const manualDueAt =
      draftDueTime.trim() !== ''
        ? buildIsoFromLocalDateTime(draftDueDate || logicalToday, draftDueTime)
        : null;
    const effectiveDueAt = manualDueAt ?? parsed.dueAt;
    const effectiveScheduled =
      draftStartDate || (manualDueAt && draftDueDate ? draftDueDate : parsed.scheduledDate);

    await api.createTask({
      title: parsed.title,
      priority: effectivePriority,
      estimatedMin: effectiveEst,
      startAt: manualStartAt,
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

  const applyDraftStartPreset = (preset: 'now' | '+30m') => {
    const now = new Date();
    const target = preset === 'now' ? now : new Date(now.getTime() + 1_800_000);
    setDraftStartDate(toLocalDateStr(target));
    setDraftStartTime(toLocalTimeStr(target));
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

  const applyDraftDeadlinePreset = (preset: '+1h' | '18:00' | 'tomorrow') => {
    const now = new Date();
    if (preset === '+1h') {
      const target = new Date(now.getTime() + 3_600_000);
      setDraftDueDate(toLocalDateStr(target));
      setDraftDueTime(toLocalTimeStr(target));
    } else if (preset === '18:00') {
      setDraftDueDate(logicalToday);
      setDraftDueTime('18:00');
    } else {
      setDraftDueDate(offsetDaysDate(logicalToday, 1));
      setDraftDueTime('18:00');
    }
  };

  const openTaskEditor = (task: Task) => {
    if (editingTaskId === task.id) {
      setEditingTaskId(null);
      return;
    }
    setEditingTaskId(task.id);
    setEditPriority(task.priority);
    setEditEstMin(task.estimatedMin);
    setEditHoursText(formatMinutesToHoursInput(task.estimatedMin));
    if (task.startAt) {
      const sd = new Date(task.startAt);
      if (!Number.isNaN(sd.getTime())) {
        setEditStartDate(toLocalDateStr(sd));
        setEditStartTime(toLocalTimeStr(sd));
      } else {
        setEditStartDate(task.scheduledDate || logicalToday);
        setEditStartTime('');
      }
    } else {
      setEditStartDate(task.scheduledDate || logicalToday);
      setEditStartTime('');
    }
    if (task.dueAt) {
      const d = new Date(task.dueAt);
      if (!Number.isNaN(d.getTime())) {
        setEditDueDate(toLocalDateStr(d));
        setEditDueTime(toLocalTimeStr(d));
        return;
      }
    }
    setEditDueDate(task.scheduledDate || logicalToday);
    setEditDueTime('');
  };

  const handleSaveTaskEdit = async (task: Task) => {
    const nextStartAt =
      editStartTime.trim() !== ''
        ? buildIsoFromLocalDateTime(editStartDate || task.scheduledDate || logicalToday, editStartTime)
        : null;
    const nextDueAt =
      editDueTime.trim() !== ''
        ? buildIsoFromLocalDateTime(editDueDate || task.scheduledDate || logicalToday, editDueTime)
        : null;

    await api.updateTask({
      id: task.id,
      priority: editPriority,
      estimatedMin: editEstMin,
      startAt: nextStartAt,
      dueAt: nextDueAt,
    });
    setEditingTaskId(null);
    await onRefresh();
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

  const capFillPct = Math.min(100, Math.round(capacity.ratio * 100));

  return (
    <div className="h-full w-full p-1 bg-transparent">
      <div className="h-full w-full rounded-[22px] glass-surface p-3 flex flex-col gap-2 overflow-hidden fp-surface-enter">
        {/* Draggable Header (double-click blank area to collapse to capsule) */}
        <header
          onPointerDown={handleHeaderDrag}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onCollapseCapsule();
          }}
          className="flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing shrink-0 select-none"
          title="拖拽移动窗口，双击空白处收起为胶囊"
        >
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.65)] shrink-0" />
            <h1 className="font-display text-[15px] font-semibold tracking-tight text-slate-50 whitespace-nowrap">
              FloatPlan
            </h1>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-300 whitespace-nowrap shrink-0">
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
              title="切换智能排序 / 手动排序"
            >
              <ArrowDownUp className="w-3 h-3" />
              {settings.sortMode === 'smart' ? '智能' : '手动'}
            </button>
            <button
              type="button"
              onClick={() => void api.setClickThrough(!clickThrough)}
              className={`p-1.5 rounded-lg transition-colors ${
                clickThrough
                  ? 'bg-red-500/25 text-red-200'
                  : 'hover:bg-white/10 text-slate-300'
              }`}
              title={`鼠标穿透锁定 (${formatShortcutDisplay(settings.shortcutClickThrough)})`}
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
                title={muted ? '提醒已屏蔽（点击管理）' : '提醒屏蔽 / 免打扰'}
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
                    静音 1 小时
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('2h')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    静音 2 小时
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('today')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    今日屏蔽全部提醒
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickMute('forever')}
                    className="rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-white/10"
                  >
                    持续屏蔽
                  </button>
                  {muted && (
                    <button
                      type="button"
                      onClick={() => applyQuickMute('off')}
                      className="rounded-lg px-2 py-1 text-left text-sky-200 bg-sky-400/15 hover:bg-sky-400/25 mt-0.5"
                    >
                      恢复提醒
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
              title="偏好设置与备份"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCollapseCapsule}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-400/15 px-1.5 py-1 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/25 transition-colors whitespace-nowrap"
              title="收起为桌面专注胶囊"
            >
              <Minimize2 className="w-3 h-3" />
              胶囊
            </button>
          </div>
        </header>

        {clickThrough && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] text-red-100 shrink-0">
            已开启鼠标穿透锁定，按{' '}
            <kbd className="font-mono">{formatShortcutDisplay(settings.shortcutClickThrough)}</kbd>{' '}
            或托盘菜单解除
          </div>
        )}

        {showSettings ? (
          <SettingsDrawer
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
            {/* Periodic Rest / Custom Reminder Banner (in-panel only, no OS popup) */}
            {activePeriodicReminder && (
              <div className="rounded-xl border border-sky-400/40 bg-sky-400/15 px-3 py-2 flex items-center justify-between gap-2 shrink-0 fp-surface-enter">
                <div className="flex items-center gap-2 min-w-0">
                  <Coffee className="w-4 h-4 text-sky-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-sky-200">
                      定期提醒 · 每 {activePeriodicReminder.intervalMin} 分钟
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
                    知道了
                  </button>
                  <button
                    type="button"
                    onClick={onSnoozePeriodic}
                    className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                  >
                    延后 10m
                  </button>
                </div>
              </div>
            )}

            {/* Preview Task Alert Banner */}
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
                  关闭预览
                </button>
              </div>
            )}

            {/* P0 / Overdue Crimson Warning Banner */}
            {urgentAlertTask && !previewTaskAlert && (
              <div className="rounded-xl border border-red-400/45 bg-red-500/18 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-red-200">
                      {isTaskOverdue(urgentAlertTask) ? '任务已逾期' : '紧急任务即将到期'}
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
                    立即专注
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void api.deferTask(urgentAlertTask.id, '+1h', logicalToday).then(onRefresh)
                    }
                    className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                  >
                    顺延 1h
                  </button>
                </div>
              </div>
            )}

            {/* Yesterday Rollover Banner */}
            {rolloverTasks.length > 0 && (
              <div className="rounded-xl border border-sky-400/30 bg-[#282E3A]/80 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <History className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span className="text-xs text-slate-200 truncate">
                    昨日遗留 <strong className="font-mono">{rolloverTasks.length}</strong> 项未完成
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void api
                        .rolloverTasks(
                          'move_all',
                          rolloverTasks.map((t) => t.id),
                          logicalToday,
                        )
                        .then(onRefresh)
                    }
                    className="rounded-lg border border-sky-400/40 bg-sky-400/20 px-2 py-1 text-[11px] text-sky-100 hover:bg-sky-400/30"
                  >
                    全部移入
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void api
                        .rolloverTasks(
                          'abandon_all',
                          rolloverTasks.map((t) => t.id),
                          logicalToday,
                        )
                        .then(onRefresh)
                    }
                    className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                  >
                    忽略
                  </button>
                </div>
              </div>
            )}

            {/* Parallel Focus Strip */}
            {focusedTasks.length > 0 && (
              <div className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-2.5 py-1.5 space-y-1 shrink-0">
                <div className="flex items-center justify-between text-[11px] text-sky-200">
                  <button
                    type="button"
                    onClick={() => setFocusStripCollapsed((c) => !c)}
                    className="inline-flex items-center gap-1 font-medium hover:text-sky-100"
                    title={focusStripCollapsed ? '展开并行专注列表' : '收起并行专注列表'}
                  >
                    {focusStripCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>并行专注中（{focusedTasks.length}/4）</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCollapseCapsule}
                    className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/30 transition-colors whitespace-nowrap"
                  >
                    <Minimize2 className="w-3 h-3" />
                    收起为胶囊
                  </button>
                </div>
                {!focusStripCollapsed && (
                  <div className="space-y-1 max-h-[76px] overflow-y-auto fp-scroll">
                    {focusedTasks.map((ft) => {
                      const running = ft.focusStartedAt !== null;
                      return (
                        <div
                          key={ft.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#282E3A]/65 px-2 py-0.5 text-[11.5px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                running ? 'bg-sky-300' : 'bg-slate-400'
                              }`}
                            />
                            <span className="truncate text-slate-100">{ft.title}</span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void onToggleFocus(ft.id)}
                              className="p-1 rounded hover:bg-white/10 text-slate-200"
                              title={running ? '暂停' : '继续'}
                            >
                              {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onToggleCompleteWithUndo(ft)}
                              className="p-1 rounded hover:bg-sky-400/20 text-sky-200"
                              title="完成"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void api.stopFocus(ft.id).then(onRefresh)}
                              className="p-1 rounded hover:bg-white/10 text-slate-400"
                              title="移出专注"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Inline Quick Capture with Auto-Expanding Property Bar */}
            <form onSubmit={handleInlineSubmit} className="space-y-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={inlineInput}
                  onFocus={() => setDraftFocused(true)}
                  onChange={(e) => setInlineInput(e.target.value)}
                  placeholder="添加今日任务（可输入或点选属性）..."
                  className="flex-1 rounded-xl border border-white/15 bg-[#282E3A]/75 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-400/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!inlineInput.trim()}
                  className="shrink-0 rounded-xl border border-sky-400/45 bg-sky-400/20 p-2 text-sky-100 hover:bg-sky-400/30 disabled:opacity-40"
                  title="添加任务"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {showDraftToolbar && (
                <div className="rounded-xl border border-white/10 bg-[#282E3A]/70 p-2 space-y-1.5 text-[11px] fp-surface-enter">
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-[10.5px]">优先级</span>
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
                      <span className="text-slate-400 text-[10.5px]">时长</span>
                      {HOUR_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            const next = draftEstMin === preset.min ? null : preset.min;
                            setDraftEstMin(next);
                            setDraftHoursText(formatMinutesToHoursInput(next));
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
                          placeholder="如 1.5"
                          value={draftHoursText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDraftHoursText(raw);
                            setDraftEstMin(parseHoursToMinutes(raw));
                          }}
                          className="w-10 bg-transparent text-center font-mono text-[10.5px] text-sky-200 placeholder:text-slate-500 focus:outline-none"
                        />
                        <span className="text-[10px] font-mono text-slate-400">h</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-white/10">
                    <span className="text-slate-400 text-[10.5px]">开始</span>
                    <button
                      type="button"
                      onClick={() => applyDraftStartPreset('now')}
                      className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10"
                    >
                      现在
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDraftStartPreset('+30m')}
                      className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-300 hover:bg-white/10"
                    >
                      +0.5h
                    </button>
                    <input
                      type="date"
                      value={draftStartDate || logicalToday}
                      onChange={(e) => setDraftStartDate(e.target.value)}
                      className="rounded-md border border-white/10 bg-[#303745]/85 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-200 focus:border-sky-400/45 focus:outline-none"
                    />
                    <input
                      type="time"
                      value={draftStartTime}
                      onChange={(e) => {
                        if (!draftStartDate) setDraftStartDate(logicalToday);
                        setDraftStartTime(e.target.value);
                      }}
                      className="rounded-md border border-white/10 bg-[#303745]/85 px-1.5 py-0.5 font-mono text-[10.5px] text-sky-200 focus:border-sky-400/45 focus:outline-none"
                    />
                    {draftStartTime && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftStartTime('');
                          setDraftStartDate('');
                        }}
                        className="p-0.5 text-slate-400 hover:text-rose-300"
                        title="清除开始时间"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-white/10">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-slate-400 text-[10.5px]">截止</span>
                      <button
                        type="button"
                        onClick={() => applyDraftDeadlinePreset('+1h')}
                        className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-300 hover:bg-white/10"
                      >
                        +1h
                      </button>
                      <button
                        type="button"
                        onClick={() => applyDraftDeadlinePreset('18:00')}
                        className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-300 hover:bg-white/10"
                      >
                        今天 18:00
                      </button>
                      <button
                        type="button"
                        onClick={() => applyDraftDeadlinePreset('tomorrow')}
                        className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10"
                      >
                        明天
                      </button>
                      <input
                        type="date"
                        value={draftDueDate || logicalToday}
                        onChange={(e) => setDraftDueDate(e.target.value)}
                        className="rounded-md border border-white/10 bg-[#303745]/85 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-200 focus:border-sky-400/45 focus:outline-none"
                      />
                      <input
                        type="time"
                        value={draftDueTime}
                        onChange={(e) => {
                          if (!draftDueDate) setDraftDueDate(logicalToday);
                          setDraftDueTime(e.target.value);
                        }}
                        className="rounded-md border border-white/10 bg-[#303745]/85 px-1.5 py-0.5 font-mono text-[10.5px] text-sky-200 focus:border-sky-400/45 focus:outline-none"
                      />
                      {draftDueTime && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftDueTime('');
                            setDraftDueDate('');
                          }}
                          className="p-0.5 text-slate-400 hover:text-rose-300"
                          title="清除截止时间"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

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
                      收起选项
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Daily Capacity Load Bar */}
            <div className="rounded-xl bg-[#282E3A]/60 border border-white/10 px-2.5 py-1.5 space-y-1 shrink-0">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">今日容量负荷</span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className={capacity.overloadMin > 0 ? 'text-rose-300' : 'text-slate-200'}>
                    {(capacity.totalPlannedMin / 60).toFixed(1)}h /{' '}
                    {(capacity.capacityMin / 60).toFixed(1)}h
                  </span>
                  {capacity.overloadMin > 0 && (
                    <span className="rounded bg-rose-500/25 border border-rose-400/40 px-1.5 py-0.5 text-[10px] text-rose-200">
                      超载 +{formatMinutesCompact(capacity.overloadMin)}
                    </span>
                  )}
                </div>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    capacity.overloadMin > 0 ? 'bg-rose-400' : 'bg-slate-200'
                  }`}
                  style={{ width: `${capFillPct}%` }}
                />
              </div>
              {(capacity.unestimatedCount > 0 || capacity.crossDayCount > 0) && (
                <div
                  className="text-[10px] text-slate-400 truncate"
                  title="跨天任务已按跨越天数均摊计入今日容量负荷"
                >
                  {capacity.unestimatedCount > 0 && (
                    <span>另有 {capacity.unestimatedCount} 项未估时</span>
                  )}
                  {capacity.unestimatedCount > 0 && capacity.crossDayCount > 0 && (
                    <span className="mx-1 text-slate-500">·</span>
                  )}
                  {capacity.crossDayCount > 0 && (
                    <span className="text-sky-300/80">
                      含 {capacity.crossDayCount} 项跨天(已按天均摊)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Scrollable Task List */}
            <div className="flex-1 min-h-0 overflow-y-auto fp-scroll space-y-1.5 pr-0.5">
              {pendingTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-xs text-slate-400">
                  今日待办已清空，按{' '}
                  <kbd className="font-mono text-slate-300">
                    {formatShortcutDisplay(settings.shortcutQuickCapture)}
                  </kbd>{' '}
                  随时录入
                </div>
              ) : (
                pendingTasks.map((task) => {
                  const overdue = isTaskOverdue(task);
                  const startLabel = formatDateTimeShort(task.startAt, logicalToday);
                  const dueLabel = formatDateTimeShort(task.dueAt, logicalToday);
                  const spanInfo = getTaskSpanInfo(task);
                  const expanded = expandedSubtaskIds.has(task.id);
                  const doneSubs = task.subtasks.filter((s) => s.completed).length;

                  return (
                    <div
                      key={task.id}
                      draggable={settings.sortMode === 'manual'}
                      onDragStart={() => setDraggedId(task.id)}
                      onDragOver={(e) => {
                        if (settings.sortMode === 'manual') e.preventDefault();
                      }}
                      onDrop={() => void handleManualDrop(task.id)}
                      className={`group relative rounded-xl border px-2.5 py-2 transition-colors ${
                        overdue
                          ? 'border-red-400/40 bg-red-500/12'
                          : task.isFocused
                            ? 'border-sky-400/40 bg-sky-400/10'
                            : 'border-white/10 bg-[#303745]/70 hover:bg-[#373F4E]/80'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {settings.sortMode === 'manual' && (
                          <GripVertical className="w-3.5 h-3.5 text-slate-500 mt-0.5 cursor-grab shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => void onToggleCompleteWithUndo(task)}
                          className="mt-0.5 w-4 h-4 rounded-md border border-slate-300/45 hover:border-sky-300 flex items-center justify-center shrink-0"
                          title="完成任务"
                        />

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              onClick={() => openTaskEditor(task)}
                              className={`mt-[2px] shrink-0 rounded border px-1 py-0.2 text-[10px] font-mono hover:brightness-110 ${PRIORITY_BADGE[task.priority]}`}
                              title="点击编辑优先级、时长或截止时间"
                            >
                              {task.priority}
                            </button>
                            <span className="text-[13px] font-medium text-slate-100 line-clamp-2 break-words leading-snug select-text cursor-text">
                              {task.title}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] text-slate-400 font-mono tabular-nums">
                            {task.estimatedMin !== null && (
                              <button
                                type="button"
                                onClick={() => openTaskEditor(task)}
                                className="inline-flex items-center gap-0.5 whitespace-nowrap hover:text-sky-200"
                                title="点击修改预估时长"
                              >
                                <Clock className="w-3 h-3" />
                                {formatMinutesCompact(task.estimatedMin)}
                              </button>
                            )}
                            {startLabel && (
                              <button
                                type="button"
                                onClick={() => openTaskEditor(task)}
                                className="whitespace-nowrap hover:text-sky-200"
                                title="点击修改开始时间"
                              >
                                开始 {startLabel}
                              </button>
                            )}
                            {dueLabel && (
                              <button
                                type="button"
                                onClick={() => openTaskEditor(task)}
                                className={`whitespace-nowrap hover:underline ${overdue ? 'text-red-300' : ''}`}
                                title="点击修改截止时间"
                              >
                                截止 {dueLabel}
                                {overdue ? ' · 已逾期' : ''}
                              </button>
                            )}
                            {spanInfo.isCrossDay && (
                              <span className="whitespace-nowrap rounded bg-sky-400/15 border border-sky-400/30 px-1 py-0.2 text-[10px] text-sky-200">
                                跨 {spanInfo.spanDays} 天
                                {spanInfo.todayShareMin > 0
                                  ? ` · 今日均摊 ${formatMinutesCompact(spanInfo.todayShareMin)}`
                                  : ''}
                              </span>
                            )}
                            {task.subtasks.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleSubtaskDrawer(task.id)}
                                className="inline-flex items-center gap-1.5 text-sky-200 hover:text-sky-100"
                              >
                                <span>
                                  子任务 {doneSubs}/{task.subtasks.length}
                                </span>
                                <span className="w-10 h-1 rounded-full bg-white/10 overflow-hidden">
                                  <span
                                    className={`block h-full rounded-full transition-all duration-150 ${
                                      doneSubs === task.subtasks.length
                                        ? 'bg-sky-300'
                                        : 'bg-sky-300/75'
                                    }`}
                                    style={{
                                      width: `${Math.round((doneSubs / task.subtasks.length) * 100)}%`,
                                    }}
                                  />
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 absolute right-1.5 top-1.5 z-10 rounded-lg border border-white/15 bg-[#282E3A]/95 backdrop-blur-md px-1 py-0.5 shadow-lg">
                        <button
                          type="button"
                          onClick={() => void onToggleFocus(task.id)}
                          className="p-1 rounded hover:bg-sky-400/20 text-sky-200"
                          title={
                            task.isFocused && task.focusStartedAt ? '暂停专注' : '开始专注'
                          }
                        >
                          {task.isFocused && task.focusStartedAt ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void api.deferTask(task.id, '+1h', logicalToday).then(onRefresh)
                          }
                          className="px-1 py-0.5 rounded text-[10px] font-mono hover:bg-white/10 text-slate-300"
                          title="顺延 1 小时"
                        >
                          +1h
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void api.deferTask(task.id, 'tomorrow', logicalToday).then(onRefresh)
                          }
                          className="p-1 rounded hover:bg-white/10 text-slate-300"
                          title="移到明天"
                        >
                          <CalendarArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyTask(task)}
                          className="p-1 rounded hover:bg-white/10 text-slate-300"
                          title="复制任务与子任务文本"
                        >
                          {copiedTaskId === task.id ? (
                            <Check className="w-3.5 h-3.5 text-sky-300" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openTaskEditor(task)}
                          className={`p-1 rounded transition-colors ${
                            editingTaskId === task.id
                              ? 'bg-sky-400/20 text-sky-200'
                              : 'hover:bg-white/10 text-slate-300'
                          }`}
                          title="编辑优先级、时长与截止时间"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSubtaskDrawer(task.id)}
                          className="p-1 rounded hover:bg-white/10 text-slate-300"
                          title="管理子任务"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onSoftDeleteWithUndo(task)}
                          className="p-1 rounded hover:bg-rose-500/20 text-rose-300"
                          title="删除任务"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Inline Task Property Editor */}
                      {editingTaskId === task.id && (
                        <div className="mt-2 rounded-xl border border-sky-400/30 bg-[#282E3A]/85 p-2 space-y-2 text-[11px] fp-surface-enter">
                          <div className="flex items-center justify-between gap-1.5 flex-wrap">
                            <div className="flex items-center gap-1">
                              <span className="text-slate-400 text-[10.5px]">优先级</span>
                              {ALL_PRIORITIES.map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setEditPriority(p)}
                                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${
                                    editPriority === p
                                      ? PRIORITY_BADGE[p]
                                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                                  }`}
                                >
                                  {p}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1">
                              <span className="text-slate-400 text-[10.5px]">时长</span>
                              {HOUR_PRESETS.map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    const next = editEstMin === preset.min ? null : preset.min;
                                    setEditEstMin(next);
                                    setEditHoursText(formatMinutesToHoursInput(next));
                                  }}
                                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${
                                    editEstMin === preset.min
                                      ? 'border-sky-400/45 bg-sky-400/20 text-sky-100'
                                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                              <div className="inline-flex items-center rounded-md border border-white/10 bg-[#303745] px-1.5 py-0.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="如 1.5"
                                  value={editHoursText}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setEditHoursText(raw);
                                    setEditEstMin(parseHoursToMinutes(raw));
                                  }}
                                  className="w-10 bg-transparent text-center font-mono text-[10.5px] text-sky-200 placeholder:text-slate-500 focus:outline-none"
                                />
                                <span className="text-[10px] font-mono text-slate-400">h</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 flex-wrap pt-1 border-t border-white/10">
                            <span className="text-slate-400 text-[10.5px]">开始</span>
                            <input
                              type="date"
                              value={editStartDate}
                              onChange={(e) => setEditStartDate(e.target.value)}
                              className="rounded-md border border-white/10 bg-[#303745] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-200 focus:outline-none"
                            />
                            <input
                              type="time"
                              value={editStartTime}
                              onChange={(e) => setEditStartTime(e.target.value)}
                              className="rounded-md border border-white/10 bg-[#303745] px-1.5 py-0.5 font-mono text-[10.5px] text-sky-200 focus:outline-none"
                            />
                            {editStartTime && (
                              <button
                                type="button"
                                onClick={() => setEditStartTime('')}
                                className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-white/10 hover:text-rose-200"
                              >
                                清除开始
                              </button>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-white/10">
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="text-slate-400 text-[10.5px]">截止</span>
                              <input
                                type="date"
                                value={editDueDate}
                                onChange={(e) => setEditDueDate(e.target.value)}
                                className="rounded-md border border-white/10 bg-[#303745] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-200 focus:outline-none"
                              />
                              <input
                                type="time"
                                value={editDueTime}
                                onChange={(e) => setEditDueTime(e.target.value)}
                                className="rounded-md border border-white/10 bg-[#303745] px-1.5 py-0.5 font-mono text-[10.5px] text-sky-200 focus:outline-none"
                              />
                              {editDueTime && (
                                <button
                                  type="button"
                                  onClick={() => setEditDueTime('')}
                                  className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-white/10 hover:text-rose-200"
                                >
                                  清除截止
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveTaskEdit(task)}
                                className="rounded-md border border-sky-400/45 bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/30"
                              >
                                保存
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 1-Level Subtasks */}
                      {expanded && (
                        <div className="mt-2 ml-2 pl-2.5 border-l border-white/15 space-y-1">
                          {task.subtasks.map((sub) => (
                            <div
                              key={sub.id}
                              className="group/sub flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-white/5 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => void api.toggleSubtask(sub.id).then(onRefresh)}
                                  className={`w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                                    sub.completed
                                      ? 'bg-sky-400/30 border-sky-300/70'
                                      : 'border-slate-300/40 bg-white/5 hover:border-sky-300/70'
                                  }`}
                                  title="切换子任务状态"
                                >
                                  {sub.completed && <Check className="w-2.5 h-2.5 text-sky-100" />}
                                </button>
                                <span
                                  className={`truncate select-text cursor-text ${
                                    sub.completed
                                      ? 'line-through text-slate-500'
                                      : 'text-slate-200'
                                  }`}
                                >
                                  {sub.title}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void api.deleteSubtask(sub.id).then(onRefresh)}
                                className="p-0.5 rounded opacity-0 group-hover/sub:opacity-100 text-slate-400 hover:text-rose-300 transition-opacity"
                                title="删除子任务"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center gap-1.5 px-1.5 pt-0.5">
                            <Plus className="w-3 h-3 text-slate-400 shrink-0" />
                            <input
                              type="text"
                              value={subtaskDrafts[task.id] ?? ''}
                              onChange={(e) =>
                                setSubtaskDrafts((prev) => ({
                                  ...prev,
                                  [task.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleAddSubtask(task.id);
                                }
                              }}
                              placeholder="添加子任务，按 Enter..."
                              className="flex-1 bg-transparent py-1 text-[11px] text-slate-100 placeholder:text-slate-400 focus:outline-none"
                            />
                            {(subtaskDrafts[task.id] ?? '').trim() && (
                              <button
                                type="button"
                                onClick={() => void handleAddSubtask(task.id)}
                                className="rounded-md bg-sky-400/20 border border-sky-400/40 px-1.5 py-0.5 text-[10px] text-sky-100 hover:bg-sky-400/30"
                              >
                                添加
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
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
                    已完成（{completedTasks.length}）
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
                                title="恢复为待办"
                              >
                                <Check className="w-2.5 h-2.5 text-sky-200" />
                              </button>
                              <span className="line-through text-slate-400 truncate select-text cursor-text">
                                {ct.title}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                              实际 {formatMinutesCompact(actualMin)}
                              {ct.estimatedMin ? ` / 预估 ${formatMinutesCompact(ct.estimatedMin)}` : ''}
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
