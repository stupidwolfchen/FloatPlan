import type { AppSnapshot, Priority, SortMode, Task } from '../types';

const PRIORITY_SCORE: Record<Priority, number> = {
  P0: 1.0,
  P1: 0.75,
  P2: 0.45,
  P3: 0.15,
};

const PRIORITY_RANK: Record<Priority, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

export function isTaskOverdue(task: Task, now: Date = new Date()): boolean {
  if (task.status !== 'pending' || !task.dueAt) return false;
  const dueMs = Date.parse(task.dueAt);
  if (Number.isNaN(dueMs)) return false;
  return dueMs < now.getTime();
}

export function isTaskUrgentSoon(task: Task, now: Date = new Date(), thresholdMin = 15): boolean {
  if (task.status !== 'pending' || !task.dueAt) return false;
  const dueMs = Date.parse(task.dueAt);
  if (Number.isNaN(dueMs)) return false;
  const diffMin = (dueMs - now.getTime()) / 60_000;
  return diffMin <= thresholdMin;
}

export function computeTaskScore(task: Task, now: Date = new Date()): number {
  const priorityPart = (PRIORITY_SCORE[task.priority] ?? 0.45) * 0.35;

  let urgencyScore = 0.15;
  if (task.dueAt) {
    const dueMs = Date.parse(task.dueAt);
    if (!Number.isNaN(dueMs)) {
      const diffMin = (dueMs - now.getTime()) / 60_000;
      if (diffMin <= 0) urgencyScore = 1.0;
      else if (diffMin <= 30) urgencyScore = 0.92;
      else if (diffMin <= 120) urgencyScore = 0.72;
      else if (diffMin <= 360) urgencyScore = 0.45;
      else urgencyScore = 0.2;
    }
  }
  const urgencyPart = urgencyScore * 0.5;

  let durationScore = 0.5;
  if (task.estimatedMin !== null) {
    if (task.estimatedMin <= 30) durationScore = 1.0;
    else if (task.estimatedMin <= 60) durationScore = 0.7;
    else durationScore = 0.4;
  }
  const durationPart = durationScore * 0.15;

  return priorityPart + urgencyPart + durationPart;
}

