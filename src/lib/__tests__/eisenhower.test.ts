import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Priority, Task } from '../../types';
import { formatPriorityBadge, getPriorityOptions } from '../appearance';
import { parseBatchImportText } from '../batchImport';
import {
  QUADRANT_SPECS,
  collectMatrixTasks,
  formatQuadrantTooltip,
  getQuadrantSpec,
  groupTasksByQuadrant,
  loadTodoViewMode,
  saveTodoViewMode,
} from '../eisenhower';
import { parseQuickCaptureInput, replacePriorityTokenInInput } from '../nlp';

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Task',
    priority: overrides.priority ?? 'P1',
    estimatedMin: 'estimatedMin' in overrides ? (overrides.estimatedMin ?? null) : 30,
    startAt: overrides.startAt ?? null,
    dueAt: overrides.dueAt ?? null,
    notes: overrides.notes ?? null,
    tags: overrides.tags ?? [],
    scheduledDate: overrides.scheduledDate ?? '2026-12-06',
    status: overrides.status ?? 'pending',
    isFocused: overrides.isFocused ?? false,
    focusStartedAt: overrides.focusStartedAt ?? null,
    actualSec: overrides.actualSec ?? 0,
    manualOrder: overrides.manualOrder ?? 0,
    createdAt: overrides.createdAt ?? '2026-12-06T09:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-06T09:00:00Z',
    completedAt: overrides.completedAt ?? null,
    deletedAt: overrides.deletedAt ?? null,
    subtasks: overrides.subtasks ?? [],
  };
}

describe('Eisenhower quadrant specs and tooltips', () => {
  it('defines all four quadrants with CSS variable tokens and falls back to Q2/P1', () => {
    expect(QUADRANT_SPECS.map((s) => `${s.id}:${s.priority}`)).toEqual([
      'q1:P0',
      'q2:P1',
      'q3:P2',
      'q4:P3',
    ]);
    expect(getQuadrantSpec('P0').id).toBe('q1');
    expect(getQuadrantSpec('P1').id).toBe('q2');
    expect(getQuadrantSpec('P2').id).toBe('q3');
    expect(getQuadrantSpec('P3').id).toBe('q4');
    expect(getQuadrantSpec('INVALID' as Priority).id).toBe('q2');
  });

  it('formats zh-CN and en tooltips accurately and syncs appearance priority labels', () => {
    expect(formatQuadrantTooltip('P0', 'zh-CN')).toBe('P0 · 重要且紧急（马上做）');
    expect(formatQuadrantTooltip('P1', 'zh-CN')).toBe('P1 · 重要不紧急（计划做）');
    expect(formatQuadrantTooltip('P2', 'zh-CN')).toBe('P2 · 紧急不重要（快处理）');
    expect(formatQuadrantTooltip('P3', 'zh-CN')).toBe('P3 · 不重要不紧急（有空做）');

    expect(formatQuadrantTooltip('P0', 'en')).toBe('P0 · Urgent & Important (Do First)');
    expect(formatQuadrantTooltip('P1', 'en')).toBe('P1 · Important, Not Urgent (Schedule)');
    expect(formatQuadrantTooltip('P2', 'en')).toBe('P2 · Urgent, Not Important (Delegate)');
    expect(formatQuadrantTooltip('P3', 'en')).toBe('P3 · Neither Urgent nor Imp. (Later)');

    expect(getPriorityOptions('code', 'zh-CN')).toEqual([
      { value: 'P0', label: 'P0 重要紧急', short: 'P0' },
      { value: 'P1', label: 'P1 重要不紧急', short: 'P1' },
      { value: 'P2', label: 'P2 紧急不重要', short: 'P2' },
      { value: 'P3', label: 'P3 不重要不紧急', short: 'P3' },
    ]);
    expect(getPriorityOptions('code', 'en')).toEqual([
      { value: 'P0', label: 'P0 Do First', short: 'P0' },
      { value: 'P1', label: 'P1 Schedule', short: 'P1' },
      { value: 'P2', label: 'P2 Delegate', short: 'P2' },
      { value: 'P3', label: 'P3 Later', short: 'P3' },
    ]);
    expect(formatPriorityBadge('P0', 'code', 'zh-CN')).toBe('P0');
  });
});

