import type { CreateTaskInput, Priority } from '../types';
import type { ResolvedLocale } from './i18n';
import { parseQuickCaptureInput } from './nlp';

export type BatchImportFormat = 'markdown' | 'csv' | 'text';

export interface ParsedImportTask extends CreateTaskInput {
  subtasks: string[];
  completed?: boolean;
}

export interface BatchImportParseResult {
  format: BatchImportFormat;
  tasks: ParsedImportTask[];
  skippedCompleted: number;
  totalSubtasks: number;
}

export interface BatchImportOptions {
  logicalToday: string;
  rolloverHour?: number;
  locale?: ResolvedLocale;
  includeCompleted?: boolean;
  now?: Date;
}

const CSV_TITLE_HEADERS = new Set([
  'title',
  'subject',
  'task',
  'task name',
  'name',
  'content',
  'todo',
  '标题',
  '任务',
  '任务名称',
  '名称',
  '事项',
  '内容',
]);

const CSV_PRIORITY_HEADERS = new Set([
  'priority',
  'importance',
  '优先级',
  '重要程度',
  '重要',
]);

const CSV_DATE_HEADERS = new Set([
  'due',
  'due date',
  'duedate',
  'date',
  'scheduled',
  'scheduleddate',
  'scheduled_date',
  '截止日期',
  '截止',
  '日期',
  '计划日期',
]);

const CSV_NOTES_HEADERS = new Set([
  'notes',
  'note',
  'body',
  'description',
  'remark',
  '备注',
  '说明',
  '详情',
]);

const CSV_STATUS_HEADERS = new Set([
  'status',
  'completed',
  'done',
  'iscompleted',
  '状态',
  '已完成',
]);

const CSV_DURATION_HEADERS = new Set([
  'duration',
  'estimate',
  'estimated',
  'estimatedmin',
  '预计时长',
  '时长',
]);

function normalizePriority(raw: string | undefined): Priority | undefined {
  if (!raw) return undefined;
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  if (['p0', '0', 'q1', 'urgent', 'must', 'critical', 'do-first', '紧急', '必做', '重要且紧急', '重要紧急', '紧急且重要', '紧急重要', '马上做', '第一象限', '一象限'].includes(v)) return 'P0';
  if (['p1', '1', 'q2', 'high', 'important', 'schedule', '高', '重要', '优先', '重要不紧急', '计划做', '第二象限', '二象限'].includes(v)) return 'P1';
  if (['p2', '2', 'q3', 'normal', 'medium', 'med', 'regular', 'delegate', '中', '常规', '普通', '紧急不重要', '快处理', '委派', '第三象限', '三象限'].includes(v)) return 'P2';
  if (['p3', '3', 'q4', 'low', 'later', 'someday', '低', '稍后', '有空', '不重要不紧急', '不紧急不重要', '有空做', '暂缓', '第四象限', '四象限', '不紧急'].includes(v)) return 'P3';
  return undefined;
}

function isCompletedValue(raw: string | undefined): boolean {
  if (!raw) return false;
  const v = raw.trim().toLowerCase();
  return ['true', '1', 'yes', 'done', 'completed', 'complete', '已完成', '完成', '是'].includes(v);
}

function normalizeDateString(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!isoMatch) return null;
  const y = isoMatch[1];
  const m = isoMatch[2].padStart(2, '0');
  const d = isoMatch[3].padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDurationMinutes(raw: string | undefined): number | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  const hMatch = v.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|小时)$/);
  if (hMatch) return Math.max(5, Math.round(parseFloat(hMatch[1]) * 60));
  const mMatch = v.match(/^(\d+)\s*(?:m|min|mins|分钟)?$/);
  if (mMatch) return Math.max(5, parseInt(mMatch[1], 10));
  return null;
}

/**
 * RFC-4180 style CSV parser supporting quoted fields, escaped quotes, and multiline quoted cells.
 */
function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function looksLikeCsv(raw: string): boolean {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return false;
  const firstRow = parseCsvRows(lines[0])[0];
  if (!firstRow || firstRow.length < 2) return false;
  return firstRow.some((cell) => CSV_TITLE_HEADERS.has(cell.trim().toLowerCase()));
}

function stripListPrefix(raw: string): { body: string; completed: boolean } {
  let body = raw.trim();
  let completed = false;

  // Match Markdown / plain checkboxes with flexible spacing:
  // "- [ ] foo", "- [] foo", "-[ ] foo", "- [ ]foo", "[ ] foo", "1. [x] foo"
  const checkboxMatch = body.match(/^(?:(?:[-*+•·]|\d+[.)、])\s*)?\[\s*([xX✓✔])?\s*\]\s*(.*)$/);
  if (checkboxMatch) {
    completed = Boolean(checkboxMatch[1]);
    body = checkboxMatch[2].trim();
    return { body, completed };
  }

  // Match Unicode checkboxes: ☐ / ☑ / ✅ / ✓
  const unicodeCheckMatch = body.match(/^([☐☑✅✓✔])\s*(.*)$/);
  if (unicodeCheckMatch) {
    completed = unicodeCheckMatch[1] !== '☐';
    body = unicodeCheckMatch[2].trim();
    return { body, completed };
  }

  // Match bullet or numbered list prefix: "- foo", "* foo", "1. foo", "1、foo"
  const bulletMatch = body.match(/^(?:[-*+•·]|\d+[.)、])\s+(.*)$/);
  if (bulletMatch) {
    body = bulletMatch[1].trim();
  }

  return { body, completed };
}

function mergeTagsIntoNotes(notes: string | null, tags: string[]): string | null {
  if (!tags.length) return notes;
  const tagText = tags.join(' ');
  if (!notes) return tagText;
  return notes.includes(tagText) ? notes : `${notes}
${tagText}`;
}

