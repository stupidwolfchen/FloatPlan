import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Minimize2,
  PanelLeft,
  Play,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { Settings, Task } from '../types';
import { api, isTauriEnv } from '../lib/api';
import type { ResolvedLocale } from '../lib/i18n';
import {
  buildAiSessionTitle,
  buildAiStatusMeta,
  formatAiElapsed,
  getAiToolColor,
  getAiToolLabel,
  listAiSquadSessions,
  sortAiSquadSessions,
  type AiSquadSession,
} from '../lib/aiSquad';
import { getProjectedRecurringTasksForDate } from '../lib/recurrence';
import { formatDueTime, sortTasks } from '../lib/sorting';
import type { ShareDayBucket, ShareHighlightItem, TrajectoryShareData } from '../lib/trajectoryShareCard';
import { formatFocusedDuration, SproutBadge } from './VisualFeedback';
import { PRIORITY_BADGE } from './panel/TaskCard';
import { TrajectoryShareModal } from './panel/TrajectoryShareModal';

export type WorkbenchTab = 'weekly' | 'ai' | 'review';

interface FullscreenWorkbenchProps {
  logicalToday: string;
  todayTasks: Task[];
  upcomingTasks: Task[];
  historyTasks: Task[];
  todayFocusedSec: number;
  settings: Settings;
  locale: ResolvedLocale;
  initialTab?: WorkbenchTab;
  onCloseToPanel: () => void;
  onCollapseToCapsule: () => void;
  onRefresh: () => Promise<void>;
  onToggleFocus: (taskId: string) => Promise<void>;
  onJumpToSource: (taskId: string) => Promise<void>;
}

