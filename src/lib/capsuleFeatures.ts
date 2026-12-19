import type { Task, Priority } from '../types';
import type { ResolvedLocale } from './i18n';
import {
  buildAiSessionTitle,
  getAiToolLabel,
  sortAiSquadSessions,
  type AiAgentStatus,
  type AiSquadSession,
} from './aiSquad';

export interface CapsuleTimelineTick {
  taskId: string;
  title: string;
  priority: Priority;
  pct: number;
  timeLabel?: string;
}

export interface CapsuleMiniScheduleItem {
  taskId: string;
  title: string;
  priority: Priority;
  kind: 'completed' | 'current' | 'upcoming';
  timeLabel?: string;
}

export interface CapsuleDayTimelineSpec {
  /** 0..100 percentage of the day axis (default 08:00 - 22:00) */
  nowPct: number;
  /** Future task 5px tick markers positioned along the remaining segment */
  futureTicks: CapsuleTimelineTick[];
  /** Ordered items for the mini-schedule popover */
  miniSchedule: CapsuleMiniScheduleItem[];
}

function formatHHMM(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Compute the restrained 3px capsule day-timeline spec & mini-schedule (#46).
 * Maps 08:00–22:00 to 0%–100% so typical workday rhythm is immediately legible.
 */
export function computeDayTimelineSpec(params: {
  now: Date;
  pendingTasks: Task[];
  completedTasks?: Task[];
  focusedTaskId?: string | null;
  dayStartHour?: number;
  dayEndHour?: number;
}): CapsuleDayTimelineSpec {
  const {
    now,
    pendingTasks,
    completedTasks = [],
    focusedTaskId = null,
    dayStartHour = 8,
    dayEndHour = 22,
  } = params;

  const spanHours = Math.max(1, dayEndHour - dayStartHour);
  const currentHour = now.getHours() + now.getMinutes() / 60;
  const rawNowPct = ((currentHour - dayStartHour) / spanHours) * 100;
  const nowPct = Number(Math.max(4, Math.min(96, rawNowPct)).toFixed(1));

  const upcomingPending = pendingTasks.filter((t) => t.id !== focusedTaskId);
  const futureTicks: CapsuleTimelineTick[] = [];
  const unscheduled: Task[] = [];

  for (const task of upcomingPending.slice(0, 6)) {
    if (task.dueAt) {
      const parsed = new Date(task.dueAt);
      if (!Number.isNaN(parsed.getTime())) {
        const dueHour = parsed.getHours() + parsed.getMinutes() / 60;
        const pct = Math.max(nowPct + 4, Math.min(96, ((dueHour - dayStartHour) / spanHours) * 100));
        futureTicks.push({
          taskId: task.id,
          title: task.title,
          priority: task.priority,
          pct: Number(pct.toFixed(1)),
          timeLabel: formatHHMM(parsed),
        });
        continue;
      }
    }
    unscheduled.push(task);
  }

  // Space unscheduled upcoming tasks gently across the remaining timeline segment
  if (unscheduled.length > 0) {
    const startPct = Math.min(90, nowPct + 8);
    const endPct = 95;
    const step = unscheduled.length === 1 ? 0 : (endPct - startPct) / (unscheduled.length - 1);
    unscheduled.forEach((task, idx) => {
      const pct = unscheduled.length === 1 ? Math.min(94, (startPct + endPct) / 2) : startPct + step * idx;
      futureTicks.push({
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        pct: Number(Math.max(nowPct + 4, Math.min(96, pct)).toFixed(1)),
      });
    });
  }

  futureTicks.sort((a, b) => a.pct - b.pct);

  const miniSchedule: CapsuleMiniScheduleItem[] = [];
  for (const t of completedTasks.slice(0, 4)) {
    miniSchedule.push({
      taskId: t.id,
      title: t.title,
      priority: t.priority,
      kind: 'completed',
    });
  }
  const currentTask = pendingTasks.find((t) => t.id === focusedTaskId);
  if (currentTask) {
    const due = currentTask.dueAt ? new Date(currentTask.dueAt) : null;
    miniSchedule.push({
      taskId: currentTask.id,
      title: currentTask.title,
      priority: currentTask.priority,
      kind: 'current',
      timeLabel: due && !Number.isNaN(due.getTime()) ? formatHHMM(due) : undefined,
    });
  }
  for (const t of upcomingPending.slice(0, 5)) {
    const due = t.dueAt ? new Date(t.dueAt) : null;
    miniSchedule.push({
      taskId: t.id,
      title: t.title,
      priority: t.priority,
      kind: 'upcoming',
      timeLabel: due && !Number.isNaN(due.getTime()) ? formatHHMM(due) : undefined,
    });
  }

  return { nowPct, futureTicks, miniSchedule };
}

export type AiLightTone = 'amber' | 'rose' | 'accent' | 'emerald' | 'muted';

export interface AiLightDotItem {
  sessionId: string;
  tool: string;
  toolLabel: string;
  status: AiAgentStatus;
  statusLabel: string;
  summary: string;
  tone: AiLightTone;
  /** Strictly true ONLY for needs_approval (2.6s gentle warm-amber breathe, #46) */
  breathe: boolean;
  boundTaskId?: string;
}

/**
 * Restrained AI Squad light-array model for the right edge of the capsule (#46).
 * Vocabulary strictly separated from human focus state:
 * - Human (left): 专注 / 休息 (Focusing / Resting)
 * - AI (right): 运行 / 等待 / 完成 / 异常 / 空闲 (Running / Waiting / Done / Failed / Idle)
 */
export function buildAiLightArrayDots(
  sessions: AiSquadSession[],
  locale: ResolvedLocale,
  maxDots = 4,
): AiLightDotItem[] {
  const isZh = locale === 'zh-CN';
  const sorted = sortAiSquadSessions(sessions).slice(0, maxDots);
  return sorted.map((s) => {
    let tone: AiLightTone = 'muted';
    let statusLabel = isZh ? '空闲' : 'Idle';
    let breathe = false;
    if (s.status === 'needs_approval') {
      tone = 'amber';
      statusLabel = isZh ? '等待' : 'Waiting';
      breathe = true;
    } else if (s.status === 'failed') {
      tone = 'rose';
      statusLabel = isZh ? '异常' : 'Failed';
    } else if (s.status === 'running') {
      tone = 'accent';
      statusLabel = isZh ? '运行' : 'Running';
    } else if (s.status === 'completed') {
      tone = 'emerald';
      statusLabel = isZh ? '完成' : 'Done';
    }
    return {
      sessionId: s.sessionId,
      tool: s.tool,
      toolLabel: getAiToolLabel(s.tool),
      status: s.status,
      statusLabel,
      summary: buildAiSessionTitle(s),
      tone,
      breathe,
      boundTaskId: s.boundTaskId ?? undefined,
    };
  });
}

export interface DndBarrierSummary {
  completedDelta: number;
  waitingCount: number;
  text: string;
}

/**
 * Summarize what happened while the DND Barrier (勿扰结界) was active (#46).
 */
export function summarizeDndBarrierEvents(
  beforeSessions: AiSquadSession[],
  afterSessions: AiSquadSession[],
  locale: ResolvedLocale,
): DndBarrierSummary {
  const isZh = locale === 'zh-CN';
  const beforeCompletedIds = new Set(
    beforeSessions.filter((s) => s.status === 'completed').map((s) => s.sessionId),
  );
  const completedDelta = afterSessions.filter(
    (s) => s.status === 'completed' && !beforeCompletedIds.has(s.sessionId),
  ).length;
  const waitingCount = afterSessions.filter(
    (s) => s.status === 'needs_approval' || s.status === 'failed',
  ).length;

  if (completedDelta > 0 && waitingCount > 0) {
    return {
      completedDelta,
      waitingCount,
      text: isZh
        ? `期间 ${completedDelta} 个 AI 完成，${waitingCount} 个等你确认`
        : `${completedDelta} AI done, ${waitingCount} awaiting your input`,
    };
  }
  if (completedDelta > 0) {
    return {
      completedDelta,
      waitingCount,
      text: isZh
        ? `期间 ${completedDelta} 个 AI 完成任务`
        : `${completedDelta} AI session${completedDelta > 1 ? 's' : ''} completed`,
    };
  }
  if (waitingCount > 0) {
    return {
      completedDelta,
      waitingCount,
      text: isZh
        ? `期间 ${waitingCount} 个 AI 等你确认`
        : `${waitingCount} AI session${waitingCount > 1 ? 's' : ''} awaiting confirmation`,
    };
  }
  return {
    completedDelta: 0,
    waitingCount: 0,
    text: isZh ? '勿扰期间风平浪静，暂无待确认事项' : 'All quiet while DND barrier was active',
  };
}
