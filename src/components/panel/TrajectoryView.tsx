import React, { useMemo, useState } from 'react';
import { Check, Copy, Flame, Share2, Sparkles } from 'lucide-react';
import type { AiActivityEvent, Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import { formatPriorityBadge } from '../../lib/appearance';
import { getLogicalDateString } from '../../lib/nlp';
import { getTaskElapsedSec } from '../../lib/sorting';
import { formatFocusedDuration, QuietPondIllustration, RippleEchoIllustration, SproutBadge } from '../VisualFeedback';
import { TrajectoryShareModal } from './TrajectoryShareModal';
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
  shortLabel: string;
  weekdayLabel: string;
  completedTasks: Task[];
  focusedSec: number;
  highPriorityDone: number;
  subtasksDone: number;
  intensity: number; // 0..1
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

export const TrajectoryView: React.FC<TrajectoryViewProps> = ({
  tasks,
  logicalToday,
  rolloverHour = 4,
  locale,
  aiActivityCount,
  aiActivities = [],
}) => {
  const isZh = locale === 'zh-CN';
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [selectedDate, setSelectedDate] = useState<string>(logicalToday);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const sharePresence = useAnimatedPresence(shareOpen, 165);

  const todayDate = useMemo(() => parseYmd(logicalToday), [logicalToday]);

  const {
    buckets,
    totalFocusedSec,
    totalCompleted,
    totalSubtasksDone,
    highPriorityDone,
    activeDays,
    streakDays,
    peakWindow,
    aiAssistedCount,
    highlights,
  } = useMemo(() => {
    const now = new Date();
    const dateList: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      dateList.push(formatYmd(addDays(todayDate, -i)));
    }
    const dateSet = new Set(dateList);

    const byDate = new Map<string, { completed: Task[]; focusedSec: number; subsDone: number; hpDone: number }>();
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

      if (!dateSet.has(bucketDate)) continue;
      const entry = byDate.get(bucketDate)!;
      const elapsed = getTaskElapsedSec(tk, now);
      entry.focusedSec += elapsed;

      if (tk.sourceApp && tk.sourceApp !== 'onboarding') {
        aiTasks += 1;
        countedAiTaskIds.add(tk.id);
      }

      if (tk.status === 'completed') {
        entry.completed.push(tk);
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
        shortLabel: `${d.getMonth() + 1}/${d.getDate()}`,
        weekdayLabel: isZh ? WEEKDAYS_ZH[d.getDay()] : WEEKDAYS_EN[d.getDay()],
        completedTasks: entry.completed,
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

    // Gentle streak counting backwards from today (or yesterday if today hasn't started yet)
    let streak = 0;
    for (let i = builtBuckets.length - 1; i >= 0; i -= 1) {
      const b = builtBuckets[i];
      if (b.focusedSec > 0 || b.completedTasks.length > 0) {
        streak += 1;
      } else if (i === builtBuckets.length - 1) {
        // Don't penalize if today hasn't logged yet; check from yesterday
        continue;
      } else {
        break;
      }
    }

    // Peak golden window
    let bestWin: { spec: TimeWindowSpec; share: number } | null = null;
    if (sumDone >= 2) {
      let bestId = '';
      let bestCnt = 0;
      for (const [id, cnt] of windowCounts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestId = id;
        }
      }
      const spec = TIME_WINDOWS.find((w) => w.id === bestId);
      if (spec && bestCnt > 0) {
        bestWin = { spec, share: Math.round((bestCnt / sumDone) * 100) };
      }
    }

    // Highlight completed timeline (newest first, max 12)
    const allCompleted = builtBuckets
      .flatMap((b) =>
        b.completedTasks.map((tk) => ({
          task: tk,
          dateStr: b.dateStr,
          sortTime: tk.completedAt ? Date.parse(tk.completedAt) : parseYmd(b.dateStr).getTime(),
        })),
      )
      .sort((a, b) => b.sortTime - a.sortTime)
      .slice(0, 12);

    const extraAiEvents =
      aiActivities.length > 0
        ? aiActivities.filter((ev) => !ev.taskId || !countedAiTaskIds.has(ev.taskId)).length
        : Math.max(0, aiActivityCount - aiTasks);

    return {
      buckets: builtBuckets,
      totalFocusedSec: sumSec,
      totalCompleted: sumDone,
      totalSubtasksDone: sumSubs,
      highPriorityDone: sumHp,
      activeDays: active,
      streakDays: streak,
      peakWindow: bestWin,
      aiAssistedCount: aiTasks + extraAiEvents,
      highlights: allCompleted,
    };
  }, [tasks, logicalToday, rolloverHour, todayDate, rangeDays, isZh, aiActivityCount, aiActivities]);

  const activeBucket =
    buckets.find((b) => b.dateStr === selectedDate) ?? buckets[buckets.length - 1] ?? null;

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
          ? `你在 ${peakWindow.spec.range}（${peakWindow.spec.labelZh}）产出最稳，完成了 ${peakWindow.share}% 的事项`
          : `Your steadiest flow is ${peakWindow.spec.range} (${peakWindow.share}% of completions)`,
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

  const handleCopyDigest = async () => {
    const titleLine = isZh
      ? `## 微澜专注复盘（近 ${rangeDays} 天 · 截至 ${logicalToday}）`
      : `## RippleDesk Focus Digest (Last ${rangeDays} Days · ${logicalToday})`;
    const summaryLine = isZh
      ? `- 累计专注：**${formatFocusedDuration(totalFocusedSec, locale)}**｜完成事项：**${totalCompleted} 项**（含 ${highPriorityDone} 项高优）｜活跃：**${activeDays} 天**`
      : `- Focused: **${formatFocusedDuration(totalFocusedSec, locale)}** | Completed: **${totalCompleted}** (${highPriorityDone} high-priority) | Active: **${activeDays} days**`;
    const insightLine = isZh ? `- 节律洞察：${echoInsight}` : `- Insight: ${echoInsight}`;
    const itemLines = highlights.slice(0, 8).map((h) => {
      const dur = h.task.actualSec > 0 ? ` (${formatFocusedDuration(h.task.actualSec, locale)})` : '';
      return `- [x] [${h.dateStr}] ${h.task.title}${dur}`;
    });
    const md = [
      titleLine,
      '',
      summaryLine,
      insightLine,
      ...(itemLines.length > 0
        ? ['', isZh ? '### 近期高光完成' : '### Recent Highlights', ...itemLines]
        : []),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(md);
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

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
      highlights: highlights.slice(0, 6).map(({ task, dateStr }) => ({
        title: task.title,
        dateLabel: formatHighlightDate(dateStr, task.completedAt),
        focusedSec: task.actualSec,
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
      highlights,
    ],
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto fp-scroll space-y-2.5 pr-0.5 fp-surface-enter">
      {/* Top Controls: 7d / 30d Range + One-Click Copy Digest */}
      <div className="flex items-center justify-between gap-2 px-0.5">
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
                onClick={() => setRangeDays(days)}
                className="rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors"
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--fp-accent)',
              color: 'var(--fp-on-accent)',
            }}
            title={isZh ? '生成微澜回声图文卡片与配套分享文案' : 'Create visual share card & social caption'}
          >
            <Share2 className="w-3 h-3" />
            <span>{isZh ? '图文分享' : 'Share Card'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyDigest()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: copiedDigest ? 'var(--fp-emerald-soft)' : 'var(--fp-card-subtle)',
              border: `1px solid ${copiedDigest ? 'var(--fp-emerald-border)' : 'var(--fp-border)'}`,
              color: copiedDigest ? 'var(--fp-emerald)' : 'var(--fp-text-2)',
            }}
            title={isZh ? '复制 Markdown 格式的专注复盘与周报摘要' : 'Copy Markdown focus digest'}
          >
            {copiedDigest ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedDigest ? (isZh ? '已复制' : 'Copied') : isZh ? '复盘文本' : 'Digest'}</span>
          </button>
        </div>
      </div>

      {/* 1. Ripple Echo Hero Card (Zero-Anxiety Metrics + Data-Grounded Insight) */}
      <section
        className="fp-bento-card rounded-2xl p-3 space-y-2.5 overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(circle at 12% 14%, var(--fp-accent-soft), transparent 55%), radial-gradient(circle at 88% 86%, var(--fp-emerald-soft), transparent 55%)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12px] font-semibold tracking-tight" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '微澜回声' : 'Ripple Echo'}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh ? '不数断签，只记录每一次向前泛起的涟漪' : 'Every calm ripple forward counts'}
            </div>
          </div>
          <RippleEchoIllustration />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl px-2 py-1.5" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh ? '累计专注' : 'Focused'}
            </div>
            <div
              className="mt-0.5 text-[13px] font-mono font-semibold tabular-nums"
              style={{ color: 'var(--fp-accent)' }}
            >
              {formatFocusedDuration(totalFocusedSec, locale)}
            </div>
          </div>

          <div className="rounded-xl px-2 py-1.5" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh ? '点亮嫩芽' : 'Completed'}
            </div>
            <div
              className="mt-0.5 text-[13px] font-mono font-semibold tabular-nums flex items-center gap-1"
              style={{ color: 'var(--fp-emerald)' }}
            >
              <span>{isZh ? `${totalCompleted} 项` : totalCompleted}</span>
            </div>
          </div>

          <div className="rounded-xl px-2 py-1.5" style={{ backgroundColor: 'var(--fp-card-subtle)' }}>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh ? '微澜节律' : 'Rhythm'}
            </div>
            <div
              className="mt-0.5 text-[13px] font-mono font-semibold tabular-nums flex items-center gap-1"
              style={{ color: 'var(--fp-text)' }}
            >
              {streakDays >= 2 && (
                <Flame className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-amber)' }} />
              )}
              <span>
                {streakDays >= 2
                  ? isZh
                    ? `连 ${streakDays} 天`
                    : `${streakDays}d`
                  : isZh
                    ? `${activeDays} 天`
                    : `${activeDays}d`}
              </span>
            </div>
          </div>
        </div>

        {/* Warm "Ripple Echo" Insight */}
        <div
          className="rounded-xl px-2.5 py-2 flex items-start gap-2 text-[11px] leading-relaxed"
          style={{
            backgroundColor: 'var(--fp-card)',
            border: '1px solid var(--fp-border)',
            color: 'var(--fp-text-2)',
          }}
        >
          <Sparkles
            className="w-3.5 h-3.5 mt-0.5 shrink-0"
            style={{ color: 'var(--fp-accent)' }}
          />
          <span>{echoInsight}</span>
        </div>
      </section>

      {/* 2. Interactive Ripple Rhythm Strip (7-Day Luminous Drops or 30-Day Ripple Matrix) */}
      <section className="fp-bento-card rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
            {isZh ? '微澜节律' : 'Focus Ripples'}
          </span>
          <span className="text-[10px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
            {isZh ? '点击任意一天查看当天成果' : 'Tap any day to inspect'}
          </span>
        </div>

        {rangeDays === 7 ? (
          <div className="grid grid-cols-7 gap-1 pt-0.5">
            {buckets.map((b) => {
              const isSelected = activeBucket?.dateStr === b.dateStr;
              const isToday = b.dateStr === logicalToday;
              const orbSize = b.intensity === 0 ? 10 : Math.round(14 + b.intensity * 14);
              return (
                <button
                  key={b.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(b.dateStr)}
                  className="flex flex-col items-center gap-1 rounded-xl py-1.5 transition-all"
                  style={{
                    backgroundColor: isSelected ? 'var(--fp-accent-soft)' : 'transparent',
                    border: `1px solid ${isSelected ? 'var(--fp-accent-border)' : 'transparent'}`,
                  }}
                >
                  <div className="h-7 flex items-center justify-center">
                    <span
                      className="rounded-full transition-all duration-300"
                      style={{
                        width: `${orbSize}px`,
                        height: `${orbSize}px`,
                        backgroundColor:
                          b.intensity === 0 ? 'var(--fp-border-strong)' : 'var(--fp-accent)',
                        opacity: b.intensity === 0 ? 0.4 : 0.38 + b.intensity * 0.62,
                        boxShadow:
                          b.intensity > 0.35
                            ? `0 0 ${Math.round(6 + b.intensity * 10)}px var(--fp-accent-border)`
                            : 'none',
                      }}
                    />
                  </div>
                  <span
                    className="text-[10px] font-medium"
                    style={{ color: isToday ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                  >
                    {isToday ? (isZh ? '今' : 'Now') : b.weekdayLabel}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-10 gap-1.5 pt-0.5">
            {buckets.map((b) => {
              const isSelected = activeBucket?.dateStr === b.dateStr;
              return (
                <button
                  key={b.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(b.dateStr)}
                  className="h-5 rounded-md transition-all"
                  style={{
                    backgroundColor:
                      b.intensity === 0 ? 'var(--fp-card-subtle)' : 'var(--fp-accent)',
                    opacity: b.intensity === 0 ? 0.65 : 0.25 + b.intensity * 0.75,
                    outline: isSelected ? '1.5px solid var(--fp-text)' : 'none',
                  }}
                  title={`${b.shortLabel} · ${formatFocusedDuration(b.focusedSec, locale)} · ${b.completedTasks.length}`}
                />
              );
            })}
          </div>
        )}

        {/* Selected Day Drill-down */}
        {activeBucket && (
          <div
            className="rounded-xl px-2.5 py-2 space-y-1 text-[11px]"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
                {activeBucket.dateStr === logicalToday
                  ? isZh
                    ? `今天 (${activeBucket.shortLabel})`
                    : `Today (${activeBucket.shortLabel})`
                  : `${activeBucket.shortLabel} (${isZh ? '周' + activeBucket.weekdayLabel : activeBucket.weekdayLabel})`}
              </span>
              <span className="font-mono text-[10.5px]" style={{ color: 'var(--fp-accent)' }}>
                {formatFocusedDuration(activeBucket.focusedSec, locale)} ·{' '}
                {isZh
                  ? `完成 ${activeBucket.completedTasks.length} 项`
                  : `${activeBucket.completedTasks.length} done`}
              </span>
            </div>
            {activeBucket.completedTasks.length > 0 ? (
              <div className="space-y-0.5 pt-0.5">
                {activeBucket.completedTasks.slice(0, 3).map((tk) => (
                  <div key={tk.id} className="flex items-center gap-1.5 text-[10.5px]">
                    <SproutBadge size={12} />
                    <span className="truncate" style={{ color: 'var(--fp-text-2)' }}>
                      {tk.title}
                    </span>
                  </div>
                ))}
                {activeBucket.completedTasks.length > 3 && (
                  <div className="text-[10px] pl-4" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh
                      ? `还有 ${activeBucket.completedTasks.length - 3} 项已完成`
                      : `+${activeBucket.completedTasks.length - 3} more`}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '这一天静静留白，未记录完成事项' : 'A quiet day with no completed tasks'}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Highlight Moments Timeline */}
      <section className="fp-bento-card rounded-2xl p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium" style={{ color: 'var(--fp-text)' }}>
            {isZh ? '高光时刻' : 'Highlight Moments'}
          </span>
          <span className="text-[10px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
            {isZh ? `共 ${highlights.length} 条记录` : `${highlights.length} moments`}
          </span>
        </div>

        {highlights.length === 0 ? (
          <div
            className="py-3 flex flex-col items-center justify-center gap-1.5 text-center text-[11px]"
            style={{ color: 'var(--fp-text-3)' }}
          >
            <QuietPondIllustration />
            <span>{isZh ? '完成任务后，这里会沉淀你的每一步成果' : 'Your completed milestones will gather here'}</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {highlights.map(({ task, dateStr }) => {
              const subsDone = task.subtasks.filter((s) => s.completed).length;
              return (
                <div
                  key={task.id}
                  className="flex items-start gap-2 rounded-xl px-2 py-1.5"
                  style={{
                    backgroundColor: 'var(--fp-card-subtle)',
                    border: '1px solid var(--fp-border)',
                  }}
                >
                  <span className="mt-0.5 shrink-0">
                    <SproutBadge size={15} />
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
                            className="shrink-0 rounded px-1 py-[1px] text-[9px] font-mono font-medium"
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
                      className="mt-0.5 flex items-center gap-2 text-[10px] font-mono"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      <span>{formatHighlightDate(dateStr, task.completedAt)}</span>
                      {task.actualSec >= 60 && (
                        <span style={{ color: 'var(--fp-accent)' }}>
                          {formatFocusedDuration(task.actualSec, locale)}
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
          </div>
        )}
      </section>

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