function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getMondayOfWeek(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  return addDaysYmd(ymd, offsetToMon);
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function buildDemoAiSessions(nowMs: number): AiSquadSession[] {
  return [
    {
      sessionId: 'demo-claude-1',
      tool: 'claude',
      status: 'needs_approval',
      stage: '数据库迁移脚本 004_add_focus_logs.sql',
      repo: 'FloatPlan',
      elapsedSecs: 42,
      updatedAt: nowMs,
      startedAt: nowMs - 42_000,
      promoted: true,
      toolCalls: 4,
      source: { sourceApp: 'Terminal · Claude Code' },
      prompt: '准备执行本地 SQLite 迁移脚本，影响 1 张表，等待你确认继续。',
    },
    {
      sessionId: 'demo-cursor-2',
      tool: 'cursor',
      status: 'running',
      stage: '优化胶囊时间轴刻度与无障碍标签',
      repo: 'FloatPlan',
      elapsedSecs: 185,
      updatedAt: nowMs,
      startedAt: nowMs - 185_000,
      promoted: true,
      toolCalls: 9,
      source: { sourceApp: 'Cursor IDE' },
      prompt: '正在运行 Vitest 回归套件并校对浅色主题对比度…',
    },
    {
      sessionId: 'demo-codex-3',
      tool: 'codex',
      status: 'completed',
      stage: '同步 Web Demo 构建与版本号检查',
      repo: 'FloatPlan',
      elapsedSecs: 96,
      updatedAt: nowMs,
      startedAt: nowMs - 96_000,
      promoted: true,
      toolCalls: 6,
      source: { sourceApp: 'Codex CLI' },
      prompt: '已完成 123 项单元测试，等待审阅合并。',
    },
  ];
}

export const FullscreenWorkbench: React.FC<FullscreenWorkbenchProps> = ({
  logicalToday,
  todayTasks,
  upcomingTasks,
  historyTasks,
  todayFocusedSec,
  settings,
  locale,
  initialTab = 'weekly',
  onCloseToPanel,
  onCollapseToCapsule,
  onRefresh,
  onToggleFocus,
  onJumpToSource,
}) => {
  const isZh = locale === 'zh-CN';
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(initialTab);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const [rescheduleToast, setRescheduleToast] = useState<string | null>(null);
  const [aiSessions, setAiSessions] = useState<AiSquadSession[]>([]);
  const [approvedDemoIds, setApprovedDemoIds] = useState<Set<string>>(new Set());
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedReviewDate, setSelectedReviewDate] = useState<string>(logicalToday);

  // Esc collapses directly to Focus Capsule (#99), unless Share Modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (shareOpen) return;
      e.preventDefault();
      e.stopPropagation();
      onCollapseToCapsule();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [shareOpen, onCollapseToCapsule]);

  // Pull live AI Squad sessions in Tauri, or provide interactive demo squad in Web Demo
  useEffect(() => {
    let cancelled = false;
    if (isTauriEnv()) {
      const pull = () => {
        void listAiSquadSessions(false)
          .then((snap) => {
            if (!cancelled) setAiSessions(sortAiSquadSessions(snap.sessions));
          })
          .catch(() => {});
      };
      pull();
      const timer = window.setInterval(pull, 4000);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
      };
    } else {
      setAiSessions(buildDemoAiSessions(Date.now()));
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Deduplicated pool of all known tasks (same source of truth as MainPanel & FocusCapsule)
  const allTasks = useMemo(() => {
    const map = new Map<string, Task>();
    for (const tk of historyTasks) map.set(tk.id, tk);
    for (const tk of upcomingTasks) map.set(tk.id, tk);
    for (const tk of todayTasks) map.set(tk.id, tk);
    return Array.from(map.values()).filter((t) => !t.deletedAt && t.status !== 'abandoned');
  }, [historyTasks, upcomingTasks, todayTasks]);

  // Tab 1: 7-day Monday-Sunday week model
  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(logicalToday);
    return Array.from({ length: 7 }, (_, idx) => {
      const dateStr = addDaysYmd(mon, idx);
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
      const wd = dt.getDay();
      const realTasks = sortTasks(
        allTasks.filter((t) => t.scheduledDate === dateStr),
        settings.sortMode,
      );
      const projectedTasks = getProjectedRecurringTasksForDate(allTasks, dateStr);
      const scheduledMin = realTasks.reduce(
        (sum, t) => sum + (t.estimatedMin && t.estimatedMin > 0 ? t.estimatedMin : 30),
        0,
      );
      const loadRatio = Math.min(1, scheduledMin / Math.max(60, settings.dailyCapacityMin || 480));
      return {
        dateStr,
        mmdd: dateStr.slice(5),
        weekdayLabel: isZh ? WEEKDAY_ZH[wd] : WEEKDAY_EN[wd],
        isToday: dateStr === logicalToday,
        realTasks,
        projectedTasks,
        scheduledMin,
        loadRatio,
      };
    });
  }, [logicalToday, allTasks, settings.sortMode, settings.dailyCapacityMin, isZh]);

  const handleDropToDate = async (targetDate: string) => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDropDate(null);
    if (!taskId) return;
    const task = allTasks.find((t) => t.id === taskId);
    if (!task || task.scheduledDate === targetDate) return;
    try {
      await api.updateTask({ id: task.id, scheduledDate: targetDate });
      await onRefresh();
      setRescheduleToast(
        isZh
          ? `已将「${task.title}」排期调整至 ${targetDate.slice(5)}`
          : `Moved "${task.title}" to ${targetDate.slice(5)}`,
      );
      window.setTimeout(() => setRescheduleToast(null), 2200);
    } catch {
      // ignore
    }
  };

  // Tab 3: Weekly Review stats & 7-day bar chart (ending today)
  const reviewModel = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(logicalToday, i - 6));
    const daySet = new Set(days);
    const weekTasks = allTasks.filter((t) => daySet.has(t.scheduledDate));
    const completedWeek = weekTasks.filter((t) => t.status === 'completed');
    const p0Week = weekTasks.filter((t) => t.priority === 'P0');
    const p0Done = p0Week.filter((t) => t.status === 'completed').length;
    const p0Rate = p0Week.length > 0 ? Math.round((p0Done / p0Week.length) * 100) : null;

    const rawBuckets = days.map((dateStr) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
      const dayItems = weekTasks.filter((t) => t.scheduledDate === dateStr);
      const doneItems = dayItems.filter((t) => t.status === 'completed');
      const taskFocusedSec = dayItems.reduce((sum, t) => sum + Math.max(0, t.actualSec || 0), 0);
      const focusedSec =
        dateStr === logicalToday ? Math.max(todayFocusedSec, taskFocusedSec) : taskFocusedSec;
      return {
        dateStr,
        shortLabel: dateStr.slice(5),
        weekdayLabel: isZh ? WEEKDAY_ZH[dt.getDay()] : WEEKDAY_EN[dt.getDay()],
        completedCount: doneItems.length,
        focusedSec,
      };
    });

    const maxFocus = Math.max(60, ...rawBuckets.map((b) => b.focusedSec));
    const buckets: ShareDayBucket[] = rawBuckets.map((b) => ({
      ...b,
      intensity: Math.min(1, b.focusedSec / maxFocus),
    }));

    const totalFocusedSec = rawBuckets.reduce((sum, b) => sum + b.focusedSec, 0);
    const totalCompleted = completedWeek.length;
    const totalSubtasksDone = weekTasks.reduce(
      (sum, t) => sum + t.subtasks.filter((s) => s.completed).length,
      0,
    );
    const activeDays = rawBuckets.filter((b) => b.focusedSec > 0 || b.completedCount > 0).length;

    const highlights: ShareHighlightItem[] = completedWeek.slice(0, 6).map((t) => ({
      title: t.title,
      dateLabel: t.scheduledDate.slice(5),
      focusedSec: t.actualSec || 0,
      priority: t.priority,
    }));

    const shareData: TrajectoryShareData = {
      rangeDays: 7,
      logicalToday,
      locale,
      totalFocusedSec,
      totalCompleted,
      totalSubtasksDone,
      highPriorityDone: p0Done,
      activeDays,
      streakDays: activeDays,
      peakWindowLabel: null,
      peakWindowRange: null,
      echoInsight: isZh
        ? `本周真实专注 ${formatFocusedDuration(totalFocusedSec, locale)}，稳稳点亮 ${totalCompleted} 颗嫩芽。`
        : `${formatFocusedDuration(totalFocusedSec, locale)} focused and ${totalCompleted} tasks completed this week.`,
      buckets,
      highlights,
    };

    return {
      buckets,
      totalFocusedSec,
      totalCompleted,
      totalSubtasksDone,
      p0WeekCount: p0Week.length,
      p0Done,
      p0Rate,
      activeDays,
      shareData,
    };
  }, [logicalToday, allTasks, todayFocusedSec, locale, isZh]);

  const effectiveAiSessions = useMemo(
    () =>
      aiSessions.map((s) =>
        approvedDemoIds.has(s.sessionId)
          ? { ...s, status: 'completed' as const }
          : s,
      ),
    [aiSessions, approvedDemoIds],
  );

  const tabs: Array<{ id: WorkbenchTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'weekly',
      label: isZh ? '周规划' : 'Weekly Plan',
      icon: <CalendarDays className="w-3.5 h-3.5" />,
    },
    {
      id: 'ai',
      label: isZh ? 'AI 小队' : 'AI Squad',
      icon: <Cpu className="w-3.5 h-3.5" />,
      badge: effectiveAiSessions.filter((s) => s.status === 'needs_approval').length || undefined,
    },
    {
      id: 'review',
      label: isZh ? '复盘' : 'Review',
      icon: <TrendingUp className="w-3.5 h-3.5" />,
    },
  ];

  const activeBucket =
    reviewModel.buckets.find((b) => b.dateStr === selectedReviewDate) ??
    reviewModel.buckets[reviewModel.buckets.length - 1];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '全屏工作台' : 'Fullscreen Workbench'}
      className="fixed inset-0 z-50 flex flex-col fp-surface-enter overflow-hidden"
      style={{
        backgroundColor: 'rgb(var(--fp-surface-rgb))',
        backgroundImage:
          'radial-gradient(ellipse 80% 52% at 10% 4%, var(--fp-wc-1), transparent 64%), radial-gradient(ellipse 72% 48% at 92% 16%, var(--fp-wc-2), transparent 62%)',
      }}
    >
      {/* Responsive Top Bar: stacks cleanly on 460px panel, single inline row on wide screens */}
      <header
        className="shrink-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3.5 py-2.5 border-b"
        style={{ borderColor: 'var(--fp-border)' }}
      >
        <div className="order-1 flex items-center gap-2 min-w-0 shrink">
          <SproutBadge size={14} />
          <div className="leading-tight min-w-0">
            <h2 className="font-display text-[13.5px] font-semibold text-[var(--fp-text)] truncate">
              {isZh ? '全屏规划工作台' : 'Planning Workbench'}
            </h2>
            <p className="text-[10px] text-[var(--fp-text-3)] hidden md:block">
              {isZh ? '平时贴边安静，规划时展开全屏' : 'Quiet on the edge, expansive when planning'}
            </p>
          </div>
        </div>

        <div className="order-2 sm:order-3 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onCloseToPanel}
            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors hover:bg-[var(--fp-card-subtle)]"
            style={{ borderColor: 'var(--fp-border-strong)', color: 'var(--fp-text-2)' }}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="sm:hidden">{isZh ? '返回' : 'Back'}</span>
            <span className="hidden sm:inline">{isZh ? '返回面板' : 'Panel'}</span>
          </button>
          <button
            type="button"
            onClick={onCollapseToCapsule}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
            title={isZh ? '按 Esc 收回时间胶囊' : 'Press Esc to collapse to capsule'}
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span className="sm:hidden">{isZh ? '胶囊' : 'Capsule'}</span>
            <span className="hidden sm:inline">{isZh ? '收回胶囊 (Esc)' : 'Capsule (Esc)'}</span>
          </button>
        </div>

        <nav
          role="tablist"
          aria-label={isZh ? '工作台视图' : 'Workbench views'}
          className="order-3 sm:order-2 w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 rounded-xl p-0.5 border"
          style={{ backgroundColor: 'var(--fp-card-subtle)', borderColor: 'var(--fp-border)' }}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] shadow-sm'
                    : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge ? (
                  <span
                    className="rounded-full px-1.5 py-[1px] text-[9.5px] font-mono font-semibold"
                    style={{ backgroundColor: 'var(--fp-amber-soft)', color: 'var(--fp-amber)' }}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-y-auto fp-scroll p-4">
        {/* TAB 1: WEEKLY PLAN */}
        {activeTab === 'weekly' && (
          <div className="space-y-3 h-full flex flex-col">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11.5px] text-[var(--fp-text-2)]">
                {isZh
                  ? '拖拽任意任务卡片到其他日期列即可调整排期；点击 ▶ 直接开始专注'
                  : 'Drag any task card to another day column to reschedule; click ▶ to focus'}
              </div>
              {rescheduleToast && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium fp-surface-enter"
                  style={{ backgroundColor: 'var(--fp-emerald-soft)', color: 'var(--fp-emerald-text, var(--fp-emerald))' }}
                >
                  <Check className="w-3 h-3" />
                  {rescheduleToast}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 flex-1 min-h-0">
              {weekDays.map((col) => {
                const loadColor =
                  col.loadRatio >= 0.9
                    ? 'var(--fp-rose)'
                    : col.loadRatio >= 0.65
                      ? 'var(--fp-amber)'
                      : 'var(--fp-emerald)';
                const isDropTarget = dropDate === col.dateStr;
                return (
                  <div
                    key={col.dateStr}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropDate !== col.dateStr) setDropDate(col.dateStr);
                    }}
                    onDragLeave={() => {
                      if (dropDate === col.dateStr) setDropDate(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropToDate(col.dateStr);
                    }}
                    className="flex flex-col rounded-2xl border p-2.5 min-h-[220px] transition-colors"
                    style={{
                      backgroundColor: isDropTarget
                        ? 'var(--fp-accent-soft)'
                        : col.isToday
                          ? 'var(--fp-card)'
                          : 'var(--fp-card-subtle)',
                      borderColor: isDropTarget
                        ? 'var(--fp-accent)'
                        : col.isToday
                          ? 'var(--fp-accent-border)'
                          : 'var(--fp-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[12px] font-semibold"
                          style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                        >
                          {col.weekdayLabel}
                        </span>
                        <span className="text-[10.5px] font-mono text-[var(--fp-text-3)]">
                          {col.mmdd}
                        </span>
                      </div>
                      {col.isToday && (
                        <span
                          className="rounded-full px-1.5 py-[1px] text-[9px] font-semibold"
                          style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
                        >
                          {isZh ? '今天' : 'Today'}
                        </span>
                      )}
                    </div>

                    {/* Daily load bar */}
                    <div className="mb-2 space-y-0.5">
                      <div className="flex items-center justify-between text-[9.5px] text-[var(--fp-text-3)] font-mono">
                        <span>{isZh ? '负荷' : 'Load'}</span>
                        <span>{Math.round(col.scheduledMin / 6) / 10}h</span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--fp-border)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.round(col.loadRatio * 100)}%`,
                            backgroundColor: loadColor,
                          }}
                        />
                      </div>
                    </div>

                    {/* Day tasks */}
                    <div className="flex-1 space-y-1.5 overflow-y-auto fp-scroll pr-0.5">
                      {col.realTasks.length === 0 && col.projectedTasks.length === 0 ? (
                        <div className="py-6 text-center text-[10.5px] text-[var(--fp-text-3)]">
                          {isZh ? '空档留白' : 'Open day'}
                        </div>
                      ) : (
                        <>
                          {col.realTasks.map((task) => {
                            const isDone = task.status === 'completed';
                            const timeText = formatDueTime(task.startAt ?? task.dueAt);
                            return (
                              <div
                                key={task.id}
                                draggable={!isDone}
                                onDragStart={() => setDragTaskId(task.id)}
                                onDragEnd={() => {
                                  setDragTaskId(null);
                                  setDropDate(null);
                                }}
                                className={`group rounded-xl border p-2 text-[11.5px] transition-colors ${
                                  isDone ? 'opacity-55' : 'cursor-grab active:cursor-grabbing hover:border-[var(--fp-accent-border)]'
                                }`}
                                style={{
                                  backgroundColor: 'var(--fp-card)',
                                  borderColor: task.isFocused ? 'var(--fp-accent-border)' : 'var(--fp-border)',
                                }}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <div className="flex items-start gap-1 min-w-0">
                                    {task.priority === 'P0' && (
                                      <span
                                        className={`shrink-0 mt-[1px] rounded px-1 py-[0.5px] text-[9px] font-mono font-semibold border ${PRIORITY_BADGE.P0}`}
                                      >
                                        P0
                                      </span>
                                    )}
                                    <span
                                      className={`font-medium leading-snug break-words ${isDone ? 'line-through' : ''}`}
                                      style={{ color: 'var(--fp-text)' }}
                                    >
                                      {task.title}
                                    </span>
                                  </div>
                                  {!isDone && (
                                    <button
                                      type="button"
                                      onClick={() => void onToggleFocus(task.id)}
                                      className="opacity-0 group-hover:opacity-100 shrink-0 p-1 rounded-md hover:bg-[var(--fp-accent-soft)] transition-opacity"
                                      style={{ color: 'var(--fp-accent)' }}
                                      title={isZh ? '开始专注' : 'Start focus'}
                                      aria-label={isZh ? `专注：${task.title}` : `Focus: ${task.title}`}
                                    >
                                      <Play className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                                {(timeText || task.estimatedMin) && (
                                  <div className="mt-1 flex items-center gap-1.5 text-[9.5px] font-mono text-[var(--fp-text-3)]">
                                    {timeText && <span>{timeText}</span>}
                                    {task.estimatedMin && <span>{task.estimatedMin}m</span>}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {col.projectedTasks.map((pt) => (
                            <div
                              key={`proj-${col.dateStr}-${pt.id}`}
                              className="rounded-xl border border-dashed p-2 text-[11px] opacity-75"
                              style={{ borderColor: 'var(--fp-border-strong)', color: 'var(--fp-text-2)' }}
                            >
                              <span className="truncate block">↻ {pt.title}</span>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: AI SQUAD OVERVIEW */}
        {activeTab === 'ai' && (
          <div className="max-w-5xl mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-[13px] font-semibold text-[var(--fp-text)]">
                  {isZh ? 'AI 协作小队总览' : 'AI Squad Overview'}
                </h3>
                <p className="text-[11px] text-[var(--fp-text-3)]">
                  {isZh
                    ? '统一查看运行中、等待确认与已完成的本地 AI 编程会话，随时批准并回跳终端'
                    : 'Monitor running, pending-approval, and completed AI coding sessions in one place'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10.5px] text-[var(--fp-text-3)]">
                <span className="inline-flex items-center gap-1">
                  <i className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#f59e0b' }} />
                  {isZh ? '待确认' : 'Approval'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#3b82f6' }} />
                  {isZh ? '运行中' : 'Running'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#10b981' }} />
                  {isZh ? '已完成' : 'Done'}
                </span>
              </div>
            </div>

            {effectiveAiSessions.length === 0 ? (
              <div
                className="rounded-2xl border p-8 text-center space-y-1.5"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <Cpu className="w-6 h-6 mx-auto text-[var(--fp-text-3)]" />
                <div className="text-[12.5px] font-medium text-[var(--fp-text)]">
                  {isZh ? '当前没有活跃的 AI 协作会话' : 'No active AI squad sessions'}
                </div>
                <div className="text-[11px] text-[var(--fp-text-3)]">
                  {isZh
                    ? '在设置中开启 AI 小队监工并接入 Claude Code / Cursor / Codex 后将自动显示'
                    : 'Enable AI Squad Monitor in Settings to watch Claude Code, Cursor, or Codex'}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {effectiveAiSessions.map((sess) => {
                  const statusMeta = buildAiStatusMeta(sess.status, locale);
                  const toolColor = getAiToolColor(sess.tool);
                  const isWaiting = sess.status === 'needs_approval';
                  const isRunning = sess.status === 'running';
                  const progressPct = sess.status === 'completed' ? 100 : isWaiting ? 78 : isRunning ? 54 : 20;
                  return (
                    <div
                      key={sess.sessionId}
                      className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        borderColor: isWaiting ? 'var(--fp-amber-border)' : 'var(--fp-border)',
                      }}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                            style={{ backgroundColor: 'var(--fp-card-subtle)', color: toolColor }}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${isWaiting ? 'fp-ai-dot-breathe' : ''}`}
                              style={{ backgroundColor: isWaiting ? '#f59e0b' : toolColor }}
                            />
                            {getAiToolLabel(sess.tool)}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: isWaiting
                                ? 'var(--fp-amber-soft)'
                                : sess.status === 'completed'
                                  ? 'var(--fp-emerald-soft)'
                                  : 'var(--fp-accent-soft)',
                              color: isWaiting
                                ? 'var(--fp-amber)'
                                : sess.status === 'completed'
                                  ? 'var(--fp-emerald-text, var(--fp-emerald))'
                                  : 'var(--fp-accent)',
                            }}
                          >
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="text-[12.5px] font-semibold text-[var(--fp-text)] leading-snug">
                          {buildAiSessionTitle(sess)}
                        </div>

                        {(sess.errorMsg || sess.prompt) && (
                          <p className="text-[11px] text-[var(--fp-text-2)] leading-relaxed line-clamp-2">
                            {sess.errorMsg || sess.prompt}
                          </p>
                        )}

                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[10px] font-mono text-[var(--fp-text-3)]">
                            <span>{sess.repo || sess.source?.sourceApp || 'Workspace'}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              {formatAiElapsed(sess.elapsedSecs, locale)}
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full rounded-full overflow-hidden"
                            style={{ backgroundColor: 'var(--fp-border)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor: isWaiting
                                  ? '#f59e0b'
                                  : sess.status === 'completed'
                                    ? 'var(--fp-emerald)'
                                    : toolColor,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {isWaiting && (
                        <button
                          type="button"
                          onClick={() => {
                            if (sess.boundTaskId) {
                              void onJumpToSource(sess.boundTaskId);
                            } else {
                              setApprovedDemoIds((prev) => new Set(prev).add(sess.sessionId));
                              window.dispatchEvent(
                                new CustomEvent('floatplan-demo-ai-waiting', { detail: { waiting: false } }),
                              );
                            }
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-90"
                          style={{ backgroundColor: 'var(--fp-amber)', color: 'var(--fp-on-amber)' }}
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>{isZh ? '批准并回跳终端' : 'Approve & Jump'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: WEEKLY REVIEW */}
        {activeTab === 'review' && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-[13px] font-semibold text-[var(--fp-text)]">
                  {isZh ? '本周专注与节奏复盘' : 'Weekly Focus & Rhythm Review'}
                </h3>
                <p className="text-[11px] text-[var(--fp-text-3)]">
                  {reviewModel.shareData.echoInsight}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--fp-emerald)', color: 'var(--fp-on-emerald)' }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isZh ? '生成水彩长卷' : 'Generate Watercolor Poster'}</span>
              </button>
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div
                className="rounded-2xl border p-3 space-y-1"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <div className="text-[10.5px] text-[var(--fp-text-3)]">
                  {isZh ? '本周真实专注' : 'Weekly Focus'}
                </div>
                <div className="text-[18px] font-mono font-bold text-[var(--fp-accent)] tabular-nums">
                  {formatFocusedDuration(reviewModel.totalFocusedSec, locale)}
                </div>
              </div>
              <div
                className="rounded-2xl border p-3 space-y-1"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <div className="text-[10.5px] text-[var(--fp-text-3)]">
                  {isZh ? '完成任务 / 嫩芽' : 'Completed / Sprouts'}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[18px] font-mono font-bold text-[var(--fp-emerald)] tabular-nums">
                    {reviewModel.totalCompleted}
                  </span>
                  <SproutBadge size={14} />
                </div>
              </div>
              <div
                className="rounded-2xl border p-3 space-y-1"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <div className="text-[10.5px] text-[var(--fp-text-3)]">
                  {isZh ? 'P0 完成率' : 'P0 Completion'}
                </div>
                <div className="text-[18px] font-mono font-bold text-[var(--fp-rose)] tabular-nums">
                  {reviewModel.p0Rate !== null ? `${reviewModel.p0Rate}%` : '—'}
                </div>
              </div>
              <div
                className="rounded-2xl border p-3 space-y-1"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <div className="text-[10.5px] text-[var(--fp-text-3)]">
                  {isZh ? '活跃专注天数' : 'Active Days'}
                </div>
                <div className="text-[18px] font-mono font-bold text-[var(--fp-text)] tabular-nums">
                  {reviewModel.activeDays}/7
                </div>
              </div>
            </div>

            {/* 7-Day Focus Bar Chart */}
            <div
              className="rounded-2xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
            >
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-medium text-[var(--fp-text)]">
                  {isZh ? '近 7 天专注分布' : '7-Day Focus Distribution'}
                </span>
                {activeBucket && (
                  <span className="font-mono text-[11px] text-[var(--fp-text-2)]">
                    {activeBucket.weekdayLabel} {activeBucket.shortLabel} ·{' '}
                    {formatFocusedDuration(activeBucket.focusedSec, locale)} ·{' '}
                    {isZh ? `完成 ${activeBucket.completedCount} 项` : `${activeBucket.completedCount} done`}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-[132px] pt-2">
                {reviewModel.buckets.map((b) => {
                  const selected = b.dateStr === activeBucket?.dateStr;
                  const barPct = Math.max(8, Math.round(b.intensity * 100));
                  return (
                    <button
                      key={b.dateStr}
                      type="button"
                      onClick={() => setSelectedReviewDate(b.dateStr)}
                      className="flex flex-col items-center justify-end gap-1.5 h-full group"
                    >
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          className="w-full max-w-[34px] rounded-t-lg transition-all"
                          style={{
                            height: `${barPct}%`,
                            backgroundColor: selected
                              ? 'var(--fp-accent)'
                              : b.dateStr === logicalToday
                                ? 'var(--fp-emerald)'
                                : 'var(--fp-accent-soft)',
                            border: selected ? '1px solid var(--fp-accent)' : '1px solid var(--fp-border)',
                          }}
                        />
                      </div>
                      <span
                        className="text-[10px] font-mono"
                        style={{ color: selected ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                      >
                        {b.weekdayLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Completed Highlights */}
            {reviewModel.shareData.highlights.length > 0 && (
              <div
                className="rounded-2xl border p-3.5 space-y-2"
                style={{ backgroundColor: 'var(--fp-card)', borderColor: 'var(--fp-border)' }}
              >
                <div className="text-[11.5px] font-medium text-[var(--fp-text)]">
                  {isZh ? '本周已落地亮点' : 'Completed Highlights'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {reviewModel.shareData.highlights.map((h, idx) => (
                    <div
                      key={`${h.title}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11.5px]"
                      style={{ backgroundColor: 'var(--fp-card-subtle)' }}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--fp-emerald)]" />
                        <span className="truncate text-[var(--fp-text)]">{h.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--fp-text-3)]">
                        {h.dateLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {shareOpen && (
        <TrajectoryShareModal
          data={reviewModel.shareData}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
};
