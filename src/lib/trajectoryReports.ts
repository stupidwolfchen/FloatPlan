import type { Task } from '../types';
import type { ResolvedLocale } from './i18n';
import { getLogicalDateString } from './nlp';
import { getTaskElapsedSec } from './sorting';

export type ReportScope = 'today' | 'week';
export type ReportFormat = 'plain' | 'markdown';

export interface CalibratedTaskEntry {
  id: string;
  title: string;
  estimatedMin: number;
  actualMin: number;
  deltaPct: number;
}

export interface EstimateCalibrationSummary {
  sampleCount: number;
  totalEstimatedMin: number;
  totalActualMin: number;
  avgDeltaPct: number;
  tone: 'aligned' | 'over' | 'under';
  message: string;
  entries: CalibratedTaskEntry[];
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function formatYmd(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDurationShort(sec: number, locale: ResolvedLocale): string {
  const mins = Math.max(0, Math.round(sec / 60));
  if (mins === 0) return locale === 'en' ? '0m' : '0 分钟';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (locale === 'en') {
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  }
  if (h === 0) return `${m} 分钟`;
  if (m === 0) return `${h} 小时`;
  return `${h} 小时 ${m} 分钟`;
}

function getWeekDateSet(logicalToday: string): { dates: string[]; start: string; end: string } {
  const today = parseYmd(logicalToday);
  const mondayOffset = (today.getDay() + 6) % 7;
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset + i, 12, 0, 0, 0);
    dates.push(formatYmd(dt));
  }
  return { dates, start: dates[0], end: dates[6] };
}

function getTaskBucketDate(task: Task, rolloverHour: number): string {
  if (task.status === 'completed' && task.completedAt) {
    const dt = new Date(task.completedAt);
    if (!Number.isNaN(dt.getTime())) {
      return getLogicalDateString(dt, rolloverHour);
    }
  }
  return task.scheduledDate;
}

function formatTagsInline(task: Task): string {
  const tags = (task.tags ?? []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean);
  if (tags.length === 0) return '';
  return ` ${tags.map((t) => `#${t}`).join(' ')}`;
}