describe('groupTasksByQuadrant', () => {
  it('buckets tasks by P0-P3 and sorts each bucket according to sortMode', () => {
    const tasks = [
      makeTask({ id: 'p0-b', priority: 'P0', manualOrder: 2 }),
      makeTask({ id: 'p0-a', priority: 'P0', manualOrder: 1 }),
      makeTask({ id: 'p1-a', priority: 'P1', manualOrder: 3 }),
      makeTask({ id: 'p2-b', priority: 'P2', manualOrder: 5 }),
      makeTask({ id: 'p2-a', priority: 'P2', manualOrder: 4 }),
      makeTask({ id: 'p3-a', priority: 'P3', manualOrder: 0 }),
    ];

    const manual = groupTasksByQuadrant(tasks, 'manual');
    expect(manual.P0.map((t) => t.id)).toEqual(['p0-a', 'p0-b']);
    expect(manual.P1.map((t) => t.id)).toEqual(['p1-a']);
    expect(manual.P2.map((t) => t.id)).toEqual(['p2-a', 'p2-b']);
    expect(manual.P3.map((t) => t.id)).toEqual(['p3-a']);

    const smartTasks = [
      makeTask({ id: 'later', priority: 'P1', dueAt: '2099-12-06T15:00:00Z', manualOrder: 0 }),
      makeTask({ id: 'overdue', priority: 'P1', dueAt: '2020-12-06T09:00:00Z', manualOrder: 1 }),
    ];
    const smart = groupTasksByQuadrant(smartTasks, 'smart');
    expect(smart.P1.map((t) => t.id)).toEqual(['overdue', 'later']);
    expect(smart.P0).toEqual([]);
    expect(smart.P2).toEqual([]);
    expect(smart.P3).toEqual([]);
  });
});

describe('collectMatrixTasks', () => {
  const snapshot = {
    todayTasks: [
      makeTask({ id: 't1', tags: ['Work', 'focus'] }),
      makeTask({ id: 't-done', status: 'completed', tags: ['work'] }),
      makeTask({ id: 't-del', deletedAt: '2026-12-06T10:00:00Z', tags: ['work'] }),
      makeTask({ id: 'shared', title: 'Today copy', tags: ['#Design'] }),
    ],
    inboxTasks: [
      makeTask({ id: 'in1', scheduledDate: '', tags: ['personal'] }),
      makeTask({ id: 'in-aban', scheduledDate: '', status: 'abandoned', tags: ['personal'] }),
      makeTask({ id: 'shared', title: 'Inbox duplicate', tags: ['design'] }),
    ],
    rolloverTasks: [
      makeTask({ id: 'r1', scheduledDate: '2026-12-05', tags: ['work'] }),
    ],
    upcomingTasks: [
      makeTask({ id: 'u1', scheduledDate: '2026-12-08', tags: ['#WORK'] }),
      makeTask({ id: 'u-del', scheduledDate: '2026-12-09', deletedAt: '2026-12-06T10:00:00Z' }),
    ],
  };

  it('filters pending non-deleted tasks by scope', () => {
    expect(collectMatrixTasks(snapshot, 'today').map((t) => t.id)).toEqual(['t1', 'shared']);
    expect(collectMatrixTasks(snapshot, 'inbox').map((t) => t.id)).toEqual(['in1', 'shared']);
    expect(
      collectMatrixTasks({ ...snapshot, inboxTasks: undefined }, 'inbox'),
    ).toEqual([]);
  });

  it('deduplicates tasks by id in all scope preserving first entry', () => {
    const all = collectMatrixTasks(snapshot, 'all');
    expect(all.map((t) => t.id)).toEqual(['t1', 'shared', 'in1', 'r1', 'u1']);
    expect(all.find((t) => t.id === 'shared')?.title).toBe('Today copy');
  });

  it('filters by tag case-insensitively stripping leading #', () => {
    expect(collectMatrixTasks(snapshot, 'all', '#work').map((t) => t.id)).toEqual([
      't1',
      'r1',
      'u1',
    ]);
    expect(collectMatrixTasks(snapshot, 'all', 'Work').map((t) => t.id)).toEqual([
      't1',
      'r1',
      'u1',
    ]);
    expect(collectMatrixTasks(snapshot, 'all', '#design').map((t) => t.id)).toEqual(['shared']);
    expect(collectMatrixTasks(snapshot, 'all', '   ').map((t) => t.id)).toEqual([
      't1',
      'shared',
      'in1',
      'r1',
      'u1',
    ]);
  });
});

