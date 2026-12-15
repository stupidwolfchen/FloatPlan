import { buildIsoFromLocalDateTime, toLocalDateStr } from '../components/TimeRangePicker';

export interface TaskScheduleLike {
  scheduledDate: string;
  startAt: string | null;
  dueAt: string | null;
}

export interface TaskScheduleDraft {
  startDate: string;
  startTime: string;
  dueDate: string;
  dueTime: string;
}

export interface ParsedTaskScheduleFallback {
  scheduledDate: string;
  startAt: string | null;
  dueAt: string | null;
}

export interface ResolvedTaskScheduleUpdate {
  scheduledDate: string;
  startAt: string | null;
  dueAt: string | null;
}

function extractLocalDate(iso: string | null, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? fallback : toLocalDateStr(d);
}

/**
 * Resolves the persisted (scheduledDate, startAt, dueAt) triple from a task edit draft.
 * Ensures date-only edits (whether via startDate or dueDate) always update scheduledDate
 * so Today / Upcoming / Rollover / Calendar lists refresh accurately.
 */
export function resolveTaskScheduleUpdate(
  task: TaskScheduleLike,
  draft: TaskScheduleDraft,
  logicalToday: string,
): ResolvedTaskScheduleUpdate {
  const baseDate = task.scheduledDate || logicalToday;
  const origStartDate = extractLocalDate(task.startAt, baseDate);
  const origDueDate = extractLocalDate(task.dueAt, baseDate);

  const startDate = draft.startDate.trim();
  const startTime = draft.startTime.trim();
  const dueDate = draft.dueDate.trim();
  const dueTime = draft.dueTime.trim();

  let scheduledDate = startDate || baseDate;
  if (!startTime) {
    const startChanged = Boolean(startDate && startDate !== origStartDate);
    const dueChanged = Boolean(dueDate && dueDate !== origDueDate);
    if (!startChanged && dueChanged) {
      scheduledDate = dueDate;
    }
  }

  const nextStartAt = startTime
    ? buildIsoFromLocalDateTime(startDate || scheduledDate, startTime)
    : null;

  const effectiveDueDate = dueDate || scheduledDate;
  let nextDueAt: string | null = null;
  if (dueTime) {
    nextDueAt = buildIsoFromLocalDateTime(effectiveDueDate, dueTime);
  } else if (effectiveDueDate > scheduledDate) {
    // Preserve cross-day range even when user picked only a future dueDate without a clock time
    nextDueAt = buildIsoFromLocalDateTime(effectiveDueDate, '23:59');
  }

  return {
    scheduledDate,
    startAt: nextStartAt,
    dueAt: nextDueAt,
  };
}

/**
 * Resolves (scheduledDate, startAt, dueAt) for newly created tasks across MainPanel inline
 * capture and QuickCaptureWindow, ensuring date-only manual selections are never dropped.
 */
export function resolveNewTaskSchedule(
  draft: TaskScheduleDraft,
  parsed: ParsedTaskScheduleFallback,
  logicalToday: string,
): ResolvedTaskScheduleUpdate {
  const startDate = draft.startDate.trim();
  const startTime = draft.startTime.trim();
  const dueDate = draft.dueDate.trim();
  const dueTime = draft.dueTime.trim();

  const hasManualInput = Boolean(startDate || startTime || dueDate || dueTime);
  if (!hasManualInput) {
    return {
      scheduledDate: parsed.scheduledDate || logicalToday,
      startAt: parsed.startAt,
      dueAt: parsed.dueAt,
    };
  }

  const scheduledDate =
    startDate ||
    (!startTime && dueDate ? dueDate : '') ||
    parsed.scheduledDate ||
    logicalToday;

  const startAt = startTime
    ? buildIsoFromLocalDateTime(startDate || scheduledDate, startTime)
    : null;

  const effectiveDueDate = dueDate || startDate || scheduledDate;
  let dueAt: string | null = null;
  if (dueTime) {
    dueAt = buildIsoFromLocalDateTime(effectiveDueDate, dueTime);
  } else if (effectiveDueDate > scheduledDate) {
    dueAt = buildIsoFromLocalDateTime(effectiveDueDate, '23:59');
  }

  return {
    scheduledDate,
    startAt: startAt ?? (!startDate && !dueDate ? parsed.startAt : null),
    dueAt: dueAt ?? (!startDate && !dueDate && !startTime ? parsed.dueAt : null),
  };
}
