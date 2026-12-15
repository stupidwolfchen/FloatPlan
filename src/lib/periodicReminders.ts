import type { PeriodicReminder } from '../types';

export interface PeriodicReminderState {
  lastResetAt: number;
  snoozedUntil: number | null;
  pausedOutsideWindow?: boolean;
}

function parseHHMM(raw: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function isWithinTimeRange(
  curMin: number,
  startTime: string,
  endTime: string,
  inclusiveEnd: boolean,
): boolean {
  const startMin = parseHHMM(startTime);
  const endMin = parseHHMM(endTime);
  if (startMin === null || endMin === null) return false;
  if (!inclusiveEnd && startMin === endMin) return false;

  if (startMin <= endMin) {
    return inclusiveEnd
      ? curMin >= startMin && curMin <= endMin
      : curMin >= startMin && curMin < endMin;
  }
  // Overnight window (e.g. 22:00 - 02:00)
  return inclusiveEnd
    ? curMin >= startMin || curMin <= endMin
    : curMin >= startMin || curMin < endMin;
}

export function isWithinQuietRanges(rule: PeriodicReminder, now: Date = new Date()): boolean {
  if (!rule.quietRanges || rule.quietRanges.length === 0) return false;
  const curMin = now.getHours() * 60 + now.getMinutes();
  return rule.quietRanges.some((q) => isWithinTimeRange(curMin, q.startTime, q.endTime, false));
}

export function isWithinActiveWindow(rule: PeriodicReminder, now: Date = new Date()): boolean {
  if (!rule.enabled) return false;

  if (rule.weekdaysOnly) {
    const day = now.getDay();
    if (day === 0 || day === 6) return false;
  }

  const startMin = parseHHMM(rule.startTime);
  const endMin = parseHHMM(rule.endTime);
  const curMin = now.getHours() * 60 + now.getMinutes();
  const inMainWindow =
    startMin === null || endMin === null
      ? true
      : isWithinTimeRange(curMin, rule.startTime, rule.endTime, true);

  if (!inMainWindow) return false;
  if (isWithinQuietRanges(rule, now)) return false;

  return true;
}

export function evaluatePeriodicReminders(
  rules: PeriodicReminder[],
  stateMap: Map<string, PeriodicReminderState>,
  now: Date = new Date(),
): PeriodicReminder | null {
  const nowMs = now.getTime();

  for (const rule of rules) {
    if (!rule.enabled) continue;

    let st = stateMap.get(rule.id);
    if (!st) {
      // Do not trigger immediately on startup; begin counting from first evaluation
      st = { lastResetAt: nowMs, snoozedUntil: null };
      stateMap.set(rule.id, st);
      continue;
    }

    if (!isWithinActiveWindow(rule, now)) {
      // Reset clock outside active window so entering the window starts a fresh interval
      st.lastResetAt = nowMs;
      st.snoozedUntil = null;
      st.pausedOutsideWindow = true;
      continue;
    }

    if (st.pausedOutsideWindow) {
      st.pausedOutsideWindow = false;
      st.lastResetAt = nowMs;
      st.snoozedUntil = null;
      continue;
    }

    if (st.snoozedUntil !== null) {
      if (nowMs >= st.snoozedUntil) {
        return rule;
      }
      continue;
    }

    const intervalMs = Math.max(5, rule.intervalMin) * 60_000;
    if (nowMs - st.lastResetAt >= intervalMs) {
      return rule;
    }
  }

  return null;
}