function looksLikeMarkdown(raw: string): boolean {
  const lines = raw.split(/\r?\n/);
  return lines.some((l) =>
    /^\s*(?:(?:[-*+]\s*)?\[\s*[xX✓✔]?\s*\]|[-*+]\s+|#+\s+|\d+[.)、]\s+|[☐☑✅])/.test(l),
  );
}

function parseFromCsv(raw: string, opts: BatchImportOptions): BatchImportParseResult {
  const rows = parseCsvRows(raw);
  if (rows.length < 2) {
    return { format: 'csv', tasks: [], skippedCompleted: 0, totalSubtasks: 0 };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const titleIdx = headers.findIndex((h) => CSV_TITLE_HEADERS.has(h));
  const priorityIdx = headers.findIndex((h) => CSV_PRIORITY_HEADERS.has(h));
  const dateIdx = headers.findIndex((h) => CSV_DATE_HEADERS.has(h));
  const notesIdx = headers.findIndex((h) => CSV_NOTES_HEADERS.has(h));
  const statusIdx = headers.findIndex((h) => CSV_STATUS_HEADERS.has(h));
  const durationIdx = headers.findIndex((h) => CSV_DURATION_HEADERS.has(h));

  const effectiveTitleIdx = titleIdx >= 0 ? titleIdx : 0;
  const tasks: ParsedImportTask[] = [];
  let skippedCompleted = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const strippedCsv = stripListPrefix(r[effectiveTitleIdx] ?? '');
    const rawTitle = strippedCsv.body;
    if (!rawTitle) continue;

    const completed = statusIdx >= 0 ? isCompletedValue(r[statusIdx]) : false;
    if (completed && !opts.includeCompleted) {
      skippedCompleted += 1;
      continue;
    }

    const parsed = parseQuickCaptureInput(
      rawTitle,
      opts.now,
      opts.rolloverHour ?? 4,
      opts.locale ?? 'zh-CN',
    );
    const csvPriority = priorityIdx >= 0 ? normalizePriority(r[priorityIdx]) : undefined;
    const csvDate = dateIdx >= 0 ? normalizeDateString(r[dateIdx]) : null;
    const csvDuration = durationIdx >= 0 ? parseDurationMinutes(r[durationIdx]) : null;
    const csvNotes = notesIdx >= 0 ? (r[notesIdx] ?? '').trim() || null : null;

    tasks.push({
      title: parsed.title || rawTitle,
      priority: csvPriority ?? parsed.priority,
      estimatedMin: csvDuration ?? parsed.estimatedMin,
      startAt: parsed.startAt,
      dueAt: parsed.dueAt,
      scheduledDate: csvDate ?? (parsed.scheduledDate || opts.logicalToday),
      recurrence: parsed.recurrence,
      notes: mergeTagsIntoNotes(csvNotes, parsed.tags),
      subtasks: [],
      completed,
    });
  }

  return {
    format: 'csv',
    tasks,
    skippedCompleted,
    totalSubtasks: 0,
  };
}

function parseFromLines(
  raw: string,
  format: 'markdown' | 'text',
  opts: BatchImportOptions,
): BatchImportParseResult {
  const lines = raw.split(/\r?\n/);
  const tasks: ParsedImportTask[] = [];
  let skippedCompleted = 0;
  let totalSubtasks = 0;
  let skipSubtasksOfLast = false;

  for (const line of lines) {
    if (!line.trim()) continue;
    // Skip Markdown headings (# Section) and horizontal rules (---)
    if (/^\s*#{1,6}\s+/.test(line) || /^\s*[-*_]{3,}\s*$/.test(line)) {
      continue;
    }

    const indentMatch = line.match(/^(\s*)/);
    const indentLen = indentMatch ? indentMatch[1].replace(/\t/g, '  ').length : 0;

    const stripped = stripListPrefix(line);
    const body = stripped.body;
    const completed = stripped.completed;

    if (!body) continue;

    // Indented lines (>= 2 spaces) attach as subtasks to the preceding parent task
    if (indentLen >= 2 && (tasks.length > 0 || skipSubtasksOfLast)) {
      if (skipSubtasksOfLast) continue;
      if (completed && !opts.includeCompleted) continue;
      tasks[tasks.length - 1].subtasks.push(body);
      totalSubtasks += 1;
      continue;
    }

    if (completed && !opts.includeCompleted) {
      skippedCompleted += 1;
      skipSubtasksOfLast = true;
      continue;
    }

    skipSubtasksOfLast = false;
    const parsed = parseQuickCaptureInput(
      body,
      opts.now,
      opts.rolloverHour ?? 4,
      opts.locale ?? 'zh-CN',
    );

    tasks.push({
      title: parsed.title || body,
      priority: parsed.priority,
      estimatedMin: parsed.estimatedMin,
      startAt: parsed.startAt,
      dueAt: parsed.dueAt,
      scheduledDate: parsed.scheduledDate || opts.logicalToday,
      recurrence: parsed.recurrence,
      notes: mergeTagsIntoNotes(null, parsed.tags),
      subtasks: [],
      completed,
    });
  }

  return {
    format,
    tasks,
    skippedCompleted,
    totalSubtasks,
  };
}

export function parseBatchImportText(
  rawText: string,
  opts: BatchImportOptions,
): BatchImportParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { format: 'text', tasks: [], skippedCompleted: 0, totalSubtasks: 0 };
  }

  if (looksLikeCsv(trimmed)) {
    return parseFromCsv(trimmed, opts);
  }
  if (looksLikeMarkdown(trimmed)) {
    return parseFromLines(trimmed, 'markdown', opts);
  }
  return parseFromLines(trimmed, 'text', opts);
}
