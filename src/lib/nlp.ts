import type { Priority } from '../types';

export interface ParsedTaskDraft {
  title: string;
  priority: Priority;
  estimatedMin: number | null;
  dueAt: string | null;
  scheduledDate: string;
  isPastDueTime: boolean;
  suggestedTomorrowDueAt: string | null;
  timeLabel: string | null;
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLogicalDateString(now: Date = new Date(), rolloverHour = 4): string {
  const adjusted = new Date(now.getTime());
  if (adjusted.getHours() < rolloverHour) {
    adjusted.setDate(adjusted.getDate() - 1);
  }
  return formatLocalDate(adjusted);
}

function parsePriorityToken(raw: string): { priority: Priority; cleaned: string } {
  let priority: Priority = 'P2';
  const cleaned = raw.replace(
    /(?:^|\s)[!！](p[0-3]|紧急|高|中|低)(?=\s|$)/gi,
    (_m, token: string) => {
      const lower = token.toLowerCase();
      if (lower === 'p0' || lower === '紧急') priority = 'P0';
      else if (lower === 'p1' || lower === '高') priority = 'P1';
      else if (lower === 'p2' || lower === '中') priority = 'P2';
      else if (lower === 'p3' || lower === '低') priority = 'P3';
      return ' ';
    },
  );
  return { priority, cleaned };
}

function parseDurationToken(raw: string): { estimatedMin: number | null; cleaned: string } {
  let estimatedMin: number | null = null;
  const cleaned = raw.replace(
    /(?:^|\s)(\d+(?:\.\d+)?)\s*(h|hr|hrs|小时|m|min|mins|分钟|分)(?=\s|$)/gi,
    (_m, numStr: string, unit: string) => {
      const val = parseFloat(numStr);
      if (!Number.isFinite(val) || val <= 0) return _m;
      const u = unit.toLowerCase();
      if (u === 'h' || u === 'hr' || u === 'hrs' || u === '小时') {
        estimatedMin = Math.round(val * 60);
      } else {
        estimatedMin = Math.round(val);
      }
      return ' ';
    },
  );
  return { estimatedMin, cleaned };
}

export function parseQuickCaptureInput(
  rawInput: string,
  now: Date = new Date(),
  rolloverHour = 4,
): ParsedTaskDraft {
  const logicalToday = getLogicalDateString(now, rolloverHour);
  let text = rawInput.trim();

  const { priority, cleaned: afterPriority } = parsePriorityToken(text);
  text = afterPriority;

  const { estimatedMin, cleaned: afterDuration } = parseDurationToken(text);
  text = afterDuration;

  let dayOffset = 0;
  text = text.replace(/(?:^|\s)(今天|今日|明天|明日|后天)(?=\s|$)/g, (_m, kw: string) => {
    if (kw === '明天' || kw === '明日') dayOffset = 1;
    else if (kw === '后天') dayOffset = 2;
    else dayOffset = 0;
    return ' ';
  });

  let targetHours: number | null = null;
  let targetMinutes: number | null = null;

  text = text.replace(/(?:^|\s)(下班|午休|今晚)(?=\s|$)/g, (_m, kw: string) => {
    if (kw === '下班') {
      targetHours = 18;
      targetMinutes = 0;
    } else if (kw === '午休') {
      targetHours = 12;
      targetMinutes = 30;
    } else if (kw === '今晚') {
      targetHours = 21;
      targetMinutes = 0;
    }
    return ' ';
  });

  text = text.replace(/(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)(?=\s|$)/g, (_m, hh: string, mm: string) => {
    targetHours = parseInt(hh, 10);
    targetMinutes = parseInt(mm, 10);
    return ' ';
  });

  const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
  const scheduledDate = dayOffset === 0 ? logicalToday : formatLocalDate(baseDate);

  let dueAt: string | null = null;
  let isPastDueTime = false;
  let suggestedTomorrowDueAt: string | null = null;
  let timeLabel: string | null = null;

  if (targetHours !== null && targetMinutes !== null) {
    const due = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      targetHours,
      targetMinutes,
      0,
      0,
    );
    dueAt = due.toISOString();
    const hhStr = String(targetHours).padStart(2, '0');
    const mmStr = String(targetMinutes).padStart(2, '0');
    timeLabel = `${dayOffset === 1 ? '明天 ' : dayOffset === 2 ? '后天 ' : ''}${hhStr}:${mmStr}`;

    if (dayOffset === 0 && due.getTime() < now.getTime()) {
      isPastDueTime = true;
      const tomorrow = new Date(due.getTime());
      tomorrow.setDate(tomorrow.getDate() + 1);
      suggestedTomorrowDueAt = tomorrow.toISOString();
    }
  }

  const title = text.replace(/\s+/g, ' ').trim();

  return {
    title,
    priority,
    estimatedMin,
    dueAt,
    scheduledDate,
    isPastDueTime,
    suggestedTomorrowDueAt,
    timeLabel,
  };
}
