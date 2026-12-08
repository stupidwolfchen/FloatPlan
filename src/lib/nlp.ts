import type { Priority } from '../types';
import type { ResolvedLocale } from './i18n';

export interface ParsedTaskDraft {
  title: string;
  priority: Priority;
  estimatedMin: number | null;
  startAt: string | null;
  dueAt: string | null;
  scheduledDate: string;
  isPastDueTime: boolean;
  suggestedTomorrowStartAt: string | null;
  suggestedTomorrowDueAt: string | null;
  startTimeLabel: string | null;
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
    /(?:^|\s)[!！](p[0-3]|紧急|高|中|低|urgent|high|med|medium|low)(?=\s|$)/gi,
    (_m, token: string) => {
      const lower = token.toLowerCase();
      if (lower === 'p0' || lower === '紧急' || lower === 'urgent') priority = 'P0';
      else if (lower === 'p1' || lower === '高' || lower === 'high') priority = 'P1';
      else if (lower === 'p2' || lower === '中' || lower === 'med' || lower === 'medium') priority = 'P2';
      else if (lower === 'p3' || lower === '低' || lower === 'low') priority = 'P3';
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
  locale: ResolvedLocale = 'zh-CN',
): ParsedTaskDraft {
  const logicalToday = getLogicalDateString(now, rolloverHour);
  let text = rawInput.trim();

  const { priority, cleaned: afterPriority } = parsePriorityToken(text);
  text = afterPriority;

  const { estimatedMin: explicitEstimatedMin, cleaned: afterDuration } =
    parseDurationToken(text);
  text = afterDuration;

  let dayOffset = 0;
  text = text.replace(
    /(?:^|\s)(今天|今日|明天|明日|后天|today|tomorrow)(?=\s|$)/gi,
    (_m, kw: string) => {
      const lower = kw.toLowerCase();
      if (lower === '明天' || lower === '明日' || lower === 'tomorrow') dayOffset = 1;
      else if (lower === '后天') dayOffset = 2;
      else dayOffset = 0;
      return ' ';
    },
  );

  let startHours: number | null = null;
  let startMinutes: number | null = null;
  let targetHours: number | null = null;
  let targetMinutes: number | null = null;

  // Parse time ranges (e.g. 14:00-16:00, 14:00~16:00, 14:00至16:00) before single time tokens
  text = text.replace(
    /(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~～至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d)(?=\s|$)/g,
    (_m, sh: string, sm: string, eh: string, em: string) => {
      startHours = parseInt(sh, 10);
      startMinutes = parseInt(sm, 10);
      targetHours = parseInt(eh, 10);
      targetMinutes = parseInt(em, 10);
      return ' ';
    },
  );

  if (startHours === null) {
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

    text = text.replace(
      /(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)(?=\s|$)/g,
      (_m, hh: string, mm: string) => {
        targetHours = parseInt(hh, 10);
        targetMinutes = parseInt(mm, 10);
        return ' ';
      },
    );
  }

  const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
  const scheduledDate = dayOffset === 0 ? logicalToday : formatLocalDate(baseDate);
  const dayPrefix =
    dayOffset === 1
      ? locale === 'en'
        ? 'Tomorrow '
        : '明天 '
      : dayOffset === 2
        ? locale === 'en'
          ? '+2d '
          : '后天 '
        : '';

  let startAt: string | null = null;
  let dueAt: string | null = null;
  let estimatedMin = explicitEstimatedMin;
  let isPastDueTime = false;
  let suggestedTomorrowStartAt: string | null = null;
  let suggestedTomorrowDueAt: string | null = null;
  let startTimeLabel: string | null = null;
  let timeLabel: string | null = null;

  if (
    startHours !== null &&
    startMinutes !== null &&
    targetHours !== null &&
    targetMinutes !== null
  ) {
    const start = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      startHours,
      startMinutes,
      0,
      0,
    );
    const end = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      targetHours,
      targetMinutes,
      0,
      0,
    );
    if (end.getTime() <= start.getTime()) {
      end.setDate(end.getDate() + 1);
    }

    startAt = start.toISOString();
    dueAt = end.toISOString();

    const diffMin = Math.round((end.getTime() - start.getTime()) / 60_000);
    if (estimatedMin === null && diffMin > 0 && diffMin <= 720) {
      estimatedMin = diffMin;
    }

    const shStr = String(startHours).padStart(2, '0');
    const smStr = String(startMinutes).padStart(2, '0');
    const ehStr = String(targetHours).padStart(2, '0');
    const emStr = String(targetMinutes).padStart(2, '0');
    startTimeLabel = `${shStr}:${smStr}`;
    timeLabel = `${dayPrefix}${shStr}:${smStr}-${ehStr}:${emStr}`;

    if (dayOffset === 0 && end.getTime() < now.getTime()) {
      isPastDueTime = true;
      const tomorrowStart = new Date(start.getTime());
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);
      suggestedTomorrowStartAt = tomorrowStart.toISOString();

      const tomorrowEnd = new Date(end.getTime());
      tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);
      suggestedTomorrowDueAt = tomorrowEnd.toISOString();
    }
  } else if (targetHours !== null && targetMinutes !== null) {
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
    timeLabel = `${dayPrefix}${hhStr}:${mmStr}`;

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
    startAt,
    dueAt,
    scheduledDate,
    isPastDueTime,
    suggestedTomorrowStartAt,
    suggestedTomorrowDueAt,
    startTimeLabel,
    timeLabel,
  };
}
