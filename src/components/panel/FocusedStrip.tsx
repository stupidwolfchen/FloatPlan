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
  Trash2,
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
  onDelete?: (task: Task) => void;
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

function computeFocusedSeconds(task: Task, nowMs: number): number {
  let totalSec = Math.max(0, Math.floor(task.actualSec ?? 0));
  if (task.focusStartedAt) {
    const startedMs = new Date(task.focusStartedAt).getTime();
    if (!Number.isNaN(startedMs) && nowMs > startedMs) {
      totalSec += Math.floor((nowMs - startedMs) / 1000);
    }
  }
  return Math.max(0, totalSec);
}

function formatCalmFocusDuration(totalSec: number, isZh: boolean): string {
  const mins = Math.floor(totalSec / 60);
  if (mins < 1) {
    return isZh ? '刚刚开始专注' : 'Just started';
  }
  if (mins < 60) {
    return isZh ? `已专注 ${mins} 分钟` : `Focused ${mins}m`;
  }
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) {
    return isZh ? `已专注 ${h} 小时` : `Focused ${h}h`;
  }
  return isZh ? `已专注 ${h}h ${rem}m` : `Focused ${h}h ${rem}m`;
}

function formatCompactDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h${rem}m`;
}

function getFocusDepthStage(mins: number, isZh: boolean): string {
  if (mins < 15) return isZh ? '浅流' : 'Warming up';
  if (mins < 30) return isZh ? '渐入' : 'In rhythm';
  if (mins < 60) return isZh ? '深潜' : 'Deep focus';
  return isZh ? '心流' : 'Flow state';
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
  onDelete,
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

  // Refresh every 15s (minute-level visual bar heights, zero per-second ticking)
  useEffect(() => {
    if (!hasRunning) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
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
    <div className="fp-focus-well px-2.5 py-2 space-y-2 shrink-0 transition-colors">
      <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--fp-text-2)' }}>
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
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--fp-text)' }}>
            {hasRunning && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--fp-emerald)' }} />}
            <span>{isZh ? '专注中' : 'Focus'}</span>
          </span>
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
              ? `并行专注槽位：已占 ${focusedTasks.length}/${MAX_FOCUS_SLOTS}（${runningCount} 项专注中，${focusedTasks.length - runningCount} 项待切换）`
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
          className={`space-y-1.5 overflow-y-auto fp-scroll p-0.5 -m-0.5 ${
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

            const focusedSec = computeFocusedSeconds(ft, nowMs);
            const focusedMins = Math.floor(focusedSec / 60);
            const estMin = ft.estimatedMin && ft.estimatedMin > 0 ? ft.estimatedMin : null;
            const estProgressPct = estMin
              ? Math.min(100, Math.max(focusedSec > 0 ? 8 : 4, Math.round((focusedSec / (estMin * 60)) * 100)))
              : 0;
            const overtimeMins = estMin && focusedMins > estMin ? focusedMins - estMin : 0;

            return (
              <div
                key={ft.id}
                className={`group/frow transition-[background-color,border-color,color,transform] ${
                  isHero
                    ? 'fp-focus-hero rounded-[14px] pl-3 pr-2 py-2'
                    : 'fp-focus-compact rounded-[12px] px-2 py-1.5'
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
                    {/* Click task row to toggle focus state */}
                    <button
                      type="button"
                      onClick={() => onToggleFocus(ft.id)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/ftitle cursor-pointer py-0.5"
                      title={
                        isHero
                          ? isZh
                            ? `${ft.title}\n点击暂停当前专注`
                            : `${ft.title}\nClick to pause focus`
                          : isZh
                            ? `${ft.title}\n点击切换为当前专注任务`
                            : `${ft.title}\nClick to switch focus here`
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
                    {/* Hero (Running): Focus Intensity Bar Chart (zero seconds) + Persistent Complete ✓ + Pause ⏸ + Return ↓ */}
                    {isHero ? (
                      <>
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
                            className="fp-hit-target fp-btn-icon fp-btn-icon-sm fp-btn-icon-hover-emerald"
                            style={{ color: 'var(--fp-emerald)' }}
                            title={t.jumpSourceTitle(ft.sourceApp)}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Always-visible Complete ✓ (ONLY on actively running focus task) */}
                        <button
                          type="button"
                          onClick={() => onToggleComplete(ft)}
                          className="fp-hit-target fp-btn-icon fp-btn-icon-sm fp-btn-icon-emerald" 
                          title={t.complete}
                          aria-label={t.complete}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleFocus(ft.id)}
                          className="fp-hit-target fp-btn-icon fp-btn-icon-sm fp-btn-icon-accent" 
                          title={t.pause}
                          aria-label={t.pause}
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onStopFocus(ft.id)}
                          className="fp-hit-target fp-btn-icon fp-btn-icon-sm opacity-0 group-hover/frow:opacity-100 focus:opacity-100"
                          style={{ color: 'var(--fp-text-3)' }}
                          title={locale === 'en' ? 'Cancel focus (return to queue)' : '取消专注（退回待办）'}
                          aria-label={locale === 'en' ? 'Cancel focus' : '取消专注'}
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      /* Paused / Standby task in Focus list: quiet duration + Start Focus ▶, Cancel ↓, Delete 🗑 */
                      <>
                        {focusedMins >= 1 && (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[11px] font-mono tabular-nums"
                            style={{
                              backgroundColor: 'var(--fp-card-subtle)',
                              color: 'var(--fp-text-3)',
                            }}
                            title={formatCalmFocusDuration(focusedSec, isZh)}
                          >
                            {formatCompactDuration(focusedSec)}
                          </span>
                        )}
                        {totalSubs > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedTaskId((cur) => (cur === ft.id ? null : ft.id));
                            }}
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

                        <button
                          type="button"
                          onClick={() => onToggleFocus(ft.id)}
                          className="fp-hit-target p-1 rounded-lg transition-colors hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]"
                          style={{ color: 'var(--fp-text-2)' }}
                          title={isZh ? '开始专注' : 'Start focus'}
                          aria-label={isZh ? '开始专注' : 'Start focus'}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onStopFocus(ft.id)}
                          className="fp-hit-target p-1 rounded-lg opacity-65 group-hover/frow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-card-subtle)] transition-opacity"
                          style={{ color: 'var(--fp-text-3)' }}
                          title={isZh ? '取消（退回待办队列）' : 'Cancel (return to queue)'}
                          aria-label={isZh ? '取消专注' : 'Cancel focus'}
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                        </button>

                        {onDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(ft)}
                            className="fp-hit-target p-1 rounded-lg opacity-0 group-hover/frow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)] transition-[opacity,background-color,color]"
                            style={{ color: 'var(--fp-text-3)' }}
                            title={isZh ? '删除任务（可撤销）' : 'Delete task (undoable)'}
                            aria-label={isZh ? '删除任务' : 'Delete task'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Crafted Hero Focus Progress Telemetry Strip (calm minute-level, zero anxious seconds) */}
                {isHero && (
                  <div
                    className="mt-2 rounded-[10px] px-2.5 py-2 space-y-1.5"
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                      border: '1px solid var(--fp-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="fp-ripple-dot w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: overtimeMins > 0 ? 'var(--fp-amber)' : 'var(--fp-emerald)',
                          }}
                        />
                        <span
                          className="font-medium tabular-nums truncate"
                          style={{ color: 'var(--fp-text)' }}
                        >
                          {formatCalmFocusDuration(focusedSec, isZh)}
                        </span>
                        {estMin && (
                          <span
                            className="font-mono tabular-nums shrink-0"
                            style={{
                              color: overtimeMins > 0 ? 'var(--fp-amber)' : 'var(--fp-text-3)',
                            }}
                          >
                            {overtimeMins > 0
                              ? isZh
                                ? `· 超出 ${overtimeMins}m`
                                : `· +${overtimeMins}m`
                              : `/ ${estMin}m`}
                          </span>
                        )}
                      </div>

                      <span
                        className="shrink-0 rounded-md px-1.5 py-[1px] text-[11px] font-medium tabular-nums"
                        style={
                          overtimeMins > 0
                            ? {
                                backgroundColor: 'var(--fp-amber-soft)',
                                color: 'var(--fp-amber)',
                              }
                            : {
                                backgroundColor: 'var(--fp-emerald-soft)',
                                color: 'var(--fp-emerald)',
                              }
                        }
                      >
                        {estMin
                          ? `${Math.min(999, Math.round((focusedSec / (estMin * 60)) * 100))}%`
                          : getFocusDepthStage(focusedMins, isZh)}
                      </span>
                    </div>

                    {estMin ? (
                      /* Continuous Luminous Progress Rail when estimatedMin is set */
                      <div
                        className="h-[6px] w-full rounded-full overflow-hidden"
                        style={{
                          backgroundColor: 'var(--fp-border)',
                        }}
                      >
                        <div
                          className="fp-focus-shimmer h-full rounded-full transition-[width] duration-700"
                          style={{
                            width: `${estProgressPct}%`,
                            background:
                              overtimeMins > 0
                                ? 'linear-gradient(90deg, var(--fp-emerald) 0%, var(--fp-amber) 100%)'
                                : 'linear-gradient(90deg, var(--fp-accent) 0%, var(--fp-emerald) 100%)',
                          }}
                        />
                      </div>
                    ) : (
                      /* 4 x 15-Minute Rhythm Depth Capsules when no estimate is set */
                      <div
                        className="grid grid-cols-4 gap-1.5"
                        title={
                          isZh
                            ? '每格代表 15 分钟专注深度（浅流 → 渐入 → 深潜 → 心流）'
                            : 'Each block represents 15m of focus depth'
                        }
                      >
                        {[0, 1, 2, 3].map((segIdx) => {
                          const segStartSec = segIdx * 900;
                          const segEndSec = (segIdx + 1) * 900;
                          const isCompletedSeg = focusedSec >= segEndSec;
                          const isActiveSeg =
                            focusedSec >= segStartSec && focusedSec < segEndSec;
                          const isOverflowLast = segIdx === 3 && focusedSec >= 3600;
                          const fillPct = isCompletedSeg || isOverflowLast
                            ? 100
                            : isActiveSeg
                              ? Math.max(18, Math.round(((focusedSec - segStartSec) / 900) * 100))
                              : 0;

                          return (
                            <div
                              key={segIdx}
                              className="h-[6px] rounded-full overflow-hidden"
                              style={{ backgroundColor: 'var(--fp-border)' }}
                            >
                              {fillPct > 0 && (
                                <div
                                  className={`h-full rounded-full transition-[width] duration-700 ${
                                    isActiveSeg || isOverflowLast ? 'fp-focus-shimmer' : ''
                                  }`}
                                  style={{
                                    width: `${fillPct}%`,
                                    background:
                                      'linear-gradient(90deg, var(--fp-accent) 0%, var(--fp-emerald) 100%)',
                                    opacity: isCompletedSeg ? 0.88 : 1,
                                  }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Hero Card Next Subtask Strip + Micro Segmented Progress Bars */}
                {isHero && totalSubs > 0 && !isExpanded && (
                  <div className="mt-1.5 pl-0.5 pr-0.5 flex items-center justify-between gap-2 text-[11px]">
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
