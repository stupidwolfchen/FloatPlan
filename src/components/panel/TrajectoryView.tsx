import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Share2, Sparkles, X } from 'lucide-react';
import type { AiActivityEvent, Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import {
  formatPriorityBadge,
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  resolveActivePetVariant,
} from '../../lib/appearance';
import { getLogicalDateString } from '../../lib/nlp';
import { getTaskElapsedSec } from '../../lib/sorting';
import {
  formatFocusedDuration,
  QuietPondIllustration,
  RippleEchoIllustration,
  SproutBadge,
} from '../VisualFeedback';
import { TrajectoryShareModal } from './TrajectoryShareModal';
import { CompanionPetVisual } from '../CompanionPet';
import { useAnimatedPresence } from '../../lib/useAnimatedPresence';
import type { TrajectoryShareData } from '../../lib/trajectoryShareCard';

interface TrajectoryViewProps {
  tasks: Task[];
  logicalToday: string;
  rolloverHour?: number;
  locale: ResolvedLocale;
  aiActivityCount: number;
  aiActivities?: AiActivityEvent[];
}

interface DayBucket {
  dateStr: string;
  dayNum: number;
  shortLabel: string;
  weekdayLabel: string;
  completedTasks: Task[];
  focusedSec: number;
  highPriorityDone: number;
  subtasksDone: number;
  intensity: number; // 0..1
}

interface HighlightItem {
  task: Task;
  dateStr: string;
  elapsedSec: number;
  sortTime: number;
}

const LAST_TRAJECTORY_RANGE_KEY = 'floatplan_last_trajectory_range_v1';
const DEFAULT_VISIBLE_HIGHLIGHTS = 10;

function readSavedRangeDays(): 7 | 30 {
  try {
    const raw = window.localStorage.getItem(LAST_TRAJECTORY_RANGE_KEY);
    return raw === '30' ? 30 : 7;
  } catch {
    return 7;
  }
}

function saveRangeDays(days: 7 | 30): void {
  try {
    window.localStorage.setItem(LAST_TRAJECTORY_RANGE_KEY, String(days));
  } catch {
    // ignore storage quota errors
  }
}

function parseYmd(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatYmd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(base: Date, delta: number): Date {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + delta);
  return d;
}

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST_HEADERS_ZH = ['一', '二', '三', '四', '五', '六', '日'];
const MON_FIRST_HEADERS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface TimeWindowSpec {
  id: string;
  labelZh: string;
  labelEn: string;
  range: string;
  match: (hour: number) => boolean;
}

const TIME_WINDOWS: TimeWindowSpec[] = [
  { id: 'early', labelZh: '清晨', labelEn: 'Early morning', range: '06:00–09:00', match: (h) => h >= 6 && h < 9 },
  { id: 'morning', labelZh: '上午', labelEn: 'Morning', range: '09:00–12:00', match: (h) => h >= 9 && h < 12 },
  { id: 'noon', labelZh: '午间', labelEn: 'Midday', range: '12:00–14:00', match: (h) => h >= 12 && h < 14 },
  { id: 'afternoon', labelZh: '下午', labelEn: 'Afternoon', range: '14:00–18:00', match: (h) => h >= 14 && h < 18 },
  { id: 'evening', labelZh: '傍晚', labelEn: 'Evening', range: '18:00–21:00', match: (h) => h >= 18 && h < 21 },
  { id: 'night', labelZh: '夜深', labelEn: 'Late night', range: '21:00–02:00', match: (h) => h >= 21 || h < 2 },
  { id: 'wee', labelZh: '凌晨', labelEn: 'Wee hours', range: '02:00–06:00', match: (h) => h >= 2 && h < 6 },
];

export interface TrajectoryP0Stats {
  p0Total: number;
  p0Done: number;
  p0CompletionRate: number | null;
  sproutCount: number;
}

/**
 * Pure helper computing P0 completion rate & total sprout count
 * (completed tasks + completed subtasks) across the selected date window (#101).
 */
export function computeTrajectoryMetrics(
  tasks: Task[],
  dateSet: Set<string>,
  rolloverHour = 4,
): TrajectoryP0Stats {
  let completedCount = 0;
  let subtasksDone = 0;
  let p0Total = 0;
  let p0Done = 0;

  for (const tk of tasks) {
    if (tk.deletedAt || tk.status === 'abandoned') continue;
    let bucketDate = tk.scheduledDate;
    if (tk.status === 'completed' && tk.completedAt) {
      const compDate = new Date(tk.completedAt);
      if (!Number.isNaN(compDate.getTime())) {
        bucketDate = getLogicalDateString(compDate, rolloverHour);
      }
    }
    if (!dateSet.has(bucketDate)) continue;

    if (tk.priority === 'P0' && tk.sourceApp !== 'onboarding') {
      p0Total += 1;
      if (tk.status === 'completed') p0Done += 1;
    }

    if (tk.status === 'completed') {
      completedCount += 1;
      subtasksDone += tk.subtasks.filter((s) => s.completed).length;
    }
  }

  return {
    p0Total,
    p0Done,
    p0CompletionRate: p0Total > 0 ? Math.round((p0Done / p0Total) * 100) : null,
    sproutCount: completedCount + subtasksDone,
  };
}

export const TrajectoryView: React.FC<TrajectoryViewProps> = ({
  tasks,
  logicalToday,
  rolloverHour = 4,
  locale,
  aiActivityCount,
  aiActivities = [],
}) => {
  const isZh = locale === 'zh-CN';
  const [rangeDays, setRangeDays] = useState<7 | 30>(() => readSavedRangeDays());
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [showAllHighlights, setShowAllHighlights] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const sharePresence = useAnimatedPresence(shareOpen, 165);

  const todayDate = useMemo(() => parseYmd(logicalToday), [logicalToday]);

  const petDisplay = useMemo(() => {
    const prefs = loadAppearancePrefs();
    const showPet = prefs.petMode !== 'off';
    const petVar = resolveActivePetVariant(prefs);
    const unlocked = getUnlockedPetAccessories(prefs.petRippleEnergy || 0);
    const petAcc = unlocked.includes(prefs.petAccessory) ? prefs.petAccessory : 'none';
    return { showPet, petVar, petAcc };
  }, []);

  const {
    buckets,
    dateSet,
    totalFocusedSec,
    totalCompleted,
    totalSubtasksDone,
    sproutCount,
    p0Total,
    p0Done,
    p0CompletionRate,
    highPriorityDone,
    activeDays,
    streakDays,
    peakWindow,
    aiAssistedCount,
    allHighlights,
  } = useMemo(() => {
    const now = new Date();
    const dateList: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      dateList.push(formatYmd(addDays(todayDate, -i)));
    }
    const windowDateSet = new Set(dateList);

    const byDate = new Map<
      string,
      { completed: Array<{ task: Task; elapsedSec: number }>; focusedSec: number; subsDone: number; hpDone: number }
    >();
    for (const ds of dateList) {
      byDate.set(ds, { completed: [], focusedSec: 0, subsDone: 0, hpDone: 0 });
    }

    const windowCounts = new Map<string, number>();
    let aiTasks = 0;
    const countedAiTaskIds = new Set<string>();

    for (const tk of tasks) {
      if (tk.deletedAt || tk.status === 'abandoned') continue;
      let bucketDate = tk.scheduledDate;
      if (tk.status === 'completed' && tk.completedAt) {
        const compDate = new Date(tk.completedAt);
        if (!Number.isNaN(compDate.getTime())) {
          bucketDate = getLogicalDateString(compDate, rolloverHour);
        }
      }

      if (!windowDateSet.has(bucketDate)) continue;
      const entry = byDate.get(bucketDate)!;
      const elapsed = getTaskElapsedSec(tk, now);
      entry.focusedSec += elapsed;

      if (tk.sourceApp && tk.sourceApp !== 'onboarding') {
        aiTasks += 1;
        countedAiTaskIds.add(tk.id);
      }

      if (tk.status === 'completed') {
        entry.completed.push({ task: tk, elapsedSec: elapsed });
        if (tk.priority === 'P0' || tk.priority === 'P1') {
          entry.hpDone += 1;
        }
        entry.subsDone += tk.subtasks.filter((s) => s.completed).length;

        const ts = tk.completedAt ? new Date(tk.completedAt) : null;
        if (ts && !Number.isNaN(ts.getTime())) {
          const hour = ts.getHours();
          const win = TIME_WINDOWS.find((w) => w.match(hour));
          if (win) {
            windowCounts.set(win.id, (windowCounts.get(win.id) ?? 0) + 1);
          }
        }
      }
    }

    let maxScore = 1;
    for (const entry of byDate.values()) {
      const score = entry.focusedSec / 60 + entry.completed.length * 18;
      if (score > maxScore) maxScore = score;
    }

    const builtBuckets: DayBucket[] = dateList.map((ds) => {
      const d = parseYmd(ds);
      const entry = byDate.get(ds)!;
      const rawScore = entry.focusedSec / 60 + entry.completed.length * 18;
      return {
        dateStr: ds,
        dayNum: d.getDate(),
        shortLabel: `${d.getMonth() + 1}/${d.getDate()}`,
        weekdayLabel: isZh ? WEEKDAYS_ZH[d.getDay()] : WEEKDAYS_EN[d.getDay()],
        completedTasks: entry.completed.map((c) => c.task),
        focusedSec: entry.focusedSec,
        highPriorityDone: entry.hpDone,
        subtasksDone: entry.subsDone,
        intensity: rawScore <= 0 ? 0 : Math.max(0.22, Math.min(1, rawScore / maxScore)),
      };
    });

    let sumSec = 0;
    let sumDone = 0;
    let sumSubs = 0;
    let sumHp = 0;
    let active = 0;

    for (const b of builtBuckets) {
      sumSec += b.focusedSec;
      sumDone += b.completedTasks.length;
      sumSubs += b.subtasksDone;
      sumHp += b.highPriorityDone;
      if (b.focusedSec > 0 || b.completedTasks.length > 0) active += 1;
    }

    // Gentle streak (used for share card metadata)
    let streak = 0;
    for (let i = builtBuckets.length - 1; i >= 0; i -= 1) {
      const b = builtBuckets[i];
      if (b.focusedSec > 0 || b.completedTasks.length > 0) {
        streak += 1;
      } else if (i === builtBuckets.length - 1) {
        continue;
      } else {
        break;
      }
    }

    // Peak golden window (require >= 5 completed items to avoid noisy small-sample claims)
    let bestWin: { spec: TimeWindowSpec; share: number; count: number; total: number } | null = null;
    if (sumDone >= 5) {
      let bestId = '';
      let bestCnt = 0;
      for (const [id, cnt] of windowCounts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestId = id;
        }
      }
      const spec = TIME_WINDOWS.find((w) => w.id === bestId);
      if (spec && bestCnt >= 2) {
        bestWin = { spec, share: Math.round((bestCnt / sumDone) * 100), count: bestCnt, total: sumDone };
      }
    }

    // Complete timeline (newest first, untruncated)
    const completedTimeline: HighlightItem[] = [];
    for (const ds of dateList) {
      const entry = byDate.get(ds)!;
      for (const { task, elapsedSec } of entry.completed) {
        completedTimeline.push({
          task,
          dateStr: ds,
          elapsedSec,
          sortTime: task.completedAt ? Date.parse(task.completedAt) : parseYmd(ds).getTime(),
        });
      }
    }
    completedTimeline.sort((a, b) => b.sortTime - a.sortTime);

    // Filter AI activity events to the active date window so 7d doesn't count older events
    const extraAiEvents =
      aiActivities.length > 0
        ? aiActivities.filter((ev) => {
            if (ev.taskId && countedAiTaskIds.has(ev.taskId)) return false;
            const evDate = getLogicalDateString(new Date(ev.timestamp), rolloverHour);
            return windowDateSet.has(evDate);
          }).length
        : Math.max(0, aiActivityCount - aiTasks);

    const p0Stats = computeTrajectoryMetrics(tasks, windowDateSet, rolloverHour);

    return {
      buckets: builtBuckets,
      dateSet: windowDateSet,
      totalFocusedSec: sumSec,
      totalCompleted: sumDone,
      totalSubtasksDone: sumSubs,
      sproutCount: p0Stats.sproutCount,
      p0Total: p0Stats.p0Total,
      p0Done: p0Stats.p0Done,
      p0CompletionRate: p0Stats.p0CompletionRate,
      highPriorityDone: sumHp,
      activeDays: active,
      streakDays: streak,
      peakWindow: bestWin,
      aiAssistedCount: aiTasks + extraAiEvents,
      allHighlights: completedTimeline,
    };
  }, [tasks, logicalToday, rolloverHour, todayDate, rangeDays, isZh, aiActivityCount, aiActivities]);

  const activeFilterDate = filterDate && dateSet.has(filterDate) ? filterDate : null;
  const activeFilterBucket = activeFilterDate
    ? buckets.find((b) => b.dateStr === activeFilterDate) ?? null
    : null;

  const filteredHighlights = useMemo(() => {
    if (!activeFilterDate) return allHighlights;
    return allHighlights.filter((item) => item.dateStr === activeFilterDate);
  }, [allHighlights, activeFilterDate]);

  const visibleHighlights =
    activeFilterDate || showAllHighlights
      ? filteredHighlights
      : filteredHighlights.slice(0, DEFAULT_VISIBLE_HIGHLIGHTS);

  // Leading empty slots for 30-day Monday-first calendar alignment
  const monthMatrixLeadingBlanks = useMemo(() => {
    if (rangeDays !== 30 || buckets.length === 0) return 0;
    const firstDow = parseYmd(buckets[0].dateStr).getDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7; // 0=Mon..6=Sun
  }, [rangeDays, buckets]);

  const rangeDateSpanLabel = useMemo(() => {
    if (buckets.length === 0) return '';
    return `${buckets[0].shortLabel} – ${buckets[buckets.length - 1].shortLabel}`;
  }, [buckets]);

  const handleRangeChange = (days: 7 | 30) => {
    if (days === rangeDays) return;
    setRangeDays(days);
    saveRangeDays(days);
    setShowAllHighlights(false);
    if (filterDate) {
      const targetStart = formatYmd(addDays(todayDate, -(days - 1)));
      if (filterDate < targetStart || filterDate > logicalToday) {
        setFilterDate(null);
      }
    }
  };

  const handleToggleDayFilter = (dateStr: string) => {
    setFilterDate((prev) => (prev === dateStr ? null : dateStr));
  };

  // Warm, data-grounded "Ripple Echo" insight line
  const echoInsight = useMemo(() => {
    if (totalCompleted === 0 && totalFocusedSec === 0) {
      return isZh
        ? '每一分钟专注都会在这里留下微澜，开始今天的第一件小事吧。'
        : 'Every focused minute leaves a ripple here. Start with one small step today.';
    }
    const parts: string[] = [];
    if (peakWindow) {
      parts.push(
        isZh
          ? `你在 ${peakWindow.spec.range}（${peakWindow.spec.labelZh}）产出最稳，完成 ${peakWindow.count}/${peakWindow.total} 项（${peakWindow.share}%）`
          : `Steadiest flow in ${peakWindow.spec.range} (${peakWindow.count}/${peakWindow.total}, ${peakWindow.share}%)`,
      );
    }
    if (highPriorityDone > 0) {
      parts.push(
        isZh
          ? `攻克了 ${highPriorityDone} 件高优重点${totalSubtasksDone > 0 ? `，稳步走完 ${totalSubtasksDone} 个拆解步骤` : ''}`
          : `tackled ${highPriorityDone} high-priority task${highPriorityDone > 1 ? 's' : ''}`,
      );
    } else if (totalSubtasksDone > 0) {
      parts.push(
        isZh
          ? `累计推进了 ${totalSubtasksDone} 个拆解步骤`
          : `checked off ${totalSubtasksDone} sub-steps`,
      );
    }
    if (aiAssistedCount > 0) {
      parts.push(
        isZh
          ? `AI 助手协同分担了 ${aiAssistedCount} 次任务整理`
          : `AI assisted with ${aiAssistedCount} syncs`,
      );
    }
    if (parts.length === 0) {
      return isZh
        ? `近 ${rangeDays} 天累计专注 ${formatFocusedDuration(totalFocusedSec, locale)}，点亮了 ${totalCompleted} 颗嫩芽。`
        : `${formatFocusedDuration(totalFocusedSec, locale)} focused and ${totalCompleted} tasks completed over the last ${rangeDays} days.`;
    }
    return isZh ? `${parts.join('；')}。` : `${parts.join('; ')}.`;
  }, [
    totalCompleted,
    totalFocusedSec,
    peakWindow,
    highPriorityDone,
    totalSubtasksDone,
    aiAssistedCount,
    rangeDays,
    isZh,
    locale,
  ]);

  const formatHighlightDate = (dateStr: string, completedAt: string | null) => {
    const timeStr =
      completedAt && !Number.isNaN(Date.parse(completedAt))
        ? new Date(completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '';
    if (dateStr === logicalToday) {
      return isZh ? `今天 ${timeStr}`.trim() : `Today ${timeStr}`.trim();
    }
    const yest = formatYmd(addDays(todayDate, -1));
    if (dateStr === yest) {
      return isZh ? `昨天 ${timeStr}`.trim() : `Yesterday ${timeStr}`.trim();
    }
    const d = parseYmd(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()}${timeStr ? ` ${timeStr}` : ''}`;
  };

  const shareData = useMemo<TrajectoryShareData>(
    () => ({
      rangeDays,
      logicalToday,
      locale,
      totalFocusedSec,
      totalCompleted,
      totalSubtasksDone,
      highPriorityDone,
      activeDays,
      streakDays,
      peakWindowLabel: peakWindow ? (isZh ? peakWindow.spec.labelZh : peakWindow.spec.labelEn) : null,
      peakWindowRange: peakWindow ? peakWindow.spec.range : null,
      echoInsight,
      buckets: buckets.map((b) => ({
        dateStr: b.dateStr,
        shortLabel: b.shortLabel,
        weekdayLabel: b.weekdayLabel,
        completedCount: b.completedTasks.length,
        focusedSec: b.focusedSec,
        intensity: b.intensity,
      })),
      highlights: allHighlights.slice(0, 6).map(({ task, dateStr, elapsedSec }) => ({
        title: task.title,
        dateLabel: formatHighlightDate(dateStr, task.completedAt),
        focusedSec: elapsedSec,
        priority: task.priority,
      })),
    }),
    [
      rangeDays,
      logicalToday,
      locale,
      totalFocusedSec,
      totalCompleted,
      totalSubtasksDone,
      highPriorityDone,
      activeDays,
      streakDays,
      peakWindow,
      isZh,
      echoInsight,
      buckets,
      allHighlights,
    ],
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 fp-surface-enter">
      {/* Sticky Top Control Bar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-0.5 pt-0.5">
        <div
          className="inline-flex items-center rounded-lg p-0.5"
          style={{
            backgroundColor: 'var(--fp-card-subtle)',
            border: '1px solid var(--fp-border)',
          }}
        >
          {([7, 30] as const).map((days) => {
            const active = rangeDays === days;
            return (
              <button
                key={days}
                type="button"
                onClick={() => handleRangeChange(days)}
                className="rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                  color: active ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                }}
              >
                {isZh ? `近 ${days} 天` : `${days}d`}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-[transform,opacity] hover:opacity-92 active:scale-[0.98]"
          style={{
            backgroundImage:
              'linear-gradient(125deg, var(--fp-accent-soft) 0%, var(--fp-emerald-soft) 65%, var(--fp-wc-3) 100%)',
            border: '1px solid var(--fp-accent-border)',
            color: 'var(--fp-text)',
          }}
          title={isZh ? '生成微澜回声水彩复盘卡与分享文案' : 'Generate watercolor recap card & caption'}
        >
          <Share2 className="w-3 h-3" style={{ color: 'var(--fp-accent)' }} />
          <span>{isZh ? '水彩复盘卡' : 'Recap Card'}</span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto fp-scroll space-y-2.5 pr-0.5 pb-3">
        {/* 1. Compact Ripple Echo Hero Card (3-Column Metrics + Pet Insight) */}
        <section
          className="fp-bento-card rounded-2xl p-2.5 space-y-2 overflow-hidden"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 14%, var(--fp-accent-soft), transparent 55%), radial-gradient(circle at 88% 86%, var(--fp-emerald-soft), transparent 55%)',
          }}
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-[12px] font-semibold tracking-tight" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '微澜回声' : 'Ripple Echo'}
              </span>
              <span className="text-[10.5px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '只记涟漪，不数断签' : 'Calm ripples forward'}
              </span>
            </div>
            <div className="shrink-0 scale-90 origin-right -my-1">
              <RippleEchoIllustration />
            </div>
          </div>

          {/* 3-Column Compact KPI Strip */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
              <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '真实专注' : 'Focused'}
              </div>
              <div
                className="mt-0.5 text-[14px] font-mono font-semibold tabular-nums truncate"
                style={{ color: 'var(--fp-accent)' }}
              >
                {formatFocusedDuration(totalFocusedSec, locale)}
              </div>
              <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? `活跃 ${activeDays}/${rangeDays} 天` : `${activeDays}/${rangeDays} active d`}
              </div>
            </div>

            <div className="rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
              <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '已完成' : 'Completed'}
              </div>
              <div
                className="mt-0.5 text-[14px] font-mono font-semibold tabular-nums flex items-center gap-1"
                style={{ color: 'var(--fp-emerald)' }}
              >
                <span>{isZh ? `${totalCompleted} 项` : totalCompleted}</span>
              </div>
              <div className="mt-0.5 text-[10px] flex items-center gap-1 truncate" style={{ color: 'var(--fp-text-3)' }}>
                <SproutBadge size={11} className="shrink-0" />
                <span className="truncate">
                  {totalSubtasksDone > 0
                    ? isZh
                      ? `${sproutCount} 芽 · ${totalSubtasksDone} 步`
                      : `${sproutCount} · ${totalSubtasksDone} sub`
                    : isZh
                      ? `${sproutCount} 颗嫩芽`
                      : `${sproutCount} sprouts`}
                </span>
              </div>
            </div>

            <div className="rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
              {p0Total > 0 ? (
                <>
                  <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? '核心 P0' : 'Core P0'}
                  </div>
                  <div
                    className="mt-0.5 text-[14px] font-mono font-semibold tabular-nums"
                    style={{ color: 'var(--fp-rose)' }}
                  >
                    {p0CompletionRate}%
                  </div>
                  <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? `${p0Done}/${p0Total} 达成` : `${p0Done}/${p0Total} done`}
                  </div>
                </>
              ) : peakWindow ? (
                <>
                  <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? '黄金时段' : 'Peak Flow'}
                  </div>
                  <div
                    className="mt-0.5 text-[14px] font-semibold truncate"
                    style={{ color: 'var(--fp-amber)' }}
                  >
                    {isZh ? peakWindow.spec.labelZh : peakWindow.spec.labelEn}
                  </div>
                  <div className="mt-0.5 text-[10px] font-mono truncate" style={{ color: 'var(--fp-text-3)' }}>
                    {peakWindow.spec.range}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? '高优达成' : 'High Prio'}
                  </div>
                  <div
                    className="mt-0.5 text-[14px] font-mono font-semibold tabular-nums"
                    style={{ color: highPriorityDone > 0 ? 'var(--fp-rose)' : 'var(--fp-text-3)' }}
                  >
                    {isZh ? `${highPriorityDone} 项` : highPriorityDone}
                  </div>
                  <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? 'P0 / P1 重点' : 'P0 / P1 tasks'}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Warm Companion Insight Bar */}
          <div
            className="rounded-xl px-2.5 py-2 flex items-center gap-2 text-[11px] leading-relaxed"
            style={{
              backgroundColor: 'var(--fp-card)',
              color: 'var(--fp-text-2)',
            }}
          >
            {petDisplay.showPet ? (
              <span
                className="inline-flex items-center justify-center rounded-xl p-1 shrink-0"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                }}
              >
                <CompanionPetVisual
                  variant={petDisplay.petVar}
                  mood={totalCompleted > 0 ? 'celebrating' : 'idle'}
                  accessory={petDisplay.petAcc}
                  size={26}
                />
              </span>
            ) : (
              <Sparkles
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--fp-accent)' }}
              />
            )}
            <span>{echoInsight}</span>
          </div>
        </section>

        {/* 2. Interactive Ripple Rhythm (7-Day Borderless Orbs or 30-Day Monday-Aligned Heatmap) */}
        <section className="fp-bento-card rounded-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between px-0.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '微澜节律' : 'Focus Ripples'}
              </span>
              <span className="text-[10.5px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
                {rangeDateSpanLabel}
              </span>
            </div>
            <span className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
              {activeFilterDate
                ? isZh
                  ? '再点取消筛选'
                  : 'Tap again to clear'
                : isZh
                  ? '点击筛选当天'
                  : 'Tap day to filter'}
            </span>
          </div>

          {rangeDays === 7 ? (
            <div className="grid grid-cols-7 gap-1 pt-0.5">
              {buckets.map((b) => {
                const isSelected = activeFilterDate === b.dateStr;
                const isToday = b.dateStr === logicalToday;
                const orbSize = b.intensity === 0 ? 9 : Math.round(13 + b.intensity * 13);
                return (
                  <button
                    key={b.dateStr}
                    type="button"
                    onClick={() => handleToggleDayFilter(b.dateStr)}
                    className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 transition-[background-color,color,opacity]"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--fp-accent-soft)'
                        : isToday
                          ? 'var(--fp-card-subtle)'
                          : 'transparent',
                      boxShadow: isSelected ? 'inset 0 0 0 1px var(--fp-accent-border)' : 'none',
                    }}
                    title={`${b.shortLabel} · ${formatFocusedDuration(b.focusedSec, locale)} · ${
                      isZh ? `完成 ${b.completedTasks.length} 项` : `${b.completedTasks.length} done`
                    }`}
                    aria-label={`${b.shortLabel} ${formatFocusedDuration(b.focusedSec, locale)} ${
                      isZh ? `完成 ${b.completedTasks.length} 项` : `${b.completedTasks.length} done`
                    }`}
                  >
                    <div className="h-7 flex items-center justify-center">
                      <span
                        className="rounded-full transition-[width,height,background-color] duration-300"
                        style={{
                          width: `${orbSize}px`,
                          height: `${orbSize}px`,
                          backgroundColor:
                            b.intensity === 0 ? 'var(--fp-border-strong)' : 'var(--fp-accent)',
                          opacity: b.intensity === 0 ? 0.35 : 0.38 + b.intensity * 0.62,
                          boxShadow:
                            b.intensity > 0.35
                              ? `0 0 ${Math.round(5 + b.intensity * 9)}px var(--fp-accent-border)`
                              : 'none',
                        }}
                      />
                    </div>
                    <span
                      className="text-[10.5px] font-medium leading-tight"
                      style={{
                        color: isSelected || isToday ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                      }}
                    >
                      {isToday ? (isZh ? '今' : 'Now') : b.weekdayLabel}
                    </span>
                    <span
                      className="text-[9.5px] font-mono leading-tight tabular-nums"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      {b.dayNum}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1 pt-0.5">
              {/* Monday-first weekday headers */}
              <div className="grid grid-cols-7 gap-1 text-center">
                {(isZh ? MON_FIRST_HEADERS_ZH : MON_FIRST_HEADERS_EN).map((lbl, idx) => (
                  <span
                    key={idx}
                    className="text-[9.5px] font-medium"
                    style={{ color: 'var(--fp-text-3)' }}
                  >
                    {lbl}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: monthMatrixLeadingBlanks }).map((_, idx) => (
                  <div key={`blank-${idx}`} className="h-6" aria-hidden="true" />
                ))}
                {buckets.map((b) => {
                  const isSelected = activeFilterDate === b.dateStr;
                  const isToday = b.dateStr === logicalToday;
                  const isHighIntensity = b.intensity >= 0.58;
                  return (
                    <button
                      key={b.dateStr}
                      type="button"
                      onClick={() => handleToggleDayFilter(b.dateStr)}
                      className="h-6 rounded-md flex items-center justify-center text-[10px] font-mono tabular-nums transition-[background-color,box-shadow,opacity]"
                      style={{
                        backgroundColor:
                          b.intensity === 0 ? 'var(--fp-card-subtle)' : 'var(--fp-accent)',
                        opacity: b.intensity === 0 ? 0.72 : 0.24 + b.intensity * 0.76,
                        color: isHighIntensity
                          ? 'var(--fp-on-accent)'
                          : isToday
                            ? 'var(--fp-accent)'
                            : 'var(--fp-text-2)',
                        boxShadow: isSelected
                          ? '0 0 0 1.5px var(--fp-text)'
                          : isToday
                            ? 'inset 0 0 0 1.5px var(--fp-accent)'
                            : 'none',
                      }}
                      title={`${b.shortLabel} (${isZh ? '周' + b.weekdayLabel : b.weekdayLabel}) · ${formatFocusedDuration(b.focusedSec, locale)} · ${
                        isZh ? `完成 ${b.completedTasks.length} 项` : `${b.completedTasks.length} done`
                      }`}
                      aria-label={`${b.shortLabel} ${formatFocusedDuration(b.focusedSec, locale)} ${
                        isZh ? `完成 ${b.completedTasks.length} 项` : `${b.completedTasks.length} done`
                      }`}
                    >
                      {b.dayNum}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 3. Unified Completed Records (Linked with Selected Day Filter) */}
        <section className="fp-bento-card rounded-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
            {activeFilterBucket ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold truncate" style={{ color: 'var(--fp-text)' }}>
                  {activeFilterBucket.dateStr === logicalToday
                    ? isZh
                      ? `今天 (${activeFilterBucket.shortLabel})`
                      : `Today (${activeFilterBucket.shortLabel})`
                    : `${activeFilterBucket.shortLabel} (${isZh ? '周' + activeFilterBucket.weekdayLabel : activeFilterBucket.weekdayLabel})`}
                </span>
                <span className="font-mono text-[10.5px] shrink-0" style={{ color: 'var(--fp-accent)' }}>
                  {formatFocusedDuration(activeFilterBucket.focusedSec, locale)} ·{' '}
                  {isZh
                    ? `${activeFilterBucket.completedTasks.length} 项`
                    : `${activeFilterBucket.completedTasks.length} done`}
                </span>
              </div>
            ) : (
              <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '完成记录' : 'Completed Moments'}
              </span>
            )}

            {activeFilterBucket ? (
              <button
                type="button"
                onClick={() => setFilterDate(null)}
                className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-medium shrink-0 transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }}
              >
                <span>{isZh ? '查看全部' : 'Show all'}</span>
                <X className="w-2.5 h-2.5" />
              </button>
            ) : (
              <span className="text-[10.5px] font-mono shrink-0" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? `共 ${allHighlights.length} 项` : `${allHighlights.length} total`}
              </span>
            )}
          </div>

          {visibleHighlights.length === 0 ? (
            <div
              className="py-3 flex flex-col items-center justify-center gap-1.5 text-center text-[11px]"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <QuietPondIllustration />
              {activeFilterBucket ? (
                <span>
                  {activeFilterBucket.focusedSec > 0
                    ? isZh
                      ? `这一天专注了 ${formatFocusedDuration(activeFilterBucket.focusedSec, locale)}，暂未勾完事项`
                      : `Focused ${formatFocusedDuration(activeFilterBucket.focusedSec, locale)}, no tasks checked off`
                    : isZh
                      ? '这一天静静留白，未记录完成事项'
                      : 'A quiet day with no completed tasks'}
                </span>
              ) : (
                <span>
                  {isZh
                    ? '完成任务后，这里会沉淀你的每一步成果'
                    : 'Your completed milestones will gather here'}
                </span>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleHighlights.map(({ task, dateStr, elapsedSec }) => {
                const subsDone = task.subtasks.filter((s) => s.completed).length;
                return (
                  <div
                    key={task.id}
                    className="flex items-start gap-2 rounded-xl px-2.5 py-1.5 transition-colors"
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                    }}
                  >
                    <span className="mt-0.5 shrink-0">
                      <SproutBadge size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className="text-[11.5px] font-medium truncate"
                          style={{ color: 'var(--fp-text)' }}
                          title={task.title}
                        >
                          {task.title}
                        </span>
                        {(() => {
                          const badge = formatPriorityBadge(task.priority, 'code', locale);
                          if (!badge || task.priority === 'P3') return null;
                          return (
                            <span
                              className="shrink-0 rounded px-1 py-[1px] text-[10.5px] font-mono font-medium"
                              style={{
                                backgroundColor:
                                  task.priority === 'P0'
                                    ? 'var(--fp-rose-soft)'
                                    : 'var(--fp-accent-soft)',
                                color:
                                  task.priority === 'P0' ? 'var(--fp-rose)' : 'var(--fp-accent)',
                              }}
                            >
                              {badge}
                            </span>
                          );
                        })()}
                      </div>
                      <div
                        className="mt-0.5 flex items-center gap-2 text-[10.5px] font-mono"
                        style={{ color: 'var(--fp-text-3)' }}
                      >
                        <span>{formatHighlightDate(dateStr, task.completedAt)}</span>
                        {elapsedSec >= 60 && (
                          <span style={{ color: 'var(--fp-accent)' }}>
                            {formatFocusedDuration(elapsedSec, locale)}
                          </span>
                        )}
                        {subsDone > 0 && (
                          <span>{isZh ? `${subsDone} 步完成` : `${subsDone} steps`}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {!activeFilterDate && filteredHighlights.length > DEFAULT_VISIBLE_HIGHLIGHTS && (
                <button
                  type="button"
                  onClick={() => setShowAllHighlights((prev) => !prev)}
                  className="w-full flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-opacity hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    color: 'var(--fp-text-2)',
                  }}
                >
                  {showAllHighlights ? (
                    <>
                      <span>{isZh ? '收起记录' : 'Show less'}</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>
                        {isZh
                          ? `展开全部 ${filteredHighlights.length} 项记录`
                          : `Show all ${filteredHighlights.length} records`}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {sharePresence.mounted && (
        <TrajectoryShareModal
          data={shareData}
          exiting={sharePresence.exiting}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
};
