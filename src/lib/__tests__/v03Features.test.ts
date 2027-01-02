import { describe, expect, it, beforeEach } from 'vitest';
import { api, DEFAULT_SETTINGS } from '../api';
import {
  buildEmotionalMoodStamp,
  buildSocialCaption,
  type TrajectoryShareData,
} from '../trajectoryShareCard';
import { DEFAULT_SHORTCUTS } from '../shortcuts';

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, val: string) => {
      memoryStorage.set(key, String(val));
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
    clear: () => memoryStorage.clear(),
  },
  configurable: true,
});
Object.defineProperty(globalThis, 'window', {
  value: {
    dispatchEvent: () => true,
  },
  configurable: true,
});

function makeShareData(overrides: Partial<TrajectoryShareData> = {}): TrajectoryShareData {
  return {
    rangeDays: 7,
    logicalToday: '2027-01-01',
    locale: 'en',
    totalFocusedSec: 1800,
    totalCompleted: 1,
    totalSubtasksDone: 1,
    highPriorityDone: 0,
    activeDays: 1,
    streakDays: 1,
    peakWindowLabel: null,
    peakWindowRange: null,
    echoInsight: 'One calm sprout settled today.',
    buckets: [],
    highlights: [{ title: 'Ship calm drawer', priority: 'P1', dateLabel: 'Jan 01', focusedSec: 1800 }],
    ...overrides,
  };
}

describe('v0.3.0 structured tags, Inbox isolation, and Alt+N defaults', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it('defaults global quick capture shortcut to Alt+N and drawer dock to right unpinned ear tab', () => {
    expect(DEFAULT_SHORTCUTS.quickCapture).toBe('Alt+N');
    expect(DEFAULT_SETTINGS.shortcutQuickCapture).toBe('Alt+N');
    expect(DEFAULT_SETTINGS.drawerDockEdge).toBe('right');
    expect(DEFAULT_SETTINGS.drawerPinned).toBe(false);
    expect(DEFAULT_SETTINGS.drawerHoverOpen).toBe(true);
    expect(DEFAULT_SETTINGS.earFocusStripPinned).toBe(false);
  });

  it('normalizes structured #tags and keeps Inbox tasks excluded from rollover', async () => {
    const inboxTask = await api.createTask({
      title: 'Read essay later',
      scheduledDate: '',
      tags: ['#reading', ' reading ', '##deep', ''],
    });
    expect(inboxTask.scheduledDate).toBe('');
    expect(inboxTask.tags).toEqual(['reading', 'deep']);

    const snap = await api.getSnapshot('2027-01-01');
    expect(snap.inboxTasks?.some((t) => t.id === inboxTask.id)).toBe(true);
    expect(snap.rolloverTasks.some((t) => t.id === inboxTask.id)).toBe(false);
    expect(snap.todayTasks.some((t) => t.id === inboxTask.id)).toBe(false);

    const found = await api.searchTasks('essay', 'reading');
    expect(found.map((t) => t.id)).toContain(inboxTask.id);
  });

  it('uses singular English grammar for 1 task, 1 sprout, and 1 active day in share posters', () => {
    const data = makeShareData({
      totalCompleted: 1,
      totalSubtasksDone: 1,
      activeDays: 1,
      streakDays: 1,
    });
    const stamp = buildEmotionalMoodStamp(data);
    const stampText = `${stamp.badge} ${stamp.headline} ${stamp.poeticNote}`;
    expect(stampText).not.toMatch(/\b1\s+(tasks|sprouts|days|ripples)\b/i);

    const caption = buildSocialCaption(data, 'minimal', false);
    expect(caption).not.toMatch(/\b1\s+(tasks|sprouts|days|ripples)\b/i);
    expect(caption).toMatch(/\b1\s+(sprout|task)\b/i);
  });
});