describe('Todo view mode persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to list when storage is missing, persists matrix/list, and handles invalid values', () => {
    expect(loadTodoViewMode()).toBe('list');
    expect(() => saveTodoViewMode('matrix')).not.toThrow();

    const backing = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
      clear: () => {
        backing.clear();
      },
    };
    vi.stubGlobal('localStorage', mockStorage);

    expect(loadTodoViewMode()).toBe('list');
    saveTodoViewMode('matrix');
    expect(mockStorage.getItem('floatplan_todo_view_mode_v1')).toBe('matrix');
    expect(loadTodoViewMode()).toBe('matrix');
    saveTodoViewMode('list');
    expect(loadTodoViewMode()).toBe('list');
    mockStorage.setItem('floatplan_todo_view_mode_v1', 'unknown');
    expect(loadTodoViewMode()).toBe('list');
  });
});

describe('Eisenhower NLP 4-quadrant parsing', () => {
  const now = new Date(2026, 11, 6, 10, 0, 0);

  it('defaults untagged input and batch import lines to P1', () => {
    const parsed = parseQuickCaptureInput('整理季度总结', now, 4, 'zh-CN');
    expect(parsed.priority).toBe('P1');
    expect(parsed.tokens.filter((t) => t.kind === 'priority')).toHaveLength(0);

    const imported = parseBatchImportText('整理季度总结\n!q3 回复邮件', {
      logicalToday: '2026-12-06',
      now,
    });
    expect(imported.tasks[0].priority).toBe('P1');
    expect(imported.tasks[1].priority).toBe('P2');

    const csvImported = parseBatchImportText(
      ['Title,Priority', '任务甲,重要不紧急', '任务乙,q1', '任务丙,delegate', '任务丁,第四象限'].join('\n'),
      { logicalToday: '2026-12-06', now },
    );
    expect(csvImported.tasks.map((t) => t.priority)).toEqual(['P1', 'P0', 'P2', 'P3']);
  });

  it.each<[string, Priority, string]>([
    // Q1 / P0
    ['p0 修bug', 'P0', '修bug'],
    ['!p0 修bug', 'P0', '修bug'],
    ['重要且紧急 修bug', 'P0', '修bug'],
    ['重要紧急 修bug', 'P0', '修bug'],
    ['紧急且重要 修bug', 'P0', '修bug'],
    ['紧急重要 修bug', 'P0', '修bug'],
    ['马上做 修bug', 'P0', '修bug'],
    ['第一象限 修bug', 'P0', '修bug'],
    ['一象限 复盘', 'P0', '复盘'],
    ['q1 修bug', 'P0', '修bug'],
    ['!q1 修bug', 'P0', '修bug'],
    ['紧急 修bug', 'P0', '修bug'],
    ['必做 修bug', 'P0', '修bug'],
    ['!urgent Fix bug', 'P0', 'Fix bug'],
    ['!must Ship fix', 'P0', 'Ship fix'],
    ['!do-first Fix bug', 'P0', 'Fix bug'],
    ['!重要紧急 修bug', 'P0', '修bug'],
    // Q2 / P1
    ['p1 写方案', 'P1', '写方案'],
    ['!p1 写方案', 'P1', '写方案'],
    ['重要不紧急 写方案', 'P1', '写方案'],
    ['!重要不紧急 写方案', 'P1', '写方案'],
    ['计划做 写方案', 'P1', '写方案'],
    ['第二象限 写方案', 'P1', '写方案'],
    ['二象限 阅读', 'P1', '阅读'],
    ['q2 写方案', 'P1', '写方案'],
    ['!q2 写方案', 'P1', '写方案'],
    ['!重要 写方案', 'P1', '写方案'],
    ['!优先 写方案', 'P1', '写方案'],
    ['!高 写方案', 'P1', '写方案'],
    ['!high Write RFC', 'P1', 'Write RFC'],
    ['!important Write RFC', 'P1', 'Write RFC'],
    ['!schedule Plan roadmap', 'P1', 'Plan roadmap'],
    // Q3 / P2
    ['p2 回消息', 'P2', '回消息'],
    ['!p2 回消息', 'P2', '回消息'],
    ['紧急不重要 回消息', 'P2', '回消息'],
    ['!紧急不重要 回消息', 'P2', '回消息'],
    ['快处理 回消息', 'P2', '回消息'],
    ['委派 回消息', 'P2', '回消息'],
    ['第三象限 回消息', 'P2', '回消息'],
    ['三象限 报销', 'P2', '报销'],
    ['q3 回消息', 'P2', '回消息'],
    ['!q3 回消息', 'P2', '回消息'],
    ['!常规 回消息', 'P2', '回消息'],
    ['!中 回消息', 'P2', '回消息'],
    ['!med Reply email', 'P2', 'Reply email'],
    ['!medium Reply email', 'P2', 'Reply email'],
    ['!delegate Reply email', 'P2', 'Reply email'],
    // Q4 / P3
    ['p3 整理书签', 'P3', '整理书签'],
    ['!p3 整理书签', 'P3', '整理书签'],
    ['不重要不紧急 整理书签', 'P3', '整理书签'],
    ['!不重要不紧急 整理书签', 'P3', '整理书签'],
    ['不紧急不重要 整理书签', 'P3', '整理书签'],
    ['有空做 整理书签', 'P3', '整理书签'],
    ['暂缓 整理书签', 'P3', '整理书签'],
    ['第四象限 整理书签', 'P3', '整理书签'],
    ['四象限 整理书签', 'P3', '整理书签'],
    ['q4 整理书签', 'P3', '整理书签'],
    ['!q4 整理书签', 'P3', '整理书签'],
    ['!不紧急 整理书签', 'P3', '整理书签'],
    ['!低 整理书签', 'P3', '整理书签'],
    ['!稍后 整理书签', 'P3', '整理书签'],
    ['!有空 整理书签', 'P3', '整理书签'],
    ['!low Clean bookmarks', 'P3', 'Clean bookmarks'],
    ['!later Clean bookmarks', 'P3', 'Clean bookmarks'],
  ])('parses "%s" as %s with title "%s"', (input, expectedPriority, expectedTitle) => {
    const parsed = parseQuickCaptureInput(input, now, 4, 'zh-CN');
    expect(parsed.priority).toBe(expectedPriority);
    expect(parsed.title).toBe(expectedTitle);
    const priToken = parsed.tokens.find((t) => t.kind === 'priority');
    expect(priToken?.label).toBe(expectedPriority);
  });

  it('guards against splitting multi-char phrases and mid-sentence false positives', () => {
    const q2 = parseQuickCaptureInput('写方案 重要不紧急', now, 4, 'zh-CN');
    expect(q2.priority).toBe('P1');
    expect(q2.title).toBe('写方案');
    expect(q2.tokens.filter((t) => t.kind === 'priority')).toHaveLength(1);
    expect(q2.tokens.find((t) => t.kind === 'priority')?.raw).toBe('重要不紧急');

    const q4 = parseQuickCaptureInput('整理书签 不重要不紧急', now, 4, 'zh-CN');
    expect(q4.priority).toBe('P3');
    expect(q4.title).toBe('整理书签');
    expect(q4.tokens.find((t) => t.kind === 'priority')?.raw).toBe('不重要不紧急');

    const q1Plan = parseQuickCaptureInput('Q1计划 复盘', now, 4, 'zh-CN');
    expect(q1Plan.title).toBe('Q1计划 复盘');
    expect(q1Plan.tokens.filter((t) => t.kind === 'priority')).toHaveLength(0);

    const quarterRoadmap = parseQuickCaptureInput('Review Q4 roadmap, align milestones', now, 4, 'en');
    expect(quarterRoadmap.title).toBe('Review Q4 roadmap, align milestones');
    expect(quarterRoadmap.tokens.filter((t) => t.kind === 'priority')).toHaveLength(0);
    expect(replacePriorityTokenInInput('Review Q4 roadmap', 'P0')).toEqual({
      text: 'Review Q4 roadmap',
      replaced: false,
    });

    const midSentence = parseQuickCaptureInput('处理紧急问题', now, 4, 'zh-CN');
    expect(midSentence.title).toBe('处理紧急问题');
    expect(midSentence.priority).toBe('P1');
    expect(midSentence.tokens.filter((t) => t.kind === 'priority')).toHaveLength(0);

    expect(replacePriorityTokenInInput('重要不紧急 写方案', 'P0')).toEqual({
      text: 'P0 写方案',
      replaced: true,
    });
  });
});
