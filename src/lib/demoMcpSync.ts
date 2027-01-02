import type { Priority, Task } from '../types';

export interface DemoMcpPreset {
  title: string;
  subtasks: string[];
  priority: Priority;
  estimatedMin: number;
  toolName: 'add_task';
  sourceApp: 'Claude Code';
}

export const DEMO_MCP_PRESETS: readonly DemoMcpPreset[] = [
  {
    title: '优化胶囊光学预览',
    subtasks: ['同步 bloom 参数', '校验 WebGL 进度轨'],
    priority: 'P1',
    estimatedMin: 35,
    toolName: 'add_task',
    sourceApp: 'Claude Code',
  },
  {
    title: '补充耳签跨边磁吸单测',
    subtasks: ['覆盖左右换边阈值', '校验右键菜单边界'],
    priority: 'P1',
    estimatedMin: 30,
    toolName: 'add_task',
    sourceApp: 'Claude Code',
  },
  {
    title: '核对 macOS / Windows 视觉基线',
    subtasks: ['导出双端对比截图', '确认浅深主题对比度'],
    priority: 'P2',
    estimatedMin: 25,
    toolName: 'add_task',
    sourceApp: 'Claude Code',
  },
] as const;

export type DemoMcpSelection =
  | {
      kind: 'reuse';
      existingTask: Task;
      preset: DemoMcpPreset;
      nextCursor: number;
    }
  | {
      kind: 'create';
      preset: DemoMcpPreset;
      nextCursor: number;
    };

function isActivePendingTask(task: Task): boolean {
  return !task.deletedAt && task.status !== 'completed';
}

export function selectNextDemoMcpPreset(
  tasks: readonly Task[],
  lastTaskId: string | null,
  cursor: number,
): DemoMcpSelection {
  const count = DEMO_MCP_PRESETS.length;
  const safeCursor = ((Math.trunc(cursor) % count) + count) % count;

  if (lastTaskId) {
    const existing = tasks.find((t) => t.id === lastTaskId && isActivePendingTask(t));
    if (existing) {
      const matched =
        DEMO_MCP_PRESETS.find((preset) => preset.title === existing.title) ??
        DEMO_MCP_PRESETS[safeCursor];
      return {
        kind: 'reuse',
        existingTask: existing,
        preset: matched,
        nextCursor: safeCursor,
      };
    }
  }

  for (let offset = 0; offset < count; offset += 1) {
    const idx = (safeCursor + offset) % count;
    const preset = DEMO_MCP_PRESETS[idx];
    const alreadyActive = tasks.some(
      (t) => isActivePendingTask(t) && t.title === preset.title,
    );
    if (!alreadyActive) {
      return {
        kind: 'create',
        preset,
        nextCursor: (idx + 1) % count,
      };
    }
  }

  const fallbackPreset = DEMO_MCP_PRESETS[safeCursor];
  const fallbackTask =
    tasks.find((t) => isActivePendingTask(t) && t.title === fallbackPreset.title) ??
    tasks.find((t) => isActivePendingTask(t))!;
  return {
    kind: 'reuse',
    existingTask: fallbackTask,
    preset: fallbackPreset,
    nextCursor: safeCursor,
  };
}
