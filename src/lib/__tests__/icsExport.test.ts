import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import { buildTasksIcs, escapeIcsText, formatIcsDateOnly } from '../icsExport';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: '准备评审, 汇总; 重点',
    notes: '第一行\n第二行, 含分号; 与反斜杠\\',
    priority: 'P1',
    estimatedMin: 45,
    actualSec: 0,
    startAt: '2026-12-16T06:00:00.000Z',
    dueAt: '2026-12-16T07:00:00.000Z',
    scheduledDate: '2026-12-16',
    status: 'pending',
    isFocused: false,
    focusState: 'focusing',
    focusStartedAt: null,
    manualOrder: 0,
    createdAt: '2026-12-16T01:00:00.000Z',
    updatedAt: '2026-12-16T01:00:00.000Z',
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    subtasks: [],
    ...overrides,
  };
}

describe('icsExport (RFC 5545)', () => {
  it('escapes commas, semicolons, backslashes, and newlines', () => {
    expect(escapeIcsText('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne');
  });

  it('rejects invalid calendar dates without rolling over', () => {
    expect(formatIcsDateOnly('2026-02-30')).toBeNull();
    expect(formatIcsDateOnly('2026-12-16')).toBe('20261216');
  });

  it('builds valid timed VEVENT with stable UID, exclusive DTEND, and CRLF', () => {
    const ics = buildTasksIcs([makeTask()], {
      now: new Date('2026-12-16T05:00:00.000Z'),
    });
    expect(ics.includes('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('UID:task-1@floatplan.local\r\n');
    expect(ics).toContain('DTSTAMP:20261216T050000Z\r\n');
    expect(ics).toContain('DTSTART:20261216T060000Z\r\n');
    expect(ics).toContain('DTEND:20261216T070000Z\r\n');
    expect(ics).toContain('SUMMARY:[P1] 准备评审\\, 汇总\\; 重点\r\n');
    expect(ics).toContain('DESCRIPTION:第一行\\n第二行\\, 含分号\\; 与反斜杠\\\\\r\n');
  });

  it('uses exclusive next-day DTEND for all-day tasks without clock times', () => {
    const ics = buildTasksIcs(
      [makeTask({ id: 'allday-1', startAt: null, dueAt: null, scheduledDate: '2026-12-31' })],
      { now: new Date('2026-12-16T05:00:00.000Z') },
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n');
  });

  it('skips deleted and abandoned tasks', () => {
    const ics = buildTasksIcs([
      makeTask({ id: 'del-1', deletedAt: '2026-12-16T02:00:00Z' }),
      makeTask({ id: 'ab-1', status: 'abandoned' }),
      makeTask({ id: 'ok-1' }),
    ]);
    expect(ics).not.toContain('del-1@floatplan.local');
    expect(ics).not.toContain('ab-1@floatplan.local');
    expect(ics).toContain('ok-1@floatplan.local');
  });
});
