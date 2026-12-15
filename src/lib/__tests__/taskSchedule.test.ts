import { describe, expect, it, vi } from 'vitest';
import { resolveNewTaskSchedule, resolveTaskScheduleUpdate } from '../taskSchedule';
import { notifyTasksMutated, subscribeTasksMutated } from '../api';

describe('resolveTaskScheduleUpdate', () => {
  const today = '2026-12-15';

  it('moves scheduledDate when user only changes dueDate to a future day without clock times', () => {
    const res = resolveTaskScheduleUpdate(
      { scheduledDate: today, startAt: null, dueAt: null },
      { startDate: today, startTime: '', dueDate: '2026-12-17', dueTime: '' },
      today,
    );
    expect(res.scheduledDate).toBe('2026-12-17');
    expect(res.startAt).toBeNull();
    expect(res.dueAt).toBeNull();
  });

  it('moves scheduledDate when user changes dueDate with a dueTime and no startTime', () => {
    const res = resolveTaskScheduleUpdate(
      { scheduledDate: today, startAt: null, dueAt: null },
      { startDate: today, startTime: '', dueDate: '2026-12-16', dueTime: '18:00' },
      today,
    );
    expect(res.scheduledDate).toBe('2026-12-16');
    expect(res.startAt).toBeNull();
    expect(res.dueAt).not.toBeNull();
  });

  it('moves scheduledDate when user changes startDate to tomorrow', () => {
    const res = resolveTaskScheduleUpdate(
      { scheduledDate: today, startAt: null, dueAt: null },
      { startDate: '2026-12-16', startTime: '09:30', dueDate: '2026-12-16', dueTime: '11:00' },
      today,
    );
    expect(res.scheduledDate).toBe('2026-12-16');
    expect(res.startAt).not.toBeNull();
    expect(res.dueAt).not.toBeNull();
  });

  it('preserves cross-day dueAt when startTime is today and dueDate is future without dueTime', () => {
    const res = resolveTaskScheduleUpdate(
      { scheduledDate: today, startAt: null, dueAt: null },
      { startDate: today, startTime: '10:00', dueDate: '2026-12-18', dueTime: '' },
      today,
    );
    expect(res.scheduledDate).toBe(today);
    expect(res.startAt).not.toBeNull();
    expect(res.dueAt).not.toBeNull();
  });

  it('keeps scheduledDate on today when only editing times on the same day', () => {
    const res = resolveTaskScheduleUpdate(
      { scheduledDate: today, startAt: null, dueAt: null },
      { startDate: today, startTime: '14:00', dueDate: today, dueTime: '15:30' },
      today,
    );
    expect(res.scheduledDate).toBe(today);
    expect(res.startAt).not.toBeNull();
    expect(res.dueAt).not.toBeNull();
  });
});

describe('resolveNewTaskSchedule', () => {
  const today = '2026-12-15';
  const parsedToday = { scheduledDate: today, startAt: null, dueAt: null };

  it('respects dueDate-only manual selection without clock time', () => {
    const res = resolveNewTaskSchedule(
      { startDate: '', startTime: '', dueDate: '2026-12-17', dueTime: '' },
      parsedToday,
      today,
    );
    expect(res.scheduledDate).toBe('2026-12-17');
    expect(res.startAt).toBeNull();
    expect(res.dueAt).toBeNull();
  });

  it('preserves cross-day range when manual startDate is today and dueDate is future without clock time', () => {
    const res = resolveNewTaskSchedule(
      { startDate: today, startTime: '', dueDate: '2026-12-18', dueTime: '' },
      parsedToday,
      today,
    );
    expect(res.scheduledDate).toBe(today);
    expect(res.dueAt).not.toBeNull();
  });

  it('falls back to NLP parsed schedule when no manual fields are set', () => {
    const res = resolveNewTaskSchedule(
      { startDate: '', startTime: '', dueDate: '', dueTime: '' },
      { scheduledDate: '2026-12-16', startAt: '2026-12-16T01:00:00.000Z', dueAt: null },
      today,
    );
    expect(res.scheduledDate).toBe('2026-12-16');
    expect(res.startAt).toBe('2026-12-16T01:00:00.000Z');
  });
});

describe('tasks mutation event bus', () => {
  it('notifies subscribers cleanly and unsubscribes without leaks', () => {
    const spy = vi.fn();
    const unsub = subscribeTasksMutated(spy);
    notifyTasksMutated();
    expect(spy).toHaveBeenCalledTimes(1);
    unsub();
    notifyTasksMutated();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
