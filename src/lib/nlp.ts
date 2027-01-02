import type { Priority, RecurrenceRule } from '../types';
import {
  formatCustomIntervalRule,
  formatRecurrenceLabel,
  formatRecurrenceWithWeekday,
  resolveDateForMonthDay,
  resolveDateForWeekday,
} from './recurrence';
import type { ResolvedLocale } from './i18n';

export type ParsedTokenKind = 'priority' | 'duration' | 'date' | 'timeRange' | 'recurrence' | 'tag';

export interface ParsedToken {
  id: string;
  kind: ParsedTokenKind;
  raw: string;
  label: string;
}

export interface AmbiguousDateOption {
  label: string;
  date: string;
  dayOffset: number;
}

export interface AmbiguousTimeOption {
  label: string;
  time: string;
}

export interface ParsedTaskDraft {
  title: string;
  priority: Priority;
  estimatedMin: number | null;
  startAt: string | null;
  dueAt: string | null;
  scheduledDate: string;
  recurrence: RecurrenceRule | null;
  isPastDueTime: boolean;
  suggestedTomorrowStartAt: string | null;
  suggestedTomorrowDueAt: string | null;
  suggestedPostponedDate: string | null;
  suggestedPostponedLabel: string | null;
  startTimeLabel: string | null;
  timeLabel: string | null;
  tags: string[];
  unrecognizedHints: string[];
  ambiguousDateOptions?: AmbiguousDateOption[];
  ambiguousTimeOptions?: AmbiguousTimeOption[];
  ambiguousTimeRaw?: string;
  tokens: ParsedToken[];
}

export interface ClipboardSnippet {
  kind: 'url' | 'error';
  preview: string;
  content: string;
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

export function detectClipboardSnippet(rawText: string): ClipboardSnippet | null {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length < 6) return null;
  const capped = trimmed.length > 1500 ? `${trimmed.slice(0, 1500)}…` : trimmed;

  if (/^https?:\/\/\S+$/i.test(capped)) {
    const preview = capped.length > 52 ? `${capped.slice(0, 49)}…` : capped;
    return { kind: 'url', preview, content: capped };
  }

  const hasErrorSignal =
    /(?:Error:|Exception|Traceback|panic:|FAIL\b|ERR!|at\s+\S+:\d+)/i.test(capped) ||
    capped.split(/\r?\n/).filter((l) => l.trim().length > 0).length >= 2;
  if (hasErrorSignal) {
    const firstLine = capped.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim() ?? capped;
    const preview = firstLine.length > 48 ? `${firstLine.slice(0, 45)}…` : firstLine;
    return { kind: 'error', preview, content: capped };
  }

  return null;
}

const PRIORITY_QUADRANT_PHRASES = [
  // Multi-character quadrant phrases ordered longest-first so e.g. 重要不紧急 never splits into 重要 + 紧急
  '不重要不紧急',
  '不紧急不重要',
  '重要且紧急',
  '紧急且重要',
  '重要不紧急',
  '紧急不重要',
  '重要紧急',
  '紧急重要',
  '第一象限',
  '第二象限',
  '第三象限',
  '第四象限',
  '一象限',
  '二象限',
  '三象限',
  '四象限',
  '马上做',
  '计划做',
  '快处理',
  '有空做',
].join('|');

const BARE_PRIORITY_KEYWORDS = `${PRIORITY_QUADRANT_PHRASES}|紧急|必做|委派|暂缓|q[1-4]`;

const BANG_PRIORITY_KEYWORDS = `${PRIORITY_QUADRANT_PHRASES}|重要|优先|紧急|必做|委派|暂缓|不紧急|高|中|常规|低|稍后|有空|do-first|important|schedule|delegate|urgent|must|high|medium|med|low|later|q[1-4]`;

const PRIORITY_TOKEN_PATTERN = new RegExp(
  `(?:(?:^|(?<=\\s)|(?<=[\\u4e00-\\u9fff]))([!！]?p[0-3](?=\\s|$|[\\u4e00-\\u9fff])|[!！](?:${BANG_PRIORITY_KEYWORDS})(?=\\s|$))|(?:^|(?<=\\s))((?:${BARE_PRIORITY_KEYWORDS})(?=\\s|$)))`,
  'gi',
);

const PRIORITY_KEYWORD_MAP: Record<string, Priority> = {
  p0: 'P0',
  重要且紧急: 'P0',
  重要紧急: 'P0',
  紧急且重要: 'P0',
  紧急重要: 'P0',
  马上做: 'P0',
  第一象限: 'P0',
  一象限: 'P0',
  q1: 'P0',
  紧急: 'P0',
  必做: 'P0',
  urgent: 'P0',
  must: 'P0',
  'do-first': 'P0',
  p1: 'P1',
  重要不紧急: 'P1',
  计划做: 'P1',
  第二象限: 'P1',
  二象限: 'P1',
  q2: 'P1',
  重要: 'P1',
  优先: 'P1',
  高: 'P1',
  high: 'P1',
  important: 'P1',
  schedule: 'P1',
  p2: 'P2',
  紧急不重要: 'P2',
  快处理: 'P2',
  委派: 'P2',
  第三象限: 'P2',
  三象限: 'P2',
  q3: 'P2',
  常规: 'P2',
  中: 'P2',
  med: 'P2',
  medium: 'P2',
  delegate: 'P2',
  p3: 'P3',
  不重要不紧急: 'P3',
  不紧急不重要: 'P3',
  有空做: 'P3',
  暂缓: 'P3',
  第四象限: 'P3',
  四象限: 'P3',
  q4: 'P3',
  不紧急: 'P3',
  低: 'P3',
  稍后: 'P3',
  有空: 'P3',
  low: 'P3',
  later: 'P3',
};

