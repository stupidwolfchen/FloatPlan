import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  Plus,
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

const MAX_FOCUS_SLOTS = 4;

const NEXT_STATE: Record<FocusState, FocusState> = {
  focusing: 'waiting',
  waiting: 'needs_attention',
  needs_attention: 'focusing',
};

function formatLiveElapsed(task: Task, nowMs: number): string {
  let totalSec = Math.max(0, Math.floor(task.actualSec ?? 0));
  if (task.focusStartedAt) {
    const startedMs = new Date(task.focusStartedAt).getTime();
    if (!Number.isNaN(startedMs) && nowMs > startedMs) {
      totalSec += Math.floor((nowMs - startedMs) / 1000);
    }
  }
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [subDraft, setSubDraft] = useState('');
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const { imeInputProps, isImeEvent } = useImeGuard();

  const hasRunning = focusedTasks.some((tk) => tk.focusStartedAt !== null);

  useEffect(() => {
    if (!hasRunning) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  if (focusedTasks.length === 0) return null;
  const t = getMessages(locale).panel;
  const isZh = locale === 'zh-CN';

  // Sort visually so running primary task sits at top as Hero Spotlight
  const orderedFocused = [...focusedTasks].sort((a, b) => {
    const aRun = a.focusStartedAt !== null ? 1 : 0;
    const bRun = b.focusStartedAt !== null ? 1 : 0;
    return bRun - aRun;
  });

  const runningCount = focusedTasks.filter((tk) => tk.focusStartedAt !== null).length;
  const slotStates: Array<'running' | 'paused' | 'empty'> = Array.from(
    { length: Math.max(MAX_FOCUS_SLOTS, focusedTasks.length) },
    (_, idx) => {
      const task = orderedFocused[idx];
      if (!task) return 'empty';
      return task.focusStartedAt !== null ? 'running' : 'paused';
    },
  );

  return (
    <div
      className="rounded-2xl px-2.5 py-2 space-y-2 shrink-0 transition-colors"
      style={{
        background:
          'linear-gradient(155deg, var(--fp-accent-soft) 0%, rgba(5, 150, 105, 0.04) 100%)',
        border: '1px solid var(--fp-accent-border)',
      }}
    >
      <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--fp-accent)' }}>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1 font-semibold hover:opacity-90 min-w-0 flex-1 text-left"
          title={collapsed ? t.focusStripExpand : t.focusStripCollapse}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="shrink-0">{isZh ? '专注中' : 'Focus'}</span>
          {collapsed && (
            <span
              className="truncate text-[11px] font-normal opacity-80"
              style={{ color: 'var(--fp-text-2)' }}
            >
              · {(orderedFocused[0])?.title}
            </span>
          )}
        </button>

        {/* 4-Slot Capacity Pips (● running emerald / ● paused accent / ○ empty dashed) */}
        <span
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full shrink-0 cursor-help"
          style={{
            backgroundColor: 'var(--fp-card)',
            border: '1px solid var(--fp-border)',
          }}
          title={
            isZh
              ? `并行专注槽位：已占 ${focusedTasks.length}/${MAX_FOCUS_SLOTS}（${runningCount} 项计时中，${focusedTasks.length - runningCount} 项待切换）`
              : `Parallel focus slots: ${focusedTasks.length}/${MAX_FOCUS_SLOTS} (${runningCount} running)`
          }
          aria-label={
            isZh
              ? `并行专注槽位 ${focusedTasks.length} / ${MAX_FOCUS_SLOTS}`
              : `Focus slots ${focusedTasks.length} of ${MAX_FOCUS_SLOTS}`
          }
        >
          {slotStates.map((st, idx) => (
            <span
              key={idx}
              className={`fp-slot-pip ${
                st === 'running'
                  ? 'fp-slot-pip-running'
                  : st === 'paused'
                    ? 'fp-slot-pip-paused'
                    : 'fp-slot-pip-empty'
              }`}
            />
          ))}
        </span>
      </div>

      {!collapsed && (
        <div
          className={`space-y-1.5 overflow-y-auto fp-scroll ${
            expandedTaskId ? 'max-h-[240px]' : 'max-h-[168px]'
          }`}
        >
          {orderedFocused.map((ft) => {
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
                      : 'AI 处理中'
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
            const isHero = running;

            return (
              <div
                key={ft.id}
                className={`group/frow transition-[background-color,border-color,color,transform] ${
                  isHero
                    ? 'fp-focus-hero rounded-[13px] pl-3 pr-2 py-2'
                    : 'fp-focus-compact rounded-[11px] px-2 py-1.5'
                } ${fState === 'waiting' && !isHero ? 'opacity-75' : ''} ${
                  isHighlighted ? 'fp-ai-ripple' : ''
                }`}
                style={
                  fState === 'needs_attention'
                    ? {
                        backgroundColor: 'var(--fp-emerald-soft)',
                        border: '1px solid var(--fp-emerald-border)',
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {/* Unified Left Completion Circle */}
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
                      onClick={() => setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id))}
                      aria-expanded={isExpanded}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/ftitle cursor-pointer py-0.5"
                      title={
                        locale === 'en'
                          ? `${ft.title}\nClick to expand/collapse title & steps · Use ▶/⏸ to switch timer`
                          : `${ft.title}\n单击展开/收起完整标题与子步骤｜点右侧 ▶/⏸ 切换计时`
                      }
                    >
                      {!isHero && <FocusStatusGlyph focusState={fState} isRunning={running} size="sm" />}
                      <span
                        className={`${
                          isExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
                        } ${
                          isHero ? 'text-[12.5px] font-semibold' : 'text-[12px] font-medium'
                        } transition-colors group-hover/ftitle:text-[var(--fp-accent)]`}
                        style={{ color: isHero ? 'var(--fp-text)' : 'var(--fp-text-2)' }}
                      >
                        {ft.title}
                      </span>
                      {ft.attentionMessage && (
                        <span
                          className="truncate text-[11px] max-w-[110px]"
                          style={{ color: 'var(--fp-emerald)' }}
                        >
                          · {ft.attentionMessage}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {/* Live Timer Pill on Active Running Hero Card */}
                    {isHero && (
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold tabular-nums shrink-0"
                        style={{
                          backgroundColor: 'var(--fp-emerald-soft)',
                          border: '1px solid var(--fp-emerald-border)',
                          color: 'var(--fp-emerald)',
                        }}
                        title={isZh ? '当前任务累计专注计时' : 'Live focus timer'}
                      >
                        <span className="fp-slot-pip fp-slot-pip-running !w-[6px] !h-[6px]" />
                        <span>{formatLiveElapsed(ft, nowMs)}</span>
                      </span>
                    )}

                    {!isHero && totalSubs > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id))}
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-mono tabular-nums transition-colors"
                        style={{
                          backgroundColor: isExpanded ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                          color: isExpanded ? 'var(--fp-accent)' : 'var(--fp-text-3)',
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
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85"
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
                        className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-emerald-soft)]"
                        style={{ color: 'var(--fp-emerald)' }}
                        title={t.jumpSourceTitle(ft.sourceApp)}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleFocus(ft.id)}
                      className="fp-hit-target p-1 rounded-lg transition-colors"
                      style={
                        isHero
                          ? {
                              backgroundColor: 'var(--fp-accent-soft)',
                              color: 'var(--fp-accent)',
                            }
                          : { color: 'var(--fp-text-2)' }
                      }
                      title={running ? t.pause : t.resume}
                      aria-label={running ? t.pause : t.resume}
                    >
                      {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => onStopFocus(ft.id)}
                      className="fp-hit-target p-1 rounded-lg opacity-0 group-hover/frow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-card-subtle)] transition-opacity"
                      style={{ color: 'var(--fp-text-3)' }}
                      title={locale === 'en' ? 'Return to Next queue' : '退回下方待排队'}
                      aria-label={locale === 'en' ? 'Return to Next queue' : '退回下方待排队'}
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Hero Card Next Subtask Strip + Micro Segmented Progress Bars */}
                {isHero && totalSubs > 0 && !isExpanded && (
                  <div className="mt-1.5 pl-5 pr-0.5 flex items-center justify-between gap-2 text-[11px]">
                    {nextStep ? (
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPoppedSubId(nextStep.id);
                            window.setTimeout(
                              () => setPoppedSubId((c) => (c === nextStep.id ? null : c)),
                              400,
                            );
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
                          <span className="opacity-65 mr-1">
                            {locale === 'en' ? 'Next:' : '下一步:'}
                          </span>
                          {nextStep.title}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px]" style={{ color: 'var(--fp-emerald)' }}>
                        {isZh ? '全部子步骤已完成' : 'All steps done'}
                      </span>
                    )}

                    {/* Micro Segmented Progress Bars */}
                    <button
                      type="button"
                      onClick={() => setExpandedTaskId(ft.id)}
                      className="inline-flex items-center gap-[3px] shrink-0 py-0.5"
                      title={isZh ? `子步骤 ${doneSubs}/${totalSubs}` : `Steps ${doneSubs}/${totalSubs}`}
                    >
                      {ft.subtasks.slice(0, 6).map((sub) => (
                        <span
                          key={sub.id}
                          className="h-[3.5px] w-3 rounded-full transition-colors"
                          style={{
                            backgroundColor: sub.completed
                              ? 'var(--fp-emerald)'
                              : nextStep && sub.id === nextStep.id
                                ? 'var(--fp-accent)'
                                : 'var(--fp-border-strong)',
                          }}
                        />
                      ))}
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
                            window.setTimeout(
                              () => setPoppedSubId((c) => (c === sub.id ? null : c)),
                              480,
                            );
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
                          className={`break-words leading-snug ${
                            sub.completed ? 'line-through opacity-50' : ''
                          }`}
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