export function sortTasks(
  tasks: Task[],
  mode: SortMode,
  now: Date = new Date(),
): Task[] {
  const copy = [...tasks];
  if (mode === 'manual') {
    return copy.sort((a, b) => {
      if (a.manualOrder !== b.manualOrder) return a.manualOrder - b.manualOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  return copy.sort((a, b) => {
    const aOver = isTaskOverdue(a, now);
    const bOver = isTaskOverdue(b, now);
    if (aOver !== bOver) return aOver ? -1 : 1;

    if (aOver && bOver) {
      const rankDiff = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
      if (rankDiff !== 0) return rankDiff;
      const aDue = a.dueAt ? Date.parse(a.dueAt) : Number.MAX_SAFE_INTEGER;
      const bDue = b.dueAt ? Date.parse(b.dueAt) : Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;
    }

    const scoreDiff = computeTaskScore(b, now) - computeTaskScore(a, now);
    if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
    return a.manualOrder - b.manualOrder;
  });
}

export interface CapacitySummary {
  totalPlannedMin: number;
  spentMin: number;
  actualFocusedMin: number;
  completedMin: number;
  remainingMin: number;
  availableMin: number;
  capacityMin: number;
  overloadMin: number;
  ratio: number;
  spentRatio: number;
  unestimatedCount: number;
  inferredCount: number;
  crossDayCount: number;
}

function isoToLocalDateStr(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function diffDaysStr(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return Math.round((e.getTime() - s.getTime()) / 86_400_000);
}

export interface TaskSpanInfo {
  isCrossDay: boolean;
  spanDays: number;
  todayShareMin: number;
}

export function getTaskSpanInfo(task: Task): TaskSpanInfo {
  const startDate = isoToLocalDateStr(task.startAt) ?? task.scheduledDate;
  const endDate = isoToLocalDateStr(task.dueAt) ?? startDate;
  const spanDays = Math.max(1, diffDaysStr(startDate, endDate) + 1);
  const isCrossDay = spanDays > 1;
  const est = task.estimatedMin ?? 0;
  const todayShareMin = est > 0 ? (isCrossDay ? Math.round(est / spanDays) : est) : 0;
  return { isCrossDay, spanDays, todayShareMin };
}

function inferSameDayRangeMin(task: Task, isCrossDay: boolean): number {
  if (isCrossDay || !task.startAt || !task.dueAt) return 0;
  const startMs = Date.parse(task.startAt);
  const dueMs = Date.parse(task.dueAt);
  if (Number.isNaN(startMs) || Number.isNaN(dueMs) || dueMs <= startMs) return 0;
  const diffMin = (dueMs - startMs) / 60_000;
  if (diffMin <= 0 || diffMin > 720) return 0;
  return Math.round(diffMin);
}

export function computeCapacity(
  tasks: Task[],
  capacityMin: number,
  now: Date = new Date(),
): CapacitySummary {
  const active = tasks.filter((t) => t.status !== 'abandoned' && !t.deletedAt);
  let spentMinRaw = 0;
  let actualFocusedSec = 0;
  let completedMinRaw = 0;
  let remainingMinRaw = 0;
  let unestimatedCount = 0;
  let inferredCount = 0;
  let crossDayCount = 0;

  for (const t of active) {
    const span = getTaskSpanInfo(t);
    if (span.isCrossDay) crossDayCount += 1;

    const elapsedSec = getTaskElapsedSec(t, now);
    actualFocusedSec += elapsedSec;
    const actualMin = elapsedSec / 60;

    let plannedTodayMin = 0;
    if (t.estimatedMin !== null && t.estimatedMin > 0) {
      plannedTodayMin = span.todayShareMin;
    } else {
      const inferred = inferSameDayRangeMin(t, span.isCrossDay);
      if (inferred > 0) {
        plannedTodayMin = inferred;
        inferredCount += 1;
      }
    }

    if (t.status === 'completed') {
      const effectiveCompletedMin = actualMin > 0 ? actualMin : plannedTodayMin;
      spentMinRaw += effectiveCompletedMin;
      completedMinRaw += effectiveCompletedMin;
    } else {
      spentMinRaw += actualMin;
      const rem = Math.max(0, plannedTodayMin - actualMin);
      remainingMinRaw += rem;
      if (plannedTodayMin === 0 && actualMin === 0) {
        unestimatedCount += 1;
      }
    }
  }

  const spentMin = Math.round(spentMinRaw);
  const actualFocusedMin = Math.round(actualFocusedSec / 60);
  const completedMin = Math.round(completedMinRaw);
  const remainingMin = Math.round(remainingMinRaw);
  const totalPlannedMin = spentMin + remainingMin;

  const safeCap = Math.max(1, capacityMin);
  const overloadMin = Math.max(0, totalPlannedMin - safeCap);
  const availableMin = Math.max(0, safeCap - totalPlannedMin);
  const ratio = totalPlannedMin / safeCap;
  const spentRatio = spentMin / safeCap;

  return {
    totalPlannedMin,
    spentMin,
    actualFocusedMin,
    completedMin,
    remainingMin,
    availableMin,
    capacityMin: safeCap,
    overloadMin,
    ratio,
    spentRatio,
    unestimatedCount,
    inferredCount,
    crossDayCount,
  };
}

export function getTaskElapsedSec(task: Task, now: Date = new Date()): number {
  let total = task.actualSec;
  if (task.isFocused && task.focusStartedAt) {
    const startedMs = Date.parse(task.focusStartedAt);
    if (!Number.isNaN(startedMs)) {
      total += Math.max(0, Math.floor((now.getTime() - startedMs) / 1000));
    }
  }
  return total;
}

export function computeTodayFocusedSec(snapshot: AppSnapshot, now: Date = new Date()): number {
  const settled = snapshot.todayFocusedSec ?? 0;
  const rollover = Math.max(0, Math.min(6, snapshot.settings.rolloverHour ?? 4));
  const dayStart = new Date(`${snapshot.logicalToday}T${String(rollover).padStart(2, '0')}:00:00`);
  const dayStartMs = Number.isNaN(dayStart.getTime()) ? 0 : dayStart.getTime();
  const nowMs = now.getTime();

  const activeById = new Map<string, Task>();
  for (const t of snapshot.todayTasks) activeById.set(t.id, t);
  for (const t of snapshot.rolloverTasks) activeById.set(t.id, t);

  let liveSec = 0;
  for (const task of activeById.values()) {
    if (task.status === 'pending' && task.isFocused && task.focusStartedAt) {
      const startedMs = Date.parse(task.focusStartedAt);
      if (!Number.isNaN(startedMs)) {
        const effectiveStart = Math.max(startedMs, dayStartMs);
        liveSec += Math.max(0, Math.floor((nowMs - effectiveStart) / 1000));
      }
    }
  }
  return settled + liveSec;
}

export function parseHoursToMinutes(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const val = Number(trimmed);
  if (!Number.isFinite(val) || val <= 0) return null;
  return Math.max(1, Math.min(1440, Math.round(val * 60)));
}

export function formatMinutesToHoursInput(min: number | null): string {
  if (min === null || min <= 0) return '';
  return String(Number((min / 60).toFixed(2)));
}

export function formatMinutesCompact(min: number): string {
  if (min <= 0) return '0h';
  const h = Number((min / 60).toFixed(2));
  return `${h}h`;
}

export function formatClockMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDueTime(dueAt: string | null): string | null {
  if (!dueAt) return null;
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateTimeShort(iso: string | null, logicalToday?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dateStr = isoToLocalDateStr(iso);
  if (logicalToday && dateStr === logicalToday) {
    return hhmm;
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}-${dd} ${hhmm}`;
}

export interface TaskProgress {
  ratio: number;
  label: string;
}

export function computeTaskProgress(task: Task, now: Date = new Date()): TaskProgress | null {
  if (task.subtasks.length > 0) {
    const done = task.subtasks.filter((s) => s.completed).length;
    const total = task.subtasks.length;
    return {
      ratio: Math.min(1, done / total),
      label: `${done}/${total}`,
    };
  }
  if (task.estimatedMin !== null && task.estimatedMin > 0) {
    const elapsedSec = getTaskElapsedSec(task, now);
    const ratio = Math.min(1, elapsedSec / (task.estimatedMin * 60));
    return {
      ratio,
      label: `${Math.round(ratio * 100)}%`,
    };
  }
  return null;
}

/**
 * Step task estimated minutes by ±5m on mouse wheel scroll.
 * Scroll up (deltaY < 0) increases; scroll down (deltaY > 0) decreases.
 * Unset tasks start at 15m on first scroll. Clamped to [5, 1440].
 */
export function stepEstimatedMinutes(current: number | null, deltaY: number): number {
  if (deltaY === 0) {
    return current !== null && current > 0 ? Math.max(5, Math.min(1440, current)) : 15;
  }
  const step = deltaY < 0 ? 5 : -5;
  if (current === null || current <= 0) {
    return 15;
  }
  const snapped = Math.round(current / 5) * 5;
  const next = snapped + step;
  return Math.max(5, Math.min(1440, next));
}
