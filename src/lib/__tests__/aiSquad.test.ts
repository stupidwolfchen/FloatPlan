import { beforeEach, describe, expect, it } from 'vitest';
import {
  AiSquadSession,
  AiSquadToggles,
  arbitrateAiSquad,
  configureLocalAiToolMcp,
  detectLocalAiTools,
  buildUniversalToolSnippets,
  getAiToolColor,
  getAiToolLabel,
  groupSessionsByRepo,
  hashAiToolColor,
  loadAiToolProbePrefs,
  loadCustomAiTools,
  normalizeAiToolSlug,
  removeCustomAiTool,
  resetAiToolProbePrefsForTests,
  resetCustomAiToolsCacheForTests,
  saveAiToolProbePrefs,
  saveCustomAiTools,
  syncDiscoveredAiTools,
  upsertCustomAiTool,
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
  beforeEach(() => {
    resetCustomAiToolsCacheForTests();
    resetAiToolProbePrefsForTests();
    saveCustomAiTools([]);
  });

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

  it('supports arbitrary custom AI tools, deterministic hash colors, auto-discovery, and universal snippets', () => {
    expect(normalizeAiToolSlug('  Dify Workflow!  ')).toBe('dify-workflow');
    expect(getAiToolLabel('dify-workflow')).toBe('Dify Workflow');
    expect(getAiToolColor('dify-workflow')).toBe(hashAiToolColor('dify-workflow'));

    // Auto-discovery registers unknown tools and ignores built-in presets
    const discovered = syncDiscoveredAiTools(['claude', 'aider-bot', 'dify-workflow']);
    expect(discovered.map((t) => t.tool).sort()).toEqual(['aider-bot', 'dify-workflow']);
    expect(discovered.every((t) => t.discovered)).toBe(true);

    // Custom user tool overrides label and color
    const saved = upsertCustomAiTool({
      name: 'My Internal Agent',
      tool: 'my-internal-agent',
      color: '#e11d48',
      protocol: 'http',
    });
    expect(saved?.tool).toBe('my-internal-agent');
    expect(getAiToolLabel('my-internal-agent')).toBe('My Internal Agent');
    expect(getAiToolColor('my-internal-agent')).toBe('#e11d48');

    const snippets = buildUniversalToolSnippets('my-internal-agent', 'My Internal Agent', 21740, {
      apiToken: 'secret-token-123',
      binaryPath: '/Applications/Floating Todo.app/Contents/MacOS/Floating Todo',
    });
    expect(snippets.mcpJson).toContain('"weilan-floating-todo"');
    expect(snippets.mcpJson).toContain('"/Applications/Floating Todo.app/Contents/MacOS/Floating Todo"');
    expect(snippets.mcpJson).toContain('"FLOATPLAN_TOOL": "my-internal-agent"');
    expect(snippets.httpCurl).toContain('http://127.0.0.1:21740/api/v1/agents/event');
    expect(snippets.httpCurl).toContain('Authorization: Bearer secret-token-123');
    expect(snippets.shellHook).toContain('Authorization: Bearer secret-token-123');
    expect(snippets.shellHook).toContain('"tool":"my-internal-agent"');

    removeCustomAiTool('my-internal-agent');
    expect(loadCustomAiTools().some((t) => t.tool === 'my-internal-agent')).toBe(false);
  });

  it('supports editing custom tool configPath/slug and persisting probe preferences (hiddenTools, pathOverrides, collapsed)', () => {
    const created = upsertCustomAiTool({
      name: 'Cline',
      tool: 'cline',
      protocol: 'mcp',
      configPath: '~/.cline/mcp.json',
    });
    expect(created?.configPath).toBe('~/.cline/mcp.json');

    const edited = upsertCustomAiTool({
      previousTool: 'cline',
      tool: 'cline-pro',
      name: 'Cline Pro',
      protocol: 'http',
      configPath: '~/.config/cline/webhook.json',
    });
    expect(edited?.tool).toBe('cline-pro');
    expect(edited?.configPath).toBe('~/.config/cline/webhook.json');
    expect(loadCustomAiTools().map((t) => t.tool)).toEqual(['cline-pro']);

    const savedPrefs = saveAiToolProbePrefs({
      hiddenTools: ['Codex', 'codex', 'trae'],
      pathOverrides: { claude: '  ~/.config/claude/mcp.json  ' },
      collapsed: true,
    });
    expect(savedPrefs.hiddenTools).toEqual(['codex', 'trae']);
    expect(savedPrefs.pathOverrides).toEqual({ claude: '~/.config/claude/mcp.json' });
    expect(savedPrefs.collapsed).toBe(true);
    expect(loadAiToolProbePrefs()).toEqual(savedPrefs);
  });

  it('keeps running sessions quiet (moodOverride: null) and only alerts on needs_approval / failed', () => {
    const running = makeSession({ sessionId: 'r1', status: 'running' });
    const approval = makeSession({ sessionId: 'a1', status: 'needs_approval' });
    const failed = makeSession({ sessionId: 'f1', status: 'failed' });

    expect(arbitrateAiSquad([running], BASE_TOGGLES).moodOverride).toBeNull();
    expect(arbitrateAiSquad([approval], BASE_TOGGLES).moodOverride).toBe('reminder');
    expect(arbitrateAiSquad([failed], BASE_TOGGLES).moodOverride).toBe('reminder');
  });

  it('supports one-click MCP connect & disconnect in web fallback mode', async () => {
    const connected = await configureLocalAiToolMcp({
      tool: 'cursor',
      configPath: '~/.cursor/mcp.json',
      connect: true,
    });
    expect(connected.ok).toBe(true);
    expect(connected.connected).toBe(true);
    const afterConnect = await detectLocalAiTools();
    expect(afterConnect.find((t) => t.tool === 'cursor')?.connected).toBe(true);

    const disconnected = await configureLocalAiToolMcp({
      tool: 'cursor',
      configPath: '~/.cursor/mcp.json',
      connect: false,
    });
    expect(disconnected.ok).toBe(true);
    expect(disconnected.connected).toBe(false);
    const afterDisconnect = await detectLocalAiTools();
    expect(afterDisconnect.find((t) => t.tool === 'cursor')?.connected).toBe(false);
  });
});
