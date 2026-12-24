import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildIdeMcpConfig,
  buildUniversalToolSnippets,
  configureLocalAiToolMcp,
  detectLocalAiTools,
  getAiToolColor,
  hashAiToolColor,
  loadAiToolProbePrefs,
  loadCustomAiTools,
  normalizeAiToolSlug,
  removeCustomAiTool,
  resetAiToolProbePrefsForTests,
  resetCustomAiToolsCacheForTests,
  saveAiToolProbePrefs,
  saveCustomAiTools,
  upsertCustomAiTool,
} from '../mcpTools';

describe('mcpTools local probe, custom tool config, and IDE MCP config builder', () => {
  beforeEach(() => {
    resetCustomAiToolsCacheForTests();
    resetAiToolProbePrefsForTests();
    saveCustomAiTools([]);
  });

  it('supports custom MCP/HTTP tools, deterministic hash colors, and universal snippets', () => {
    expect(normalizeAiToolSlug('  Dify Workflow!  ')).toBe('dify-workflow');
    expect(getAiToolColor('dify-workflow')).toBe(hashAiToolColor('dify-workflow'));

    const saved = upsertCustomAiTool({
      name: 'My Internal Tool',
      tool: 'my-internal-tool',
      color: '#e11d48',
      protocol: 'http',
    });
    expect(saved?.tool).toBe('my-internal-tool');
    expect(getAiToolColor('my-internal-tool')).toBe('#e11d48');

    const snippets = buildUniversalToolSnippets('my-internal-tool', 'My Internal Tool', 21740, {
      apiToken: 'secret-token-123',
      binaryPath: '/Applications/Floating Todo.app/Contents/MacOS/Floating Todo',
    });
    expect(snippets.mcpJson).toContain('"weilan-floating-todo"');
    expect(snippets.mcpJson).toContain(
      '"/Applications/Floating Todo.app/Contents/MacOS/Floating Todo"',
    );
    expect(snippets.mcpJson).toContain('"FLOATPLAN_TOOL": "my-internal-tool"');
    expect(snippets.httpCurl).toContain('http://127.0.0.1:21740/api/v1/tasks');
    expect(snippets.httpCurl).toContain('Authorization: Bearer secret-token-123');
    expect(snippets.shellHook).toContain('Authorization: Bearer secret-token-123');

    removeCustomAiTool('my-internal-tool');
    expect(loadCustomAiTools().some((t) => t.tool === 'my-internal-tool')).toBe(false);
  });

  it('supports editing custom tool configPath/slug and persisting probe preferences', () => {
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
});
