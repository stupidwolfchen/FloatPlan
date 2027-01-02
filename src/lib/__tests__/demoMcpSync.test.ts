import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import { DEMO_MCP_PRESETS, selectNextDemoMcpPreset } from '../demoMcpSync';

function makeTask(id: string, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title,
    priority: 'P1',
    estimatedMin: 30,
    startAt: null,
    dueAt: null,
    notes: null,
    tags: ['MCP'],
    scheduledDate: '2027-01-02',
    recurrence: null,
    status: 'pending',
    isFocused: false,
    focusStartedAt: null,
    focusState: 'focusing',
    attentionMessage: null,
    sourceApp: 'Claude Code',
    sourceBundleId: null,
    sourceWindowTitle: null,
    sourcePid: null,
    sourceCwd: null,
    actualSec: 0,
    manualOrder: 0,
    createdAt: '2027-01-02T00:00:00.000Z',
    updatedAt: '2027-01-02T00:00:00.000Z',
    completedAt: null,
    deletedAt: null,
    subtasks: [],
    ...overrides,
  };
}

describe('selectNextDemoMcpPreset', () => {
  it('creates the first preset on initial trigger', () => {
    const result = selectNextDemoMcpPreset([], null, 0);
    expect(result.kind).toBe('create');
    expect(result.preset.title).toBe(DEMO_MCP_PRESETS[0].title);
    expect(result.preset.subtasks).toEqual(['同步 bloom 参数', '校验 WebGL 进度轨']);
    expect(result.nextCursor).toBe(1);
  });

  it('reuses the last synced task while it remains active and pending', () => {
    const existing = makeTask('t-1', DEMO_MCP_PRESETS[0].title);
    const result = selectNextDemoMcpPreset([existing], 't-1', 1);
    expect(result.kind).toBe('reuse');
    if (result.kind === 'reuse') {
      expect(result.existingTask.id).toBe('t-1');
    }
    expect(result.preset.title).toBe(DEMO_MCP_PRESETS[0].title);
    expect(result.nextCursor).toBe(1);
  });

  it('rotates to the next preset once the synced task is completed or deleted', () => {
    const completed = makeTask('t-1', DEMO_MCP_PRESETS[0].title, {
      status: 'completed',
      completedAt: '2027-01-02T01:00:00.000Z',
    });
    const afterComplete = selectNextDemoMcpPreset([completed], 't-1', 1);
    expect(afterComplete.kind).toBe('create');
    expect(afterComplete.preset.title).toBe(DEMO_MCP_PRESETS[1].title);
    expect(afterComplete.nextCursor).toBe(2);

    const deleted = makeTask('t-2', DEMO_MCP_PRESETS[1].title, {
      deletedAt: '2027-01-02T01:05:00.000Z',
    });
    const afterDelete = selectNextDemoMcpPreset([completed, deleted], 't-2', 2);
    expect(afterDelete.kind).toBe('create');
    expect(afterDelete.preset.title).toBe(DEMO_MCP_PRESETS[2].title);
    expect(afterDelete.nextCursor).toBe(0);
  });

  it('wraps around cleanly after all presets are completed', () => {
    const completedAll = DEMO_MCP_PRESETS.map((p, idx) =>
      makeTask(`t-${idx}`, p.title, {
        status: 'completed',
        completedAt: '2027-01-02T02:00:00.000Z',
      }),
    );
    const result = selectNextDemoMcpPreset(completedAll, `t-2`, 0);
    expect(result.kind).toBe('create');
    expect(result.preset.title).toBe(DEMO_MCP_PRESETS[0].title);
    expect(result.nextCursor).toBe(1);
  });

  it('reuses an active matching task when all presets already exist', () => {
    const allActive = DEMO_MCP_PRESETS.map((p, idx) => makeTask(`active-${idx}`, p.title));
    const result = selectNextDemoMcpPreset(allActive, null, 1);
    expect(result.kind).toBe('reuse');
    if (result.kind === 'reuse') {
      expect(result.existingTask.id).toBe('active-1');
    }
    expect(result.preset.title).toBe(DEMO_MCP_PRESETS[1].title);
  });
});
