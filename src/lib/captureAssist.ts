import type { Priority, RecurrenceRule, Task } from '../types';
import type { ResolvedLocale } from './i18n';
import type { ParsedTaskDraft } from './nlp';
import { formatRecurrenceLabel } from './recurrence';

const ZH_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseYmd(ymd: string): Date | null {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function dayDiffYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function formatFriendlyDate(ymd: string, logicalToday: string, locale: ResolvedLocale): string {
  const dt = parseYmd(ymd);
  if (!dt) return ymd;
  const diff = dayDiffYmd(logicalToday, ymd);
  const isZh = locale === 'zh-CN';
  const wd = isZh ? ZH_WEEKDAYS[dt.getDay()] : EN_WEEKDAYS[dt.getDay()];
  if (diff === 0) return isZh ? `今天${wd}` : `Today ${wd}`;
  if (diff === 1) return isZh ? `明天${wd}` : `Tomorrow ${wd}`;
  if (diff === 2) return isZh ? `后天${wd}` : `${ymd.slice(5)} ${wd}`;
  return `${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${wd}`;
}

function formatDurationText(mins: number, locale: ResolvedLocale): string {
  const isZh = locale === 'zh-CN';
  if (mins >= 60 && mins % 60 === 0) {
    const hrs = mins / 60;
    return isZh ? `约 ${hrs} 小时` : `~${hrs}h`;
  }
  return isZh ? `约 ${mins} 分钟` : `~${mins} min`;
}

function formatHoursDecimal(mins: number): string {
  const hrs = mins / 60;
  return Number.isInteger(hrs) ? `${hrs}` : hrs.toFixed(1).replace(/\.0$/, '');
}

function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = hhmm.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatMinutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function extractLocalYmd(iso: string): string | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate(),
  ).padStart(2, '0')}`;
}

export interface EffectivePlacementFields {
  title: string;
  scheduledDate: string;
  priority: Priority;
  estimatedMin: number | null;
  recurrence: RecurrenceRule | null;
  timeDisplay: string | null;
  hasExplicitDate: boolean;
  hasExplicitTime: boolean;
  hasExplicitPriority: boolean;
}

/**
 * Builds the calm one-sentence placement preview shown inside quick-capture overlays
 * and reused in the post-submit undo toast (#58).
 */
export function buildPlacementSummary(
  draft: Pick<ParsedTaskDraft, 'tokens' | 'estimatedMin'>,
  effective: EffectivePlacementFields,
  logicalToday: string,
  locale: ResolvedLocale,
): string {
  const isZh = locale === 'zh-CN';
  const cleanTitle = effective.title.trim() || (isZh ? '未命名任务' : 'Untitled task');
  const hasAnySignal =
    effective.hasExplicitDate ||
    effective.hasExplicitTime ||
    effective.hasExplicitPriority ||
    Boolean(effective.estimatedMin) ||
    Boolean(effective.recurrence) ||
    effective.scheduledDate !== logicalToday ||
    draft.tokens.length > 0;

  if (!hasAnySignal) {
    return isZh ? `将记到今天 · 做「${cleanTitle}」` : `Will add to Today · "${cleanTitle}"`;
  }

  const parts: string[] = [];
  parts.push(formatFriendlyDate(effective.scheduledDate, logicalToday, locale));
  if (effective.timeDisplay) {
    const cleanedTimeDisplay = effective.timeDisplay
      .replace(/^(?:今天|今日|明天|明日|后天|大后天|today|tomorrow)\s+/i, '')
      .trim();
    if (cleanedTimeDisplay) {
      parts.push(cleanedTimeDisplay);
    }
  }
  if (effective.recurrence) {
    parts.push(formatRecurrenceLabel(effective.recurrence, locale));
  }
  parts.push(isZh ? `做「${cleanTitle}」` : `"${cleanTitle}"`);
  if (effective.estimatedMin && effective.estimatedMin > 0) {
    parts.push(formatDurationText(effective.estimatedMin, locale));
  }
  parts.push(effective.priority);
  return parts.join(' · ');
}

export interface ScheduleAnalysisResult {
  dayScheduledMin: number;
  dayScheduledHoursText: string;
  conflict: {
    taskTitle: string;
    taskTimeLabel: string;
    suggestedSlotStart: string;
    suggestedSlotEnd: string;
    message: string;
    buttonLabel: string;
  } | null;
  freeSlotSuggestion: {
    startTime: string;
    endTime: string;
    label: string;
  } | null;
}

interface TimeInterval {
  start: number;
  end: number;
  task: Task;
}

function getTaskIntervalOnDate(task: Task, targetDate: string): TimeInterval | null {
  const dur = task.estimatedMin && task.estimatedMin > 0 ? task.estimatedMin : 30;
  if (task.startAt && task.dueAt) {
    const s = new Date(task.startAt);
    const e = new Date(task.dueAt);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && extractLocalYmd(task.startAt) === targetDate) {
      const startMin = s.getHours() * 60 + s.getMinutes();
      const endMin = Math.max(startMin + 15, e.getHours() * 60 + e.getMinutes());
      return { start: startMin, end: Math.min(24 * 60, endMin), task };
    }
  }
  if (task.startAt && extractLocalYmd(task.startAt) === targetDate) {
    const s = new Date(task.startAt);
    if (!Number.isNaN(s.getTime())) {
      const startMin = s.getHours() * 60 + s.getMinutes();
      return { start: startMin, end: Math.min(24 * 60, startMin + dur), task };
    }
  }
  if (task.dueAt && extractLocalYmd(task.dueAt) === targetDate) {
    const e = new Date(task.dueAt);
    if (!Number.isNaN(e.getTime())) {
      const endMin = e.getHours() * 60 + e.getMinutes();
      return { start: Math.max(0, endMin - dur), end: endMin, task };
    }
  }
  return null;
}

function findNextFreeSlot(
  busy: TimeInterval[],
  earliestMin: number,
  latestMin: number,
  durationMin: number,
): { start: number; end: number } | null {
  const sorted = [...busy].sort((a, b) => a.start - b.start);
  const roundedStart = Math.max(earliestMin, Math.ceil(earliestMin / 30) * 30);
  let cursor = roundedStart;

  for (const iv of sorted) {
    if (iv.end <= cursor) continue;
    if (iv.start - cursor >= durationMin) {
      return { start: cursor, end: cursor + durationMin };
    }
    if (iv.end > cursor) {
      cursor = Math.ceil(iv.end / 15) * 15;
    }
    if (cursor + durationMin > latestMin) return null;
  }

  if (cursor + durationMin <= latestMin) {
    return { start: cursor, end: cursor + durationMin };
  }
  return null;
}

/**
 * Analyzes scheduling conflicts and daily load to suggest calm free slots (#58).
 * - When explicit time is provided: checks overlaps and proposes the next free slot.
 * - When no time is provided: only suggests a free slot when the day already has
 *   scheduled tasks or meets the load threshold.
 */
function resolveSemanticPeriodWindow(
  ambiguousTimeRaw?: string | null,
): { start: number; end: number } | null {
  const kw = (ambiguousTimeRaw ?? '').trim().toLowerCase();
  if (!kw) return null;
  if (kw === '早上' || kw === 'morning') return { start: 8 * 60, end: 11 * 60 + 30 };
  if (kw === '上午') return { start: 9 * 60, end: 12 * 60 };
  if (kw === '中午') return { start: 12 * 60, end: 14 * 60 };
  if (kw === '下午' || kw === 'afternoon') return { start: 14 * 60, end: 17 * 60 + 30 };
  if (kw === '傍晚') return { start: 18 * 60, end: 20 * 60 + 30 };
  if (kw === '晚上' || kw === 'evening' || kw === 'tonight') return { start: 19 * 60, end: 22 * 60 + 30 };
  return null;
}

export function analyzeScheduleConflictAndLoad(params: {
  targetDate: string;
  startTime?: string | null;
  dueTime?: string | null;
  estimatedMin?: number | null;
  ambiguousTimeRaw?: string | null;
  existingTasks: Task[];
  dailyCapacityMin: number;
  logicalToday: string;
  now?: Date;
  locale: ResolvedLocale;
}): ScheduleAnalysisResult {
  const {
    targetDate,
    startTime,
    dueTime,
    estimatedMin,
    ambiguousTimeRaw,
    existingTasks,
    dailyCapacityMin,
    logicalToday,
    now = new Date(),
    locale,
  } = params;
  const isZh = locale === 'zh-CN';
  const dayTasks = existingTasks.filter(
    (t) =>
      !t.deletedAt &&
      t.status === 'pending' &&
      (t.scheduledDate === targetDate || getTaskIntervalOnDate(t, targetDate) !== null),
  );

  const dayScheduledMin = dayTasks.reduce(
    (sum, t) => sum + (t.estimatedMin && t.estimatedMin > 0 ? t.estimatedMin : 30),
    0,
  );
  const dayScheduledHoursText = isZh
    ? `${formatHoursDecimal(dayScheduledMin)} 小时`
    : `${formatHoursDecimal(dayScheduledMin)}h`;

  const busyIntervals: TimeInterval[] = [];
  for (const t of dayTasks) {
    const iv = getTaskIntervalOnDate(t, targetDate);
    if (iv) busyIntervals.push(iv);
  }

  const reqDuration = estimatedMin && estimatedMin > 0 ? estimatedMin : 30;
  const sMin = parseTimeToMinutes(startTime);
  const dMin = parseTimeToMinutes(dueTime);

  const hasRequestedTime = sMin !== null || dMin !== null;
  if (hasRequestedTime) {
    // Use half-open [start, start + dur) for single-time entries so adjacent tasks
    // (e.g. existing deadline 16:30 [15:45, 16:30) vs new task 16:30 [16:30, 17:00)) never collide (#96).
    const reqStart = sMin !== null ? sMin : (dMin ?? 0);
    const reqEnd =
      sMin !== null && dMin !== null && dMin > sMin
        ? dMin
        : Math.min(24 * 60, reqStart + reqDuration);

    const overlapping = busyIntervals.find(
      (iv) => reqStart < iv.end && reqEnd > iv.start,
    );
    if (!overlapping) {
      return {
        dayScheduledMin,
        dayScheduledHoursText,
        conflict: null,
        freeSlotSuggestion: null,
      };
    }

    // Strictly exclude the originally requested interval from alternative slot suggestions (#96)
    const busyPlusRequested: TimeInterval[] = [
      ...busyIntervals,
      { start: reqStart, end: reqEnd, task: overlapping.task },
    ];
    const slot =
      findNextFreeSlot(busyPlusRequested, Math.max(510, overlapping.end, reqEnd), 22 * 60, reqDuration) ??
      findNextFreeSlot(busyPlusRequested, 9 * 60, 22 * 60, reqDuration);

    const taskTimeLabel = formatMinutesToHHmm(overlapping.start);
    const suggestedStart = slot ? formatMinutesToHHmm(slot.start) : formatMinutesToHHmm(Math.min(22 * 60 - reqDuration, overlapping.end));
    const suggestedEnd = slot ? formatMinutesToHHmm(slot.end) : formatMinutesToHHmm(Math.min(22 * 60, overlapping.end + reqDuration));

    const message = isZh
      ? `${taskTimeLabel} 已有「${overlapping.task.title}」，当天已排 ${dayScheduledHoursText}。`
      : `${taskTimeLabel} overlaps "${overlapping.task.title}" (${dayScheduledHoursText} scheduled).`;
    const buttonLabel = isZh ? `挪到 ${suggestedStart} 空档` : `Move to ${suggestedStart}`;

    return {
      dayScheduledMin,
      dayScheduledHoursText,
      conflict: {
        taskTitle: overlapping.task.title,
        taskTimeLabel,
        suggestedSlotStart: suggestedStart,
        suggestedSlotEnd: suggestedEnd,
        message,
        buttonLabel,
      },
      freeSlotSuggestion: null,
    };
  }

  // No explicit time: only suggest a free slot when the day already has scheduled items or notable load
  const loadThreshold = Math.min(180, Math.max(60, Math.round(dailyCapacityMin * 0.5)));
  const shouldSuggest = busyIntervals.length > 0 || dayScheduledMin >= loadThreshold;
  if (!shouldSuggest) {
    return {
      dayScheduledMin,
      dayScheduledHoursText,
      conflict: null,
      freeSlotSuggestion: null,
    };
  }

  const isToday = targetDate === logicalToday;
  const periodWin = resolveSemanticPeriodWindow(ambiguousTimeRaw);
  const nowFloor = now.getHours() * 60 + now.getMinutes() + 15;
  const earliest = periodWin
    ? Math.max(periodWin.start, isToday ? nowFloor : periodWin.start)
    : isToday
      ? Math.max(9 * 60, nowFloor)
      : 9 * 60;
  const latest = periodWin ? periodWin.end : 21 * 60;
  const freeSlot = findNextFreeSlot(busyIntervals, earliest, latest, reqDuration);
  if (!freeSlot) {
    return {
      dayScheduledMin,
      dayScheduledHoursText,
      conflict: null,
      freeSlotSuggestion: null,
    };
  }

  const startStr = formatMinutesToHHmm(freeSlot.start);
  const endStr = formatMinutesToHHmm(freeSlot.end);
  return {
    dayScheduledMin,
    dayScheduledHoursText,
    conflict: null,
    freeSlotSuggestion: {
      startTime: startStr,
      endTime: endStr,
      label: isZh
        ? `建议空档 ${startStr} · 已排 ${dayScheduledHoursText}`
        : `Free slot ${startStr} · ${dayScheduledHoursText} planned`,
    },
  };
}
