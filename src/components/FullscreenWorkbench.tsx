import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Minimize2,
  PanelLeft,
  Play,
  Plus,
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
import { useImeGuard } from '../lib/ime';
import { parseQuickCaptureInput } from '../lib/nlp';
import { shiftTaskTimestampsToDate } from '../lib/recurrence';
import { formatDueTime } from '../lib/sorting';
import type { ShareDayBucket, ShareHighlightItem, TrajectoryShareData } from '../lib/trajectoryShareCard';
import { addDaysYmd, buildWeeklyPlanDays, formatHoursCompact } from '../lib/weeklyPlan';
import { formatFocusedDuration, SproutBadge } from './VisualFeedback';
import { PRIORITY_BADGE } from './panel/TaskCard';
import { TrajectoryShareModal } from './panel/TrajectoryShareModal';
import { WorkbenchTaskDetailModal } from './panel/WorkbenchTaskDetailModal';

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
  onToggleComplete: (task: Task) => void;
  onJumpToSource: (taskId: string) => Promise<void>;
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
  onToggleComplete,
  onJumpToSource,
}) => {
  const isZh = locale === 'zh-CN';
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(initialTab);
  const [weekOffset, setWeekOffset] = useState(0);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const [dropToFlex, setDropToFlex] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<'success' | 'warn'>('success');
  const [rescheduleToast, setRescheduleToast] = useState<string | null>(null);
  const [addingDate, setAddingDate] = useState<string | null>(null);
  const [inlineTitle, setInlineTitle] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(null);
  const [expandedDoneDates, setExpandedDoneDates] = useState<Set<string>>(() => new Set());
  const [highlightedDate, setHighlightedDate] = useState<string | null>(null);
  const [aiSessions, setAiSessions] = useState<AiSquadSession[]>([]);
  const [approvedDemoIds, setApprovedDemoIds] = useState<Set<string>>(new Set());
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedReviewDate, setSelectedReviewDate] = useState<string>(logicalToday);

  const dayRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const hasAutoScrolledRef = useRef(false);
  const { imeInputProps, isImeEvent } = useImeGuard();

  // Esc collapses directly to Focus Capsule (#99), unless Share Modal or an inline weekly action is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (shareOpen || editingTaskId) return;
      if (rescheduleTaskId) {
        e.preventDefault();
        e.stopPropagation();
        setRescheduleTaskId(null);
        return;
      }
      if (addingDate) {
        e.preventDefault();
        e.stopPropagation();
        setAddingDate(null);
        setInlineTitle('');
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onCollapseToCapsule();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [shareOpen, editingTaskId, rescheduleTaskId, addingDate, onCollapseToCapsule]);

  useEffect(() => {
    if (!rescheduleTaskId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-reschedule-popover]')) return;
      setRescheduleTaskId(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [rescheduleTaskId]);

  useEffect(() => {
    if (addingDate) {
      requestAnimationFrame(() => inlineInputRef.current?.focus());
    }
  }, [addingDate]);

  useEffect(() => {
    if (activeTab !== 'weekly' || weekOffset !== 0 || hasAutoScrolledRef.current) return;
    const el = dayRefs.current[logicalToday];
    if (el) {
      hasAutoScrolledRef.current = true;
      requestAnimationFrame(() => {
        el.scrollIntoView({ block: 'start', behavior: 'auto' });
      });
    }
  }, [activeTab, weekOffset, logicalToday]);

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
  const weeklyModel = useMemo(
    () =>
      buildWeeklyPlanDays({
        logicalToday,
        weekOffset,
        tasks: allTasks,
        sortMode: settings.sortMode,
        dailyCapacityMin: settings.dailyCapacityMin,
        locale,
      }),
    [logicalToday, weekOffset, allTasks, settings.sortMode, settings.dailyCapacityMin, locale],
  );

  const showToast = (msg: string, tone: 'success' | 'warn' = 'success') => {
    setToastTone(tone);
    setRescheduleToast(msg);
    window.setTimeout(() => {
      setRescheduleToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const scrollToDay = (dateStr: string) => {
    const el = dayRefs.current[dateStr];
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setHighlightedDate(dateStr);
    window.setTimeout(() => {
      setHighlightedDate((prev) => (prev === dateStr ? null : prev));
    }, 1100);
  };

  const handleMoveTaskToDate = async (task: Task, targetDate: string) => {
    if (targetDate < logicalToday) {
      setRescheduleTaskId(null);
      showToast(
        isZh ? '过去日期不可排期，请选择今天或未来日期' : 'Cannot reschedule to a past date',
        'warn',
      );
      return;
    }
    if (task.scheduledDate === targetDate) {
      setRescheduleTaskId(null);
      return;
    }
    try {
      const shifted =
        task.startAt || task.dueAt
          ? shiftTaskTimestampsToDate(task.startAt, task.dueAt, task.scheduledDate, targetDate)
          : {};
      await api.updateTask({
        id: task.id,
        scheduledDate: targetDate,
        ...shifted,
      });
      setRescheduleTaskId(null);
      await onRefresh();
      showToast(
        isZh
          ? `已将「${task.title}」移至 ${targetDate.slice(5)}`
          : `Moved "${task.title}" to ${targetDate.slice(5)}`,
      );
    } catch {
      // ignore
    }
  };

  const handleDropToDate = async (targetDate: string) => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    if (!taskId) return;
    const task = allTasks.find((t) => t.id === taskId);
    if (!task) return;
    await handleMoveTaskToDate(task, targetDate);
  };

  const handleDropToFlexibleTray = async () => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDropDate(null);
    setDropToFlex(false);
    if (!taskId) return;
    const task = allTasks.find((t) => t.id === taskId);
    if (!task) return;
    if (!task.startAt && !task.dueAt) {
      showToast(
        isZh ? `「${task.title}」已在随时待安排中` : `"${task.title}" is already flexible`,
        'success',
      );
      return;
    }
    try {
      await api.updateTask({
        id: task.id,
        startAt: null,
        dueAt: null,
      });
      await onRefresh();
      showToast(
        isZh ? `已将「${task.title}」移入随时 · 待安排` : `Moved "${task.title}" to Anytime · Flexible`,
      );
    } catch {
      // ignore
    }
  };

  const handleInlineAddTask = async (targetDate: string) => {
    if (targetDate < logicalToday) {
      showToast(
        isZh ? '过去日期不可新增任务，请选择今天或未来日期' : 'Cannot add tasks to a past date',
        'warn',
      );
      setAddingDate(null);
      return;
    }
    const raw = inlineTitle.trim();
    if (!raw || isAdding) return;
    setIsAdding(true);
    try {
      const parsed = parseQuickCaptureInput(
        raw,
        new Date(),
        settings.rolloverHour ?? 4,
        locale,
      );
      const finalTitle = parsed.title.trim() || raw;
      const shifted =
        parsed.startAt || parsed.dueAt
          ? shiftTaskTimestampsToDate(parsed.startAt, parsed.dueAt, parsed.scheduledDate, targetDate)
          : null;
      await api.createTask({
        title: finalTitle,
        priority: parsed.priority,
        estimatedMin: parsed.estimatedMin ?? undefined,
        startAt: shifted?.startAt ?? undefined,
        dueAt: shifted?.dueAt ?? undefined,
        scheduledDate: targetDate,
        recurrence: parsed.recurrence ?? undefined,
      });
      setInlineTitle('');
      setAddingDate(null);
      await onRefresh();
    } catch {
      // ignore
    } finally {
      setIsAdding(false);
    }
  };

  const toggleExpandedDone = (dateStr: string) => {
    setExpandedDoneDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateStr)) next.delete(dateStr);
      else next.add(dateStr);
      return next;
    });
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
              {isZh ? '规划工作台' : 'Planning Workbench'}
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
          <div className="space-y-2.5">
            {/* Sticky Week Switcher + 7-Day Load Strip */}
            <div
              className="sticky top-0 z-20 -mx-4 -mt-4 px-4 pt-2.5 pb-2.5 border-b backdrop-blur-md space-y-2"
              style={{
                backgroundColor: 'rgb(var(--fp-surface-rgb) / 0.92)',
                borderColor: 'var(--fp-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setWeekOffset((w) => w - 1)}
                    className="p-1 rounded-lg border hover:bg-[var(--fp-card-hover)] transition-colors"
                    style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-2)' }}
                    title={isZh ? '上一周' : 'Previous week'}
                    aria-label={isZh ? '上一周' : 'Previous week'}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 text-[12px] font-semibold font-mono text-[var(--fp-text)] whitespace-nowrap">
                    {weeklyModel.rangeLabel}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--fp-text-2)] whitespace-nowrap">
                    {weekOffset === 0
                      ? isZh
                        ? '· 本周'
                        : '· This week'
                      : weekOffset === 1
                        ? isZh
                          ? '· 下周'
                          : '· Next week'
                        : weekOffset === -1
                          ? isZh
                            ? '· 上周'
                            : '· Last week'
                          : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeekOffset((w) => w + 1)}
                    className="p-1 rounded-lg border hover:bg-[var(--fp-card-hover)] transition-colors"
                    style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-2)' }}
                    title={isZh ? '下一周' : 'Next week'}
                    aria-label={isZh ? '下一周' : 'Next week'}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  {weekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setWeekOffset(0)}
                      className="ml-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: 'var(--fp-accent-soft)',
                        color: 'var(--fp-accent)',
                      }}
                    >
                      {isZh ? '本周' : 'Today'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 text-[10.5px] font-mono text-[var(--fp-text-3)]">
                  <span>
                    {isZh
                      ? `待办 ${weeklyModel.totalPendingCount} · ${formatHoursCompact(weeklyModel.totalPendingMin)}`
                      : `${weeklyModel.totalPendingCount} left · ${formatHoursCompact(weeklyModel.totalPendingMin)}`}
                  </span>
                </div>
              </div>

              {/* 7-day mini load strip (narrow screens only; lg+ shows full 7-column board) */}
              <div className="grid grid-cols-7 gap-1 lg:hidden">
                {weeklyModel.days.map((col) => {
                  const loadColor =
                    col.loadRatio >= 0.9
                      ? 'var(--fp-rose)'
                      : col.loadRatio >= 0.65
                        ? 'var(--fp-amber)'
                        : 'var(--fp-emerald)';
                  const isDropTarget = dropDate === col.dateStr;
                  return (
                    <button
                      key={`strip-${col.dateStr}`}
                      type="button"
                      onClick={() => scrollToDay(col.dateStr)}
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
                      className="flex flex-col items-center rounded-xl border px-1 py-1.5 transition-all"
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
                      title={`${col.weekdayLabel} ${col.mmdd} · ${col.pendingTasks.length} ${isZh ? '待办' : 'pending'} (${formatHoursCompact(col.pendingMin)})`}
                    >
                      <span
                        className="text-[9.5px] font-medium leading-none"
                        style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                      >
                        {col.weekdayShort}
                      </span>
                      <span
                        className="mt-1 text-[11px] font-mono font-semibold leading-none"
                        style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                      >
                        {col.dayNum}
                      </span>
                      <div
                        className="mt-1.5 h-1 w-full rounded-full overflow-hidden"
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
                      <span className="mt-1 text-[9px] font-mono leading-none text-[var(--fp-text-3)]">
                        {col.pendingTasks.length > 0 ? col.pendingTasks.length : '·'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {rescheduleToast && (
                <div
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium fp-surface-enter"
                  style={
                    toastTone === 'warn'
                      ? {
                          backgroundColor: 'var(--fp-amber-soft)',
                          color: 'var(--fp-amber)',
                        }
                      : {
                          backgroundColor: 'var(--fp-emerald-soft)',
                          color: 'var(--fp-emerald-text, var(--fp-emerald))',
                        }
                  }
                >
                  <Check className="w-3 h-3" />
                  {rescheduleToast}
                </div>
              )}
            </div>

            {/* 7-Day Kanban (lg: 7 side-by-side columns) / Narrow-screen Vertical Stack */}
            <div className="grid grid-cols-1 lg:grid-cols-7 gap-2.5 pt-0.5 items-start">
              {weeklyModel.days.map((col) => {
                const loadColor =
                  col.loadRatio >= 1
                    ? 'var(--fp-rose)'
                    : col.loadRatio >= 0.75
                      ? 'var(--fp-amber)'
                      : 'var(--fp-emerald)';
                const isDropTarget = dropDate === col.dateStr && !col.isPast;
                const isPastDropAttempt = dropDate === col.dateStr && col.isPast;
                const isHighlighted = highlightedDate === col.dateStr;
                const isAddingHere = addingDate === col.dateStr;
                const isDoneExpanded = expandedDoneDates.has(col.dateStr);
                const collapseAsEmptyBar = false;

                if (collapseAsEmptyBar) {
                  return (
                    <div
                      key={col.dateStr}
                      ref={(el) => {
                        dayRefs.current[col.dateStr] = el;
                      }}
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
                      className="scroll-mt-[126px] flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors"
                      style={{
                        backgroundColor: col.isToday ? 'var(--fp-card)' : 'var(--fp-card-subtle)',
                        borderColor: isHighlighted
                          ? 'var(--fp-accent)'
                          : col.isToday
                            ? 'var(--fp-accent-border)'
                            : 'var(--fp-border)',
                        opacity: col.isPast && !col.isToday ? 0.72 : 1,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-[12px] font-semibold"
                          style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                        >
                          {col.weekdayLabel}
                        </span>
                        <span className="text-[10.5px] font-mono text-[var(--fp-text-3)]">
                          {col.mmdd}
                        </span>
                        {col.isToday && (
                          <span
                            className="rounded-full px-1.5 py-[1px] text-[9px] font-semibold"
                            style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
                          >
                            {isZh ? '今天' : 'Today'}
                          </span>
                        )}
                        <span className="text-[11px] text-[var(--fp-text-3)] truncate">
                          · {isZh ? '空档留白' : 'Open day'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingDate(col.dateStr);
                          setInlineTitle('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium hover:bg-[var(--fp-card-hover)] transition-colors shrink-0"
                        style={{ color: 'var(--fp-text-2)' }}
                      >
                        <Plus className="w-3 h-3" />
                        {isZh ? '添加' : 'Add'}
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={col.dateStr}
                    ref={(el) => {
                      dayRefs.current[col.dateStr] = el;
                    }}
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
                    className={`scroll-mt-[126px] flex flex-col rounded-2xl p-2.5 lg:min-h-[340px] transition-all ${
                      isDropTarget || isPastDropAttempt ? 'border-2 border-dashed' : 'border'
                    }`}
                    style={{
                      backgroundColor: isDropTarget
                        ? 'var(--fp-accent-soft)'
                        : isPastDropAttempt
                          ? 'var(--fp-rose-soft)'
                          : col.isToday
                            ? 'var(--fp-card)'
                            : 'var(--fp-card-subtle)',
                      borderColor: isDropTarget || isHighlighted
                        ? 'var(--fp-accent)'
                        : isPastDropAttempt
                          ? 'var(--fp-rose)'
                          : col.isToday
                            ? 'var(--fp-accent-border)'
                            : 'var(--fp-border)',
                      opacity: col.isPast && !col.isToday ? 0.72 : 1,
                    }}
                  >
                    {/* Day Header */}
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-[12.5px] font-semibold"
                          style={{ color: col.isToday ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                        >
                          {col.weekdayLabel}
                        </span>
                        <span className="text-[10.5px] font-mono text-[var(--fp-text-3)]">
                          {col.mmdd}
                        </span>
                        {col.isToday && (
                          <span
                            className="rounded-full px-1.5 py-[1px] text-[9px] font-semibold"
                            style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
                          >
                            {isZh ? '今天' : 'Today'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (col.isPast) {
                              showToast(
                                isZh ? '过去日期不可新增排期，请选择今天或未来日期' : 'Cannot add tasks to a past date',
                                'warn',
                              );
                              return;
                            }
                            setAddingDate(col.dateStr);
                            setInlineTitle('');
                          }}
                          className="p-1 rounded-md hover:bg-[var(--fp-card-hover)] transition-colors"
                          style={{ color: col.isPast ? 'var(--fp-text-3)' : 'var(--fp-text-2)' }}
                          title={col.isPast ? (isZh ? '过去日期不可添加' : 'Past date locked') : (isZh ? '添加任务到这一天' : 'Add task to this day')}
                          aria-label={isZh ? `添加到 ${col.weekdayLabel}` : `Add to ${col.weekdayLabel}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Pending-only daily load bar with explicit hour ratio */}
                    <div className="mb-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span style={{ color: col.loadRatio >= 0.75 ? loadColor : 'var(--fp-text-2)' }}>
                          {formatHoursCompact(col.pendingMin)} / {formatHoursCompact(weeklyModel.dailyCapacityMin)}
                        </span>
                        <span className="text-[var(--fp-text-2)]">
                          {col.pendingTasks.length > 0
                            ? `${col.pendingTasks.length}${isZh ? '项' : ''}`
                            : isZh
                              ? '空档'
                              : 'Free'}
                        </span>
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
                    {isDropTarget && (
                      <div
                        className="mb-2 rounded-lg px-2 py-1 text-[10.5px] font-medium text-center"
                        style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
                      >
                        {isZh ? `松开移至 ${col.weekdayLabel} ${col.mmdd}` : `Drop to move to ${col.weekdayLabel}`}
                      </div>
                    )}

                    {/* Pending tasks */}
                    <div className="space-y-1.5">
                      {col.pendingTasks.map((task) => {
                        const timeText = formatDueTime(task.startAt ?? task.dueAt);
                        const isPopoverOpen = rescheduleTaskId === task.id;
                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={() => setDragTaskId(task.id)}
                            onDragEnd={() => {
                              setDragTaskId(null);
                              setDropDate(null);
                              setDropToFlex(false);
                            }}
                            onClick={() => setEditingTaskId(task.id)}
                            className={`group relative rounded-xl border px-2.5 py-2 text-[12px] cursor-pointer active:cursor-grabbing hover:border-[var(--fp-accent-border)] transition-all ${
                              dragTaskId === task.id ? 'opacity-45 scale-[0.98] ring-2 ring-[var(--fp-accent)]' : ''
                            }`}
                            style={{
                              backgroundColor: 'var(--fp-card)',
                              borderColor: task.isFocused ? 'var(--fp-accent-border)' : 'var(--fp-border)',
                            }}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleComplete(task);
                                  }}
                                  className="mt-[2px] w-4 h-4 rounded-full border shrink-0 flex items-center justify-center hover:border-[var(--fp-emerald)] transition-colors"
                                  style={{ borderColor: 'var(--fp-border-strong)' }}
                                  title={isZh ? '标记完成' : 'Mark complete'}
                                  aria-label={isZh ? `完成：${task.title}` : `Complete: ${task.title}`}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start gap-1">
                                    {(task.priority === 'P0' || task.priority === 'P1' || task.priority === 'P2') && (
                                      <span
                                        className={`shrink-0 mt-[1px] rounded px-1 py-[0.5px] text-[9px] font-mono font-semibold border ${PRIORITY_BADGE[task.priority]}`}
                                      >
                                        {task.priority}
                                      </span>
                                    )}
                                    <span
                                      className="font-medium leading-snug break-words"
                                      style={{ color: 'var(--fp-text)' }}
                                    >
                                      {task.title}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px] font-mono text-[var(--fp-text-2)]">
                                    <span>{timeText ?? (isZh ? '随时' : 'Flex')}</span>
                                    <span>·</span>
                                    <span>
                                      {task.estimatedMin && task.estimatedMin > 0
                                        ? `${task.estimatedMin}m`
                                        : isZh
                                          ? '待估时'
                                          : 'Est?'}
                                    </span>
                                    {task.subtasks.length > 0 && (
                                      <span>
                                        · {task.subtasks.filter((s) => s.completed).length}/{task.subtasks.length}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  data-reschedule-popover
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRescheduleTaskId((prev) => (prev === task.id ? null : task.id));
                                  }}
                                  className={`p-1 rounded-md hover:bg-[var(--fp-card-hover)] transition-opacity ${
                                    isPopoverOpen ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                                  }`}
                                  style={{ color: 'var(--fp-text-2)' }}
                                  title={isZh ? '改期' : 'Reschedule'}
                                  aria-label={isZh ? `改期：${task.title}` : `Reschedule: ${task.title}`}
                                >
                                  <CalendarDays className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onToggleFocus(task.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded-md hover:bg-[var(--fp-accent-soft)] transition-opacity"
                                  style={{ color: 'var(--fp-accent)' }}
                                  title={isZh ? '开始专注' : 'Start focus'}
                                  aria-label={isZh ? `专注：${task.title}` : `Focus: ${task.title}`}
                                >
                                  <Play className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {/* Quick Reschedule Popover */}
                            {isPopoverOpen && (
                              <div
                                data-reschedule-popover
                                className="mt-2 pt-2 border-t flex flex-wrap items-center gap-1"
                                style={{ borderColor: 'var(--fp-border)' }}
                              >
                                <span className="text-[10px] text-[var(--fp-text-3)] mr-1">
                                  {isZh ? '移至' : 'Move:'}
                                </span>
                                {weeklyModel.days.map((d) => {
                                  const isCurrent = d.dateStr === col.dateStr;
                                  return (
                                    <button
                                      key={`mv-${task.id}-${d.dateStr}`}
                                      type="button"
                                      disabled={isCurrent}
                                      onClick={() => void handleMoveTaskToDate(task, d.dateStr)}
                                      className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border transition-colors disabled:opacity-40"
                                      style={{
                                        backgroundColor: isCurrent
                                          ? 'var(--fp-accent-soft)'
                                          : 'var(--fp-card-subtle)',
                                        borderColor: isCurrent
                                          ? 'var(--fp-accent-border)'
                                          : 'var(--fp-border)',
                                        color: isCurrent ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                                      }}
                                    >
                                      {d.weekdayShort}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleMoveTaskToDate(task, weeklyModel.nextMondayDateStr)
                                  }
                                  className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium border hover:bg-[var(--fp-card-hover)] transition-colors"
                                  style={{
                                    backgroundColor: 'var(--fp-card-subtle)',
                                    borderColor: 'var(--fp-border)',
                                    color: 'var(--fp-text-2)',
                                  }}
                                >
                                  {isZh ? '下周一' : 'Next Mon'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Projected recurring tasks */}
                      {col.projectedTasks.map((pt) => (
                        <div
                          key={`proj-${col.dateStr}-${pt.id}`}
                          className="rounded-xl border border-dashed px-2.5 py-1.5 text-[11px] opacity-75"
                          style={{ borderColor: 'var(--fp-border-strong)', color: 'var(--fp-text-2)' }}
                        >
                          <span className="truncate block">↻ {pt.title}</span>
                        </div>
                      ))}

                      {/* Inline quick-add input */}
                      {isAddingHere && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleInlineAddTask(col.dateStr);
                          }}
                          className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5"
                          style={{
                            backgroundColor: 'var(--fp-card)',
                            borderColor: 'var(--fp-accent-border)',
                          }}
                        >
                          <input
                            ref={inlineInputRef}
                            type="text"
                            value={inlineTitle}
                            onChange={(e) => setInlineTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (isImeEvent(e)) return;
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setAddingDate(null);
                                setInlineTitle('');
                              }
                            }}
                            {...imeInputProps}
                            placeholder={
                              isZh
                                ? `添加到${col.weekdayLabel}（支持 15:00 30m P0）`
                                : `Add to ${col.weekdayLabel} (supports 15:00 30m P0)`
                            }
                            className="flex-1 min-w-0 bg-transparent text-[12px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!inlineTitle.trim() || isAdding}
                            className="rounded-lg px-2 py-0.5 text-[11px] font-medium disabled:opacity-45 transition-opacity"
                            style={{
                              backgroundColor: 'var(--fp-accent)',
                              color: '#ffffff',
                            }}
                          >
                            {isZh ? '添加' : 'Add'}
                          </button>
                        </form>
                      )}

                      {/* Collapsible Completed Tasks */}
                      {col.completedTasks.length > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => toggleExpandedDone(col.dateStr)}
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)] transition-colors"
                          >
                            <ChevronDown
                              className={`w-3 h-3 transition-transform ${isDoneExpanded ? 'rotate-180' : ''}`}
                            />
                            <span>
                              {isZh
                                ? `已完成 ${col.completedTasks.length} 项`
                                : `${col.completedTasks.length} completed`}
                            </span>
                          </button>
                          {isDoneExpanded && (
                            <div className="mt-1.5 space-y-1">
                              {col.completedTasks.map((task) => (
                                <div
                                  key={task.id}
                                  className="flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11.5px] opacity-65"
                                  style={{
                                    backgroundColor: 'var(--fp-card)',
                                    borderColor: 'var(--fp-border)',
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onToggleComplete(task)}
                                    className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center"
                                    style={{
                                      backgroundColor: 'var(--fp-emerald)',
                                      color: '#ffffff',
                                    }}
                                    title={isZh ? '取消完成' : 'Mark incomplete'}
                                    aria-label={isZh ? `恢复：${task.title}` : `Restore: ${task.title}`}
                                  >
                                    <Check className="w-2.5 h-2.5" />
                                  </button>
                                  <span
                                    className="line-through truncate"
                                    style={{ color: 'var(--fp-text)' }}
                                  >
                                    {task.title}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Bottom Anytime · Flexible Tray (drag in to clear time, drag out to reschedule) (#105) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!dropToFlex) setDropToFlex(true);
              }}
              onDragLeave={() => setDropToFlex(false)}
              onDrop={(e) => {
                e.preventDefault();
                void handleDropToFlexibleTray();
              }}
              className={`rounded-2xl p-3 space-y-2 transition-all ${
                dropToFlex ? 'border-2 border-dashed' : 'border'
              }`}
              style={{
                backgroundColor: dropToFlex ? 'var(--fp-accent-soft)' : 'var(--fp-card)',
                borderColor: dropToFlex ? 'var(--fp-accent)' : 'var(--fp-border)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[12px] font-semibold text-[var(--fp-text)]">
                    {isZh ? '随时 · 待安排' : 'Anytime · Flexible Tray'}
                  </span>
                  <span className="rounded-full px-1.5 py-[1px] text-[10px] font-mono bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)]">
                    {weeklyModel.flexibleTasks.length}
                  </span>
                </div>
                <span className="text-[10.5px] text-[var(--fp-text-2)]">
                  {dropToFlex
                    ? isZh
                      ? '松开清除具体时间，转为随时待安排'
                      : 'Drop to clear scheduled time'
                    : isZh
                      ? '可拖入上方任意一天，或将定时任务拖回此处清除时间'
                      : 'Drag into any day above, or drop timed tasks here to unschedule time'}
                </span>
              </div>
              {weeklyModel.flexibleTasks.length === 0 ? (
                <div className="text-[11px] text-[var(--fp-text-2)] py-1">
                  {isZh ? '本周所有待办均已安排具体时间。' : 'All pending tasks this week have scheduled times.'}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {weeklyModel.flexibleTasks.map((task) => (
                    <div
                      key={`flex-${task.id}`}
                      draggable
                      onDragStart={() => setDragTaskId(task.id)}
                      onDragEnd={() => {
                        setDragTaskId(null);
                        setDropDate(null);
                        setDropToFlex(false);
                      }}
                      onClick={() => setEditingTaskId(task.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11.5px] cursor-pointer active:cursor-grabbing hover:border-[var(--fp-accent-border)] transition-all ${
                        dragTaskId === task.id ? 'opacity-45 ring-2 ring-[var(--fp-accent)]' : ''
                      }`}
                      style={{
                        backgroundColor: 'var(--fp-card-subtle)',
                        borderColor: 'var(--fp-border)',
                        color: 'var(--fp-text)',
                      }}
                    >
                      {(task.priority === 'P0' || task.priority === 'P1' || task.priority === 'P2') && (
                        <span
                          className={`rounded px-1 py-[0.5px] text-[9px] font-mono font-semibold border ${PRIORITY_BADGE[task.priority]}`}
                        >
                          {task.priority}
                        </span>
                      )}
                      <span className="font-medium max-w-[200px] truncate">{task.title}</span>
                      <span className="text-[10px] font-mono text-[var(--fp-text-2)]">
                        {task.scheduledDate.slice(5)}
                        {task.estimatedMin ? ` · ${task.estimatedMin}m` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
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

              <div className="grid grid-cols-7 gap-2 items-end pt-2">
                {reviewModel.buckets.map((b) => {
                  const selected = b.dateStr === activeBucket?.dateStr;
                  const barHeightPx = b.focusedSec > 0 ? Math.max(10, Math.round(b.intensity * 84)) : 3;
                  const mins = Math.round(b.focusedSec / 60);
                  const valLabel = mins === 0 ? '0' : formatHoursCompact(mins);
                  return (
                    <button
                      key={b.dateStr}
                      type="button"
                      onClick={() => setSelectedReviewDate(b.dateStr)}
                      className="flex flex-col items-center justify-end gap-1 group"
                    >
                      <span
                        className="text-[9.5px] font-mono tabular-nums"
                        style={{ color: selected ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
                      >
                        {valLabel}
                      </span>
                      <div className="w-full h-[88px] flex items-end justify-center">
                        <div
                          className="w-full max-w-[34px] rounded-t-lg transition-all"
                          style={{
                            height: `${barHeightPx}px`,
                            backgroundColor:
                              b.focusedSec === 0
                                ? 'var(--fp-border)'
                                : selected
                                  ? 'var(--fp-accent)'
                                  : b.dateStr === logicalToday
                                    ? 'var(--fp-emerald)'
                                    : 'var(--fp-accent-soft)',
                            border:
                              b.focusedSec === 0
                                ? 'none'
                                : selected
                                  ? '1px solid var(--fp-accent)'
                                  : '1px solid var(--fp-border-strong)',
                          }}
                        />
                      </div>
                      <span
                        className="text-[10px] font-mono"
                        style={{ color: selected ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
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

      {editingTaskId && (() => {
        const target = allTasks.find((t) => t.id === editingTaskId);
        if (!target) return null;
        return (
          <WorkbenchTaskDetailModal
            task={target}
            logicalToday={logicalToday}
            locale={locale}
            onClose={() => setEditingTaskId(null)}
            onRefresh={onRefresh}
            onSaved={(msg) => showToast(msg, 'success')}
          />
        );
      })()}

      {shareOpen && (
        <TrajectoryShareModal
          data={reviewModel.shareData}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
};
