import React, { useEffect, useRef, useState } from 'react';
import { formatPriorityBadge, getPriorityOptions, isPrioritySelected, loadAppearancePrefs, subscribeAppearance, type PriorityDisplayStyle } from '../../lib/appearance';
import {
  ArrowUpToLine,
  CalendarArrowUp,
  Check,
  Copy,
  ExternalLink,
  GripVertical,
  ListPlus,
  Paperclip,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Priority, SortMode, Task } from '../../types';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import {
  formatDateTimeShort,
  formatMinutesToHoursInput,
  isTaskOverdue,
} from '../../lib/sorting';
import { TimeRangePicker } from '../TimeRangePicker';
import { CompletionSparks, FocusStatusGlyph } from '../VisualFeedback';

export const PRIORITY_BADGE: Record<Priority, string> = {
  P0: 'bg-rose-500/18 border-rose-400/40 text-rose-300',
  P1: 'bg-amber-500/16 border-amber-400/35 text-amber-300',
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
  onDeleteSubtask,
  onChangeSubtaskDraft,
  onAddSubtask,
  onSoftDelete,
  onRenameTitle,
}) => {
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';
  const [completing, setCompleting] = useState(false);
  const [cardBlooming, setCardBlooming] = useState(false);
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [shouldFocusSubInput, setShouldFocusSubInput] = useState(false);
  const [isRenamingTitle, setIsRenamingTitle] = useState(false);
  const [renameDraft, setRenameDraft] = useState(task.title);
  const subtaskInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const titleClickTimerRef = useRef<number | null>(null);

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
      if (titleClickTimerRef.current) {
        window.clearTimeout(titleClickTimerRef.current);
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

  const [priorityStyle, setPriorityStyle] = useState<PriorityDisplayStyle>(() => loadAppearancePrefs().priorityDisplayStyle ?? 'calm');
  useEffect(() => subscribeAppearance((prefs) => setPriorityStyle(prefs.priorityDisplayStyle ?? 'calm')), []);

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
    setCompleting(true);
    window.setTimeout(() => {
      onToggleComplete(task);
    }, 220);
  };

  const handleSubtaskClick = (subId: string, currentlyCompleted: boolean) => {
    if (!currentlyCompleted) {
      setPoppedSubId(subId);
      setCardBlooming(true);
      window.setTimeout(() => {
        setPoppedSubId((cur) => (cur === subId ? null : cur));
      }, 320);
      window.setTimeout(() => {
        setCardBlooming(false);
      }, 650);
    }
    onToggleSubtask(subId);
  };

  // Radial SVG ring geometry (r=8, circumference ≈ 50.265)
  const ringCircumference = 50.265;
  const ringOffset = ringCircumference * (1 - (completing ? 1 : subRatio));

  return (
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
      className={`group relative overflow-visible rounded-2xl fp-bento-card pl-3 pr-2.5 py-2.5 ${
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
      {/* Left 3px Semantic Priority Bar */}
      <span
        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-opacity"
        style={{ backgroundColor: PRIORITY_BAR_COLOR[task.priority] }}
      />

      {/* Soft Background Progress Wash (only when subtasks exist) */}
      {totalSubs > 0 && subRatio > 0 && (
        <span
          className="pointer-events-none absolute inset-y-0 left-0 rounded-2xl transition-all duration-500"
          style={{
            width: `${Math.round(subRatio * 100)}%`,
            backgroundColor: 'var(--fp-emerald-soft)',
            opacity: 0.45,
          }}
        />
      )}

      <div className="relative flex items-start gap-2.5">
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
              fill={completing ? 'var(--fp-emerald-soft)' : 'transparent'}
              stroke="var(--fp-border-strong)"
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
                className="transition-all duration-300"
              />
            )}
          </svg>
          {completing ? (
            <Check className="w-2.5 h-2.5 relative z-10" style={{ color: 'var(--fp-emerald)' }} />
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
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitTitleRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenameDraft(task.title);
                    setIsRenamingTitle(false);
                  }
                }}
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
                  if (titleClickTimerRef.current) {
                    window.clearTimeout(titleClickTimerRef.current);
                  }
                  titleClickTimerRef.current = window.setTimeout(() => {
                    titleClickTimerRef.current = null;
                    onToggleSubtaskDrawer(task.id);
                  }, 210);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (titleClickTimerRef.current) {
                    window.clearTimeout(titleClickTimerRef.current);
                    titleClickTimerRef.current = null;
                  }
                  setRenameDraft(task.title);
                  setIsRenamingTitle(true);
                }}
                className={`text-[13px] font-medium line-clamp-2 break-words leading-snug cursor-pointer transition-colors hover:text-[var(--fp-accent)] ${
                  completing ? 'line-through opacity-55' : ''
                }`}
                style={{ color: 'var(--fp-text)' }}
                title={
                  isZh
                    ? '单击展开详情与步骤 · 双击编辑标题'
                    : 'Click to toggle details & steps · Double-click to rename'
                }
              >
                {task.title}
              </span>
            )}
            {(() => {
              const priBadge = formatPriorityBadge(task.priority, priorityStyle, locale);
              const showBadge =
                priBadge &&
                (task.priority === 'P0' || (priorityStyle === 'code' && task.priority === 'P1'));
              if (!showBadge) return null;
              return (
                <span
                  className={`shrink-0 mt-[2px] rounded-md border px-1 py-[0.5px] text-[9.5px] leading-tight ${
                    priorityStyle === 'code' ? 'font-mono' : 'font-medium'
                  } ${PRIORITY_BADGE[task.priority]}`}
                >
                  {priBadge}
                </span>
              );
            })()}
            {(aiHighlighted || Boolean(task.sourceApp)) && (
              <span
                className="shrink-0 mt-[2px] inline-flex items-center gap-0.5 rounded-full px-1.5 py-[1px] text-[9px] font-medium"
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
          {(startLabel || dueLabel || totalSubs > 0) && (
            <div
              className="mt-1 flex items-center gap-2 flex-wrap text-[10.5px] font-mono tabular-nums"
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
              {totalSubs > 0 && (
                <button
                  type="button"
                  onClick={() => onToggleSubtaskDrawer(task.id)}
                  className="inline-flex items-center gap-1 transition-opacity hover:opacity-85"
                  style={{ color: 'var(--fp-accent)' }}
                  title={isZh ? '展开或收起子步骤' : 'Toggle steps'}
                >
                  <span>
                    {doneSubs}/{totalSubs}
                  </span>
                </button>
              )}
            </div>
          )}

          {task.notes && (
            <div
              className="mt-1 flex items-center gap-1.5 text-[10.5px] min-w-0"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <Paperclip className="w-3 h-3 shrink-0 opacity-75" />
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
                <span className="truncate select-text cursor-text" title={task.notes}>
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
              className="w-6 h-7 rounded-xl flex items-center justify-center opacity-50 group-hover:opacity-100 group-focus-within:opacity-100 transition-all hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]"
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
            className={`w-7 h-7 rounded-xl flex items-center justify-center transition-all ${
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

      {/* Slim 2-Icon Hover Action Dock (Schedule/Priority + Defer Tomorrow; Delete safely tucked in Drawer & Context Menu) */}
      <div
        className="opacity-0 translate-y-0.5 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-all duration-150 flex items-center gap-0.5 absolute right-[68px] top-2 z-10 rounded-xl px-1 py-0.5 shadow-md backdrop-blur-md"
        style={{
          backgroundColor: 'var(--fp-card-hover)',
          border: '1px solid var(--fp-border-strong)',
        }}
      >
        <button
          type="button"
          onClick={() => onMoveTomorrow(task.id)}
          className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
          style={{ color: 'var(--fp-text-2)' }}
          title={t.moveTomorrowTitle}
        >
          <CalendarArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onOpenEditor(task)}
          className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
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
          className="p-1 rounded-lg hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-colors"
          style={{ color: 'var(--fp-text-3)' }}
          title={t.deleteTaskTitle}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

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
              <span style={{ color: 'var(--fp-text-3)' }} className="text-[10.5px]">
                {t.priorityLabel}
              </span>
              {getPriorityOptions(priorityStyle, locale).map((opt) => {
                const selected = isPrioritySelected(editDraft.priority, opt.value, priorityStyle);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeEditDraft((prev) => ({ ...prev, priority: opt.value }))}
                    className={`rounded-md border px-1.5 py-0.5 text-[10.5px] transition-colors ${
                      priorityStyle === 'code' ? 'font-mono' : 'font-medium'
                    } ${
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
                className="rounded-md px-1.5 py-0.5 text-[10px] font-mono bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-2)' }}
                title={t.defer1hTitle}
              >
                +1h
              </button>
              <button
                type="button"
                onClick={() => onCopyTask(task)}
                className="p-1 rounded-md bg-[var(--fp-card-subtle)]"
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
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (subtaskDraft.trim()) {
                    onAddSubtask(task.id);
                    if (!isSubtasksExpanded) onToggleSubtaskDrawer(task.id);
                  }
                }
              }}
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
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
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
              className="rounded-md px-2 py-0.5 text-[10.5px] bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(task)}
              className="rounded-md px-2 py-0.5 text-[10.5px] font-medium"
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
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-text-2)' }}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>{isZh ? '时间/优先级' : 'Schedule'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDefer1h(task.id)}
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-mono bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                  style={{ color: 'var(--fp-text-2)' }}
                  title={t.defer1hTitle}
                >
                  +1h
                </button>
                <button
                  type="button"
                  onClick={() => onMoveTomorrow(task.id)}
                  className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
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
                  className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] bg-[var(--fp-card-subtle)]"
                  style={{ color: copied ? 'var(--fp-emerald)' : 'var(--fp-text-3)' }}
                  title={t.copyTaskTitle}
                >
                  {copied ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                  <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSoftDelete(task)}
                  className="p-1 rounded-md bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-rose-soft)] transition-colors"
                  style={{ color: 'var(--fp-rose)' }}
                  title={t.deleteTaskTitle}
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            {task.notes && task.notes.trim() && (
              <div
                className="mx-1 rounded-lg px-2 py-1 text-[10.5px] leading-relaxed break-words"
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
            {task.subtasks.map((sub) => (
              <div
                key={sub.id}
                className="group/sub flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-[var(--fp-card-subtle)] transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => handleSubtaskClick(sub.id, sub.completed)}
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      poppedSubId === sub.id ? 'fp-check-pop' : ''
                    }`}
                    style={{
                      backgroundColor: sub.completed ? 'var(--fp-emerald-soft)' : 'transparent',
                      borderColor: sub.completed ? 'var(--fp-emerald)' : 'var(--fp-border-strong)',
                    }}
                    title={t.toggleSubtaskTitle}
                  >
                    {sub.completed && (
                      <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-emerald)' }} />
                    )}
                  </button>
                  <span
                    className={`truncate select-text cursor-text ${
                      sub.completed ? 'line-through opacity-50' : ''
                    }`}
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {sub.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteSubtask(sub.id);
                    if (totalSubs <= 1 && isSubtasksExpanded) {
                      onToggleSubtaskDrawer(task.id);
                    }
                  }}
                  className="p-0.5 rounded opacity-0 group-hover/sub:opacity-100 transition-opacity"
                  style={{ color: 'var(--fp-text-3)' }}
                  title={t.deleteSubtaskTitle}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1.5 px-1.5 pt-0.5">
              <Plus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
              <input
                ref={subtaskInputRef}
                type="text"
                value={subtaskDraft}
                onChange={(e) => onChangeSubtaskDraft(task.id, e.target.value)}

                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onAddSubtask(task.id);
                  } else if (e.key === 'Escape' && totalSubs === 0 && !subtaskDraft.trim()) {
                    e.preventDefault();
                    onToggleSubtaskDrawer(task.id);
                  }
                }}
                placeholder={t.addSubtaskPlaceholder}
                className="flex-1 bg-transparent py-1 text-[11px] focus:outline-none"
                style={{ color: 'var(--fp-text)' }}
              />
              {subtaskDraft.trim() && (
                <button
                  type="button"
                  onClick={() => onAddSubtask(task.id)}
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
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
  );
};
