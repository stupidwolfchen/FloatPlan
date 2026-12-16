import React, { useEffect, useRef, useState } from 'react';
import { formatPriorityBadge, getPriorityOptions, isPrioritySelected } from '../../lib/appearance';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  CalendarArrowUp,
  Check,
  Copy,
  ExternalLink,
  GripVertical,
  ListPlus,
  Repeat,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Priority, RecurrenceRule, SortMode, Task } from '../../types';
import { useImeGuard } from '../../lib/ime';
import {
  formatRecurrenceLabel,
  formatRecurrenceCompact,
  formatRecurrenceWithWeekday,
  getWeekdayIndex,
  RECURRENCE_OPTIONS,
  resolveDateForWeekday,
  WEEKDAY_OPTIONS,
} from '../../lib/recurrence';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import {
  formatDateTimeShort,
  formatMinutesToHoursInput,
  isTaskOverdue,
} from '../../lib/sorting';
import { TimeRangePicker } from '../TimeRangePicker';
import { CompletionSparks, FocusStatusGlyph, SproutBadge } from '../VisualFeedback';

export const PRIORITY_BADGE: Record<Priority, string> = {
  P0: 'bg-[var(--fp-rose-soft)] border-[var(--fp-rose-border)] text-[var(--fp-rose)]',
  P1: 'bg-[var(--fp-amber-soft)] border-[var(--fp-amber-border)] text-[var(--fp-amber)]',
  P2: 'bg-[var(--fp-accent-soft)] border-[var(--fp-accent-border)] text-[var(--fp-accent)]',
  P3: 'bg-[var(--fp-card-subtle)] border-[var(--fp-border-strong)] text-[var(--fp-text-2)]',
};

const PRIORITY_BAR_COLOR: Record<Priority, string> = {
  P0: 'var(--fp-rose)',
  P1: 'var(--fp-amber)',
  P2: 'var(--fp-accent)',
  P3: 'var(--fp-border-strong)',
};


