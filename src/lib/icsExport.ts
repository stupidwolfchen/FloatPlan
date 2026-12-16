import type { Task } from '../types';

export interface IcsExportOptions {
  calendarName?: string;
  now?: Date;
}

/**
 * Escapes RFC 5545 TEXT values (\, ;, ,, and newlines).
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date into strict UTC RFC 5545 format: YYYYMMDDTHHMMSSZ
 */
export function formatIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

/**
 * Formats YYYY-MM-DD into YYYYMMDD (validated so invalid dates do not roll over).
 */
export function formatIcsDateOnly(ymd: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return `${m[1]}${m[2]}${m[3]}`;
}

function nextDayIcsDateOnly(ymd: string): string | null {
  const valid = formatIcsDateOnly(ymd);
  if (!valid) return null;
  const year = Number(valid.slice(0, 4));
  const month = Number(valid.slice(4, 6));
  const day = Number(valid.slice(6, 8));
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${next.getUTCFullYear()}${pad2(next.getUTCMonth() + 1)}${pad2(next.getUTCDate())}`;
}

function parseValidDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Generates an RFC 5545 compliant .ics calendar string for FloatPlan tasks.
 * - Stable UID per task (`${task.id}@floatplan.local`) prevents duplicates on re-import
 * - Exclusive DTEND (for both timed and all-day events)
 * - Escaped SUMMARY & DESCRIPTION
 */
export function buildTasksIcs(tasks: Task[], options: IcsExportOptions = {}): string {
  const now = options.now ?? new Date();
  const dtstamp = formatIcsUtc(now);
  const calName = escapeIcsText(options.calendarName ?? '微澜待办 FloatPlan');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FloatPlan//Floating Todo//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calName}`,
  ];

  for (const task of tasks) {
    if (task.deletedAt || task.status === 'abandoned') continue;

    const startDate = parseValidDate(task.startAt);
    const dueDate = parseValidDate(task.dueAt);
    const durationMs = Math.max(15, task.estimatedMin ?? 30) * 60_000;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@floatplan.local`);
    lines.push(`DTSTAMP:${dtstamp}`);

    if (startDate && dueDate && dueDate.getTime() > startDate.getTime()) {
      lines.push(`DTSTART:${formatIcsUtc(startDate)}`);
      lines.push(`DTEND:${formatIcsUtc(dueDate)}`);
    } else if (startDate) {
      lines.push(`DTSTART:${formatIcsUtc(startDate)}`);
      lines.push(`DTEND:${formatIcsUtc(new Date(startDate.getTime() + durationMs))}`);
    } else if (dueDate) {
      const derivedStart = new Date(dueDate.getTime() - durationMs);
      lines.push(`DTSTART:${formatIcsUtc(derivedStart)}`);
      lines.push(`DTEND:${formatIcsUtc(dueDate)}`);
    } else {
      const dateStr = formatIcsDateOnly(task.scheduledDate);
      const nextStr = nextDayIcsDateOnly(task.scheduledDate);
      if (dateStr && nextStr) {
        lines.push(`DTSTART;VALUE=DATE:${dateStr}`);
        lines.push(`DTEND;VALUE=DATE:${nextStr}`);
      } else {
        const fallbackYmd = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
        lines.push(`DTSTART;VALUE=DATE:${formatIcsDateOnly(fallbackYmd)!}`);
        lines.push(`DTEND;VALUE=DATE:${nextDayIcsDateOnly(fallbackYmd)!}`);
      }
    }

    const summaryPrefix = `[${task.priority}] `;
    lines.push(`SUMMARY:${escapeIcsText(`${summaryPrefix}${task.title}`)}`);

    const descParts: string[] = [];
    if (task.notes && task.notes.trim()) {
      descParts.push(task.notes.trim());
    }
    if (task.subtasks.length > 0) {
      descParts.push(
        task.subtasks
          .map((s) => `${s.completed ? '[x]' : '[ ]'} ${s.title}`)
          .join('\n'),
      );
    }
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n\n'))}`);
    }

    if (task.status === 'completed') {
      lines.push('STATUS:COMPLETED');
    } else {
      lines.push('STATUS:CONFIRMED');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadTasksIcs(
  tasks: Task[],
  filename = 'floatplan-tasks.ics',
  options?: IcsExportOptions,
): boolean {
  const exportable = tasks.filter((t) => !t.deletedAt && t.status !== 'abandoned');
  if (exportable.length === 0) return false;
  const content = buildTasksIcs(exportable, options);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