export function buildWorkReport(params: {
  tasks: Task[];
  logicalToday: string;
  rolloverHour?: number;
  locale: ResolvedLocale;
  scope: ReportScope;
  format: ReportFormat;
}): string {
  const { tasks, logicalToday, rolloverHour = 4, locale, scope, format } = params;
  const isZh = locale === 'zh-CN';
  const now = new Date();

  const weekInfo = getWeekDateSet(logicalToday);
  const dateSet = new Set(scope === 'today' ? [logicalToday] : weekInfo.dates);
  const activeTasks = tasks.filter((t) => !t.deletedAt && t.status !== 'abandoned');

  const completed = activeTasks
    .filter((t) => t.status === 'completed' && dateSet.has(getTaskBucketDate(t, rolloverHour)))
    .sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? ''));

  const pendingToday = activeTasks.filter(
    (t) => t.status === 'pending' && t.scheduledDate === logicalToday,
  );

  const focusedSec = activeTasks
    .filter((t) => dateSet.has(getTaskBucketDate(t, rolloverHour)))
    .reduce((sum, t) => sum + getTaskElapsedSec(t, now), 0);

  const focusStr = formatDurationShort(focusedSec, locale);
  const topHighlights = [...completed]
    .sort((a, b) => getTaskElapsedSec(b, now) - getTaskElapsedSec(a, now))
    .slice(0, 3);

  const lines: string[] = [];

  if (scope === 'today') {
    if (format === 'markdown') {
      lines.push(isZh ? `## 工作日报 (${logicalToday})` : `## Daily Report (${logicalToday})`);
      lines.push(
        isZh
          ? `- 专注时长：${focusStr} | 已完成：${completed.length} 项`
          : `- Focused: ${focusStr} | Completed: ${completed.length}`,
      );
      lines.push('');
      lines.push(isZh ? '### 已完成' : '### Completed');
      if (completed.length === 0) {
        lines.push(isZh ? '- 暂无已完成事项' : '- None yet');
      } else {
        for (const t of completed) {
          const elapsed = getTaskElapsedSec(t, now);
          const durPart = elapsed >= 60 ? ` (${formatDurationShort(elapsed, locale)})` : '';
          lines.push(`- [x] ${t.title}${durPart}${formatTagsInline(t)}`);
        }
      }
      lines.push('');
      lines.push(isZh ? '### 待推进 / 明日跟进' : '### Pending / Next');
      if (pendingToday.length === 0) {
        lines.push(isZh ? '- 今日计划已全部收尾' : '- All planned tasks wrapped up');
      } else {
        for (const t of pendingToday) {
          const estPart =
            t.estimatedMin && t.estimatedMin > 0
              ? ` (${formatDurationShort(t.estimatedMin * 60, locale)})`
              : '';
          lines.push(`- [ ] ${t.title}${estPart}${formatTagsInline(t)}`);
        }
      }
    } else {
      lines.push(isZh ? `工作日报 (${logicalToday})` : `Daily Report (${logicalToday})`);
      lines.push(
        isZh
          ? `累计专注：${focusStr}，完成 ${completed.length} 项`
          : `Focused: ${focusStr}, completed ${completed.length}`,
      );
      lines.push('');
      lines.push(isZh ? '已完成：' : 'Completed:');
      if (completed.length === 0) {
        lines.push(isZh ? '- 暂无已完成事项' : '- None yet');
      } else {
        completed.forEach((t, idx) => {
          const elapsed = getTaskElapsedSec(t, now);
          const durPart = elapsed >= 60 ? ` (${formatDurationShort(elapsed, locale)})` : '';
          lines.push(`${idx + 1}. ${t.title}${durPart}${formatTagsInline(t)}`);
        });
      }
      lines.push('');
      lines.push(isZh ? '待推进：' : 'Next up:');
      if (pendingToday.length === 0) {
        lines.push(isZh ? '- 今日计划已全部收尾' : '- All planned tasks wrapped up');
      } else {
        pendingToday.forEach((t, idx) => {
          const estPart =
            t.estimatedMin && t.estimatedMin > 0
              ? ` (${formatDurationShort(t.estimatedMin * 60, locale)})`
              : '';
          lines.push(`${idx + 1}. ${t.title}${estPart}${formatTagsInline(t)}`);
        });
      }
    }
  } else {
    const rangeLabel = `${weekInfo.start.slice(5)} – ${weekInfo.end.slice(5)}`;
    if (format === 'markdown') {
      lines.push(isZh ? `## 工作周报 (${rangeLabel})` : `## Weekly Report (${rangeLabel})`);
      lines.push(
        isZh
          ? `- 本周专注：${focusStr} | 已完成：${completed.length} 项`
          : `- Focused: ${focusStr} | Completed: ${completed.length}`,
      );
      lines.push('');
      lines.push(isZh ? '### 重点成果' : '### Highlights');
      if (topHighlights.length === 0) {
        lines.push(isZh ? '- 本周暂无已完成事项' : '- No completed items this week');
      } else {
        for (const t of topHighlights) {
          const elapsed = getTaskElapsedSec(t, now);
          const durPart = elapsed >= 60 ? ` (${formatDurationShort(elapsed, locale)})` : '';
          lines.push(`- [x] ${t.title}${durPart}${formatTagsInline(t)}`);
        }
      }
      if (completed.length > topHighlights.length) {
        lines.push('');
        lines.push(isZh ? '### 全部完成清单' : '### All Completed');
        for (const t of completed) {
          const bucket = getTaskBucketDate(t, rolloverHour).slice(5);
          lines.push(`- [x] [${bucket}] ${t.title}${formatTagsInline(t)}`);
        }
      }
    } else {
      lines.push(isZh ? `工作周报 (${rangeLabel})` : `Weekly Report (${rangeLabel})`);
      lines.push(
        isZh
          ? `本周累计专注：${focusStr}，共完成 ${completed.length} 项`
          : `Focused: ${focusStr}, completed ${completed.length}`,
      );
      lines.push('');
      lines.push(isZh ? '重点成果：' : 'Highlights:');
      if (topHighlights.length === 0) {
        lines.push(isZh ? '- 本周暂无已完成事项' : '- No completed items this week');
      } else {
        topHighlights.forEach((t, idx) => {
          const elapsed = getTaskElapsedSec(t, now);
          const durPart = elapsed >= 60 ? ` (${formatDurationShort(elapsed, locale)})` : '';
          lines.push(`${idx + 1}. ${t.title}${durPart}${formatTagsInline(t)}`);
        });
      }
      if (completed.length > topHighlights.length) {
        lines.push('');
        lines.push(isZh ? '全部完成清单：' : 'All completed:');
        completed.forEach((t, idx) => {
          const bucket = getTaskBucketDate(t, rolloverHour).slice(5);
          lines.push(`${idx + 1}. [${bucket}] ${t.title}${formatTagsInline(t)}`);
        });
      }
    }
  }

  return lines.join('\n');
}

