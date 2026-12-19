import type { Priority, Task, TaskStatus } from '../types';
import type { ResolvedLocale } from './i18n';

export interface TimelineTick {
  taskId: string;
  title: string;
  priority: Priority;
  pct: number;
  startMin: number;
  timeLabel: string;
  status: TaskStatus;
  isFocused: boolean;
  isFuture: boolean;
}

export interface MiniScheduleItem {
  taskId: string;
  title: string;
  priority: Priority;
  status: TaskStatus;
  isFocused: boolean;
  timeLabel: string | null;
  estimatedMin: number | null;
  sortKey: number;
}

export interface DayTimelineModel {
  startMin: number;
  endMin: number;
  nowMin: number;
  startLabel: string;
  endLabel: string;
  nowLabel: string;
  nowPct: number;
  petTimelinePct: number;
  ticks: TimelineTick[];
  miniSchedule: MiniScheduleItem[];
}

export interface DndEventDigest {
  aiCompleted: number;
  aiNeedsApproval: number;
  aiFailed: number;
  taskReminders: number;
}

export const DEFAULT_TIMELINE_START_MIN = 8 * 60; // 08:00
export const DEFAULT_TIMELINE_END_MIN = 22 * 60; // 22:00
const CAPSULE_PET_MIN_PCT = 14;
const CAPSULE_PET_MAX_PCT = 86;

function formatLocalDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function resolveTaskAnchorMinuteOnDate(task: Task, targetYmd: string): number | null {
  const pick = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return null;
    if (formatLocalDateYmd(dt) !== targetYmd) return null;
    return dt.getHours() * 60 + dt.getMinutes();
  };
  return pick(task.startAt) ?? pick(task.dueAt);
}

const PRIORITY_ORDER: Record<Priority, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

/**
 * Computes the day timeline model for FocusCapsule's bottom 3px rail,
 * time-linked pet position, and expandable mini-schedule popover.
 */
export function computeDayTimeline(
  tasks: Task[],
  now: Date,
  logicalToday: string,
): DayTimelineModel {
  const relevantTasks = tasks.filter(
    (t) =>
      !t.deletedAt &&
      t.status !== 'abandoned' &&
      (t.scheduledDate === logicalToday ||
        resolveTaskAnchorMinuteOnDate(t, logicalToday) !== null ||
        t.isFocused),
  );

  // Deduplicate by id in case callers merge focused + today lists.
  const dedupedMap = new Map<string, Task>();
  for (const t of relevantTasks) {
    dedupedMap.set(t.id, t);
  }
  const uniqueTasks = Array.from(dedupedMap.values());

  let startMin = DEFAULT_TIMELINE_START_MIN;
  let endMin = DEFAULT_TIMELINE_END_MIN;

  const anchored: Array<{ task: Task; minute: number }> = [];
  for (const task of uniqueTasks) {
    const minute = resolveTaskAnchorMinuteOnDate(task, logicalToday);
    if (minute !== null) {
      anchored.push({ task, minute });
      if (minute < startMin) {
        startMin = Math.max(0, Math.floor(minute / 60) * 60);
      }
      if (minute > endMin) {
        endMin = Math.min(24 * 60, Math.ceil(minute / 60) * 60);
      }
    }
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (endMin <= startMin) {
    startMin = DEFAULT_TIMELINE_START_MIN;
    endMin = DEFAULT_TIMELINE_END_MIN;
  }

  const span = endMin - startMin;
  const toPct = (minute: number): number => {
    const raw = ((minute - startMin) / span) * 100;
    return Math.max(0, Math.min(100, Number(raw.toFixed(2))));
  };

  const nowPct = toPct(nowMin);
  const petTimelinePct = Number(
    (
      CAPSULE_PET_MIN_PCT +
      (nowPct / 100) * (CAPSULE_PET_MAX_PCT - CAPSULE_PET_MIN_PCT)
    ).toFixed(2),
  );

  const ticks: TimelineTick[] = anchored
    .map(({ task, minute }) => ({
      taskId: task.id,
      title: task.title,
      priority: task.priority,
      pct: toPct(minute),
      startMin: minute,
      timeLabel: formatHHmm(minute),
      status: task.status,
      isFocused: task.isFocused,
      isFuture: task.status === 'pending' && minute > nowMin,
    }))
    .sort((a, b) => a.startMin - b.startMin);

  const miniSchedule: MiniScheduleItem[] = uniqueTasks
    .map((task) => {
      const minute = resolveTaskAnchorMinuteOnDate(task, logicalToday);
      // Chronological order (#97): timed tasks ascending by start/due minute first,
      // then untimed tasks below ordered by focus state and priority.
      const hasTime = minute !== null;
      const sortKey = hasTime
        ? minute * 10 + PRIORITY_ORDER[task.priority]
        : 20000 + (task.isFocused ? 0 : 1000) + PRIORITY_ORDER[task.priority] * 10 + (task.status === 'completed' ? 500 : 0);
      return {
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        status: task.status,
        isFocused: task.isFocused,
        timeLabel: minute !== null ? formatHHmm(minute) : null,
        estimatedMin: task.estimatedMin ?? null,
        sortKey,
      };
    })
    .sort((a, b) => a.sortKey - b.sortKey);

  return {
    startMin,
    endMin,
    nowMin,
    startLabel: formatHHmm(startMin),
    endLabel: formatHHmm(endMin),
    nowLabel: formatHHmm(nowMin),
    nowPct,
    petTimelinePct,
    ticks,
    miniSchedule,
  };
}

/**
 * Formats the restrained one-line summary shown after exiting the DND barrier.
 * Returns null if no events occurred during DND.
 */
export function formatDndSummaryText(
  events: DndEventDigest,
  locale: ResolvedLocale,
): string | null {
  const isZh = locale === 'zh-CN';
  const parts: string[] = [];

  if (events.aiCompleted > 0) {
    parts.push(
      isZh
        ? `${events.aiCompleted} 个 AI 完成`
        : `${events.aiCompleted} AI done`,
    );
  }
  if (events.aiNeedsApproval > 0) {
    parts.push(
      isZh
        ? `${events.aiNeedsApproval} 个等你确认`
        : `${events.aiNeedsApproval} awaiting approval`,
    );
  }
  if (events.aiFailed > 0) {
    parts.push(
      isZh
        ? `${events.aiFailed} 个 AI 异常`
        : `${events.aiFailed} AI failed`,
    );
  }
  if (events.taskReminders > 0) {
    parts.push(
      isZh
        ? `${events.taskReminders} 条任务提醒`
        : `${events.taskReminders} task reminder${events.taskReminders > 1 ? 's' : ''}`,
    );
  }

  if (parts.length === 0) return null;
  return isZh ? `期间 ${parts.join('，')}` : `During DND: ${parts.join(', ')}`;
}
