import { describe, expect, it } from 'vitest';
import {
  AiSquadSession,
  AiSquadToggles,
  arbitrateAiSquad,
  groupSessionsByRepo,
} from '../aiSquad';
import { DEFAULT_APPEARANCE_PREFS } from '../appearance';

const BASE_TOGGLES: AiSquadToggles = {
  aiSquadEnabled: true,
  aiSquadCapsuleHud: true,
  aiSquadGroupByRepo: true,
  aiSquadPetSync: true,
  aiSquadQuietFilter: true,
  aiSquadForegroundSuppress: true,
  aiSquadLongTaskCelebrate: true,
};

function makeSession(overrides: Partial<AiSquadSession>): AiSquadSession {
  return {
    sessionId: 's-1',
    tool: 'claude',
    repo: 'FloatPlan',
    stage: '运行测试',
    status: 'running',
    startedAt: 100,
    updatedAt: 120,
    elapsedSecs: 20,
    promoted: true,
    toolCalls: 3,
    ...overrides,
  };
}

describe('AI Squad feature-dimension switches & arbitration', () => {
  it('defaults all 7 feature switches to enabled in DEFAULT_APPEARANCE_PREFS', () => {
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadEnabled).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadCapsuleHud).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadGroupByRepo).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadPetSync).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadQuietFilter).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadForegroundSuppress).toBe(true);
    expect(DEFAULT_APPEARANCE_PREFS.aiSquadLongTaskCelebrate).toBe(true);
  });

  it('disables everything cleanly when master switch aiSquadEnabled is off', () => {
    const res = arbitrateAiSquad(
      [makeSession({ status: 'needs_approval' })],
      { ...BASE_TOGGLES, aiSquadEnabled: false },
    );
    expect(res.primary).toBeNull();
    expect(res.moodOverride).toBeNull();
    expect(res.activeCount).toBe(0);
    expect(res.visibleDots).toEqual([]);
  });

  it('respects quiet filter, foreground suppression, and pet sync switches independently', () => {
    const unpromoted = makeSession({ sessionId: 'short', promoted: false, elapsedSecs: 3 });
    const quietRes = arbitrateAiSquad([unpromoted], BASE_TOGGLES);
    expect(quietRes.primary).toBeNull();

    const allRes = arbitrateAiSquad([unpromoted], { ...BASE_TOGGLES, aiSquadQuietFilter: false });
    expect(allRes.primary?.sessionId).toBe('short');

    const p0 = makeSession({ sessionId: 'p0', status: 'needs_approval' });
    const suppressedRes = arbitrateAiSquad([p0], BASE_TOGGLES, { foregroundIsTarget: true });
    expect(suppressedRes.suppressed).toBe(true);
    expect(suppressedRes.moodOverride).toBeNull();

    const noPetSyncRes = arbitrateAiSquad([p0], { ...BASE_TOGGLES, aiSquadPetSync: false });
    expect(noPetSyncRes.primary?.sessionId).toBe('p0');
    expect(noPetSyncRes.moodOverride).toBeNull();
  });

  it('caps visible tool color dots to 3 and groups sessions by repo', () => {
    const sessions = [
      makeSession({ sessionId: 'a', tool: 'claude', repo: 'FloatPlan', status: 'running' }),
      makeSession({ sessionId: 'b', tool: 'cursor', repo: 'FloatPlan', status: 'needs_approval' }),
      makeSession({ sessionId: 'c', tool: 'codex', repo: 'api-gateway', status: 'running' }),
      makeSession({ sessionId: 'd', tool: 'opencode', repo: 'docs-site', status: 'running' }),
    ];
    const res = arbitrateAiSquad(sessions, BASE_TOGGLES);
    expect(res.primary?.sessionId).toBe('b');
    expect(res.moodOverride).toBe('reminder');
    expect(res.visibleDots).toHaveLength(3);

    const groups = groupSessionsByRepo(sessions);
    const fpGroup = groups.find((g) => g.repo === 'FloatPlan');
    expect(fpGroup?.items).toHaveLength(2);
    expect(fpGroup?.pendingApprovals).toBe(1);
  });

  it('only celebrates long completed tasks (>= 15s) when aiSquadLongTaskCelebrate is enabled', () => {
    const quickDone = makeSession({ sessionId: 'q', status: 'completed', elapsedSecs: 10 });
    const longDone = makeSession({ sessionId: 'l', status: 'completed', elapsedSecs: 24 });

    expect(arbitrateAiSquad([quickDone], BASE_TOGGLES).moodOverride).toBeNull();
    expect(arbitrateAiSquad([longDone], BASE_TOGGLES).moodOverride).toBe('celebrating');
    expect(
      arbitrateAiSquad([longDone], { ...BASE_TOGGLES, aiSquadLongTaskCelebrate: false })
        .moodOverride,
    ).toBeNull();
  });
});