function isQuarterMidSentence(raw: string, offset: number, token: string): boolean {
  if (!/^Q[1-4]$/.test(token)) return false;
  const atStart = raw.slice(0, offset).trim().length === 0;
  const atEnd = raw.slice(offset + token.length).trim().length === 0;
  return !atStart && !atEnd;
}

function parsePriorityToken(
  raw: string,
  ignoredTokens?: ReadonlySet<string>,
): { priority: Priority; cleaned: string; token: ParsedToken | null } {
  let priority: Priority = 'P1';
  let matchedToken: ParsedToken | null = null;

  const cleaned = raw.replace(
    PRIORITY_TOKEN_PATTERN,
    (full, bangOrCode: string | undefined, bareToken: string | undefined, offset: number) => {
      const token = bangOrCode ?? bareToken;
      if (!token) return full;
      if (isQuarterMidSentence(raw, offset, token)) {
        return full;
      }
      const tokenId = `priority:${token}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      const lower = token.replace(/^[!！]/, '').toLowerCase();
      const resolved: Priority = PRIORITY_KEYWORD_MAP[lower] ?? 'P1';

      priority = resolved;
      matchedToken = {
        id: tokenId,
        kind: 'priority',
        raw: token,
        label: resolved,
      };
      return ' ';
    },
  );
  return { priority, cleaned, token: matchedToken };
}

/**
 * Replaces an existing priority token (e.g. `P2`, `!p0`, `紧急`) inside raw input text
 * with the selected P0-P3 code, or removes it when `nextPriority` is null.
 */
export function replacePriorityTokenInInput(
  raw: string,
  nextPriority: Priority | null,
): { text: string; replaced: boolean } {
  let replaced = false;
  const updated = raw.replace(
    PRIORITY_TOKEN_PATTERN,
    (full, bangOrCode: string | undefined, bareToken: string | undefined, offset: number) => {
      const token = bangOrCode ?? bareToken;
      if (!token || isQuarterMidSentence(raw, offset, token)) {
        return full;
      }
      replaced = true;
      return nextPriority ?? ' ';
    },
  );
  if (!replaced) {
    return { text: raw, replaced: false };
  }
  const normalized = updated.replace(/\s{2,}/g, ' ').replace(/^\s+/, '');
  return { text: normalized, replaced: true };
}

/**
 * Removes recognized time / time-range tokens (e.g. `18:00`, `14:00-16:00`, `下班前`, `下午3点`)
 * from raw input text so clicking quick-time tags stays cleanly synced with the text box.
 */
export function removeTimeTokensFromInput(raw: string): string {
  let cleaned = raw;
  cleaned = cleaned.replace(
    /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~～至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d))(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
    ' ',
  );
  cleaned = cleaned.replace(
    /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(下班前|下班后|下班|午休前|午休后|午休|晚饭后|午饭后)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
    ' ',
  );
  cleaned = cleaned.replace(
    /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(?<![\d.第])((早上|上午|中午|下午|晚上)?([01]?\d|2[0-3])点(半|([0-5]\d)分?)?(?:之前|前)?)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
    ' ',
  );
  cleaned = cleaned.replace(
    /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(?<![\d:])((早上|上午|中午|下午|晚上)?([01]?\d|2[0-3])[:：]([0-5]\d)(?:之前|前)?)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])(?![:\d])/g,
    ' ',
  );
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}


const ZH_WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

const EN_WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function computeNextWeekDayOffset(logicalTodayYmd: string, targetWeekday: number): number {
  const [y, m, d] = logicalTodayYmd.split('-').map(Number);
  const anchor = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  const currentMonIndex = (anchor.getDay() + 6) % 7;
  const targetMonIndex = (targetWeekday + 6) % 7;
  return 7 - currentMonIndex + targetMonIndex;
}

function computeNearestWeekdayOffset(logicalTodayYmd: string, targetWeekday: number): number {
  const resolved = resolveDateForWeekday(logicalTodayYmd, targetWeekday);
  const [ay, am, ad] = logicalTodayYmd.split('-').map(Number);
  const [ry, rm, rd] = resolved.split('-').map(Number);
  const a = new Date(ay, (am || 1) - 1, ad || 1, 12, 0, 0, 0);
  const r = new Date(ry, (rm || 1) - 1, rd || 1, 12, 0, 0, 0);
  return Math.round((r.getTime() - a.getTime()) / 86_400_000);
}

const WEEKLY_WITH_WEEKDAY_PATTERN =
  /(?:^|(?<=\s))((?:每周|每星期)([一二三四五六日天])|every\s+(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))(?=\s|$|[\u4e00-\u9fff])/gi;

const MONTHLY_WITH_DAY_PATTERN =
  /(?:^|(?<=\s))((?:每月|每个月)\s*(\d{1,2})\s*[日号]|monthly\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?)(?=\s|$|[\u4e00-\u9fff])/gi;

const CUSTOM_EVERY_DAYS_PATTERN =
  /(?:^|(?<=\s))(每隔?\s*(\d{1,3})\s*天|every\s+(\d{1,3})\s+days?)(?=\s|$|[\u4e00-\u9fff])/gi;

const RECURRENCE_TOKEN_PATTERN =
  /(?:^|(?<=\s))(每个工作日|工作日|周一到周五|周一至周五|每两周|每2周|隔周|双周|每月|每个月|每天|每日|每周|每星期|every\s+weekday|weekdays|every\s+2\s+weeks|every\s+two\s+weeks|biweekly|every\s+month|monthly|every\s+day|everyday|daily|every\s+week|weekly)(?=\s|$|[\u4e00-\u9fff])/gi;

function parseRecurrenceToken(
  raw: string,
  locale: ResolvedLocale,
  logicalToday: string,
  ignoredTokens?: ReadonlySet<string>,
): {
  recurrence: RecurrenceRule | null;
  weeklyWeekday: number | null;
  monthlyDay: number | null;
  cleaned: string;
  token: ParsedToken | null;
} {
  let recurrence: RecurrenceRule | null = null;
  let weeklyWeekday: number | null = null;
  let monthlyDay: number | null = null;
  let matchedToken: ParsedToken | null = null;

  let cleaned = raw.replace(
    MONTHLY_WITH_DAY_PATTERN,
    (full, kw: string, zhDay: string | undefined, enDay: string | undefined) => {
      const tokenId = `recurrence:${kw}`;
      if (ignoredTokens?.has(tokenId)) return full;
      const dayNum = Number(zhDay ?? enDay);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) return full;
      recurrence = 'monthly';
      monthlyDay = dayNum;
      const targetDate = resolveDateForMonthDay(logicalToday, dayNum);
      matchedToken = {
        id: tokenId,
        kind: 'recurrence',
        raw: kw,
        label: formatRecurrenceWithWeekday('monthly', targetDate, locale),
      };
      return ' ';
    },
  );

  if (!recurrence) {
    cleaned = cleaned.replace(
      CUSTOM_EVERY_DAYS_PATTERN,
      (full, kw: string, zhN: string | undefined, enN: string | undefined) => {
        const tokenId = `recurrence:${kw}`;
        if (ignoredTokens?.has(tokenId)) return full;
        const n = Number(zhN ?? enN);
        if (!Number.isInteger(n) || n < 1 || n > 365) return full;
        const rule = formatCustomIntervalRule(n);
        recurrence = rule;
        matchedToken = {
          id: tokenId,
          kind: 'recurrence',
          raw: kw,
          label: formatRecurrenceLabel(rule, locale),
        };
        return ' ';
      },
    );
  }

  if (!recurrence) {
    cleaned = cleaned.replace(
      WEEKLY_WITH_WEEKDAY_PATTERN,
      (full, kw: string, zhDay: string | undefined, enDay: string | undefined) => {
        const tokenId = `recurrence:${kw}`;
        if (ignoredTokens?.has(tokenId)) {
          return full;
        }
        const wd = zhDay
          ? ZH_WEEKDAY_MAP[zhDay]
          : enDay
            ? EN_WEEKDAY_MAP[enDay.toLowerCase()]
            : undefined;
        if (wd === undefined) return full;
        recurrence = 'weekly';
        weeklyWeekday = wd;
        const targetDate = resolveDateForWeekday(logicalToday, wd);
        matchedToken = {
          id: tokenId,
          kind: 'recurrence',
          raw: kw,
          label: formatRecurrenceWithWeekday('weekly', targetDate, locale),
        };
        return ' ';
      },
    );
  }

  if (!recurrence) {
    cleaned = cleaned.replace(RECURRENCE_TOKEN_PATTERN, (full, kw: string) => {
      const tokenId = `recurrence:${kw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      const lower = kw.toLowerCase().replace(/\s+/g, ' ').trim();
      let rule: RecurrenceRule = 'daily';
      if (
        lower === '每个工作日' ||
        lower === '工作日' ||
        lower === '周一到周五' ||
        lower === '周一至周五' ||
        lower === 'weekdays' ||
        lower === 'every weekday'
      ) {
        rule = 'weekdays';
      } else if (
        lower === '每两周' ||
        lower === '每2周' ||
        lower === '隔周' ||
        lower === '双周' ||
        lower === 'biweekly' ||
        lower === 'every 2 weeks' ||
        lower === 'every two weeks'
      ) {
        rule = 'biweekly';
      } else if (lower === '每月' || lower === '每个月' || lower === 'monthly' || lower === 'every month') {
        rule = 'monthly';
      } else if (lower === '每周' || lower === '每星期' || lower === 'weekly' || lower === 'every week') {
        rule = 'weekly';
      } else {
        rule = 'daily';
      }
      recurrence = rule;
      matchedToken = {
        id: tokenId,
        kind: 'recurrence',
        raw: kw,
        label: formatRecurrenceLabel(rule, locale),
      };
      return ' ';
    });
  }
  return { recurrence, weeklyWeekday, monthlyDay, cleaned, token: matchedToken };
}

