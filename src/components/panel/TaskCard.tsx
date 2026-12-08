import React, { useRef, useState } from 'react';
import {
  CalendarArrowUp,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GripVertical,
  ListPlus,
  Paperclip,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { Priority, SortMode, Task } from '../../types';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import {
  formatDateTimeShort,
  formatMinutesCompact,
  formatMinutesToHoursInput,
  getTaskSpanInfo,
  isTaskOverdue,
  parseHoursToMinutes,
} from '../../lib/sorting';
import { useWheelEstimateStep } from '../../lib/useWheelStep';
import { addMinutesToDateTime, TimeRangePicker } from '../TimeRangePicker';

export const PRIORITY_BADGE: Record<Priority, string> = {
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

export interface TaskEditDraft {
  priority: Priority;
  estMin: number | null;
  hoursText: string;
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
}

interface TaskCardProps {
  task: Task;
  locale: ResolvedLocale;
  logicalToday: string;
  sortMode: SortMode;
  isEditing: boolean;
  editDraft: TaskEditDraft;
  isSubtasksExpanded: boolean;
  subtaskDraft: string;
  copied: boolean;
  onDragStart: () => void;
  onDrop: () => void;
  onToggleComplete: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onDefer1h: (taskId: string) => void;
  onMoveTomorrow: (taskId: string) => void;
  onCopyTask: (task: Task) => void;
  onOpenEditor: (task: Task) => void;
  onChangeEditDraft: (updater: (prev: TaskEditDraft) => TaskEditDraft) => void;
  onCancelEdit: () => void;
  onSaveEdit: (task: Task) => void;
  onToggleSubtaskDrawer: (taskId: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onDeleteSubtask: (subtaskId: string) => void;
  onChangeSubtaskDraft: (taskId: string, value: string) => void;
  onAddSubtask: (taskId: string) => void;
  onSoftDelete: (task: Task) => void;
  onWheelEstimate: (taskId: string, nextMin: number) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  locale,
  logicalToday,
  sortMode,
  isEditing,
  editDraft,
  isSubtasksExpanded,
  subtaskDraft,
  copied,
  onDragStart,
  onDrop,
  onToggleComplete,
  onToggleFocus,
  onDefer1h,
  onMoveTomorrow,
  onCopyTask,
  onOpenEditor,
  onChangeEditDraft,
  onCancelEdit,
  onSaveEdit,
  onToggleSubtaskDrawer,
  onToggleSubtask,
  onDeleteSubtask,
  onChangeSubtaskDraft,
  onAddSubtask,
  onSoftDelete,
  onWheelEstimate,
}) => {
  const t = getMessages(locale).panel;
  const [completing, setCompleting] = useState(false);
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const estimateBadgeRef = useRef<HTMLButtonElement>(null);

  useWheelEstimateStep(
    estimateBadgeRef,
    task.estimatedMin,
    (nextMin) => onWheelEstimate(task.id, nextMin),
    task.estimatedMin !== null,
  );

  const overdue = isTaskOverdue(task);
  const startLabel = formatDateTimeShort(task.startAt, logicalToday);
  const dueLabel = formatDateTimeShort(task.dueAt, logicalToday);
  const spanInfo = getTaskSpanInfo(task);
  const doneSubs = task.subtasks.filter((s) => s.completed).length;

  const handleCompleteClick = () => {
    setCompleting(true);
    window.setTimeout(() => {
      onToggleComplete(task);
    }, 140);
  };

  const updateEditEstimate = (nextMin: number | null, nextHoursText?: string) => {
    onChangeEditDraft((prev) => {
      const next: TaskEditDraft = {
        ...prev,
        estMin: nextMin,
        hoursText: nextHoursText ?? formatMinutesToHoursInput(nextMin),
      };
      if (nextMin && prev.startTime) {
        const computed = addMinutesToDateTime(prev.startDate || logicalToday, prev.startTime, nextMin);
        if (computed) {
          if (!prev.startDate) next.startDate = logicalToday;
          next.dueDate = computed.date;
          next.dueTime = computed.time;
        }
      }
      return next;
    });
  };

  return (
    <div
      draggable={sortMode === 'manual'}
      onDragStart={onDragStart}
      onDragOver={(e) => {
        if (sortMode === 'manual') e.preventDefault();
      }}
      onDrop={onDrop}
      className={`group relative rounded-xl border px-2.5 py-2 transition-colors ${
        completing ? 'fp-complete-flash' : ''
      } ${
        overdue
          ? 'border-red-400/40 bg-red-500/12'
          : task.isFocused
            ? 'border-sky-400/40 bg-sky-400/10'
            : 'border-white/10 bg-[#303745]/70 hover:bg-[#373F4E]/80'
      }`}
    >
      <div className="flex items-start gap-2">
        {sortMode === 'manual' && (
          <GripVertical className="w-3.5 h-3.5 text-slate-500 mt-0.5 cursor-grab shrink-0" />
        )}
        <button
          type="button"
          onClick={handleCompleteClick}
          className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
            completing
              ? 'bg-sky-400/35 border-sky-300 fp-check-pop'
              : 'border-slate-300/45 hover:border-sky-300'
          }`}
          title={t.completeTaskTitle}
        >
          {completing && <Check className="w-2.5 h-2.5 text-sky-100" />}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1.5">
            <button
              type="button"
              onClick={() => onOpenEditor(task)}
              className={`mt-[2px] shrink-0 rounded border px-1 py-0.2 text-[10px] font-mono hover:brightness-110 ${PRIORITY_BADGE[task.priority]}`}
              title={t.editPropsTitle}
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
                ref={estimateBadgeRef}
                type="button"
                onClick={() => onOpenEditor(task)}
                className="inline-flex items-center gap-0.5 whitespace-nowrap hover:text-sky-200 cursor-ns-resize"
                title={t.wheelEstimateTitle}
              >
                <Clock className="w-3 h-3" />
                {formatMinutesCompact(task.estimatedMin)}
              </button>
            )}
            {startLabel && (
              <button
                type="button"
                onClick={() => onOpenEditor(task)}
                className="whitespace-nowrap hover:text-sky-200"
                title={t.editStartTitle}
              >
                {t.startPrefix}
                {startLabel}
              </button>
            )}
            {dueLabel && (
              <button
                type="button"
                onClick={() => onOpenEditor(task)}
                className={`whitespace-nowrap hover:underline ${overdue ? 'text-red-300' : ''}`}
                title={t.editDueTitle}
              >
                {t.duePrefix}
                {dueLabel}
                {overdue ? t.overdueSuffix : ''}
              </button>
            )}
            {spanInfo.isCrossDay && (
              <span className="whitespace-nowrap rounded bg-sky-400/15 border border-sky-400/30 px-1 py-0.2 text-[10px] text-sky-200">
                {t.spanDays(
                  spanInfo.spanDays,
                  spanInfo.todayShareMin > 0 ? formatMinutesCompact(spanInfo.todayShareMin) : '',
                )}
              </span>
            )}
            {task.subtasks.length > 0 && (
              <button
                type="button"
                onClick={() => onToggleSubtaskDrawer(task.id)}
                className="inline-flex items-center gap-1.5 text-sky-200 hover:text-sky-100"
              >
                <span>{t.subtasksLabel(doneSubs, task.subtasks.length)}</span>
                <span className="w-10 h-1 rounded-full bg-white/10 overflow-hidden">
                  <span
                    className={`block h-full rounded-full transition-all duration-150 ${
                      doneSubs === task.subtasks.length ? 'bg-sky-300' : 'bg-sky-300/75'
                    }`}
                    style={{
                      width: `${Math.round((doneSubs / task.subtasks.length) * 100)}%`,
                    }}
                  />
                </span>
              </button>
            )}
          </div>

          {task.notes && (
            <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-slate-400 min-w-0">
              <Paperclip className="w-3 h-3 shrink-0 text-violet-300/80" />
              {/^https?:\/\/\S+$/i.test(task.notes.trim()) ? (
                <button
                  type="button"
                  onClick={() => void api.openExternalUrl(task.notes!.trim())}
                  className="inline-flex items-center gap-1 text-sky-300/90 hover:text-sky-200 hover:underline truncate min-w-0"
                  title={task.notes}
                >
                  <span className="truncate">{task.notes.trim()}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </button>
              ) : (
                <span className="truncate select-text cursor-text" title={task.notes}>
                  {task.notes}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 absolute right-1.5 top-1.5 z-10 rounded-lg border border-white/15 bg-[#282E3A]/95 backdrop-blur-md px-1 py-0.5 shadow-lg">
        <button
          type="button"
          onClick={() => onToggleFocus(task.id)}
          className="p-1 rounded hover:bg-sky-400/20 text-sky-200"
          title={task.isFocused && task.focusStartedAt ? t.pauseFocusTitle : t.startFocusTitle}
        >
          {task.isFocused && task.focusStartedAt ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onDefer1h(task.id)}
          className="px-1 py-0.5 rounded text-[10px] font-mono hover:bg-white/10 text-slate-300"
          title={t.defer1hTitle}
        >
          +1h
        </button>
        <button
          type="button"
          onClick={() => onMoveTomorrow(task.id)}
          className="p-1 rounded hover:bg-white/10 text-slate-300"
          title={t.moveTomorrowTitle}
        >
          <CalendarArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onCopyTask(task)}
          className="p-1 rounded hover:bg-white/10 text-slate-300"
          title={t.copyTaskTitle}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-sky-300" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onOpenEditor(task)}
          className={`p-1 rounded transition-colors ${
            isEditing ? 'bg-sky-400/20 text-sky-200' : 'hover:bg-white/10 text-slate-300'
          }`}
          title={t.editPropsTitle}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onToggleSubtaskDrawer(task.id)}
          className="p-1 rounded hover:bg-white/10 text-slate-300"
          title={t.manageSubtasksTitle}
        >
          <ListPlus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onSoftDelete(task)}
          className="p-1 rounded hover:bg-rose-500/20 text-rose-300"
          title={t.deleteTaskTitle}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inline Task Property Editor */}
      {isEditing && (
        <div className="mt-2 rounded-xl border border-sky-400/30 bg-[#282E3A]/85 p-2 space-y-2 text-[11px] fp-surface-enter">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1">
              <span className="text-slate-400 text-[10.5px]">{t.priorityLabel}</span>
              {ALL_PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChangeEditDraft((prev) => ({ ...prev, priority: p }))}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${
                    editDraft.priority === p
                      ? PRIORITY_BADGE[p]
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-slate-400 text-[10.5px]">{t.durationLabel}</span>
              {HOUR_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    const next = editDraft.estMin === preset.min ? null : preset.min;
                    updateEditEstimate(next);
                  }}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${
                    editDraft.estMin === preset.min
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
                  placeholder={t.durationPlaceholder}
                  value={editDraft.hoursText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    updateEditEstimate(parseHoursToMinutes(raw), raw);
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
            startDate={editDraft.startDate}
            startTime={editDraft.startTime}
            dueDate={editDraft.dueDate}
            dueTime={editDraft.dueTime}
            estimatedMin={editDraft.estMin}
            onChangeRange={(next) => {
              onChangeEditDraft((prev) => ({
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

          <div className="flex items-center justify-end gap-1 pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={onCancelEdit}
              className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(task)}
              className="rounded-md border border-sky-400/45 bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/30"
            >
              {t.save}
            </button>
          </div>
        </div>
      )}

      {/* 1-Level Subtasks */}
      {isSubtasksExpanded && (
        <div className="mt-2 ml-2 pl-2.5 border-l border-white/15 space-y-1">
          {task.subtasks.map((sub) => (
            <div
              key={sub.id}
              className="group/sub flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!sub.completed) {
                      setPoppedSubId(sub.id);
                      window.setTimeout(() => {
                        setPoppedSubId((cur) => (cur === sub.id ? null : cur));
                      }, 320);
                    }
                    onToggleSubtask(sub.id);
                  }}
                  className={`w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                    sub.completed
                      ? 'bg-sky-400/30 border-sky-300/70'
                      : 'border-slate-300/40 bg-white/5 hover:border-sky-300/70'
                  } ${poppedSubId === sub.id ? 'fp-check-pop' : ''}`}
                  title={t.toggleSubtaskTitle}
                >
                  {sub.completed && <Check className="w-2.5 h-2.5 text-sky-100" />}
                </button>
                <span
                  className={`truncate select-text cursor-text ${
                    sub.completed ? 'line-through text-slate-500' : 'text-slate-200'
                  }`}
                >
                  {sub.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onDeleteSubtask(sub.id)}
                className="p-0.5 rounded opacity-0 group-hover/sub:opacity-100 text-slate-400 hover:text-rose-300 transition-opacity"
                title={t.deleteSubtaskTitle}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1.5 px-1.5 pt-0.5">
            <Plus className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={subtaskDraft}
              onChange={(e) => onChangeSubtaskDraft(task.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onAddSubtask(task.id);
                }
              }}
              placeholder={t.addSubtaskPlaceholder}
              className="flex-1 bg-transparent py-1 text-[11px] text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {subtaskDraft.trim() && (
              <button
                type="button"
                onClick={() => onAddSubtask(task.id)}
                className="rounded-md bg-sky-400/20 border border-sky-400/40 px-1.5 py-0.5 text-[10px] text-sky-100 hover:bg-sky-400/30"
              >
                {t.addSubtaskBtn}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
