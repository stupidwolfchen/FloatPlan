import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type { FocusState, Task } from '../../types';
import { shouldShowFocusState } from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';
import { getMessages } from '../../lib/i18n';
import { useImeGuard } from '../../lib/ime';
import { FocusStatusGlyph } from '../VisualFeedback';

interface FocusedStripProps {
  focusedTasks: Task[];
  locale: ResolvedLocale;
  collapsed: boolean;
  showFocusStateBadges?: boolean;
  highlightedTaskIds?: Set<string>;
  onToggleCollapse: () => void;
  onToggleFocus: (taskId: string) => void;
  onToggleComplete: (task: Task) => void;
  onStopFocus: (taskId: string) => void;
  onSetFocusState: (taskId: string, state: FocusState) => void;
  onJumpToSource: (taskId: string) => void;
  onToggleSubtask?: (subtaskId: string) => void;
  onAddSubtask?: (taskId: string, title: string) => Promise<void>;
}

const NEXT_STATE: Record<FocusState, FocusState> = {
  focusing: 'waiting',
  waiting: 'needs_attention',
  needs_attention: 'focusing',
};

export const FocusedStrip: React.FC<FocusedStripProps> = ({
  focusedTasks,
  locale,
  collapsed,
  showFocusStateBadges = false,
  highlightedTaskIds,
  onToggleCollapse,
  onToggleFocus,
  onToggleComplete,
  onStopFocus,
  onSetFocusState,
  onJumpToSource,
  onToggleSubtask,
  onAddSubtask,
}) => {
  const clickTimerRef = useRef<number | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [subDraft, setSubDraft] = useState('');
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();
  if (focusedTasks.length === 0) return null;
  const t = getMessages(locale).panel;

  return (
    <div
      className="rounded-2xl px-2.5 py-2 space-y-1.5 shrink-0 transition-colors"
      style={{
        backgroundColor: 'var(--fp-accent-soft)',
        border: '1px solid var(--fp-accent-border)',
      }}
    >
      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--fp-accent)' }}>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1 font-medium hover:opacity-90 min-w-0 flex-1 text-left"
          title={collapsed ? t.focusStripExpand : t.focusStripCollapse}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="tabular-nums shrink-0">{t.focusStripTitle(focusedTasks.length)}</span>
          {collapsed && (
            <span
              className="truncate text-[10.5px] font-normal opacity-80"
              style={{ color: 'var(--fp-text-2)' }}
            >
              · {(focusedTasks.find((tk) => tk.focusStartedAt !== null) ?? focusedTasks[0])?.title}
            </span>
          )}
        </button>

      </div>

      {!collapsed && (
        <div className={`space-y-1 overflow-y-auto fp-scroll ${expandedTaskId ? "max-h-[220px]" : "max-h-[124px]"}`}>
          {focusedTasks.map((ft) => {
            const running = ft.focusStartedAt !== null;
            const fState: FocusState = ft.focusState ?? 'focusing';
            const hasSource = Boolean(
              ft.sourceApp || ft.sourceBundleId || ft.sourceWindowTitle || ft.sourcePid,
            );

            const showStateBadge = shouldShowFocusState(ft, showFocusStateBadges);
            const stateLabel =
              fState === 'needs_attention'
                ? locale === 'en'
                  ? 'Review'
                  : '待确认'
                : fState === 'waiting'
                  ? ft.sourceApp
                    ? locale === 'en'
                      ? `Waiting · ${ft.sourceApp}`
                      : `AI 处理中`
                    : locale === 'en'
                      ? 'Waiting'
                      : '等待回复'
                  : running
                    ? t.stateFocusing
                    : locale === 'en'
                      ? 'Paused'
                      : '已暂停';

            const isExpanded = expandedTaskId === ft.id;
            const doneSubs = ft.subtasks.filter((s) => s.completed).length;
            const totalSubs = ft.subtasks.length;
            const nextStep = running ? ft.subtasks.find((s) => !s.completed) ?? null : null;
            const isHighlighted = highlightedTaskIds?.has(ft.id) ?? false;

            return (
              <div
                key={ft.id}
                className={`group/frow rounded-xl px-2 py-1.5 text-[11.5px] transition-[background-color,border-color,color,transform] ${
                  fState === 'waiting' ? 'opacity-75' : ''
                } ${isHighlighted ? 'fp-ai-ripple' : ''}`}
                style={{
                  backgroundColor:
                    fState === 'needs_attention' ? 'var(--fp-emerald-soft)' : 'var(--fp-card)',
                  border:
                    fState === 'needs_attention'
                      ? '1px solid var(--fp-emerald-border)'
                      : running
                        ? '1px solid var(--fp-accent-border)'
                        : '1px solid var(--fp-border)',
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {/* Unified Left Completion Circle (zero mis-click with remove) */}
                    <button
                      type="button"
                      onClick={() => onToggleComplete(ft)}
                      className="group/fcheck fp-hit-target w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,transform] hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] active:scale-90"
                      style={{ borderColor: 'var(--fp-border-strong)' }}
                      title={t.complete}
                    >
                      <Check
                        className="w-2.5 h-2.5 opacity-0 group-hover/fcheck:opacity-100 transition-opacity"
                        style={{ color: 'var(--fp-emerald)' }}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (clickTimerRef.current) {
                          window.clearTimeout(clickTimerRef.current);
                          clickTimerRef.current = null;
                        }
                        clickTimerRef.current = window.setTimeout(() => {
                          clickTimerRef.current = null;
                          if (!running) {
                            onToggleFocus(ft.id);
                          }
                        }, 190);
                      }}
                      onDoubleClick={() => {
                        if (clickTimerRef.current) {
                          window.clearTimeout(clickTimerRef.current);
                          clickTimerRef.current = null;
                        }
                        setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id));
                      }}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/ftitle cursor-pointer"
                      title={
                        locale === 'en'
                          ? running
                            ? `${ft.title}
Currently focusing · Double-click to expand title & steps`
                            : `${ft.title}
Click to make primary focus · Double-click to expand title & steps`
                          : running
                            ? `${ft.title}
当前主专注项｜双击展开完整标题与子步骤`
                            : `${ft.title}
单击切为主专注项｜双击展开完整标题与子步骤`
                      }
                    >
                      <FocusStatusGlyph focusState={fState} isRunning={running} size="sm" />
                      <span
                        className={`${
                          isExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
                        } font-medium transition-colors group-hover/ftitle:text-[var(--fp-accent)]`}
                        style={{ color: 'var(--fp-text)' }}
                      >
                        {ft.title}
                      </span>
                      {ft.attentionMessage && (
                        <span
                          className="truncate text-[10px] max-w-[110px]"
                          style={{ color: 'var(--fp-emerald)' }}
                        >
                          · {ft.attentionMessage}
                        </span>
                      )}
                    </button>
                  </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {totalSubs > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id))}
                      className="rounded-md px-1.5 py-0.5 text-[9.5px] font-mono tabular-nums transition-colors"
                      style={{
                        backgroundColor: isExpanded ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                        color: isExpanded ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                      }}
                      title={locale === 'en' ? 'Toggle subtasks' : '展开/收起子步骤'}
                    >
                      {doneSubs}/{totalSubs}
                    </button>
                  )}
                  {showStateBadge && (
                    <button
                      type="button"
                      onClick={() => onSetFocusState(ft.id, NEXT_STATE[fState])}
                      className="rounded-md px-1.5 py-0.5 text-[9.5px] font-medium transition-opacity hover:opacity-85"
                      style={{
                        backgroundColor:
                          fState === 'needs_attention'
                            ? 'var(--fp-emerald-soft)'
                            : fState === 'waiting'
                              ? 'var(--fp-card-subtle)'
                              : 'var(--fp-accent-soft)',
                        color:
                          fState === 'needs_attention'
                            ? 'var(--fp-emerald)'
                            : fState === 'waiting'
                              ? 'var(--fp-indigo)'
                              : 'var(--fp-accent)',
                      }}
                      title={
                        locale === 'en'
                          ? 'Click to switch state: Focusing → Waiting → Needs Review'
                          : '点击切换协同状态：专注中 → 等待回复/AI → 待确认'
                      }
                    >
                      {stateLabel}
                    </button>
                  )}
                  {hasSource && (
                    <button
                      type="button"
                      onClick={() => onJumpToSource(ft.id)}
                      className="p-1 rounded-lg hover:bg-[var(--fp-emerald-soft)]"
                      style={{ color: 'var(--fp-emerald)' }}
                      title={t.jumpSourceTitle(ft.sourceApp)}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleFocus(ft.id)}
                    className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
                    style={{ color: 'var(--fp-text-2)' }}
                    title={running ? t.pause : t.resume}
                  >
                    {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStopFocus(ft.id)}
                    className="p-1 rounded-lg opacity-0 group-hover/frow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-card-subtle)] transition-opacity"
                    style={{ color: 'var(--fp-text-3)' }}
                    title={locale === 'en' ? 'Return to Next queue' : '退回下方待排队'}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                </div>

                {/* 1-Click Next Subtask Preview for Active Running Primary Task */}
                {nextStep && !isExpanded && (
                  <div className="mt-1 pl-5 pr-1 flex items-center gap-1.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => {
                        setPoppedSubId(nextStep.id);
                        window.setTimeout(() => setPoppedSubId((c) => (c === nextStep.id ? null : c)), 400);
                        onToggleSubtask?.(nextStep.id);
                      }}
                      className={`group/ns fp-hit-target w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,transform] active:scale-90 hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] ${
                        poppedSubId === nextStep.id ? 'fp-check-pop' : ''
                      }`}
                      style={{ borderColor: 'var(--fp-border-strong)' }}
                      title={locale === 'en' ? 'Complete next step' : '一键点亮当前下一步'}
                    >
                      <Check
                        className="w-2 h-2 opacity-0 group-hover/ns:opacity-100 transition-opacity"
                        style={{ color: 'var(--fp-emerald)' }}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedTaskId(ft.id)}
                      className="truncate text-left hover:underline"
                      style={{ color: 'var(--fp-text-2)' }}
                      title={locale === 'en' ? 'Click to view all steps' : '点击展开全部子步骤'}
                    >
                      <span className="opacity-65 mr-1">{locale === 'en' ? 'Next:' : '下一步:'}</span>
                      {nextStep.title}
                    </button>
                  </div>
                )}

                {isExpanded && (
                  <div
                    className="mt-1.5 pt-1.5 space-y-1"
                    style={{ borderTop: '1px solid var(--fp-border)' }}
                  >
                    {ft.subtasks.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          if (!sub.completed) {
                            setPoppedSubId(sub.id);
                            window.setTimeout(() => setPoppedSubId((c) => (c === sub.id ? null : c)), 480);
                          }
                          onToggleSubtask?.(sub.id);
                        }}
                        className={`w-full flex items-start gap-1.5 rounded-lg px-1 py-0.5 text-[11px] text-left hover:bg-[var(--fp-card-subtle)] transition-colors ${
                          poppedSubId === sub.id ? 'fp-subtask-done-wash' : ''
                        }`}
                      >
                        <span
                          className={`fp-hit-target mt-[2px] w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,transform] ${
                            poppedSubId === sub.id ? 'fp-check-pop' : ''
                          }`}
                          style={
                            sub.completed
                              ? {
                                  background: 'linear-gradient(135deg, var(--fp-emerald), #34D399)',
                                  borderColor: 'var(--fp-emerald)',
                                }
                              : {
                                  backgroundColor: 'var(--fp-card)',
                                  borderColor: 'var(--fp-border-strong)',
                                }
                          }
                        >
                          {sub.completed && (
                            <Check className="w-2.5 h-2.5 text-white" strokeWidth={2.6} />
                          )}
                        </span>
                        <span
                          className={`break-words leading-snug ${sub.completed ? 'line-through opacity-50' : ''}`}
                          style={{ color: 'var(--fp-text)' }}
                        >
                          {sub.title}
                        </span>
                      </button>
                    ))}
                    {onAddSubtask && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (isImeEvent()) return;
                          const val = subDraft.trim();
                          if (!val) return;
                          setSubDraft('');
                          void onAddSubtask(ft.id, val);
                        }}
                        className="flex items-center gap-1 px-1 pt-0.5"
                      >
                        <Plus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
                        <input
                          type="text"
                          value={subDraft}
                          onChange={(e) => setSubDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && isImeEvent(e)) {
                              e.preventDefault();
                            }
                          }}
                          {...imeInputProps}
                          placeholder={locale === 'en' ? 'Add step...' : '添加子步骤（回车）...'}
                          className="flex-1 bg-transparent text-[11px] focus:outline-none"
                          style={{ color: 'var(--fp-text)' }}
                        />
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