export function replaceRecurrenceTokenInInput(
  raw: string,
  nextRule: RecurrenceRule | null,
  locale: ResolvedLocale = 'zh-CN',
): { text: string; replaced: boolean } {
  let replaced = false;
  const replacement = nextRule ? formatRecurrenceLabel(nextRule, locale) : ' ';
  let updated = raw.replace(MONTHLY_WITH_DAY_PATTERN, () => {
    replaced = true;
    return replacement;
  });
  if (!replaced) {
    updated = updated.replace(CUSTOM_EVERY_DAYS_PATTERN, () => {
      replaced = true;
      return replacement;
    });
  }
  if (!replaced) {
    updated = updated.replace(WEEKLY_WITH_WEEKDAY_PATTERN, () => {
      replaced = true;
      return replacement;
    });
  }
  if (!replaced) {
    updated = updated.replace(RECURRENCE_TOKEN_PATTERN, () => {
      replaced = true;
      return replacement;
    });
  }
  if (!replaced) {
    return { text: raw, replaced: false };
  }
  const normalized = updated.replace(/\s{2,}/g, ' ').replace(/^\s+/, '');
  return { text: normalized, replaced: true };
}

function parseDurationToken(
  raw: string,
  ignoredTokens?: ReadonlySet<string>,
): { estimatedMin: number | null; cleaned: string; token: ParsedToken | null } {
  let estimatedMin: number | null = null;
  let matchedToken: ParsedToken | null = null;

  let cleaned = raw.replace(
    /(?:^|\s)(半小时|半个小时|一刻钟|一小时|两小时|俩小时)(?=\s|$)/g,
    (full, kw: string) => {
      const tokenId = `duration:${kw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      const mins =
        kw === '一刻钟'
          ? 15
          : kw === '半小时' || kw === '半个小时'
            ? 30
            : kw === '一小时'
              ? 60
              : 120;
      estimatedMin = mins;
      matchedToken = {
        id: tokenId,
        kind: 'duration',
        raw: kw,
        label: mins >= 60 ? `${Number((mins / 60).toFixed(2))}h` : `${mins}m`,
      };
      return ' ';
    },
  );

  cleaned = cleaned.replace(
    /(?:^|\s)((\d+(?:\.\d+)?)\s*(h|hr|hrs|小时|m|min|mins|分钟|分))(?=\s|$)/gi,
    (full, tokenRaw: string, numStr: string, unit: string) => {
      const tokenId = `duration:${tokenRaw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      const val = parseFloat(numStr);
      if (!Number.isFinite(val) || val <= 0) return full;
      const u = unit.toLowerCase();
      const mins =
        u === 'h' || u === 'hr' || u === 'hrs' || u === '小时'
          ? Math.round(val * 60)
          : Math.round(val);
      estimatedMin = mins;
      matchedToken = {
        id: tokenId,
        kind: 'duration',
        raw: tokenRaw,
        label: mins >= 60 ? `${Number((mins / 60).toFixed(2))}h` : `${mins}m`,
      };
      return ' ';
    },
  );
  return { estimatedMin, cleaned, token: matchedToken };
}


const ZH_WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const EN_WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDateChipLabel(ymd: string, locale: ResolvedLocale): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  const wd = dt.getDay();
  const mmdd = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return locale === 'en' ? `${mmdd} ${EN_WEEKDAY_SHORT[wd]}` : `${mmdd} ${ZH_WEEKDAY_SHORT[wd]}`;
}

