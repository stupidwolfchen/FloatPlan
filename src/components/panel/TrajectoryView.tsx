import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FileText,
  Search,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type { AiActivityEvent, Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import {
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
import { PriorityBadge } from './PriorityBadge';
import { TaskMeta } from './TaskMeta';
import { CompanionPetVisual } from '../CompanionPet';
import { resolvePetGrowthStage, resolvePetScenePhase } from '../../lib/petState';
import { useAnimatedPresence } from '../../lib/useAnimatedPresence';
import type { TrajectoryShareData } from '../../lib/trajectoryShareCard';
import { useImeGuard } from '../../lib/ime';
import {
  buildWorkReport,
  computeEstimateCalibration,
  type ReportFormat,
  type ReportScope,
} from '../../lib/trajectoryReports';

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

type TrajectoryRangeMode = 7 | 30 | 'month';

function readSavedRangeMode(): TrajectoryRangeMode {
  try {
    const raw = window.localStorage.getItem(LAST_TRAJECTORY_RANGE_KEY);
    if (raw === '30') return 30;
    if (raw === 'month') return 'month';
    return 7;
  } catch {
    return 7;
  }
}

function saveRangeMode(mode: TrajectoryRangeMode): void {
  try {
    window.localStorage.setItem(LAST_TRAJECTORY_RANGE_KEY, String(mode));
  } catch {
    // ignore storage quota errors
  }
}

function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1 + delta, 1, 12, 0, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function buildMonthDateList(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number);
  const year = y || 2026;
  const month = m || 1;
  const totalDays = new Date(year, month, 0, 12, 0, 0, 0).getDate();
  const list: string[] = [];
  for (let d = 1; d <= totalDays; d += 1) {
    list.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return list;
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
  const [rangeMode, setRangeMode] = useState<TrajectoryRangeMode>(() => readSavedRangeMode());
  const currentMonthYm = logicalToday.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentMonthYm);
  const [archiveQuery, setArchiveQuery] = useState('');
  const { imeInputProps: archiveImeProps, isImeEvent: isArchiveImeEvent } = useImeGuard();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportScope, setReportScope] = useState<ReportScope>('today');
  const [reportFormat, setReportFormat] = useState<ReportFormat>('markdown');
  const [reportCopied, setReportCopied] = useState(false);
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [showAllHighlights, setShowAllHighlights] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const sharePresence = useAnimatedPresence(shareOpen, 165);
  const rangeDays: 7 | 30 = rangeMode === 7 ? 7 : 30;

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
    if (rangeMode === 'month') {
      dateList.push(...buildMonthDateList(selectedMonth));
    } else {
      for (let i = rangeMode - 1; i >= 0; i -= 1) {
        dateList.push(formatYmd(addDays(todayDate, -i)));
      }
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
  }, [tasks, logicalToday, rolloverHour, todayDate, rangeMode, selectedMonth, isZh, aiActivityCount, aiActivities]);

  const calibration = useMemo(
    () => computeEstimateCalibration(tasks, dateSet, rolloverHour, locale),
    [tasks, dateSet, rolloverHour, locale],
  );

  const reportText = useMemo(
    () =>
      buildWorkReport({
        tasks,
        logicalToday,
        rolloverHour,
        locale,
        scope: reportScope,
        format: reportFormat,
      }),
    [tasks, logicalToday, rolloverHour, locale, reportScope, reportFormat],
  );

  const handleCopyReport = () => {
    void navigator.clipboard?.writeText(reportText).then(() => {
      setReportCopied(true);
      window.setTimeout(() => setReportCopied(false), 1800);
    });
  };

  const activeFilterDate = filterDate && dateSet.has(filterDate) ? filterDate : null;
  const activeFilterBucket = activeFilterDate
    ? buckets.find((b) => b.dateStr === activeFilterDate) ?? null
    : null;

  const filteredHighlights = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (rangeMode === 'month' && q) {
      const now = new Date();
      return tasks
        .filter((t) => !t.deletedAt && t.status === 'completed')
        .filter((t) => {
          const hay = [
            t.title,
            t.notes ?? '',
            ...(t.tags ?? []).map((tg) => `#${tg}`),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
        .map((t) => {
          const ds =
            t.completedAt && !Number.isNaN(Date.parse(t.completedAt))
              ? getLogicalDateString(new Date(t.completedAt), rolloverHour)
              : t.scheduledDate;
          return {
            task: t,
            dateStr: ds,
            elapsedSec: getTaskElapsedSec(t, now),
            sortTime: t.completedAt ? Date.parse(t.completedAt) : parseYmd(ds).getTime(),
          };
        })
        .sort((a, b) => b.sortTime - a.sortTime);
    }
    if (!activeFilterDate) return allHighlights;
    return allHighlights.filter((item) => item.dateStr === activeFilterDate);
  }, [allHighlights, activeFilterDate, archiveQuery, rangeMode, tasks, rolloverHour]);

  const visibleHighlights =
    activeFilterDate || showAllHighlights
      ? filteredHighlights
      : filteredHighlights.slice(0, DEFAULT_VISIBLE_HIGHLIGHTS);

  // Leading empty slots for 30-day / monthly Monday-first calendar alignment
  const monthMatrixLeadingBlanks = useMemo(() => {
    if (rangeMode === 7 || buckets.length === 0) return 0;
    const firstDow = parseYmd(buckets[0].dateStr).getDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7; // 0=Mon..6=Sun
  }, [rangeMode, buckets]);

  const rangeDateSpanLabel = useMemo(() => {
    if (buckets.length === 0) return '';
    return `${buckets[0].shortLabel} – ${buckets[buckets.length - 1].shortLabel}`;
  }, [buckets]);

  const handleRangeChange = (next: TrajectoryRangeMode) => {
    if (next === rangeMode) return;
    setRangeMode(next);
    saveRangeMode(next);
    setShowAllHighlights(false);
    setFilterDate(null);
    if (next !== 'month') {
      setArchiveQuery('');
    }
  };

  const monthTitleLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    if (isZh) return `${y}年${m}月`;
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${names[(m || 1) - 1]} ${y}`;
  }, [selectedMonth, isZh]);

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
      const windowLabelZh = rangeMode === 'month' ? monthTitleLabel : `近 ${rangeMode} 天`;
      const windowLabelEn = rangeMode === 'month' ? monthTitleLabel : `the last ${rangeMode} days`;
      return isZh
        ? `${windowLabelZh}累计专注 ${formatFocusedDuration(totalFocusedSec, locale)}，点亮了 ${totalCompleted} 颗嫩芽。`
        : `${formatFocusedDuration(totalFocusedSec, locale)} focused and ${totalCompleted} ${totalCompleted === 1 ? 'task' : 'tasks'} completed in ${windowLabelEn}.`;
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
      <div className="shrink-0 flex items-center justify-between gap-1.5 px-0.5 pt-0.5">
        <div
          className="inline-flex items-center rounded-lg p-0.5"
          style={{
            backgroundColor: 'var(--fp-card-subtle)',
            border: '1px solid var(--fp-border)',
          }}
        >
          {(
            [
              { id: 7 as const, label: isZh ? '近 7 天' : '7d' },
              { id: 30 as const, label: isZh ? '近 30 天' : '30d' },
              { id: 'month' as const, label: isZh ? '按月' : 'Month' },
            ]
          ).map((opt) => {
            const active = rangeMode === opt.id;
            return (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => handleRangeChange(opt.id)}
                className="rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                  color: active ? 'var(--fp-accent)' : 'var(--fp-text-3)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="toggle-work-report-btn"
            onClick={() => setReportOpen((v) => !v)}
            className="fp-btn-secondary px-2 py-1 text-[11px] whitespace-nowrap"
            style={
              reportOpen
                ? { borderColor: 'var(--fp-accent-border)', color: 'var(--fp-accent)' }
                : undefined
            }
            title={isZh ? '一键复制今日日报 / 本周周报' : 'Copy daily or weekly work report'}
          >
            <FileText className="w-3 h-3" />
            <span>{isZh ? '日报 / 周报' : 'Report'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="fp-btn-secondary px-2 py-1 text-[11px] whitespace-nowrap"
            title={isZh ? '生成微澜回声水彩复盘卡与分享文案' : 'Generate watercolor recap card & caption'}
          >
            <Share2 className="w-3 h-3" />
            <span>{isZh ? '复盘卡' : 'Card'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible One-Click Daily / Weekly Work Report Panel */}
      {reportOpen && (
        <section
          data-testid="work-report-panel"
          className="shrink-0 rounded-2xl border border-[var(--border-default)] bg-[var(--fp-card)] p-2.5 space-y-2 fp-surface-enter"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5 text-[10.5px]">
                {(['today', 'week'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setReportScope(sc)}
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                      reportScope === sc
                        ? 'bg-[var(--fp-card)] text-[var(--fp-text)] shadow-sm'
                        : 'text-[var(--fp-text-3)]'
                    }`}
                  >
                    {sc === 'today' ? (isZh ? '今日日报' : 'Daily') : isZh ? '本周周报' : 'Weekly'}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5 text-[10.5px]">
                {(['markdown', 'plain'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setReportFormat(fmt)}
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                      reportFormat === fmt
                        ? 'bg-[var(--fp-card)] text-[var(--fp-text)] shadow-sm'
                        : 'text-[var(--fp-text-3)]'
                    }`}
                  >
                    {fmt === 'markdown' ? 'Markdown' : isZh ? '纯文本' : 'Plain'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopyReport}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
              >
                {reportCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{reportCopied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-md p-1 text-[var(--fp-text-3)] hover:bg-[var(--fp-card-subtle)]"
                aria-label={isZh ? '收起报告' : 'Close report'}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
          <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 font-mono text-[10.5px] leading-relaxed text-[var(--fp-text)] select-text">
            {reportText}
          </pre>
        </section>
      )}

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
                {isZh ? `活跃 ${activeDays}/${buckets.length} 天` : `${activeDays}/${buckets.length} active d`}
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
                      : `${sproutCount} ${sproutCount === 1 ? 'sprout' : 'sprouts'}`}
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
                  scenePhase={resolvePetScenePhase()}
                  growthStage={resolvePetGrowthStage(totalFocusedSec)}
                  accessory={petDisplay.petAcc}
                  size={40}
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
                {rangeMode === 'month' ? (isZh ? '月度档案' : 'Archive') : isZh ? '微澜节律' : 'Focus Ripples'}
              </span>
              {rangeMode === 'month' ? (
                <span className="inline-flex items-center gap-0.5 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonth((m) => shiftMonthYm(m, -1));
                      setFilterDate(null);
                    }}
                    className="rounded p-0.5 text-[var(--fp-text-2)] hover:bg-[var(--fp-card)]"
                    aria-label={isZh ? '上一月' : 'Previous month'}
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <span className="px-1 font-mono text-[10.5px] tabular-nums text-[var(--fp-text)]">
                    {monthTitleLabel}
                  </span>
                  <button
                    type="button"
                    disabled={selectedMonth >= currentMonthYm}
                    onClick={() => {
                      setSelectedMonth((m) => {
                        const next = shiftMonthYm(m, 1);
                        return next > currentMonthYm ? currentMonthYm : next;
                      });
                      setFilterDate(null);
                    }}
                    className="rounded p-0.5 text-[var(--fp-text-2)] hover:bg-[var(--fp-card)] disabled:opacity-35"
                    aria-label={isZh ? '下一月' : 'Next month'}
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </span>
              ) : (
                <span className="text-[10.5px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
                  {rangeDateSpanLabel}
                </span>
              )}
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

          {rangeMode === 7 ? (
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

        {/* Gentle Estimate vs Actual Pace Calibration Card */}
        {calibration.sampleCount > 0 && (
          <section
            data-testid="estimate-calibration-card"
            className="fp-bento-card rounded-2xl p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
              <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '预估与实际节奏' : 'Estimate vs Actual Pace'}
              </span>
              <span className="font-mono text-[10.5px] tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                {isZh
                  ? `预估 ${calibration.totalEstimatedMin}m · 实际 ${calibration.totalActualMin}m`
                  : `Est ${calibration.totalEstimatedMin}m · Act ${calibration.totalActualMin}m`}
              </span>
            </div>
            <p className="px-0.5 text-[11px] leading-snug" style={{ color: 'var(--fp-text-2)' }}>
              {calibration.message}
            </p>
            <div className="space-y-1.5">
              {calibration.entries.map((entry) => {
                const maxMin = Math.max(entry.estimatedMin, entry.actualMin, 1);
                const estW = Math.max(8, Math.round((entry.estimatedMin / maxMin) * 100));
                const actW = Math.max(8, Math.round((entry.actualMin / maxMin) * 100));
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-1.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium" style={{ color: 'var(--fp-text)' }}>
                        {entry.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
                        {entry.estimatedMin}m → {entry.actualMin}m
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <div className="h-1 w-full rounded-full bg-[var(--fp-border)] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${estW}%`, backgroundColor: 'var(--fp-text-3)', opacity: 0.45 }} />
                      </div>
                      <div className="h-1 w-full rounded-full bg-[var(--fp-border)] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${actW}%`, backgroundColor: 'var(--brand-primary)' }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. Unified Completed Records (Linked with Selected Day Filter & Full Archive Search) */}
        <section className="fp-bento-card rounded-2xl p-2.5 space-y-2">
          {rangeMode === 'month' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--fp-text-3)]" />
              <input
                type="text"
                value={archiveQuery}
                onChange={(e) => setArchiveQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (isArchiveImeEvent(e)) return;
                  if (e.key === 'Escape' && archiveQuery) {
                    e.stopPropagation();
                    setArchiveQuery('');
                  }
                }}
                {...archiveImeProps}
                placeholder={isZh ? '检索全部已完成历史（标题 / 备注 / #标签）…' : 'Search all completed history…'}
                aria-label={isZh ? '检索历史完成记录' : 'Search completed history'}
                className="h-7 w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] pl-6 pr-6 text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:border-[var(--brand-primary)] focus:bg-[var(--fp-card)] focus:outline-none"
              />
              {archiveQuery && (
                <button
                  type="button"
                  onClick={() => setArchiveQuery('')}
                  aria-label={isZh ? '清除检索' : 'Clear search'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--fp-text-3)] hover:bg-[var(--fp-card-hover)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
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
                        <PriorityBadge priority={task.priority} locale={locale} />
                      </div>
                      <TaskMeta
                        className="mt-0.5"
                        items={[
                          {
                            key: 'date',
                            node: <span>{formatHighlightDate(dateStr, task.completedAt)}</span>,
                          },
                          ...(elapsedSec >= 60
                            ? [
                                {
                                  key: 'focus',
                                  node: (
                                    <span style={{ color: 'var(--fp-accent)' }}>
                                      {formatFocusedDuration(elapsedSec, locale)}
                                    </span>
                                  ),
                                },
                              ]
                            : []),
                          ...(subsDone > 0
                            ? [
                                {
                                  key: 'subs',
                                  node: (
                                    <span>
                                      {isZh ? `${subsDone} 步完成` : `${subsDone} steps`}
                                    </span>
                                  ),
                                },
                              ]
                            : []),
                        ]}
                      />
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
