import { describe, expect, it, beforeEach } from 'vitest';
import type { Task } from '../../types';
import { buildWorkReport, computeEstimateCalibration } from '../trajectoryReports';
import { applyImportedAppearancePrefs, loadAppearancePrefs } from '../appearance';

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
    clear: () => memoryStorage.clear(),
  },
  configurable: true,
});
Object.defineProperty(globalThis, 'window', {
  value: {
    dispatchEvent: () => true,
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  },
  configurable: true,
});

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    title: overrides.title ?? 'Sample task',
    priority: overrides.priority ?? 'P2',
    estimatedMin: overrides.estimatedMin ?? 30,
    startAt: null,
    dueAt: null,
    notes: null,
    tags: overrides.tags ?? [],
    scheduledDate: overrides.scheduledDate ?? '2026-12-31',
    recurrence: null,
    status: overrides.status ?? 'completed',
    isFocused: false,
    focusStartedAt: null,
    focusState: 'focusing',
    attentionMessage: null,
    sourceApp: null,
    sourceBundleId: null,
    sourceWindowTitle: null,
    sourcePid: null,
    sourceCwd: null,
    actualSec: overrides.actualSec ?? 1800,
    manualOrder: 0,
    createdAt: '2026-12-31T08:00:00Z',
    updatedAt: '2026-12-31T09:00:00Z',
    completedAt: overrides.completedAt ?? '2026-12-31T09:30:00Z',
    deletedAt: null,
    subtasks: [],
  };
}

describe('trajectoryReports & unified backup prefs', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it('builds clean paste-ready daily/weekly reports in plain & markdown without decorative emoji', () => {
    const tasks: Task[] = [
      makeTask({ id: '1', title: 'Finalize v0.4 plan', tags: ['product'], actualSec: 2700 }),
      makeTask({
        id: '2',
        title: 'Write release checklist',
        status: 'pending',
        completedAt: null,
        estimatedMin: 20,
      }),
    ];

    const mdToday = buildWorkReport({
      tasks,
      logicalToday: '2026-12-31',
      locale: 'en',
      scope: 'today',
      format: 'markdown',
    });
    expect(mdToday).toContain('## Daily Report (2026-12-31)');
    expect(mdToday).toContain('- [x] Finalize v0.4 plan');
    expect(mdToday).toContain('#product');
    expect(mdToday).toContain('- [ ] Write release checklist');

    const plainWeekZh = buildWorkReport({
      tasks,
      logicalToday: '2026-12-31',
      locale: 'zh-CN',
      scope: 'week',
      format: 'plain',
    });
    expect(plainWeekZh).toContain('工作周报');
    expect(plainWeekZh).toContain('Finalize v0.4 plan');
    expect(plainWeekZh).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it('computes gentle estimate vs actual calibration tones', () => {
    const dateSet = new Set(['2026-12-31']);
    const aligned = computeEstimateCalibration(
      [makeTask({ estimatedMin: 30, actualSec: 32 * 60 })],
      dateSet,
      4,
      'en',
    );
    expect(aligned.tone).toBe('aligned');

    const over = computeEstimateCalibration(
      [makeTask({ estimatedMin: 30, actualSec: 50 * 60 })],
      dateSet,
      4,
      'zh-CN',
    );
    expect(over.tone).toBe('over');
    expect(over.message).toContain('缓冲');

    const under = computeEstimateCalibration(
      [makeTask({ estimatedMin: 40, actualSec: 20 * 60 })],
      dateSet,
      4,
      'en',
    );
    expect(under.tone).toBe('under');
  });

  it('validates and applies imported appearance preferences safely', () => {
    const applied = applyImportedAppearancePrefs({
      preset: 'mist',
      mode: 'dark',
      petMode: 'panel',
      petVariant: 'cat',
      petActivity: 'roam', // must normalize to quiet
      fontPreset: 'serif',
    });
    expect(applied).not.toBeNull();
    const reloaded = loadAppearancePrefs();
    expect(reloaded.preset).toBe('mist');
    expect(reloaded.mode).toBe('dark');
    expect(reloaded.petMode).toBe('panel');
    expect(reloaded.petVariant).toBe('cat');
    expect(reloaded.petActivity).toBe('quiet');

    expect(applyImportedAppearancePrefs(null)).toBeNull();
    expect(applyImportedAppearancePrefs('bad')).toBeNull();
  });
});