function addDaysToYmd(ymd: string, offset: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + offset, 12, 0, 0, 0);
  return formatLocalDate(dt);
}

function computeNextPostponedOffset(baseDate: Date, recurrence: RecurrenceRule | null): number {
  if (recurrence === 'weekdays') {
    let offset = 1;
    while (offset <= 7) {
      const candidate = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate() + offset,
        12,
        0,
        0,
        0,
      );
      const day = candidate.getDay();
      if (day >= 1 && day <= 5) return offset;
      offset += 1;
    }
  }
  return 1;
}

function formatPostponedLabel(targetDate: Date, offset: number, locale: ResolvedLocale): string {
  const ymd = formatLocalDate(targetDate);
  const mmdd = ymd.slice(5);
  if (offset === 1) {
    return locale === 'en' ? `Tomorrow (${mmdd})` : `明天 (${mmdd})`;
  }
  const wd = targetDate.getDay();
  return locale === 'en'
    ? `Next ${EN_WEEKDAY_SHORT[wd]} (${mmdd})`
    : `下${ZH_WEEKDAY_SHORT[wd]} (${mmdd})`;
}

function parseTagTokens(
  raw: string,
  ignoredTokens?: ReadonlySet<string>,
): { tags: string[]; cleaned: string; tokens: ParsedToken[] } {
  const tags: string[] = [];
  const tokens: ParsedToken[] = [];
  const cleaned = raw.replace(
    /(?:^|(?<=\s))(#[一-鿿A-Za-z0-9_-]{1,24})(?=\s|$|[，。、！？,.;!?])/g,
    (full, tagRaw: string) => {
      const tokenId = `tag:${tagRaw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      if (!tags.includes(tagRaw)) {
        tags.push(tagRaw);
        tokens.push({
          id: tokenId,
          kind: 'tag',
          raw: tagRaw,
          label: tagRaw,
        });
      }
      return ' ';
    },
  );
  return { tags, cleaned, tokens };
}

function parseRelativeTimeToken(
  raw: string,
  now: Date,
  logicalToday: string,
  ignoredTokens?: ReadonlySet<string>,
): {
  cleaned: string;
  dayOffset: number | null;
  targetHours: number | null;
  targetMinutes: number | null;
  token: ParsedToken | null;
} {
  let dayOffset: number | null = null;
  let targetHours: number | null = null;
  let targetMinutes: number | null = null;
  let token: ParsedToken | null = null;

  const applyOffsetMinutes = (tokenRaw: string, mins: number) => {
    const target = new Date(now.getTime() + mins * 60_000);
    const targetYmd = formatLocalDate(target);
    const [ly, lm, ld] = logicalToday.split('-').map(Number);
    const [ty, tm, td] = targetYmd.split('-').map(Number);
    const a = new Date(ly, (lm || 1) - 1, ld || 1, 12, 0, 0, 0);
    const b = new Date(ty, (tm || 1) - 1, td || 1, 12, 0, 0, 0);
    dayOffset = Math.round((b.getTime() - a.getTime()) / 86_400_000);
    targetHours = target.getHours();
    targetMinutes = target.getMinutes();
    const hhStr = String(targetHours).padStart(2, '0');
    const mmStr = String(targetMinutes).padStart(2, '0');
    token = {
      id: `timeRange:${tokenRaw}`,
      kind: 'timeRange',
      raw: tokenRaw,
      label: dayOffset > 0 ? `${targetYmd.slice(5)} ${hhStr}:${mmStr}` : `${hhStr}:${mmStr}`,
    };
  };

  let cleaned = raw.replace(
    /(?:^|(?<=\s)|(?<=[一-鿿]))(半小时后|半个小时后|一刻钟后)(?=\s|$|[一-鿿，。、！？,.;!?])/g,
    (full, kw: string) => {
      if (ignoredTokens?.has(`timeRange:${kw}`)) return full;
      const mins = kw === '一刻钟后' ? 15 : 30;
      applyOffsetMinutes(kw, mins);
      return ' ';
    },
  );

  if (!token) {
    cleaned = cleaned.replace(
      /(?:^|(?<=\s)|(?<=[一-鿿]))((\d+(?:\.\d+)?)\s*(?:个小时后|小时后|分钟后|分后)|in\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h|minutes?|mins?|m))(?=\s|$|[一-鿿，。、！？,.;!?])/gi,
      (full, tokenRaw: string, zhNum: string | undefined, enNum: string | undefined) => {
        if (ignoredTokens?.has(`timeRange:${tokenRaw}`)) return full;
        const val = parseFloat(zhNum ?? enNum ?? '');
        if (!Number.isFinite(val) || val <= 0 || val > 720) return full;
        const isHour = /小时|hour|hr|h/i.test(tokenRaw);
        const mins = Math.round(isHour ? val * 60 : val);
        if (mins <= 0) return full;
        applyOffsetMinutes(tokenRaw, mins);
        return ' ';
      },
    );
  }

  return { cleaned, dayOffset, targetHours, targetMinutes, token };
}

function parseAbsoluteDateToken(
  raw: string,
  logicalToday: string,
  locale: ResolvedLocale,
  ignoredTokens?: ReadonlySet<string>,
): { cleaned: string; dayOffset: number | null; token: ParsedToken | null } {
  let dayOffset: number | null = null;
  let token: ParsedToken | null = null;
  const [ly, lm, ld] = logicalToday.split('-').map(Number);
  const todayNoon = new Date(ly, (lm || 1) - 1, ld || 1, 12, 0, 0, 0);

  const resolveMonthDay = (month: number, day: number): { ymd: string; offset: number } | null => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    let year = ly;
    let candidate = new Date(year, month - 1, day, 12, 0, 0, 0);
    // Validate real calendar date (reject e.g. Feb 30)
    if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) {
      return null;
    }
    if (candidate.getTime() < todayNoon.getTime()) {
      year += 1;
      candidate = new Date(year, month - 1, day, 12, 0, 0, 0);
      if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) {
        return null;
      }
    }
    const offset = Math.round((candidate.getTime() - todayNoon.getTime()) / 86_400_000);
    return { ymd: formatLocalDate(candidate), offset };
  };

  let cleaned = raw.replace(
    /(?:^|(?<=\s)|(?<=[一-鿿]))((\d{1,2})月(\d{1,2})[日号](?:之前|前)?)(?=\s|$|[一-鿿，。、！？,.;!?])/g,
    (full, tokenRaw: string, mStr: string, dStr: string) => {
      const tokenId = `date:${tokenRaw}`;
      if (ignoredTokens?.has(tokenId)) return full;
      const resolved = resolveMonthDay(parseInt(mStr, 10), parseInt(dStr, 10));
      if (!resolved) return full;
      dayOffset = resolved.offset;
      token = {
        id: tokenId,
        kind: 'date',
        raw: tokenRaw,
        label: formatDateChipLabel(resolved.ymd, locale),
      };
      return ' ';
    },
  );

  if (!token) {
    cleaned = cleaned.replace(
      /(?:^|(?<=\s))(?<![\d:-])((\d{1,2})[-/](\d{1,2}))(?=\s|$|[一-鿿，。、！？,.;!?])(?![\d:-])/g,
      (full, tokenRaw: string, mStr: string, dStr: string) => {
        const tokenId = `date:${tokenRaw}`;
        if (ignoredTokens?.has(tokenId)) return full;
        const resolved = resolveMonthDay(parseInt(mStr, 10), parseInt(dStr, 10));
        if (!resolved) return full;
        dayOffset = resolved.offset;
        token = {
          id: tokenId,
          kind: 'date',
          raw: tokenRaw,
          label: formatDateChipLabel(resolved.ymd, locale),
        };
        return ' ';
      },
    );
  }

  return { cleaned, dayOffset, token };
}

function detectUnrecognizedTimeHints(remainingText: string, ignoredTokens?: ReadonlySet<string>): string[] {
  const hints: string[] = [];
  const patterns = [
    /\d{1,2}月\d{1,2}[日号]?/g,
    /(?:本周末|下周末|周末|月底|月初|下个月|下月|年底|明年初|明年)/g,
  ];
  for (const pat of patterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(remainingText)) !== null) {
      const phrase = m[0];
      if (ignoredTokens?.has(`date:${phrase}`) || ignoredTokens?.has(`timeRange:${phrase}`)) {
        continue;
      }
      if (!hints.includes(phrase)) {
        hints.push(phrase);
      }
    }
  }
  return hints;
}

export function parseQuickCaptureInput(
  rawInput: string,
  now: Date = new Date(),
  rolloverHour = 4,
  locale: ResolvedLocale = 'zh-CN',
  ignoredTokens?: ReadonlySet<string>,
): ParsedTaskDraft {
  const logicalToday = getLogicalDateString(now, rolloverHour);
  let text = rawInput.trim();
  const tokens: ParsedToken[] = [];

  const { priority, cleaned: afterPriority, token: priToken } = parsePriorityToken(
    text,
    ignoredTokens,
  );
  text = afterPriority;
  if (priToken) tokens.push(priToken);

  const { recurrence, weeklyWeekday, monthlyDay, cleaned: afterRecurrence, token: recToken } = parseRecurrenceToken(
    text,
    locale,
    logicalToday,
    ignoredTokens,
  );
  text = afterRecurrence;
  if (recToken) tokens.push(recToken);

  const { tags, cleaned: afterTags, tokens: tagTokens } = parseTagTokens(text, ignoredTokens);
  text = afterTags;
  for (const tTok of tagTokens) tokens.push(tTok);

  const relTime = parseRelativeTimeToken(text, now, logicalToday, ignoredTokens);
  text = relTime.cleaned;

  const {
    estimatedMin: explicitEstimatedMin,
    cleaned: afterDuration,
    token: durToken,
  } = parseDurationToken(text, ignoredTokens);
  text = afterDuration;
  if (durToken) tokens.push(durToken);

  let dayOffset = relTime.dayOffset ?? 0;
  let defaultPeriodHours: number | null = null;
  let dateToken: ParsedToken | null = null;
  let ambiguousDateOptions: AmbiguousDateOption[] | undefined = undefined;

  text = text.replace(
    /(?:(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(?<![每上])((?:下周|下星期|本周|这周|周|星期)([一二三四五六日天])(?:之前|前)?)(?=\s|\d|$|[\u4e00-\u9fff，。、！？,.;!?])|(?:^|(?<=\s))(next\s+(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))(?=\s|\d|$|[.,!?;:]))/gi,
    (
      full,
      zhKw: string | undefined,
      zhDay: string | undefined,
      enKw: string | undefined,
      enDay: string | undefined,
    ) => {
      const kw = zhKw ?? enKw;
      if (!kw) return full;
      const tokenId = `date:${kw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      const wd = zhDay
        ? ZH_WEEKDAY_MAP[zhDay]
        : enDay
          ? EN_WEEKDAY_MAP[enDay.toLowerCase()]
          : undefined;
      if (wd === undefined) return full;
      const isNextWeek = kw.startsWith('下') || kw.toLowerCase().startsWith('next');
      const isExplicitThisWeek = kw.startsWith('本') || kw.startsWith('这');
      dayOffset = isNextWeek
        ? computeNextWeekDayOffset(logicalToday, wd)
        : computeNearestWeekdayOffset(logicalToday, wd);
      const resolvedYmd = addDaysToYmd(logicalToday, dayOffset);
      if (!isNextWeek && !isExplicitThisWeek) {
        const nextWeekOffset = dayOffset + 7;
        const nextWeekYmd = addDaysToYmd(logicalToday, nextWeekOffset);
        ambiguousDateOptions = [
          {
            label:
              dayOffset === 0
                ? locale === 'en'
                  ? `Today (${formatDateChipLabel(resolvedYmd, locale)})`
                  : `今天 (${formatDateChipLabel(resolvedYmd, locale)})`
                : locale === 'en'
                  ? `This wk (${formatDateChipLabel(resolvedYmd, locale)})`
                  : `本${ZH_WEEKDAY_SHORT[wd]} (${resolvedYmd.slice(5)})`,
            date: resolvedYmd,
            dayOffset,
          },
          {
            label:
              locale === 'en'
                ? `Next wk (${formatDateChipLabel(nextWeekYmd, locale)})`
                : `下${ZH_WEEKDAY_SHORT[wd]} (${nextWeekYmd.slice(5)})`,
            date: nextWeekYmd,
            dayOffset: nextWeekOffset,
          },
        ];
      }
      dateToken = {
        id: tokenId,
        kind: 'date',
        raw: kw,
        label: formatDateChipLabel(resolvedYmd, locale),
      };
      return ' ';
    },
  );

  if (!dateToken) {
    const absDate = parseAbsoluteDateToken(text, logicalToday, locale, ignoredTokens);
    if (absDate.token && absDate.dayOffset !== null) {
      text = absDate.cleaned;
      dayOffset = absDate.dayOffset;
      dateToken = absDate.token;
    }
  }

  if (!dateToken) {
    text = text.replace(
      /(?:(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(明天早上|明天上午|明天下午(?!\d)|明天晚上(?!\d)|明早|明晚|今早|今晚|今天|今日|明天|明日|大后天|后天)(?=\s|\d|$|[\u4e00-\u9fff，。、！？,.;!?])|(?:^|(?<=\s))(today|tomorrow)(?=\s|$|[.,!?;:]))/gi,
      (full, zhKw: string | undefined, enKw: string | undefined) => {
        const kw = zhKw ?? enKw;
        if (!kw) return full;
        const tokenId = `date:${kw}`;
        if (ignoredTokens?.has(tokenId)) {
          return full;
        }
        const lower = kw.toLowerCase();
        if (lower === '明天早上' || lower === '明天上午' || lower === '明早') {
          dayOffset = 1;
          defaultPeriodHours = 9;
        } else if (lower === '明天下午') {
          dayOffset = 1;
          defaultPeriodHours = 15;
        } else if (lower === '明天晚上' || lower === '明晚') {
          dayOffset = 1;
          defaultPeriodHours = 19;
        } else if (lower === '今早') {
          dayOffset = 0;
          defaultPeriodHours = 9;
        } else if (lower === '今晚') {
          dayOffset = 0;
          defaultPeriodHours = 21;
        } else if (lower === '明天' || lower === '明日' || lower === 'tomorrow') {
          dayOffset = 1;
        } else if (lower === '大后天') {
          dayOffset = 3;
        } else if (lower === '后天') {
          dayOffset = 2;
        } else {
          dayOffset = 0;
        }
        const resolvedYmd = addDaysToYmd(logicalToday, dayOffset);
        dateToken = {
          id: tokenId,
          kind: 'date',
          raw: kw,
          label: dayOffset > 0 ? formatDateChipLabel(resolvedYmd, locale) : kw,
        };
        return ' ';
      },
    );
  }
  if (!dateToken && weeklyWeekday !== null) {
    dayOffset = computeNearestWeekdayOffset(logicalToday, weeklyWeekday);
  } else if (!dateToken && monthlyDay !== null) {
    const targetYmd = resolveDateForMonthDay(logicalToday, monthlyDay);
    const [ty, tm, td] = targetYmd.split('-').map(Number);
    const [ly, lm, ld] = logicalToday.split('-').map(Number);
    dayOffset = Math.round(
      (Date.UTC(ty, (tm || 1) - 1, td || 1) - Date.UTC(ly, (lm || 1) - 1, ld || 1)) / 86_400_000,
    );
  }
  if (dateToken) tokens.push(dateToken);

  let startHours: number | null = null;
  let startMinutes: number | null = null;
  let targetHours: number | null = relTime.targetHours;
  let targetMinutes: number | null = relTime.targetMinutes;
  let timeToken: ParsedToken | null = relTime.token;

  // Parse time ranges (e.g. 14:00-16:00, 14:00~16:00, 14:00至16:00) before single time tokens
  text = text.replace(
    /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~～至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d))(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
    (full, tokenRaw: string, sh: string, sm: string, eh: string, em: string) => {
      const tokenId = `timeRange:${tokenRaw}`;
      if (ignoredTokens?.has(tokenId)) {
        return full;
      }
      startHours = parseInt(sh, 10);
      startMinutes = parseInt(sm, 10);
      targetHours = parseInt(eh, 10);
      targetMinutes = parseInt(em, 10);
      timeToken = {
        id: tokenId,
        kind: 'timeRange',
        raw: tokenRaw,
        label: `${String(startHours).padStart(2, '0')}:${String(startMinutes).padStart(2, '0')}-${String(targetHours).padStart(2, '0')}:${String(targetMinutes).padStart(2, '0')}`,
      };
      return ' ';
    },
  );

  if (startHours === null && relTime.token === null) {
    text = text.replace(
      /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(下班前|下班后|下班|午休前|午休后|午休|晚饭后|午饭后)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
      (full, kw: string) => {
        const tokenId = `timeRange:${kw}`;
        if (ignoredTokens?.has(tokenId)) {
          return full;
        }
        if (kw === '下班前' || kw === '下班') {
          targetHours = 18;
          targetMinutes = 0;
        } else if (kw === '下班后') {
          targetHours = 19;
          targetMinutes = 0;
        } else if (kw === '午休前') {
          targetHours = 12;
          targetMinutes = 0;
        } else if (kw === '午休后') {
          targetHours = 13;
          targetMinutes = 30;
        } else if (kw === '午饭后') {
          targetHours = 13;
          targetMinutes = 0;
        } else if (kw === '晚饭后') {
          targetHours = 19;
          targetMinutes = 30;
        } else if (kw === '午休') {
          targetHours = 12;
          targetMinutes = 30;
        }
        timeToken = {
          id: tokenId,
          kind: 'timeRange',
          raw: kw,
          label: `${String(targetHours).padStart(2, '0')}:${String(targetMinutes).padStart(2, '0')}`,
        };
        return ' ';
      },
    );

    text = text.replace(
      /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(?<![\d.第])((早上|上午|中午|下午|晚上)?([01]?\d|2[0-3])点(半|([0-5]\d)分?)?(?:之前|前)?)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])/g,
      (full, tokenRaw: string, meridiem: string | undefined, hhStr: string, _tail: string, mmStr: string | undefined) => {
        const tokenId = `timeRange:${tokenRaw}`;
        if (ignoredTokens?.has(tokenId)) {
          return full;
        }
        let hh = parseInt(hhStr, 10);
        if (
          ((meridiem === '下午' || meridiem === '晚上') ||
            (!meridiem && defaultPeriodHours !== null && defaultPeriodHours >= 12)) &&
          hh < 12
        ) {
          hh += 12;
        }
        const mm = tokenRaw.includes('点半') ? 30 : mmStr ? parseInt(mmStr, 10) : 0;
        targetHours = hh;
        targetMinutes = mm;
        timeToken = {
          id: tokenId,
          kind: 'timeRange',
          raw: tokenRaw,
          label: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        };
        return ' ';
      },
    );

    text = text.replace(
      /(?:^|(?<=\s)|(?<=[\u4e00-\u9fff]))(?<![\d:])((早上|上午|中午|下午|晚上)?([01]?\d|2[0-3])[:：]([0-5]\d)(?:之前|前)?)(?=\s|$|[\u4e00-\u9fff，。、！？,.;!?])(?![:\d])/g,
      (full, tokenRaw: string, meridiem: string | undefined, hhStr: string, mmStr: string) => {
        const tokenId = `timeRange:${tokenRaw}`;
        if (ignoredTokens?.has(tokenId)) {
          return full;
        }
        let hh = parseInt(hhStr, 10);
        if (
          ((meridiem === '下午' || meridiem === '晚上') ||
            (!meridiem && defaultPeriodHours !== null && defaultPeriodHours >= 12)) &&
          hh < 12
        ) {
          hh += 12;
        }
        const mm = parseInt(mmStr, 10);
        targetHours = hh;
        targetMinutes = mm;
        timeToken = {
          id: tokenId,
          kind: 'timeRange',
          raw: tokenRaw,
          label: `${String(targetHours).padStart(2, '0')}:${String(targetMinutes).padStart(2, '0')}`,
        };
        return ' ';
      },
    );
  }

  if (targetHours === null && defaultPeriodHours !== null) {
    targetHours = defaultPeriodHours;
    targetMinutes = 0;
  }

  if (timeToken) tokens.push(timeToken);

  const [ly, lm, ld] = logicalToday.split('-').map(Number);
  const baseDate = new Date(ly, (lm || 1) - 1, (ld || 1) + dayOffset);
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
        : dayOffset > 2
          ? `${scheduledDate.slice(5)} `
          : '';

  let startAt: string | null = null;
  let dueAt: string | null = null;
  let estimatedMin = explicitEstimatedMin;
  let isPastDueTime = false;
  let suggestedTomorrowStartAt: string | null = null;
  let suggestedTomorrowDueAt: string | null = null;
  let suggestedPostponedDate: string | null = null;
  let suggestedPostponedLabel: string | null = null;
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
      const postponeOffset = computeNextPostponedOffset(baseDate, recurrence);
      const nextStart = new Date(start.getTime());
      nextStart.setDate(nextStart.getDate() + postponeOffset);
      suggestedTomorrowStartAt = nextStart.toISOString();

      const nextEnd = new Date(end.getTime());
      nextEnd.setDate(nextEnd.getDate() + postponeOffset);
      suggestedTomorrowDueAt = nextEnd.toISOString();
      suggestedPostponedDate = formatLocalDate(nextStart);
      suggestedPostponedLabel = formatPostponedLabel(nextStart, postponeOffset, locale);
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
      const postponeOffset = computeNextPostponedOffset(baseDate, recurrence);
      const nextDue = new Date(due.getTime());
      nextDue.setDate(nextDue.getDate() + postponeOffset);
      suggestedTomorrowDueAt = nextDue.toISOString();
      suggestedPostponedDate = formatLocalDate(nextDue);
      suggestedPostponedLabel = formatPostponedLabel(nextDue, postponeOffset, locale);
    }
  }

  let title = text.replace(/\s+/g, ' ').trim();
  const unrecognizedHints = detectUnrecognizedTimeHints(title, ignoredTokens);

  // Detect standalone fuzzy time-of-day expressions ONLY when no explicit clock time was parsed (#58)
  let ambiguousTimeOptions: AmbiguousTimeOption[] | undefined;
  let ambiguousTimeRaw: string | undefined;
  const hasExplicitTime =
    (startHours !== null && startMinutes !== null) ||
    (targetHours !== null && targetMinutes !== null);
  if (!hasExplicitTime) {
    const zhMatch = title.match(/(?:^|[\s，。、])(早上|上午|中午|下午|傍晚|晚上)(?=[\s，。、]|$|[\u4e00-\u9fff])/);
    const enMatch = !zhMatch
      ? title.match(/\b(morning|afternoon|evening|tonight)\b/i)
      : null;
    const rawKw = zhMatch?.[1] ?? enMatch?.[1] ?? '';
    const kw = rawKw.toLowerCase();
    const fuzzyTokenId = kw ? `timeRange:${rawKw}` : '';
    if (kw && !ignoredTokens?.has(fuzzyTokenId)) {
      const optionMap: Record<string, string[]> = {
        早上: ['08:00', '09:00', '10:00'],
        morning: ['08:00', '09:00', '10:00'],
        上午: ['09:00', '10:00', '11:00'],
        中午: ['12:00', '13:00'],
        下午: ['14:00', '15:00', '16:00'],
        afternoon: ['14:00', '15:00', '16:00'],
        傍晚: ['18:00', '19:00', '20:00'],
        晚上: ['19:00', '20:00', '21:00'],
        evening: ['19:00', '20:00', '21:00'],
        tonight: ['19:00', '20:00', '21:00'],
      };
      const times = optionMap[kw];
      if (times) {
        ambiguousTimeRaw = rawKw;
        ambiguousTimeOptions = times.map((t) => ({ label: t, time: t }));
        const stripped = (zhMatch
          ? title.replace(new RegExp(`(?:^|[\\s，。、])${rawKw}(?=[\\s，。、]|$|[\\u4e00-\\u9fff])`), ' ')
          : title.replace(new RegExp(`\\b${rawKw}\\b`, 'i'), ' ')
        )
          .replace(/\s+/g, ' ')
          .trim();
        if (stripped) {
          title = stripped;
        }
        tokens.push({
          id: fuzzyTokenId,
          kind: 'timeRange',
          raw: rawKw,
          label: `${times[0]}–${times[times.length - 1]}`,
        });
      }
    }
  }

  return {
    title,
    priority,
    estimatedMin,
    startAt,
    dueAt,
    scheduledDate,
    recurrence,
    isPastDueTime,
    suggestedTomorrowStartAt,
    suggestedTomorrowDueAt,
    suggestedPostponedDate,
    suggestedPostponedLabel,
    startTimeLabel,
    timeLabel,
    tags,
    unrecognizedHints,
    ambiguousDateOptions,
    ambiguousTimeOptions,
    ambiguousTimeRaw,
    tokens,
  };
}
