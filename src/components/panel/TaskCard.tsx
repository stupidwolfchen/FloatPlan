import React, { useEffect, useRef, useState } from 'react';
import { getPriorityOptions, isPrioritySelected } from '../../lib/appearance';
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
  MoreHorizontal,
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
  formatCustomIntervalRule,
  formatRecurrenceLabel,
  formatRecurrenceCompact,
  formatRecurrenceWithWeekday,
  getWeekdayIndex,
  parseCustomIntervalDays,
  RECURRENCE_OPTIONS,
  resolveDateForWeekday,
  WEEKDAY_OPTIONS,
} from '../../lib/recurrence';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import {
  formatDateTimeShort,
  formatMinutesCompact,
  formatMinutesToHoursInput,
  isTaskOverdue,
} from '../../lib/sorting';
import { TimeRangePicker } from '../TimeRangePicker';
import { CompletionSparks, FocusStatusGlyph, SproutBadge } from '../VisualFeedback';
import { PRIORITY_BADGE_CLASSES, PriorityBadge } from './PriorityBadge';

export const PRIORITY_BADGE: Record<Priority, string> = PRIORITY_BADGE_CLASSES;


export interface TaskEditDraft {
  title: string;
  notes: string;
  priority: Priority;
  estMin: number | null;
  hoursText: string;
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
  recurrence: RecurrenceRule | null;
  autoFilledStartTime?: boolean;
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
  onAddToFocusQueue?: (taskId: string) => void;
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
  onRenameSubtask?: (subtaskId: string, nextTitle: string) => Promise<void>;
  onDeleteSubtask: (subtaskId: string) => void;
  onChangeSubtaskDraft: (taskId: string, value: string) => void;
  onAddSubtask: (taskId: string) => void;
  onSoftDelete: (task: Task) => void;
  onRenameTitle: (taskId: string, nextTitle: string) => Promise<void>;
  onWheelEstimate?: (taskId: string, nextMin: number) => void;
  onClickTag?: (tag: string) => void;
  onMoveToToday?: (taskId: string) => void;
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
  onAddToFocusQueue: _onAddToFocusQueue,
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
  onRenameSubtask,
  onDeleteSubtask,
  onChangeSubtaskDraft,
  onAddSubtask,
  onSoftDelete,
  onRenameTitle,
  onClickTag,
  onMoveToToday,
}) => {
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';
  const [cardBlooming, setCardBlooming] = useState(false);
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [justDoneSubId, setJustDoneSubId] = useState<string | null>(null);
  const [subCelebrateMsg, setSubCelebrateMsg] = useState<string | null>(null);
  const [dragSubId, setDragSubId] = useState<string | null>(null);
  const [dragOverSubId, setDragOverSubId] = useState<string | null>(null);
  const subCelebrateTimerRef = useRef<number | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [menuFlipUp, setMenuFlipUp] = useState(false);
  const [shouldFocusSubInput, setShouldFocusSubInput] = useState(false);
  const [isRenamingTitle, setIsRenamingTitle] = useState(false);
  const [renameDraft, setRenameDraft] = useState(task.title);
  const [renameSavedFlash, setRenameSavedFlash] = useState(false);
  const [renamingSubId, setRenamingSubId] = useState<string | null>(null);
  const [renameSubDraft, setRenameSubDraft] = useState('');
  const cardRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const subtaskInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();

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


  const commitTitleRename = async () => {
    const trimmed = renameDraft.trim();
    setIsRenamingTitle(false);
    if (trimmed && trimmed !== task.title) {
      await onRenameTitle(task.id, trimmed);
      setRenameSavedFlash(true);
      window.setTimeout(() => setRenameSavedFlash(false), 1600);
    } else {
      setRenameDraft(task.title);
    }
  };

  const commitSubtaskRename = async (subId: string, originalTitle: string) => {
    const trimmed = renameSubDraft.trim();
    setRenamingSubId(null);
    if (trimmed && trimmed !== originalTitle && onRenameSubtask) {
      await onRenameSubtask(subId, trimmed);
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
  const estLabel =
    task.estimatedMin && task.estimatedMin > 0
      ? formatMinutesCompact(task.estimatedMin)
      : null;
  const hasTags = Boolean(task.tags && task.tags.length > 0);
  const hasMetaRow = Boolean(startLabel || dueLabel || estLabel || task.recurrence || totalSubs > 0 || hasTags);
  const isCompactSingleRow =
    !hasMetaRow &&
    !task.notes &&
    !isSubtasksExpanded &&
    !isRenamingTitle;

  const openMenuAtCard = () => {
    const rect = cardRef.current?.getBoundingClientRect();
    const flip = rect ? window.innerHeight - rect.bottom < 250 : false;
    setMenuFlipUp(flip);
    setContextMenuOpen(true);
  };

  useEffect(() => {
    if (!contextMenuOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      firstItem?.focus();
    });
    const close = () => setContextMenuOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setContextMenuOpen(false);
        moreBtnRef.current?.focus();
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'));
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(raf);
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

  return (
    <div className="fp-card-collapse-wrap" data-collapsing="false">
    <div>
    <div
      ref={cardRef}
      draggable={sortMode === 'manual'}
      onDragStart={onDragStart}
      onDragOver={(e) => {
        if (sortMode === 'manual') e.preventDefault();
      }}
      onDrop={onDrop}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input') || target.closest('textarea')) return;
        onOpenEditor(task);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (contextMenuOpen) setContextMenuOpen(false);
        else openMenuAtCard();
      }}
      id={`task-card-${task.id}`}
      className={`group relative w-full max-w-full min-w-0 overflow-visible rounded-[16px] fp-bento-card pl-3.5 pr-3 ${
        isCompactSingleRow ? 'py-2.5' : 'py-3'
      } ${
        cardBlooming ? 'fp-card-bloom' : ''
      } ${aiHighlighted || landingHighlighted ? 'fp-ai-ripple' : ''}`}
      style={{
        borderColor: overdue
          ? 'var(--fp-rose-border)'
          : task.isFocused
            ? 'var(--fp-accent-border)'
            : undefined,
        backgroundColor: overdue
          ? 'var(--fp-rose-soft)'
          : task.isFocused
            ? 'var(--fp-card)'
            : undefined,
        backgroundImage:
          !overdue && task.isFocused
            ? 'linear-gradient(var(--accent-wash), var(--accent-wash))'
            : undefined,
      }}
    >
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

      <div className={`relative flex ${isCompactSingleRow ? 'items-center' : 'items-start'} gap-2 min-w-0`}>
        {sortMode === 'manual' && (
          <GripVertical
            className="w-3.5 h-3.5 mt-0.5 cursor-grab shrink-0"
            style={{ color: 'var(--fp-text-3)' }}
            aria-hidden="true"
          />
        )}

        {/* Persistent Left Circular Completion Checkbox (#21) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(task);
          }}
          className={`group/chk fp-hit-target ${isCompactSingleRow ? '' : 'mt-[2px]'} w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-colors hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)]`}
          style={{
            borderColor: 'var(--fp-border-strong)',
            backgroundColor: 'var(--fp-card)',
          }}
          title={t.completeTaskTitle}
          aria-label={isZh ? `完成任务：${task.title}` : `Complete task: ${task.title}`}
        >
          <Check
            className="w-2.5 h-2.5 fp-check-icon opacity-0 group-hover/chk:opacity-90 group-focus-visible/chk:opacity-90 transition-opacity"
            style={{ color: 'var(--fp-emerald)' }}
          />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1.5 pr-0.5">
            {isRenamingTitle ? (
              <div className="flex-1 min-w-0 flex items-center gap-1.5">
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
                  aria-label={isZh ? '重命名任务标题' : 'Rename task title'}
                  className="flex-1 min-w-0 rounded-lg px-1.5 py-0.5 text-[13px] font-medium focus:outline-none"
                  style={{
                    backgroundColor: 'var(--fp-input-bg)',
                    border: '1px solid var(--fp-accent-border)',
                    color: 'var(--fp-text)',
                  }}
                />
                <span
                  className="shrink-0 rounded px-1 py-0.5 text-[9.5px] font-mono"
                  style={{
                    backgroundColor: renameDraft.trim() !== task.title ? 'var(--fp-amber-soft)' : 'var(--fp-card-subtle)',
                    color: renameDraft.trim() !== task.title ? 'var(--fp-amber)' : 'var(--fp-text-3)',
                  }}
                >
                  {renameDraft.trim() !== task.title
                    ? isZh ? '↵ 保存' : '↵ Save'
                    : isZh ? 'Esc 取消' : 'Esc'}
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-1.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSubtaskDrawer(task.id);
                  }}
                  aria-expanded={isSubtasksExpanded}
                  className={`text-left text-[13px] font-medium ${
                    isSubtasksExpanded ? 'line-clamp-none' : 'line-clamp-2'
                  } break-words leading-snug cursor-pointer transition-colors hover:text-[var(--fp-accent)] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fp-accent)]`}
                  style={{ color: 'var(--fp-text)' }}
                  title={
                    isZh
                      ? `${task.title}
点击展开详情与子步骤 · 双击编辑 · 右键更多操作`
                      : `${task.title}
Click to expand details · Double-click to edit · Right-click for more`
                  }
                >
                  {task.title}
                </button>
                <PriorityBadge priority={task.priority} locale={locale} className="mt-[2px]" />
              </div>
            )}

            {renameSavedFlash && !isRenamingTitle && (
              <span
                className="shrink-0 mt-[2px] inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-medium fp-surface-enter"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  color: 'var(--fp-emerald-text, var(--fp-emerald))',
                }}
              >
                <Check className="w-2.5 h-2.5" />
                {isZh ? '已保存' : 'Saved'}
              </span>
            )}

            {task.sourceApp === 'onboarding' && (
              <span
                className="shrink-0 mt-[2px] rounded px-1 py-0.5 text-[9.5px] font-medium"
                style={{
                  backgroundColor: 'var(--fp-emerald-soft)',
                  color: 'var(--fp-emerald)',
                }}
                title={isZh ? '新手示范任务，不计入今日工时容量' : 'Starter demo task (excluded from daily capacity)'}
              >
                {isZh ? '示范' : 'Demo'}
              </span>
            )}

            {Boolean(task.sourceApp) && task.sourceApp !== 'onboarding' && (
              <span
                className="shrink-0 mt-[3px] inline-flex items-center justify-center opacity-55 hover:opacity-100 transition-opacity"
                style={{ color: 'var(--fp-accent)' }}
                title={
                  isZh
                    ? `由 ${task.sourceApp} 同步`
                    : `Synced from ${task.sourceApp}`
                }
                aria-label={
                  isZh
                    ? `由 ${task.sourceApp} 同步`
                    : `Synced from ${task.sourceApp}`
                }
              >
                <Sparkles className="w-3 h-3" />
              </span>
            )}
          </div>

          {/* Calm Metadata Row: Start / Due / Estimated Duration / Recurrence / Subtasks */}
          {hasMetaRow && (
            <div
              className="mt-1 flex items-center gap-2 flex-wrap text-[11px] font-mono tabular-nums"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {startLabel && (
                <button
                  type="button"
                  onClick={() => onOpenEditor(task)}
                  className="whitespace-nowrap hover:underline"
                  style={{ color: 'var(--fp-text-3)' }}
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
                  style={{ color: overdue ? 'var(--fp-rose)' : 'var(--fp-text-3)' }}
                  title={t.editDueTitle}
                >
                  {t.duePrefix}
                  {dueLabel}
                  {overdue ? t.overdueSuffix : ''}
                </button>
              )}
              {estLabel && (
                <span
                  className="whitespace-nowrap opacity-80"
                  style={{ color: 'var(--fp-text-3)' }}
                  title={isZh ? `预估时长 ${estLabel}` : `Estimated ${estLabel}`}
                >
                  {startLabel || dueLabel ? `· ${estLabel}` : estLabel}
                </span>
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
              {hasTags &&
                task.tags!.map((rawTag) => {
                  const cleanTag = rawTag.replace(/^#+/, '').trim();
                  if (!cleanTag) return null;
                  return (
                    <button
                      key={cleanTag}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickTag?.(cleanTag);
                      }}
                      className="inline-flex items-center rounded-md border border-transparent bg-[var(--fp-violet-soft)] px-1.5 py-0.5 font-mono text-[10.5px] leading-none text-[var(--fp-violet)] transition-opacity hover:opacity-85"
                      title={isZh ? `按 #${cleanTag} 筛选` : `Filter by #${cleanTag}`}
                    >
                      #{cleanTag}
                    </button>
                  );
                })}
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
className="min-w-0 break-words leading-snug select-text cursor-text line-clamp-1"
                  title={task.notes}
                >
                  {task.notes}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Hover-Revealed Flex Action Tray: zero title overlap, zero height jump */}
        {!isRenamingTitle && (
          <div
            className={`shrink-0 items-center gap-0.5 rounded-xl py-0.5 pl-1 ${
              contextMenuOpen || isEditing
                ? 'flex'
                : 'hidden group-hover:flex group-focus-within:flex'
            }`}
          >
            {task.scheduledDate === '' && onMoveToToday && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveToToday(task.id);
                }}
                className="fp-hit-target inline-flex h-6 items-center gap-1 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-1.5 text-[10.5px] font-medium text-[var(--fp-accent)] transition-opacity hover:opacity-90"
                title={isZh ? '移入今日' : 'Move to Today'}
                aria-label={isZh ? `移入今日：${task.title}` : `Move to Today: ${task.title}`}
              >
                <ArrowUpToLine className="w-3 h-3" />
                <span>{isZh ? '今日' : 'Today'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openSubtaskInput();
              }}
              className="fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm fp-btn-icon-hover-accent"
              title={isZh ? '添加子步骤' : 'Add subtask'}
              aria-label={isZh ? `为「${task.title}」添加子步骤` : `Add subtask to ${task.title}`}
            >
              <ListPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleFocus(task.id)}
              className={`fp-hit-target fp-btn-icon-sm ${
                task.isFocused
                  ? 'fp-btn-icon-soft fp-btn-icon-accent'
                  : 'fp-btn-icon-ghost fp-btn-icon-hover-accent'
              }`}
              title={isRunning ? t.pauseFocusTitle : t.startFocusTitle}
              aria-label={
                isRunning
                  ? isZh
                    ? `暂停专注：${task.title}`
                    : `Pause focus: ${task.title}`
                  : isZh
                    ? `开始专注：${task.title}`
                    : `Start focus: ${task.title}`
              }
            >
              {task.isFocused ? (
                <FocusStatusGlyph focusState={fState} isRunning={isRunning} size="sm" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              ref={moreBtnRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (contextMenuOpen) setContextMenuOpen(false);
                else openMenuAtCard();
              }}
              className={`fp-hit-target fp-btn-icon-ghost fp-btn-icon-sm ${
                contextMenuOpen || isEditing ? 'bg-[var(--fp-card-subtle)]' : ''
              }`}
              style={{ color: contextMenuOpen || isEditing ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
              title={isZh ? '更多操作（编辑 / 重命名 / 删除）' : 'More actions (edit / rename / delete)'}
              aria-label={isZh ? `更多操作：${task.title}` : `More actions: ${task.title}`}
              aria-haspopup="menu"
              aria-expanded={contextMenuOpen}
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Viewport-Aware Accessible More / Context Menu (#21, #23, #25) */}
      {contextMenuOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={isZh ? '任务操作菜单' : 'Task actions'}
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-2 ${menuFlipUp ? 'bottom-9' : 'top-9'} z-40 w-40 rounded-xl glass-surface p-1 shadow-xl flex flex-col gap-0.5 text-[11px] fp-spring-enter`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onToggleFocus(task.id);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none"
            style={{ color: 'var(--fp-text)' }}
          >
            {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isRunning ? t.pause : isZh ? '开始专注' : 'Focus'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onOpenEditor(task);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{isZh ? '编辑详情与排期' : 'Edit details'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={openSubtaskInput}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-accent-soft)] focus:bg-[var(--fp-accent-soft)] focus:outline-none"
            style={{ color: 'var(--fp-accent)' }}
          >
            <ListPlus className="w-3 h-3" />
            <span>{isZh ? '拆解步骤' : 'Break into steps'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              setRenameDraft(task.title);
              setIsRenamingTitle(true);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <Pencil className="w-3 h-3" />
            <span>{isZh ? '重命名' : 'Rename'}</span>
          </button>
          {sortMode === 'manual' && (onMoveUp || onMoveDown) && (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={!canMoveUp}
                onClick={() => {
                  setContextMenuOpen(false);
                  onMoveUp?.();
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none disabled:opacity-35"
                style={{ color: 'var(--fp-text-2)' }}
              >
                <ArrowUp className="w-3 h-3" />
                <span>{isZh ? '上移一位' : 'Move up'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!canMoveDown}
                onClick={() => {
                  setContextMenuOpen(false);
                  onMoveDown?.();
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none disabled:opacity-35"
                style={{ color: 'var(--fp-text-2)' }}
              >
                <ArrowDown className="w-3 h-3" />
                <span>{isZh ? '下移一位' : 'Move down'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onMoveTomorrow(task.id);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <CalendarArrowUp className="w-3 h-3" />
            <span>{isZh ? '移至明天' : 'Move to tomorrow'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onCopyTask(task);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-card-subtle)] focus:bg-[var(--fp-card-subtle)] focus:outline-none"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <Copy className="w-3 h-3" />
            <span>{isZh ? '复制文本' : 'Copy text'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onSoftDelete(task);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--fp-rose-soft)] focus:bg-[var(--fp-rose-soft)] focus:outline-none"
            style={{ color: 'var(--fp-rose)' }}
          >
            <Trash2 className="w-3 h-3" />
            <span>{isZh ? '删除' : 'Delete'}</span>
          </button>
        </div>
      )}

      {/* Inline Task Property Editor (Title, Notes, Priority, Time, Recurrence, Substeps; Esc cancel / Cmd+Enter save) (#23) */}
      {isEditing && (
        <div
          onKeyDown={(e) => {
            if (isImeEvent(e)) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onCancelEdit();
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.stopPropagation();
              onSaveEdit(task);
            }
          }}
          className="relative mt-2 rounded-xl p-2 space-y-2 text-[11px] fp-surface-enter"
          style={{
            backgroundColor: 'var(--fp-input-bg)',
            border: '1px solid var(--fp-border)',
          }}
        >
          {/* Title & Notes Inputs (#23) */}
          <div className="space-y-1.5">
            <input
              type="text"
              value={editDraft.title}
              onChange={(e) => onChangeEditDraft((prev) => ({ ...prev, title: e.target.value }))}
              {...imeInputProps}
              aria-label={isZh ? '任务标题' : 'Task title'}
              placeholder={isZh ? '任务标题…' : 'Task title…'}
              className="w-full rounded-lg px-2 py-1 text-[12px] font-medium focus:outline-none focus:ring-1 focus:ring-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text)',
              }}
            />
            <textarea
              rows={2}
              value={editDraft.notes}
              onChange={(e) => onChangeEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
              {...imeInputProps}
              aria-label={isZh ? '任务备注或链接' : 'Task notes or URL'}
              placeholder={isZh ? '备注或相关链接（可选）…' : 'Notes or link (optional)…'}
              className="w-full resize-none rounded-lg px-2 py-1 text-[11px] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
            />
          </div>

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
                        onChangeEditDraft((prev) => {
                          const hadTime = Boolean(prev.startTime || prev.dueTime);
                          return {
                            ...prev,
                            recurrence: rule,
                            startDate: prev.startDate || task.scheduledDate || logicalToday,
                            startTime: prev.startTime || prev.dueTime || '09:30',
                            autoFilledStartTime: !hadTime,
                          };
                        })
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
                        onChangeEditDraft((prev) => {
                          const hadTime = Boolean(prev.startTime || prev.dueTime);
                          return {
                            ...prev,
                            recurrence: isCustomActive ? null : formatCustomIntervalRule(3),
                            startDate: prev.startDate || task.scheduledDate || logicalToday,
                            startTime: prev.startTime || prev.dueTime || '09:30',
                            autoFilledStartTime: !hadTime,
                          };
                        })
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
            </div>

            {editDraft.recurrence && (
              <div
                className="rounded-xl p-2 space-y-1.5"
                style={{
                  backgroundColor: 'var(--fp-amber-soft)',
                  border: '1px solid var(--fp-amber-border)',
                }}
              >
                {(() => {
                  const customDays = parseCustomIntervalDays(editDraft.recurrence);
                  if (customDays === null || RECURRENCE_OPTIONS.includes(editDraft.recurrence!)) {
                    return null;
                  }
                  return (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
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
                            onChangeEditDraft((prev) => ({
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
                {(editDraft.recurrence === 'weekly' || editDraft.recurrence === 'biweekly') && (
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--fp-text-2)' }}>
                      {editDraft.recurrence === 'biweekly'
                        ? isZh ? '双周提醒日' : 'Biweekly day'
                        : isZh ? '每周提醒日' : 'Weekday'}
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
                  <span className="text-[11px] shrink-0 inline-flex items-center gap-1" style={{ color: 'var(--fp-text-2)' }}>
                    <span>{isZh ? '提醒时间' : 'Reminder time'}</span>
                    {editDraft.autoFilledStartTime && (
                      <span
                        className="rounded px-1 py-0.5 text-[9.5px] font-mono"
                        style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-amber)' }}
                      >
                        {isZh ? '已自动填默认' : 'auto'}
                      </span>
                    )}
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
                            autoFilledStartTime: false,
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
                          autoFilledStartTime: false,
                        }))
                      }
                      className="rounded-md px-1.5 py-0.5 font-mono text-[11px] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        border: '1px solid var(--fp-border)',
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

      {/* Smooth CSS Grid Accordion for 1-Level Subtasks (#24: inert when closed) */}
      <div
        className="fp-accordion"
        data-open={isSubtasksExpanded ? 'true' : 'false'}
        inert={!isSubtasksExpanded}
        aria-hidden={!isSubtasksExpanded}
      >
        <div>
          <div
            className="mt-2 ml-2 pl-2.5 space-y-1.5"
            style={{ borderLeft: '1px solid var(--fp-border)' }}
          >
            {/* Lightweight Quick-Action Chips & Optional Note (hidden while inline editor is open to avoid duplicate controls) */}
            {!isEditing && (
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
            )}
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
                      role="checkbox"
                      draggable={false}
                      onMouseDown={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      aria-checked={sub.completed}
                      aria-label={
                        sub.completed
                          ? isZh
                            ? `取消完成步骤：${sub.title}`
                            : `Mark step incomplete: ${sub.title}`
                          : isZh
                            ? `完成步骤：${sub.title}`
                            : `Complete step: ${sub.title}`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSubtaskClick(sub.id, sub.completed);
                      }}
                      className={`group/subchk fp-hit-target mt-[1px] w-4 h-4 rounded-[6px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,opacity,transform] active:scale-90 ${
                        poppedSubId === sub.id ? 'fp-check-pop' : ''
                      }`}
                      style={
                        sub.completed
                          ? {
                              backgroundColor: 'var(--fp-emerald)',
                              borderColor: 'var(--fp-emerald)',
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
                            ? '完成此步骤'
                            : 'Complete this step'
                      }
                    >
                      {sub.completed ? (
                        <Check className="w-2.5 h-2.5 fp-check-icon text-white" />
                      ) : (
                        <Check
                          className="w-2.5 h-2.5 fp-check-icon opacity-0 group-hover/subchk:opacity-65 transition-opacity"
                          style={{ color: 'var(--fp-emerald)' }}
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
                    {renamingSubId === sub.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameSubDraft}
                        onChange={(e) => setRenameSubDraft(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onBlur={() => void commitSubtaskRename(sub.id, sub.title)}
                        onKeyDown={(e) => {
                          if (isImeEvent(e)) return;
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            void commitSubtaskRename(sub.id, sub.title);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            setRenamingSubId(null);
                          }
                        }}
                        {...imeInputProps}
                        aria-label={isZh ? '重命名子步骤' : 'Rename subtask'}
                        className="flex-1 min-w-0 rounded-md px-1.5 py-0.5 text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--fp-input-bg)',
                          border: '1px solid var(--fp-accent-border)',
                          color: 'var(--fp-text)',
                        }}
                      />
                    ) : (
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (onRenameSubtask) {
                            setRenameSubDraft(sub.title);
                            setRenamingSubId(sub.id);
                          }
                        }}
                        className={`break-words leading-snug select-text cursor-text transition-opacity ${
                          sub.completed ? 'line-through opacity-50' : ''
                        }`}
                        style={{ color: 'var(--fp-text)' }}
                        title={
                          onRenameSubtask
                            ? isZh
                              ? '双击重命名此步骤'
                              : 'Double-click to rename step'
                            : sub.title
                        }
                      >
                        {sub.title}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 invisible opacity-0 group-hover/sub:visible group-hover/sub:opacity-100 focus-within:visible focus-within:opacity-100 transition-opacity">
                    {onRenameSubtask && renamingSubId !== sub.id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenameSubDraft(sub.title);
                          setRenamingSubId(sub.id);
                        }}
                        className="p-0.5 rounded hover:bg-[var(--fp-card)] transition-colors"
                        style={{ color: 'var(--fp-text-3)' }}
                        title={isZh ? '重命名步骤' : 'Rename step'}
                        aria-label={isZh ? `重命名步骤：${sub.title}` : `Rename step: ${sub.title}`}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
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
                  onClick={() => onToggleComplete(task)}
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
            {!isEditing && (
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
            )}
          </div>
        </div>
      </div>
    </div>
    </div>
    </div>
  );
};
