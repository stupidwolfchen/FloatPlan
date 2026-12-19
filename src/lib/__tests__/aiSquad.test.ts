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
  buildAiSessionTitle,
  buildAiStatusMeta,
  buildIdeMcpConfig,
  shouldAutoRevealAiSquadControls,
  summarizeAiSquadBar,
  extractAiSessionPreviewLines,
  formatAiElapsed,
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

describe('AI Supervisor HUD peek helpers & IDE MCP config builder', () => {
  it('formats elapsed seconds cleanly across locales and edge cases', () => {
    expect(formatAiElapsed(0, 'zh-CN')).toBe('0秒');
    expect(formatAiElapsed(-5, 'en')).toBe('0s');
    expect(formatAiElapsed(Number.NaN, 'en')).toBe('0s');
    expect(formatAiElapsed(42, 'zh-CN')).toBe('42秒');
    expect(formatAiElapsed(42, 'en')).toBe('42s');
    expect(formatAiElapsed(120, 'zh-CN')).toBe('2m');
    expect(formatAiElapsed(192, 'en')).toBe('3m 12s');
    expect(formatAiElapsed(3905, 'zh-CN')).toBe('1h 05m');
  });

  it('builds localized status metadata and session titles', () => {
    expect(buildAiStatusMeta('needs_approval', 'zh-CN')).toEqual({
      label: '等待',
      tone: 'amber',
    });
    expect(buildAiStatusMeta('failed', 'en')).toEqual({
      label: 'Err',
      tone: 'rose',
    });
    expect(
      buildAiSessionTitle({
        repo: 'FloatPlan',
        stage: '等待确认执行 rm -rf dist',
      }),
    ).toBe('FloatPlan · 等待确认执行 rm -rf dist');
    expect(
      buildAiSessionTitle({
        repo: '',
        stage: '',
        source: { sourceWindowTitle: 'Cursor — FloatPlan' },
      }),
    ).toBe('Cursor — FloatPlan');
  });

  it('extracts up to 2 clean preview lines and prioritizes errorMsg on failure', () => {
    const lines = extractAiSessionPreviewLines({
      status: 'needs_approval',
      stage: '等待确认',
      prompt: '\n```bash\n第一行：已修改 3 个文件\n\n第二行：请确认是否运行 npm test\n第三行不应出现\n',
      errorMsg: null,
    });
    expect(lines).toEqual([
      '第一行：已修改 3 个文件',
      '第二行：请确认是否运行 npm test',
    ]);

    const failedLines = extractAiSessionPreviewLines({
      status: 'failed',
      stage: '测试阶段',
      prompt: '原提示词',
      errorMsg: 'TypeError: cannot read properties of undefined\n  at FocusCapsule.tsx:2180',
    });
    expect(failedLines).toEqual([
      'TypeError: cannot read properties of undefined',
      'at FocusCapsule.tsx:2180',
    ]);

    const truncated = extractAiSessionPreviewLines(
      {
        status: 'running',
        stage: 'A'.repeat(120),
        prompt: null,
        errorMsg: null,
      },
      2,
      20,
    );
    expect(truncated).toHaveLength(1);
    expect(truncated[0].length).toBeLessThanOrEqual(20);
    expect(truncated[0].endsWith('…')).toBe(true);
  });

  it('builds tailored MCP configs for Claude Code, Cursor, and Codex preserving binary path', () => {
    const baseJson = JSON.stringify({
      mcpServers: {
        'weilan-floating-todo': {
          command: '/Applications/Floating Todo.app/Contents/MacOS/Floating Todo',
          args: ['mcp'],
        },
      },
    });

    const claude = buildIdeMcpConfig('claude', { mcpConfigJson: baseJson });
    expect(claude.format).toBe('json');
    expect(claude.configPathHint).toContain('.claude.json');
    const claudeParsed = JSON.parse(claude.snippet);
    expect(claudeParsed.mcpServers['weilan-floating-todo'].command).toBe(
      '/Applications/Floating Todo.app/Contents/MacOS/Floating Todo',
    );
    expect(claudeParsed.mcpServers['weilan-floating-todo'].env.FLOATPLAN_TOOL).toBe('claude');
    expect(claude.cliCommand).toContain('claude mcp add weilan-floating-todo -- ');

    const cursor = buildIdeMcpConfig('cursor', { mcpConfigJson: baseJson });
    expect(cursor.format).toBe('json');
    expect(cursor.configPathHint).toBe('~/.cursor/mcp.json');
    expect(JSON.parse(cursor.snippet).mcpServers['weilan-floating-todo'].env.FLOATPLAN_TOOL).toBe(
      'cursor',
    );
    expect(cursor.cliCommand).toBeUndefined();

    const codexWin = buildIdeMcpConfig('codex', {
      binaryPath: 'C:\\Program Files\\Floating Todo\\Floating Todo.exe',
    });
    expect(codexWin.format).toBe('toml');
    expect(codexWin.configPathHint).toBe('~/.codex/config.toml');
    expect(codexWin.snippet).toContain('[mcp_servers.weilan-floating-todo]');
    expect(codexWin.snippet).toContain(
      'command = "C:\\\\Program Files\\\\Floating Todo\\\\Floating Todo.exe"',
    );
    expect(codexWin.snippet).toContain('args = ["mcp"]');
    expect(codexWin.snippet).toContain('FLOATPLAN_TOOL = "codex"');
  });

  it('hides granular AI supervisor controls by default when no local agents are detected', () => {
    expect(
      shouldAutoRevealAiSquadControls({
        installedBuiltinCount: 0,
        customToolCount: 0,
        userExpanded: false,
      }),
    ).toBe(false);
    expect(
      shouldAutoRevealAiSquadControls({
        installedBuiltinCount: 1,
        customToolCount: 0,
        userExpanded: false,
      }),
    ).toBe(true);
    expect(
      shouldAutoRevealAiSquadControls({
        installedBuiltinCount: 0,
        customToolCount: 1,
        userExpanded: false,
      }),
    ).toBe(true);
    expect(
      shouldAutoRevealAiSquadControls({
        installedBuiltinCount: 0,
        customToolCount: 0,
        userExpanded: true,
      }),
    ).toBe(true);
  });

  it('summarizes AI squad status bar states with clear priority and zero-shift actions', () => {
    expect(summarizeAiSquadBar([], false, 0, 'zh-CN')).toMatchObject({
      summaryText: 'AI 监工已暂停',
      actionKind: 'enable',
      actionLabel: '开启',
      hasItems: false,
      dots: [],
    });

    expect(summarizeAiSquadBar([], true, 0, 'zh-CN')).toMatchObject({
      summaryText: 'AI 小队待命中',
      actionKind: 'configure',
      actionLabel: '配置',
      hasItems: false,
      dots: [],
    });

    const waitBar = summarizeAiSquadBar(
      [
        makeSession({ sessionId: 'r1', tool: 'cursor', status: 'running' }),
        makeSession({ sessionId: 'a1', tool: 'claude', status: 'needs_approval' }),
      ],
      true,
      0,
      'zh-CN',
    );
    expect(waitBar.summaryText).toBe('1 个等待确认');
    expect(waitBar.tone).toBe('amber');
    expect(waitBar.actionKind).toBe('inspect');
    expect(waitBar.hasItems).toBe(true);
    expect(waitBar.dots.some((d) => d.breathing)).toBe(true);

    const taskAttentionBar = summarizeAiSquadBar([], true, 2, 'en');
    expect(taskAttentionBar.summaryText).toBe('2 awaiting review');
    expect(taskAttentionBar.actionKind).toBe('inspect');
    expect(taskAttentionBar.dots).toHaveLength(2);
  });
});
