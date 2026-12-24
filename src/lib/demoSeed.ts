import type { Task } from '../types';

/**
 * Deterministic built-in demo dataset shared between Web Demo and Desktop App
 * (`?demo=1` or `?parity=1`, #92 P2) so both environments can be compared
 * side-by-side with identical tasks.
 */

export const PARITY_DEMO_QUERY_PARAM = 'demo';

export function isParityDemoModeRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get(PARITY_DEMO_QUERY_PARAM) === '1' || params.get('parity') === '1';
  } catch {
    return false;
  }
}

export function buildParityDemoTasks(logicalToday: string): Task[] {
  const baseTs = `${logicalToday}T09:00:00.000Z`;
  return [
    {
      id: 'parity-task-1',
      title: '完成 Tauri 与 Web 渲染一致性对齐',
      priority: 'P0',
      estimatedMin: 35,
      startAt: `${logicalToday}T09:30:00.000Z`,
      dueAt: `${logicalToday}T16:00:00.000Z`,
      scheduledDate: logicalToday,
      status: 'pending',
      isFocused: true,
      focusStartedAt: `${logicalToday}T09:30:00.000Z`,
      focusState: 'focusing',
      actualSec: 18 * 60,
      manualOrder: 0,
      createdAt: baseTs,
      updatedAt: baseTs,
      completedAt: null,
      deletedAt: null,
      subtasks: [
        {
          id: 'parity-sub-1',
          taskId: 'parity-task-1',
          title: '移除 SVG feTurbulence 水彩滤镜',
          completed: true,
          sortOrder: 0,
          createdAt: baseTs,
        },
        {
          id: 'parity-sub-2',
          taskId: 'parity-task-1',
          title: '统一表面令牌与阴影安全距',
          completed: false,
          sortOrder: 1,
          createdAt: baseTs,
        },
      ],
    },
    {
      id: 'parity-task-2',
      title: '核对五场景双端截图 Diff 报告',
      priority: 'P1',
      estimatedMin: 20,
      startAt: null,
      dueAt: `${logicalToday}T18:30:00.000Z`,
      scheduledDate: logicalToday,
      status: 'pending',
      isFocused: false,
      focusStartedAt: null,
      actualSec: 0,
      manualOrder: 1,
      createdAt: baseTs,
      updatedAt: baseTs,
      completedAt: null,
      deletedAt: null,
      subtasks: [],
    },
    {
      id: 'parity-task-3',
      title: '同步发布 Release 与 Web 演示页',
      priority: 'P1',
      estimatedMin: 15,
      startAt: null,
      dueAt: null,
      scheduledDate: logicalToday,
      status: 'completed',
      isFocused: false,
      focusStartedAt: null,
      actualSec: 15 * 60,
      manualOrder: 2,
      createdAt: baseTs,
      updatedAt: baseTs,
      completedAt: `${logicalToday}T10:15:00.000Z`,
      deletedAt: null,
      subtasks: [],
    },
  ];
}