export function computeEstimateCalibration(
  tasks: Task[],
  dateSet: Set<string>,
  rolloverHour: number,
  locale: ResolvedLocale,
): EstimateCalibrationSummary {
  const isZh = locale === 'zh-CN';
  const now = new Date();
  const matched: CalibratedTaskEntry[] = [];
  let totalEstimatedMin = 0;
  let totalActualMin = 0;

  for (const t of tasks) {
    if (t.deletedAt || t.status !== 'completed') continue;
    const estMin = t.estimatedMin ?? 0;
    if (estMin <= 0) continue;
    const actualSec = getTaskElapsedSec(t, now);
    if (actualSec < 60) continue;
    const bucket = getTaskBucketDate(t, rolloverHour);
    if (!dateSet.has(bucket)) continue;

    const actualMin = Math.round(actualSec / 60);
    const deltaPct = Math.round(((actualMin - estMin) / estMin) * 100);
    totalEstimatedMin += estMin;
    totalActualMin += actualMin;
    matched.push({
      id: t.id,
      title: t.title,
      estimatedMin: estMin,
      actualMin,
      deltaPct,
    });
  }

  const avgDeltaPct =
    totalEstimatedMin > 0
      ? Math.round(((totalActualMin - totalEstimatedMin) / totalEstimatedMin) * 100)
      : 0;

  let tone: EstimateCalibrationSummary['tone'] = 'aligned';
  let message = isZh ? '暂无足够耗时样本，继续记录即可观察节奏。' : 'Keep tracking to see your natural pace.';

  if (matched.length > 0) {
    if (Math.abs(avgDeltaPct) <= 15) {
      tone = 'aligned';
      message = isZh
        ? '你的时间预估与实际节奏非常贴合，稳健推进即可。'
        : 'Your estimates closely match your real pace — steady rhythm.';
    } else if (avgDeltaPct > 15) {
      tone = 'over';
      message = isZh
        ? `实际耗时比预估平均多 ${avgDeltaPct}%，排期时可轻柔留一点缓冲。`
        : `Actual time ran about ${avgDeltaPct}% above estimate — a small buffer may feel calmer.`;
    } else {
      tone = 'under';
      message = isZh
        ? `实际完成比预估快了约 ${Math.abs(avgDeltaPct)}%，节奏比预期更轻盈。`
        : `You finished about ${Math.abs(avgDeltaPct)}% faster than estimated — smooth flow.`;
    }
  }

  return {
    sampleCount: matched.length,
    totalEstimatedMin,
    totalActualMin,
    avgDeltaPct,
    tone,
    message,
    entries: matched.slice(0, 3),
  };
}
