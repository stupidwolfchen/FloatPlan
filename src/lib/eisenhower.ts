import type { AppSnapshot, Priority, SortMode, Task } from '../types';
import type { ResolvedLocale } from './i18n';
import { sortTasks } from './sorting';

export type EisenhowerQuadrantId = 'q1' | 'q2' | 'q3' | 'q4';
export type TodoViewMode = 'list' | 'matrix';
export type EisenhowerScope = 'today' | 'inbox' | 'all';

export interface QuadrantSpec {
  id: EisenhowerQuadrantId;
  priority: Priority;
  titleZh: string;
  titleEn: string;
  actionZh: string;
  actionEn: string;
  shortDualZh: string;
  shortDualEn: string;
  accentVar: string;
  bgVar: string;
}

export const QUADRANT_SPECS: readonly QuadrantSpec[] = [
  {
    id: 'q1',
    priority: 'P0',
    titleZh: '重要且紧急',
    titleEn: 'Urgent & Important',
    actionZh: '马上做',
    actionEn: 'Do First',
    shortDualZh: 'P0 重要紧急',
    shortDualEn: 'P0 Do First',
    accentVar: 'var(--prio-p0)',
    bgVar: 'var(--prio-p0-bg)',
  },
  {
    id: 'q2',
    priority: 'P1',
    titleZh: '重要不紧急',
    titleEn: 'Important, Not Urgent',
    actionZh: '计划做',
    actionEn: 'Schedule',
    shortDualZh: 'P1 重要不紧急',
    shortDualEn: 'P1 Schedule',
    accentVar: 'var(--prio-p1)',
    bgVar: 'var(--prio-p1-bg)',
  },
  {
    id: 'q3',
    priority: 'P2',
    titleZh: '紧急不重要',
    titleEn: 'Urgent, Not Important',
    actionZh: '快处理',
    actionEn: 'Delegate',
    shortDualZh: 'P2 紧急不重要',
    shortDualEn: 'P2 Delegate',
    accentVar: 'var(--prio-p2)',
    bgVar: 'var(--prio-p2-bg)',
  },
  {
    id: 'q4',
    priority: 'P3',
    titleZh: '不重要不紧急',
    titleEn: 'Neither Urgent nor Imp.',
    actionZh: '有空做',
    actionEn: 'Later',
    shortDualZh: 'P3 不重要不紧急',
    shortDualEn: 'P3 Later',
    accentVar: 'var(--prio-p3)',
    bgVar: 'var(--prio-p3-bg)',
  },
];

const TODO_VIEW_MODE_STORAGE_KEY = 'floatplan_todo_view_mode_v1';

function normalizeTagKey(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim().toLowerCase();
}

export function getQuadrantSpec(priority: Priority): QuadrantSpec {
  return QUADRANT_SPECS.find((spec) => spec.priority === priority) ?? QUADRANT_SPECS[1];
}

export function formatQuadrantTooltip(priority: Priority, locale: ResolvedLocale): string {
  const spec = getQuadrantSpec(priority);
  return locale === 'zh-CN'
    ? `${spec.priority} · ${spec.titleZh}（${spec.actionZh}）`
    : `${spec.priority} · ${spec.titleEn} (${spec.actionEn})`;
}

export function groupTasksByQuadrant(
  tasks: Task[],
  sortMode: SortMode,
): Record<Priority, Task[]> {
  const buckets: Record<Priority, Task[]> = {
    P0: [],
    P1: [],
    P2: [],
    P3: [],
  };

  for (const task of tasks) {
    const priority = getQuadrantSpec(task.priority).priority;
    buckets[priority].push(task);
  }

  return {
    P0: sortTasks(buckets.P0, sortMode),
    P1: sortTasks(buckets.P1, sortMode),
    P2: sortTasks(buckets.P2, sortMode),
    P3: sortTasks(buckets.P3, sortMode),
  };
}

export function collectMatrixTasks(
  snapshot: Pick<AppSnapshot, 'todayTasks' | 'inboxTasks' | 'rolloverTasks' | 'upcomingTasks'>,
  scope: EisenhowerScope,
  activeTagFilter?: string | null,
): Task[] {
  let source: Task[];
  if (scope === 'today') {
    source = snapshot.todayTasks;
  } else if (scope === 'inbox') {
    source = snapshot.inboxTasks ?? [];
  } else {
    const seenIds = new Set<string>();
    source = [];
    const combined = [
      ...snapshot.todayTasks,
      ...(snapshot.inboxTasks ?? []),
      ...snapshot.rolloverTasks,
      ...(snapshot.upcomingTasks ?? []),
    ];
    for (const task of combined) {
      if (!seenIds.has(task.id)) {
        seenIds.add(task.id);
        source.push(task);
      }
    }
  }

  const tagKey = activeTagFilter ? normalizeTagKey(activeTagFilter) : '';
  return source.filter((task) => {
    if (task.deletedAt || task.status !== 'pending') return false;
    if (!tagKey) return true;
    return (task.tags ?? []).some((tag) => normalizeTagKey(tag) === tagKey);
  });
}

export function loadTodoViewMode(): TodoViewMode {
  try {
    if (typeof localStorage === 'undefined') return 'list';
    const stored = localStorage.getItem(TODO_VIEW_MODE_STORAGE_KEY);
    return stored === 'matrix' ? 'matrix' : 'list';
  } catch {
    return 'list';
  }
}

export function saveTodoViewMode(mode: TodoViewMode): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TODO_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage unavailability or quota errors
  }
}
