import { describe, expect, it } from 'vitest';
import type { Task } from '../../types';
import type { AiSquadSession } from '../aiSquad';
import {
  buildAiLightArrayDots,
  computeDayTimelineSpec,
  summarizeDndBarrierEvents,
} from '../capsuleFeatures';

function makeTask(partial: Partial<Task> & { id: string; title: string }): Task {
  return {
    status: 'pending',
    priority: 'P1',
    listDate: '2026-12-19',
    createdAt: '2026-12-19T08:00:00Z',
    updatedAt: '2026-12-19T08:00:00Z',
    isFocused: false,
    focusStartedAt: null,
    actualSec: 0,
    estimatedMin: 25,
    subtasks: [],
    tags: [],
    dueAt: null,
    ...partial,
  } as Task;
}

function makeAiSession(partial: Partial<AiSquadSession> & { sessionId: string; status: AiSquadSession['status'] }): AiSquadSession {
  return {
    tool: 'claude',
    repo: 'FloatPlan',
    stage: 'Refactor API',
    startedAt: 1766100000000,
    updatedAt: 1766100042000,
    elapsedSecs: 42,
    promoted: false,
    toolCalls: 3,
    ...partial,
  };
}

describe('capsuleFeatures (#46 restrained capsule timeline, AI light array & DND barrier)', () => {
  it('computes 3px day timeline nowPct, future 5px ticks, and ordered mini-schedule', () => {
    const now = new Date(2026, 11, 19, 15, 0); // 15:00 = 50% of 08:00-22:00
    const completed = [makeTask({ id: 'c1', title: 'Morning standup', status: 'completed' })];
    const current = makeTask({ id: 'f1', title: 'Ship #46', priority: 'P0', isFocused: true });
    const future = [
      makeTask({ id: 'p1', title: 'Review PR', priority: 'P1', dueAt: new Date(2026, 11, 19, 18, 30).toISOString() }),
      makeTask({ id: 'p2', title: 'Write notes', priority: 'P2' }),
    ];

    const spec = computeDayTimelineSpec({
      now,
      pendingTasks: [current, ...future],
      completedTasks: completed,
      focusedTaskId: 'f1',
    });

    expect(spec.nowPct).toBe(50);
    expect(spec.futureTicks.length).toBe(2);
    expect(spec.futureTicks.every((t) => t.pct > spec.nowPct)).toBe(true);
    expect(spec.miniSchedule.map((i) => i.kind)).toEqual(['completed', 'current', 'upcoming', 'upcoming']);
    expect(spec.miniSchedule[1].taskId).toBe('f1');
  });

  it('keeps AI light-array restrained: only needs_approval breathes, others stay static', () => {
    const sessions: AiSquadSession[] = [
      makeAiSession({ sessionId: 's1', tool: 'claude', status: 'running' }),
      makeAiSession({ sessionId: 's2', tool: 'codex', status: 'needs_approval', boundTaskId: 't-1' }),
      makeAiSession({ sessionId: 's3', tool: 'cursor', status: 'completed' }),
      makeAiSession({ sessionId: 's4', tool: 'gemini', status: 'idle' }),
    ];

    const dots = buildAiLightArrayDots(sessions, 'zh-CN');
    expect(dots.length).toBe(4);
    const waitingDot = dots.find((d) => d.sessionId === 's2');
    expect(waitingDot?.breathe).toBe(true);
    expect(waitingDot?.tone).toBe('amber');
    expect(waitingDot?.statusLabel).toBe('等待');
    expect(waitingDot?.boundTaskId).toBe('t-1');

    // Non-approval dots must remain strictly static (never breathe)
    for (const d of dots.filter((x) => x.sessionId !== 's2')) {
      expect(d.breathe).toBe(false);
    }
  });

  it('summarizes DND barrier AI events accurately upon exiting barrier', () => {
    const before: AiSquadSession[] = [
      makeAiSession({ sessionId: 's1', status: 'running' }),
      makeAiSession({ sessionId: 's2', status: 'running' }),
    ];
    const after: AiSquadSession[] = [
      makeAiSession({ sessionId: 's1', status: 'completed' }),
      makeAiSession({ sessionId: 's2', status: 'needs_approval' }),
    ];

    const zhSummary = summarizeDndBarrierEvents(before, after, 'zh-CN');
    expect(zhSummary.completedDelta).toBe(1);
    expect(zhSummary.waitingCount).toBe(1);
    expect(zhSummary.text).toBe('期间 1 个 AI 完成，1 个等你确认');

    const calmSummary = summarizeDndBarrierEvents(before, before, 'zh-CN');
    expect(calmSummary.completedDelta).toBe(0);
    expect(calmSummary.waitingCount).toBe(0);
    expect(calmSummary.text).toContain('风平浪静');
  });
});