export interface TaskEditDraft {
  priority: Priority;
  estMin: number | null;
  hoursText: string;
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
  recurrence: RecurrenceRule | null;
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
  aiHighlighted?: boolean;
  landingHighlighted?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onToggleComplete: (task: Task) => void;
  onToggleFocus: (taskId: string) => void;
  onAddToFocusQueue: (taskId: string) => void;
  onDefer1h: (taskId: string) => void;
  onMoveTomorrow: (taskId: string) => void;
  onCopyTask: (task: Task) => void;
  onOpenEditor: (task: Task) => void;
  onChangeEditDraft: (updater: (prev: TaskEditDraft) => TaskEditDraft) => void;
  onCancelEdit: () => void;
  onSaveEdit: (task: Task) => void;
  onToggleSubtaskDrawer: (taskId: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onReorderSubtasks?: (taskId: string, orderedIds: string[]) => void;
  onDeleteSubtask: (subtaskId: string) => void;
  onChangeSubtaskDraft: (taskId: string, value: string) => void;
  onAddSubtask: (taskId: string) => void;
  onSoftDelete: (task: Task) => void;
  onRenameTitle: (taskId: string, nextTitle: string) => Promise<void>;
  onWheelEstimate?: (taskId: string, nextMin: number) => void;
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
  aiHighlighted = false,
  landingHighlighted = false,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDrop,
  onToggleComplete,
  onToggleFocus,
  onAddToFocusQueue,
  onDefer1h,
  onMoveTomorrow,
  onCopyTask,
  onOpenEditor,
  onChangeEditDraft,
  onCancelEdit,
  onSaveEdit,
  onToggleSubtaskDrawer,
  onToggleSubtask,
  onReorderSubtasks,
  onDeleteSubtask,
  onChangeSubtaskDraft,
  onAddSubtask,
  onSoftDelete,
  onRenameTitle,
}) => {
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';
  const [completing, setCompleting] = useState(false);
  const [collapsing, setCollapsing] = useState(false);
  const [cardBlooming, setCardBlooming] = useState(false);
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [justDoneSubId, setJustDoneSubId] = useState<string | null>(null);
  const [subCelebrateMsg, setSubCelebrateMsg] = useState<string | null>(null);
  const [dragSubId, setDragSubId] = useState<string | null>(null);
  const [dragOverSubId, setDragOverSubId] = useState<string | null>(null);
  const subCelebrateTimerRef = useRef<number | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [shouldFocusSubInput, setShouldFocusSubInput] = useState(false);
  const [isRenamingTitle, setIsRenamingTitle] = useState(false);
  const [renameDraft, setRenameDraft] = useState(task.title);
  const subtaskInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();
  const collapseTimerRef = useRef<number | null>(null);
  const completeCommitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isRenamingTitle) {
      setRenameDraft(task.title);
    }
  }, [task.title, isRenamingTitle]);

  useEffect(() => {
    if (isRenamingTitle) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [isRenamingTitle]);

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current) {
        window.clearTimeout(collapseTimerRef.current);
      }
      if (completeCommitTimerRef.current) {
        window.clearTimeout(completeCommitTimerRef.current);
      }
    };
  }, []);

  const commitTitleRename = async () => {
    const trimmed = renameDraft.trim();
    setIsRenamingTitle(false);
    if (trimmed && trimmed !== task.title) {
      await onRenameTitle(task.id, trimmed);
    } else {
      setRenameDraft(task.title);
    }
  };


  const overdue = isTaskOverdue(task);
  const startLabel = formatDateTimeShort(task.startAt, logicalToday);
  const dueLabel = formatDateTimeShort(task.dueAt, logicalToday);
  const totalSubs = task.subtasks.length;
  const doneSubs = task.subtasks.filter((s) => s.completed).length;
  const subRatio = totalSubs > 0 ? doneSubs / totalSubs : 0;
  const isRunning = task.isFocused && task.focusStartedAt !== null;
  const fState = task.focusState ?? 'focusing';

  useEffect(() => {
    if (!contextMenuOpen) return;
    const close = () => setContextMenuOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenuOpen(false);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenuOpen]);

  useEffect(() => {
    if (isSubtasksExpanded && shouldFocusSubInput) {
      const id = window.setTimeout(() => {
        subtaskInputRef.current?.focus();
        setShouldFocusSubInput(false);
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [isSubtasksExpanded, shouldFocusSubInput]);

  const openSubtaskInput = () => {
    setContextMenuOpen(false);
    setShouldFocusSubInput(true);
    if (!isSubtasksExpanded) {
      onToggleSubtaskDrawer(task.id);
    } else {
      subtaskInputRef.current?.focus();
    }
  };

  const handleCompleteClick = () => {
    if (completing) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onToggleComplete(task);
      return;
    }
    setCompleting(true);
    collapseTimerRef.current = window.setTimeout(() => {
      setCollapsing(true);
    }, 30);
    completeCommitTimerRef.current = window.setTimeout(() => {
      onToggleComplete(task);
    }, 115);
  };

  const handleSubtaskClick = (subId: string, currentlyCompleted: boolean) => {
    if (!currentlyCompleted) {
      setPoppedSubId(subId);
      setJustDoneSubId(subId);
      setCardBlooming(true);
      const nextDone = doneSubs + 1;
      let cheer = isZh ? '又推进一小步 💧' : 'Nice ripple forward 💧';
      if (nextDone >= totalSubs && totalSubs > 0) {
        cheer = isZh ? '全部步骤已点亮 🎉' : 'All steps lit up 🎉';
      } else if (nextDone === 1) {
        cheer = isZh ? '点亮第一步 🌱' : 'First step lit 🌱';
      } else if (nextDone === totalSubs - 1 && totalSubs > 2) {
        cheer = isZh ? '就差最后一步！' : 'Just one step left!';
      } else if (nextDone >= Math.ceil(totalSubs / 2)) {
        cheer = isZh ? '进度过半啦 ✨' : 'Halfway there ✨';
      }
      setSubCelebrateMsg(cheer);
      if (subCelebrateTimerRef.current) {
        window.clearTimeout(subCelebrateTimerRef.current);
      }
      subCelebrateTimerRef.current = window.setTimeout(() => {
        setSubCelebrateMsg(null);
      }, 2400);
      window.setTimeout(() => {
        setPoppedSubId((cur) => (cur === subId ? null : cur));
      }, 360);
      window.setTimeout(() => {
        setJustDoneSubId((cur) => (cur === subId ? null : cur));
      }, 720);
      window.setTimeout(() => {
        setCardBlooming(false);
      }, 650);
    }
    onToggleSubtask(subId);
  };

  const moveSubtask = (fromIdx: number, toIdx: number) => {
    if (!onReorderSubtasks) return;
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= task.subtasks.length) return;
    const ids = task.subtasks.map((s) => s.id);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    onReorderSubtasks(task.id, ids);
  };

  const handleSubDrop = (targetSubId: string) => {
    if (!dragSubId || dragSubId === targetSubId) {
      setDragSubId(null);
      setDragOverSubId(null);
      return;
    }
    const fromIdx = task.subtasks.findIndex((s) => s.id === dragSubId);
    const toIdx = task.subtasks.findIndex((s) => s.id === targetSubId);
    setDragSubId(null);
    setDragOverSubId(null);
    if (fromIdx !== -1 && toIdx !== -1) {
      moveSubtask(fromIdx, toIdx);
    }
  };

  // Radial SVG ring geometry (r=8, circumference ≈ 50.265)
  const ringCircumference = 50.265;
  const ringOffset = ringCircumference * (1 - (completing ? 1 : subRatio));

  return (
    <div className="fp-card-collapse-wrap" data-collapsing={collapsing ? 'true' : 'false'}>
    <div>
    <div
      draggable={sortMode === 'manual'}
      onDragStart={onDragStart}
      onDragOver={(e) => {
        if (sortMode === 'manual') e.preventDefault();
      }}
      onDrop={onDrop}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input')) return;
        onOpenEditor(task);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenuOpen((v) => !v);
      }}
      id={`task-card-${task.id}`}
      className={`group relative w-full max-w-full min-w-0 overflow-visible rounded-2xl fp-bento-card pl-3 pr-2.5 py-2.5 ${
        completing ? 'fp-complete-flash' : ''
      } ${cardBlooming ? 'fp-card-bloom' : ''} ${aiHighlighted || landingHighlighted ? 'fp-ai-ripple' : ''}`}
      style={{
        borderColor: overdue
          ? 'var(--fp-rose-border)'
          : task.isFocused
            ? 'var(--fp-accent-border)'
            : undefined,
        backgroundColor: overdue
          ? 'var(--fp-rose-soft)'
          : task.isFocused
            ? 'var(--fp-accent-soft)'
            : undefined,
      }}
    >
      {/* Left 3px Semantic Priority Bar (replaces redundant P0–P3 text pill) */}
      <span
        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-opacity"
        style={{ backgroundColor: PRIORITY_BAR_COLOR[task.priority] }}
        title={formatPriorityBadge(task.priority, 'code', locale)}
      />

      {/* Soft Background Progress Wash (collapses to crisp 2px top bar when subtasks expanded) */}
      {totalSubs > 0 && subRatio > 0 && (
        <span
          className={`pointer-events-none absolute left-0 transition-[height,top,bottom,stroke-dashoffset,background-color,opacity] duration-300 ${
            isSubtasksExpanded
              ? 'top-0 h-[2px] rounded-tl-2xl rounded-tr-full'
              : 'inset-y-0 rounded-2xl'
          }`}
          style={{
            width: `${Math.round(subRatio * 100)}%`,
            backgroundColor: isSubtasksExpanded ? 'var(--fp-emerald)' : 'var(--fp-emerald-soft)',
            opacity: isSubtasksExpanded ? 0.85 : 0.45,
          }}
        />
      )}

      <div className="relative flex items-start gap-2.5 min-w-0">
        {sortMode === 'manual' && (
          <GripVertical
            className="w-3.5 h-3.5 mt-0.5 cursor-grab shrink-0"
            style={{ color: 'var(--fp-text-3)' }}
          />
        )}

        {/* Radial SVG Progress-Ring Checkbox */}
        <button
          type="button"
          onClick={handleCompleteClick}
          className={`relative mt-[1px] w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
            completing ? 'fp-check-pop' : ''
          }`}
          title={t.completeTaskTitle}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" className="absolute inset-0 -rotate-90">
            <circle
              cx="10"
              cy="10"
              r="8"
              fill={completing ? 'var(--fp-emerald)' : 'transparent'}
              stroke={completing ? 'var(--fp-emerald)' : 'var(--fp-border-strong)'}
              strokeWidth="1.5"
            />
            {(subRatio > 0 || completing) && (
              <circle
                cx="10"
                cy="10"
                r="8"
                fill="none"
                stroke={completing ? 'var(--fp-emerald)' : 'var(--fp-accent)'}
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[height,top,bottom,stroke-dashoffset,background-color,opacity] duration-300"
              />
            )}
          </svg>
          {completing ? (
            <Check className="w-3 h-3 relative z-10 text-white" strokeWidth={2.8} />
          ) : (
            <Check
              className="w-2.5 h-2.5 relative z-10 opacity-0 group-hover:opacity-45 transition-opacity"
              style={{ color: 'var(--fp-text-2)' }}
            />
          )}
          <CompletionSparks active={completing} />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1.5 pr-1">
            {isRenamingTitle ? (
              <input
                ref={renameInputRef}
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={() => void commitTitleRename()}
                onKeyDown={(e) => {
                  if (isImeEvent(e)) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitTitleRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenameDraft(task.title);
                    setIsRenamingTitle(false);
                  }
                }}
                {...imeInputProps}
                className="flex-1 min-w-0 rounded-lg px-1.5 py-0.5 text-[13px] font-medium focus:outline-none"
                style={{
                  backgroundColor: 'var(--fp-input-bg)',
                  border: '1px solid var(--fp-accent-border)',
                  color: 'var(--fp-text)',
                }}
              />
            ) : (
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSubtaskDrawer(task.id);
                }}
                className={`text-[13px] font-medium ${
                  isSubtasksExpanded ? 'line-clamp-none' : 'line-clamp-2'
                } break-words leading-snug cursor-pointer transition-colors hover:text-[var(--fp-accent)] ${
                  completing ? 'line-through opacity-55' : ''
                }`}
                style={{ color: 'var(--fp-text)' }}
                title={
                  isZh
                    ? `${task.title}
单击展开完整标题与步骤 · 右键重命名`
                    : `${task.title}
Click to expand full title & steps · Right-click to rename`
                }
              >
                {task.title}
              </span>
            )}

            {(aiHighlighted || (Boolean(task.sourceApp) && task.sourceApp !== 'onboarding')) && (
              <span
                className="shrink-0 mt-[2px] inline-flex items-center gap-0.5 rounded-full px-1.5 py-[1px] text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  border: '1px solid var(--fp-accent-border)',
                  color: 'var(--fp-accent)',
                }}
                title={
                  task.sourceApp
                    ? isZh
                      ? `由 ${task.sourceApp} 同步`
                      : `Synced from ${task.sourceApp}`
                    : isZh
                      ? '刚刚由 AI 助手更新'
                      : 'Recently updated by AI'
                }
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>AI</span>
              </span>
            )}
          </div>

          {/* Calm Metadata Row: Start / Due / Subtasks (Zero Duration/Timer Text; Subtask badge only when totalSubs > 0) */}
          {(startLabel || dueLabel || task.recurrence || totalSubs > 0) && (
            <div
              className="mt-1 flex items-center gap-2 flex-wrap text-[11px] font-mono tabular-nums"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {startLabel && (
                <button
                  type="button"
                  onClick={() => onOpenEditor(task)}
                  className="whitespace-nowrap hover:underline"
                  style={{ color: 'var(--fp-text-2)' }}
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
                  className="whitespace-nowrap hover:underline"
                  style={{ color: overdue ? 'var(--fp-rose)' : 'var(--fp-text-2)' }}
                  title={t.editDueTitle}
                >
                  {t.duePrefix}
                  {dueLabel}
                  {overdue ? t.overdueSuffix : ''}
                </button>
              )}
              {task.recurrence && (
                <button
                  type="button"
                  onClick={() => onOpenEditor(task)}
                  className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1 py-0.5 hover:opacity-90 transition-opacity"
                  style={{
                    backgroundColor: 'var(--fp-amber-soft)',
                    color: 'var(--fp-amber)',
                    fontFamily: 'inherit',
                  }}
                  title={`${formatRecurrenceWithWeekday(task.recurrence, task.scheduledDate, locale)}${isZh ? '（完成后自动排入下一期）' : ' (auto-schedules next)'}`}
                >
                  <Repeat className="w-2.5 h-2.5 shrink-0" />
                  <span>{formatRecurrenceCompact(task.recurrence, task.scheduledDate, locale)}</span>
                </button>
              )}
              {totalSubs > 0 && (
                <button
                  type="button"
                  onClick={() => onToggleSubtaskDrawer(task.id)}
                  className="inline-flex items-center gap-1.5 py-0.5 transition-opacity hover:opacity-85"
                  style={{ color: 'var(--fp-text-2)' }}
                  title={
                    isZh
                      ? `子步骤进度 ${doneSubs}/${totalSubs}（点击展开或收起）`
                      : `Subtasks ${doneSubs}/${totalSubs} (click to toggle)`
                  }
                  aria-label={isZh ? `子步骤 ${doneSubs}/${totalSubs}` : `Subtasks ${doneSubs}/${totalSubs}`}
                >
                  {totalSubs <= 6 ? (
                    <span className="inline-flex items-center gap-[3px]">
                      {task.subtasks.map((s) => (
                        <span
                          key={s.id}
                          className="h-[3.5px] w-3 rounded-full transition-colors"
                          style={{
                            backgroundColor: s.completed
                              ? 'var(--fp-emerald)'
                              : 'var(--fp-border-strong)',
                          }}
                        />
                      ))}
                    </span>
                  ) : (
                    <span
                      className="inline-block h-[3.5px] w-14 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--fp-border-strong)' }}
                    >
                      <span
                        className="block h-full rounded-full transition-[width]"
                        style={{
                          width: `${Math.round(subRatio * 100)}%`,
                          backgroundColor: 'var(--fp-emerald)',
                        }}
                      />
                    </span>
                  )}
                  <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                    {doneSubs}/{totalSubs}
                  </span>
                </button>
              )}
            </div>
          )}

          {task.notes && (
            <div
              className="mt-1 flex items-start gap-1.5 text-[11px] min-w-0"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <Paperclip className="w-3 h-3 mt-[2px] shrink-0 opacity-75" />
              {/^https?:\/\/\S+$/i.test(task.notes.trim()) ? (
                <button
                  type="button"
                  onClick={() => void api.openExternalUrl(task.notes!.trim())}
                  className="inline-flex items-center gap-1 hover:underline truncate min-w-0"
                  style={{ color: 'var(--fp-accent)' }}
                  title={task.notes}
                >
                  <span className="truncate">{task.notes.trim()}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </button>
              ) : (
                <span
                  className={`min-w-0 break-words leading-relaxed select-text cursor-text ${
                    task.sourceApp === 'onboarding' ? '' : 'line-clamp-2'
                  }`}
                  title={task.notes}
                >
                  {task.notes}
                </span>
              )}
            </div>
          )}
        </div>

        {/* High-Frequency Right Action Cluster: [Add to Focus Queue ↑] + [Start Focus Now ▶] */}
        <div className="shrink-0 flex items-center gap-1">
          {!task.isFocused && (
            <button
              type="button"
              onClick={() => onAddToFocusQueue(task.id)}
              className="w-6 h-7 rounded-xl flex items-center justify-center opacity-50 group-hover:opacity-100 group-focus-within:opacity-100 transition-[background-color,border-color,color,opacity,transform] hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
              title={
                isZh
                  ? '加入上方专注列表（待命，不打断当前计时）'
                  : 'Add to Focus list (standby, keeps current timer)'
              }
            >
              <ArrowUpToLine className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFocus(task.id)}
            className={`w-7 h-7 rounded-xl flex items-center justify-center transition-[background-color,border-color,color,opacity,transform] ${
              task.isFocused
                ? 'opacity-100'
                : 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]'
            }`}
            style={{
              backgroundColor: task.isFocused ? 'var(--fp-card)' : 'var(--fp-card-subtle)',
              border: `1px solid ${task.isFocused ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
              color: task.isFocused ? 'var(--fp-accent)' : 'var(--fp-text-2)',
            }}
            title={isRunning ? t.pauseFocusTitle : t.startFocusTitle}
          >
            {task.isFocused ? (
              <FocusStatusGlyph focusState={fState} isRunning={isRunning} size="sm" />
            ) : (
              <Play className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {/* Slim Hover Action Dock with dynamic focus offset & soft left gradient feather */}
      {!contextMenuOpen && (
      <div
        className={`opacity-0 translate-y-0.5 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-[opacity,transform] duration-150 flex items-center gap-0.5 absolute ${
          task.isFocused ? 'right-[40px]' : 'right-[68px]'
        } top-2 z-10 rounded-xl px-1 py-0.5 shadow-md backdrop-blur-md`}
        style={{
          backgroundColor: 'var(--fp-card-hover)',
          border: '1px solid var(--fp-border-strong)',
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-7 inset-y-0 w-7"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, var(--fp-card-hover) 92%)',
          }}
        />
        {sortMode === 'manual' && (onMoveUp || onMoveDown) && (
          <>
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={(e) => {
                e.stopPropagation();
                onMoveUp?.();
              }}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors disabled:opacity-30"
              style={{ color: 'var(--fp-text-2)' }}
              title={isZh ? '上移一位' : 'Move up'}
              aria-label={isZh ? '上移任务' : 'Move task up'}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={(e) => {
                e.stopPropagation();
                onMoveDown?.();
              }}
              className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors disabled:opacity-30"
              style={{ color: 'var(--fp-text-2)' }}
              title={isZh ? '下移一位' : 'Move down'}
              aria-label={isZh ? '下移任务' : 'Move task down'}
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => onMoveTomorrow(task.id)}
          className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
          style={{ color: 'var(--fp-text-2)' }}
          title={t.moveTomorrowTitle}
        >
          <CalendarArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onOpenEditor(task)}
          className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
          style={{ color: isEditing ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
          title={t.editPropsTitle}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSoftDelete(task);
          }}
          className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-colors"
          style={{ color: 'var(--fp-text-3)' }}
          title={t.deleteTaskTitle}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      )}

      {/* Right-Click Bento Context Menu (Progressive Disclosure for "拆解步骤") */}

      {contextMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2 top-9 z-30 w-36 rounded-xl glass-surface p-1 shadow-xl flex flex-col gap-0.5 text-[11px] fp-spring-enter"
        >
          <button
            type="button"
            onClick={() => {
              setContextMenuOpen(false);
              onToggleFocus(task.id);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text)' }}
          >
            {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isRunning ? t.pause : isZh ? '开始专注' : 'Focus'}</span>
          </button>
          <button
            type="button"
            onClick={openSubtaskInput}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-accent-soft)]"
            style={{ color: 'var(--fp-accent)' }}
          >
            <ListPlus className="w-3 h-3" />
            <span>{isZh ? '拆解步骤' : 'Break into steps'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenuOpen(false);
              setRenameDraft(task.title);
              setIsRenamingTitle(true);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <Pencil className="w-3 h-3" />
            <span>{isZh ? '重命名' : 'Rename'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenuOpen(false);
              onMoveTomorrow(task.id);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <CalendarArrowUp className="w-3 h-3" />
            <span>{isZh ? '移至明天' : 'Tomorrow'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenuOpen(false);
              onCopyTask(task);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <Copy className="w-3 h-3" />
            <span>{isZh ? '复制任务' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenuOpen(false);
              onSoftDelete(task);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-rose-soft)]"
            style={{ color: 'var(--fp-rose)' }}
          >
            <Trash2 className="w-3 h-3" />
            <span>{isZh ? '删除' : 'Delete'}</span>
          </button>
        </div>
      )}

      {/* Inline Task Property Editor (Includes built-in "+ 拆解步骤" input for zero-noise subtask creation) */}
      {isEditing && (
        <div
          className="relative mt-2 rounded-xl p-2 space-y-2 text-[11px] fp-surface-enter"
          style={{
            backgroundColor: 'var(--fp-input-bg)',
            border: '1px solid var(--fp-border-strong)',
          }}
        >
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1">
              <span style={{ color: 'var(--fp-text-3)' }} className="text-[11px]">
                {t.priorityLabel}
              </span>
              {getPriorityOptions('code', locale).map((opt) => {
                const selected = isPrioritySelected(editDraft.priority, opt.value, 'code');
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeEditDraft((prev) => ({ ...prev, priority: opt.value }))}
                    className={`rounded-md border px-1.5 py-0.5 text-[11px] font-mono transition-colors ${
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

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDefer1h(task.id)}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-mono bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-2)' }}
                title={t.defer1hTitle}
              >
                +1h
              </button>
              <button
                type="button"
                onClick={() => onCopyTask(task)}
                className="fp-hit-target p-1 rounded-md bg-[var(--fp-card-subtle)]"
                style={{ color: copied ? 'var(--fp-emerald)' : 'var(--fp-text-2)' }}
                title={t.copyTaskTitle}
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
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

          {/* Recurrence Rule + Weekly Weekday & Reminder Time Selector */}
          <div className="space-y-1.5 px-0.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--fp-text-3)' }}>
                <Repeat className="w-3 h-3" />
                {isZh ? '重复周期' : 'Repeat'}
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeEditDraft((prev) => ({ ...prev, recurrence: null }))}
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
                        onChangeEditDraft((prev) => ({
                          ...prev,
                          recurrence: rule,
                          startDate: prev.startDate || task.scheduledDate || logicalToday,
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
              </div>
            </div>

            {editDraft.recurrence && (
              <div
                className="rounded-xl p-2 space-y-1.5"
                style={{
                  backgroundColor: 'var(--fp-amber-soft)',
                  border: '1px solid var(--fp-amber-border)',
                }}
              >
                {editDraft.recurrence === 'weekly' && (
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--fp-text-2)' }}>
                      {isZh ? '每周提醒日' : 'Weekday'}
                    </span>
                    <div className="inline-flex items-center gap-0.5">
                      {WEEKDAY_OPTIONS.map((wd) => {
                        const currentWd = getWeekdayIndex(
                          editDraft.startDate || task.scheduledDate || logicalToday,
                        );
                        const active = currentWd === wd.value;
                        return (
                          <button
                            key={wd.value}
                            type="button"
                            onClick={() => {
                              const nextDate = resolveDateForWeekday(logicalToday, wd.value);
                              onChangeEditDraft((prev) => ({
                                ...prev,
                                startDate: nextDate,
                                dueDate: prev.dueTime ? nextDate : prev.dueDate,
                              }));
                            }}
                            className="w-5 h-5 rounded-md text-[11px] font-medium transition-colors"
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

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] shrink-0" style={{ color: 'var(--fp-text-2)' }}>
                    {isZh ? '提醒时间' : 'Reminder time'}
                  </span>
                  <div className="flex items-center gap-1">
                    {(['09:00', '14:00', '18:00'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          onChangeEditDraft((prev) => ({
                            ...prev,
                            startDate: prev.startDate || task.scheduledDate || logicalToday,
                            startTime: preset,
                          }))
                        }
                        className="rounded-md px-1.5 py-0.5 font-mono text-[11px] transition-colors"
                        style={{
                          backgroundColor:
                            editDraft.startTime === preset ? 'var(--fp-amber)' : 'var(--fp-card)',
                          color: editDraft.startTime === preset ? 'var(--fp-on-amber)' : 'var(--fp-text-2)',
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                    <input
                      type="time"
                      value={editDraft.startTime}
                      onChange={(e) =>
                        onChangeEditDraft((prev) => ({
                          ...prev,
                          startDate: prev.startDate || task.scheduledDate || logicalToday,
                          startTime: e.target.value,
                        }))
                      }
                      className="rounded-md px-1.5 py-0.5 font-mono text-[11px] focus:outline-none"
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
          </div>

          {/* Built-in Lightweight "+ 拆解步骤" Input inside Editor */}
          <div
            className="flex items-center gap-1.5 rounded-lg px-2 py-1"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px dashed var(--fp-border-strong)',
            }}
          >
            <ListPlus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-accent)' }} />
            <input
              type="text"
              value={subtaskDraft}
              onChange={(e) => onChangeSubtaskDraft(task.id, e.target.value)}
              onKeyDown={(e) => {
                if (isImeEvent(e)) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (subtaskDraft.trim()) {
                    onAddSubtask(task.id);
                    if (!isSubtasksExpanded) onToggleSubtaskDrawer(task.id);
                  }
                }
              }}
              {...imeInputProps}
              placeholder={isZh ? '拆解步骤（输入后回车添加子任务）...' : 'Add a step (press Enter)...'}
              className="flex-1 bg-transparent text-[11px] focus:outline-none"
              style={{ color: 'var(--fp-text)' }}
            />
            {subtaskDraft.trim() && (
              <button
                type="button"
                onClick={() => {
                  onAddSubtask(task.id);
                  if (!isSubtasksExpanded) onToggleSubtaskDrawer(task.id);
                }}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }}
              >
                +
              </button>
            )}
          </div>

          <div
            className="flex items-center justify-end gap-1 pt-1"
            style={{ borderTop: '1px solid var(--fp-border)' }}
          >
            <button
              type="button"
              onClick={onCancelEdit}
              className="rounded-md px-2 py-0.5 text-[11px] bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(task)}
              className="rounded-md px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                border: '1px solid var(--fp-accent-border)',
                color: 'var(--fp-accent)',
              }}
            >
              {t.save}
            </button>
          </div>
        </div>
      )}

      {/* Smooth CSS Grid Accordion for 1-Level Subtasks */}
      <div className="fp-accordion" data-open={isSubtasksExpanded ? 'true' : 'false'}>
        <div>
          <div
            className="mt-2 ml-2 pl-2.5 space-y-1.5"
            style={{ borderLeft: '1.5px solid var(--fp-border-strong)' }}
          >
            {/* Lightweight Quick-Action Chips & Optional Note */}
            <div className="flex items-center justify-between gap-1 flex-wrap px-1 pt-0.5">
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenEditor(task)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>{isZh ? '时间/优先级' : 'Schedule'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDefer1h(task.id)}
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-mono bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-text-2)' }}
                  title={t.defer1hTitle}
                >
                  +1h
                </button>
                <button
                  type="button"
                  onClick={() => onMoveTomorrow(task.id)}
                  className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <CalendarArrowUp className="w-2.5 h-2.5" />
                  <span>{isZh ? '移至明天' : 'Tomorrow'}</span>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onCopyTask(task)}
                  className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] bg-[var(--fp-card-subtle)]"
                  style={{ color: copied ? 'var(--fp-emerald)' : 'var(--fp-text-3)' }}
                  title={t.copyTaskTitle}
                >
                  {copied ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                  <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSoftDelete(task)}
                  className="fp-hit-target p-1 rounded-md bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-rose-soft)] transition-colors"
                  style={{ color: 'var(--fp-rose)' }}
                  title={t.deleteTaskTitle}
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            {task.notes && task.notes.trim() && (
              <div
                className="mx-1 rounded-lg px-2 py-1 text-[11px] leading-relaxed break-words"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  color: 'var(--fp-text-2)',
                }}
              >
                {/^https?:\/\/\S+$/i.test(task.notes.trim()) ? (
                  <button
                    type="button"
                    onClick={() => void api.openExternalUrl(task.notes!.trim())}
                    className="inline-flex items-center gap-1 hover:underline"
                    style={{ color: 'var(--fp-accent)' }}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{task.notes.trim()}</span>
                  </button>
                ) : (
                  task.notes
                )}
              </div>
            )}
            {subCelebrateMsg && (
              <div
                className="mx-1 flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  color: 'var(--fp-emerald)',
                }}
              >
                <SproutBadge size={13} />
                <span>{subCelebrateMsg}</span>
              </div>
            )}
            {task.subtasks.map((sub, subIdx) => {
              const isJustDone = justDoneSubId === sub.id;
              const canReorder = totalSubs > 1 && Boolean(onReorderSubtasks);
              const isDropTarget = dragOverSubId === sub.id && dragSubId !== sub.id;
              return (
                <div
                  key={sub.id}
                  draggable={canReorder}
                  onDragStart={(e) => {
                    if (!canReorder) return;
                    e.stopPropagation();
                    setDragSubId(sub.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    if (!dragSubId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverSubId !== sub.id) setDragOverSubId(sub.id);
                  }}
                  onDrop={(e) => {
                    if (!dragSubId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    handleSubDrop(sub.id);
                  }}
                  onDragEnd={(e) => {
                    e.stopPropagation();
                    setDragSubId(null);
                    setDragOverSubId(null);
                  }}
                  className={`group/sub flex items-start justify-between gap-1.5 rounded-xl px-1.5 py-1.5 text-xs hover:bg-[var(--fp-card-subtle)] transition-[background-color,border-color,color,opacity,transform] ${
                    isJustDone ? 'fp-subtask-done-wash' : ''
                  } ${dragSubId === sub.id ? 'opacity-45' : ''}`}
                  style={{
                    borderTop: isDropTarget ? '2px solid var(--fp-accent)' : '2px solid transparent',
                  }}
                >
                  <div className="flex items-start gap-1.5 min-w-0 flex-1">
                    {canReorder && (
                      <span
                        className="mt-[2px] cursor-grab active:cursor-grabbing opacity-0 group-hover/sub:opacity-65 hover:!opacity-100 transition-opacity shrink-0"
                        style={{ color: 'var(--fp-text-3)' }}
                        title={isZh ? '拖拽调整步骤顺序' : 'Drag to reorder step'}
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSubtaskClick(sub.id, sub.completed)}
                      className={`group/subchk fp-hit-target mt-[1px] w-4 h-4 rounded-[6px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,opacity,transform] active:scale-90 ${
                        poppedSubId === sub.id ? 'fp-check-pop' : ''
                      }`}
                      style={
                        sub.completed
                          ? {
                              background: 'linear-gradient(135deg, var(--fp-emerald), #34D399)',
                              borderColor: 'var(--fp-emerald)',
                              boxShadow: '0 2px 6px rgba(16, 185, 129, 0.28)',
                            }
                          : {
                              backgroundColor: 'var(--fp-card)',
                              borderColor: 'var(--fp-border-strong)',
                            }
                      }
                      title={
                        sub.completed
                          ? isZh
                            ? '取消完成此步骤'
                            : 'Mark step incomplete'
                          : isZh
                            ? '点亮此步骤'
                            : 'Complete this step'
                      }
                    >
                      {sub.completed ? (
                        <Check className="w-2.5 h-2.5 text-white" strokeWidth={2.6} />
                      ) : (
                        <Check
                          className="w-2.5 h-2.5 opacity-0 group-hover/subchk:opacity-65 transition-opacity"
                          style={{ color: 'var(--fp-emerald)' }}
                          strokeWidth={2.4}
                        />
                      )}
                      {isJustDone && (
                        <span
                          className="pointer-events-none absolute inset-0 rounded-[6px] border-2 fp-dew-ring"
                          style={{ borderColor: 'var(--fp-emerald)' }}
                        />
                      )}
                      <CompletionSparks active={isJustDone} />
                    </button>
                    <span
                      className={`break-words leading-snug select-text cursor-text transition-opacity ${
                        sub.completed ? 'line-through opacity-50' : ''
                      }`}
                      style={{ color: 'var(--fp-text)' }}
                    >
                      {sub.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover/sub:opacity-100 focus-within:opacity-100 transition-opacity">
                    {canReorder && subIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => moveSubtask(subIdx, subIdx - 1)}
                        className="p-0.5 rounded hover:bg-[var(--fp-card)] transition-colors"
                        style={{ color: 'var(--fp-text-3)' }}
                        title={isZh ? '上移' : 'Move up'}
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                    )}
                    {canReorder && subIdx < totalSubs - 1 && (
                      <button
                        type="button"
                        onClick={() => moveSubtask(subIdx, subIdx + 1)}
                        className="p-0.5 rounded hover:bg-[var(--fp-card)] transition-colors"
                        style={{ color: 'var(--fp-text-3)' }}
                        title={isZh ? '下移' : 'Move down'}
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSubtask(sub.id);
                        if (totalSubs <= 1 && isSubtasksExpanded) {
                          onToggleSubtaskDrawer(task.id);
                        }
                      }}
                      className="p-0.5 rounded hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-colors"
                      style={{ color: 'var(--fp-text-3)' }}
                      title={t.deleteSubtaskTitle}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
            {totalSubs > 0 && doneSubs === totalSubs && task.status === 'pending' && (
              <div
                className="mx-1 mt-1 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px] fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  border: '1px solid var(--fp-emerald-border)',
                }}
              >
                <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--fp-emerald)' }}>
                  <SproutBadge size={14} />
                  <span>{isZh ? '全部步骤已完成 · 顺手点亮主任务？' : 'All steps done · Complete task?'}</span>
                </span>
                <button
                  type="button"
                  onClick={handleCompleteClick}
                  className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--fp-card)',
                    color: 'var(--fp-emerald)',
                    border: '1px solid var(--fp-emerald-border)',
                  }}
                >
                  {isZh ? '点亮主任务' : 'Complete'}
                </button>
              </div>
            )}
            <div className="flex items-center gap-1.5 px-1.5 pt-0.5">
              <Plus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
              <input
                ref={subtaskInputRef}
                type="text"
                value={subtaskDraft}
                onChange={(e) => onChangeSubtaskDraft(task.id, e.target.value)}

                onKeyDown={(e) => {
                  if (isImeEvent(e)) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onAddSubtask(task.id);
                  } else if (e.key === 'Escape' && totalSubs === 0 && !subtaskDraft.trim()) {
                    e.preventDefault();
                    onToggleSubtaskDrawer(task.id);
                  }
                }}
                {...imeInputProps}
                placeholder={t.addSubtaskPlaceholder}
                className="flex-1 bg-transparent py-1 text-[11px] focus:outline-none"
                style={{ color: 'var(--fp-text)' }}
              />
              {subtaskDraft.trim() && (
                <button
                  type="button"
                  onClick={() => onAddSubtask(task.id)}
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--fp-accent-soft)',
                    border: '1px solid var(--fp-accent-border)',
                    color: 'var(--fp-accent)',
                  }}
                >
                  {t.addSubtaskBtn}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>
    </div>
  );
};
