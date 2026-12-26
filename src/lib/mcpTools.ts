import { isDesktopRuntime } from './platform';
import { invoke } from '@tauri-apps/api/core';

export type AiIntegrationProtocol = 'mcp' | 'http' | 'cli';

export interface DetectedAiTool {
  id: string;
  tool: string;
  name: string;
  configPath: string;
  integrationMode: string;
  installed: boolean;
  connected: boolean;
}

export interface CustomAiTool {
  id: string;
  tool: string;
  name: string;
  color: string;
  protocol: AiIntegrationProtocol;
  configPath?: string;
  discovered?: boolean;
  createdAt: number;
}

export interface UniversalToolSnippets {
  mcpJson: string;
  httpCurl: string;
  shellHook: string;
}

export const AI_TOOL_COLORS: Record<string, string> = {
  claude: '#d97706',
  cursor: '#4f46e5',
  codex: '#059669',
  antigravity: '#0ea5e9',
  workbuddy: '#2563eb',
  qcode: '#7c3aed',
  trae: '#e11d48',
  windsurf: '#14b8a6',
  opencode: '#0284c7',
  desktop: '#9333ea',
  gemini: '#2563eb',
};

export const BUILTIN_AI_TOOL_LABELS: Record<string, string> = {
  claude: 'Claude Code',
  cursor: 'Cursor',
  codex: 'Codex',
  antigravity: 'Antigravity',
  workbuddy: 'WorkBuddy',
  qcode: 'QCode',
  trae: 'Trae',
  windsurf: 'Windsurf',
  opencode: 'OpenCode',
  desktop: 'Claude Desktop',
  gemini: 'Gemini CLI',
};

/**
 * Curated contrast-safe palette for user-defined MCP / API tools.
 */
export const CUSTOM_AI_TOOL_PALETTE: string[] = [
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#d97706',
  '#059669',
  '#e11d48',
  '#0284c7',
  '#9333ea',
  '#c2410c',
  '#4f46e5',
];

const CUSTOM_AI_TOOLS_STORAGE_KEY = 'fp_custom_ai_tools_v1';
const CUSTOM_AI_TOOLS_EVENT = 'fp:custom-ai-tools-changed';

let customToolsCache: CustomAiTool[] | null = null;

export function normalizeAiToolSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function formatAiToolDisplayName(slug: string): string {
  const cleaned = slug.trim();
  if (!cleaned) return 'MCP Tool';
  return cleaned
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function hashAiToolColor(tool: string): string {
  const key = tool.trim().toLowerCase();
  if (!key) return CUSTOM_AI_TOOL_PALETTE[0];
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % CUSTOM_AI_TOOL_PALETTE.length;
  return CUSTOM_AI_TOOL_PALETTE[idx];
}

function readCustomToolsFromStorage(): CustomAiTool[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return customToolsCache ?? [];
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_AI_TOOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomAiTool =>
        Boolean(item) &&
        typeof item.tool === 'string' &&
        item.tool.trim().length > 0 &&
        typeof item.name === 'string' &&
        typeof item.color === 'string',
    );
  } catch {
    return [];
  }
}

export function loadCustomAiTools(): CustomAiTool[] {
  if (customToolsCache === null) {
    customToolsCache = readCustomToolsFromStorage();
  }
  return customToolsCache;
}

export function saveCustomAiTools(tools: CustomAiTool[]): CustomAiTool[] {
  const deduped = new Map<string, CustomAiTool>();
  for (const item of tools) {
    const slug = normalizeAiToolSlug(item.tool);
    if (!slug) continue;
    deduped.set(slug, {
      ...item,
      id: item.id || `custom-${slug}`,
      tool: slug,
      name: item.name.trim() || formatAiToolDisplayName(slug),
      color: item.color || hashAiToolColor(slug),
      protocol: item.protocol || 'mcp',
      createdAt: item.createdAt || Date.now(),
    });
  }
  const next = Array.from(deduped.values());
  customToolsCache = next;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_AI_TOOLS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CUSTOM_AI_TOOLS_EVENT, { detail: next }));
    } catch {
      // ignore quota / storage errors
    }
  }
  return next;
}

export function upsertCustomAiTool(input: {
  previousTool?: string;
  tool?: string;
  name: string;
  color?: string;
  protocol?: AiIntegrationProtocol;
  configPath?: string;
  discovered?: boolean;
}): CustomAiTool | null {
  const slug = normalizeAiToolSlug(input.tool || input.name);
  if (!slug) return null;
  const prevSlug = input.previousTool ? normalizeAiToolSlug(input.previousTool) : '';
  const current = loadCustomAiTools();
  const existing =
    current.find((t) => t.tool === (prevSlug || slug)) ?? current.find((t) => t.tool === slug);
  const cleanedPath =
    input.configPath !== undefined ? input.configPath.trim() || undefined : existing?.configPath;
  const entry: CustomAiTool = {
    id: existing?.id ?? `custom-${slug}`,
    tool: slug,
    name: input.name.trim() || existing?.name || formatAiToolDisplayName(slug),
    color: input.color || existing?.color || hashAiToolColor(slug),
    protocol: input.protocol ?? existing?.protocol ?? 'mcp',
    configPath: cleanedPath,
    discovered: input.discovered ?? existing?.discovered ?? false,
    createdAt: existing?.createdAt ?? Date.now(),
  };
  const filtered = current.filter((t) => t.tool !== slug && (!prevSlug || t.tool !== prevSlug));
  const next = existing ? [entry, ...filtered] : [entry, ...current];
  saveCustomAiTools(next);
  return entry;
}

export function removeCustomAiTool(toolSlug: string): CustomAiTool[] {
  const slug = normalizeAiToolSlug(toolSlug);
  const next = loadCustomAiTools().filter((t) => t.tool !== slug);
  return saveCustomAiTools(next);
}

export function subscribeCustomAiTools(listener: (tools: CustomAiTool[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    customToolsCache = readCustomToolsFromStorage();
    listener(customToolsCache);
  };
  window.addEventListener(CUSTOM_AI_TOOLS_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CUSTOM_AI_TOOLS_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function resetCustomAiToolsCacheForTests(): void {
  customToolsCache = null;
}

export function getAiToolColor(tool: string): string {
  const key = normalizeAiToolSlug(tool);
  if (!key) return CUSTOM_AI_TOOL_PALETTE[0];
  const custom = loadCustomAiTools().find((t) => t.tool === key);
  if (custom?.color) return custom.color;
  return AI_TOOL_COLORS[key] ?? hashAiToolColor(key);
}

export interface UniversalToolSnippetOptions {
  apiToken?: string;
  binaryPath?: string;
}

export function buildUniversalToolSnippets(
  toolInput: string,
  displayName?: string,
  apiPort = 21740,
  options?: UniversalToolSnippetOptions,
): UniversalToolSnippets {
  const slug = normalizeAiToolSlug(toolInput) || 'my-tool';
  const label = (displayName && displayName.trim()) || formatAiToolDisplayName(slug);
  const endpoint = `http://127.0.0.1:${apiPort}/api/v1/tasks`;
  const command = options?.binaryPath?.trim() || 'floatplan';
  const token = options?.apiToken?.trim() || '<YOUR_API_TOKEN>';

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        'weilan-floating-todo': {
          command,
          args: ['mcp'],
          env: {
            FLOATPLAN_TOOL: slug,
          },
        },
      },
    },
    null,
    2,
  );

  const payload = JSON.stringify({
    title: `${label} 同步待办`,
    priority: 'P2',
    sourceApp: label,
  });

  const httpCurl = `curl -sS -X POST ${endpoint} \\\n  -H "Authorization: Bearer ${token}" \\\n  -H "Content-Type: application/json" \\\n  -d '${payload}'`;

  const shellHook = `# 通过本地 HTTP API 创建一条微澜待办\ncurl -sS -X POST ${endpoint} -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d '{"title":"来自 ${label} 的待办","priority":"P2","sourceApp":"${label}"}' >/dev/null 2>&1 || true`;

  return { mcpJson, httpCurl, shellHook };
}

function isTauriRuntime(): boolean {
  return isDesktopRuntime();
}

const WEB_CONNECTED_AI_TOOLS_KEY = 'fp_web_connected_ai_tools_v1';
let cachedWebConnectedTools: Set<string> | null = null;

function readWebConnectedTools(): Set<string> {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    if (!cachedWebConnectedTools) cachedWebConnectedTools = new Set(['claude']);
    return new Set(cachedWebConnectedTools);
  }
  try {
    const raw = window.localStorage.getItem(WEB_CONNECTED_AI_TOOLS_KEY);
    if (!raw) return new Set(['claude']);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set(['claude']);
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set(['claude']);
  }
}

function writeWebConnectedTools(set: Set<string>): void {
  cachedWebConnectedTools = new Set(set);
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.setItem(WEB_CONNECTED_AI_TOOLS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export interface ConfigureMcpResult {
  ok: boolean;
  connected: boolean;
  configPath: string;
  message: string;
}

export async function configureLocalAiToolMcp(params: {
  tool: string;
  configPath: string;
  connect: boolean;
  apiPort?: number;
}): Promise<ConfigureMcpResult> {
  const slug = normalizeAiToolSlug(params.tool) || 'mcp';
  const port = params.apiPort ?? 21740;
  if (!isTauriRuntime()) {
    const set = readWebConnectedTools();
    if (params.connect) {
      set.add(slug);
    } else {
      set.delete(slug);
    }
    writeWebConnectedTools(set);
    return {
      ok: true,
      connected: params.connect,
      configPath: params.configPath,
      message: params.connect
        ? '已模拟写入 MCP 配置（桌面端将直接写入本地配置文件）'
        : '已断开模拟 MCP 连接',
    };
  }
  const res = await invoke<ConfigureMcpResult>('configure_local_ai_tool_mcp', {
    tool: slug,
    configPath: params.configPath,
    connect: params.connect,
    apiPort: port,
  });
  invalidateLocalAiToolsCache();
  return res;
}

const LOCAL_AI_TOOLS_CACHE_TTL_MS = 60_000;
let localAiToolsCache: { at: number; tools: DetectedAiTool[] } | null = null;

export function invalidateLocalAiToolsCache(): void {
  localAiToolsCache = null;
}

export async function detectLocalAiTools(): Promise<DetectedAiTool[]> {
  if (!isTauriRuntime()) {
    const webConnected = readWebConnectedTools();
    return [
      {
        id: 'claude-code',
        tool: 'claude',
        name: 'Claude Code',
        configPath: '~/.claude.json',
        integrationMode: 'MCP Server',
        installed: true,
        connected: webConnected.has('claude'),
      },
      {
        id: 'cursor',
        tool: 'cursor',
        name: 'Cursor IDE',
        configPath: '~/.cursor/mcp.json',
        integrationMode: 'MCP Server',
        installed: true,
        connected: webConnected.has('cursor'),
      },
      {
        id: 'antigravity',
        tool: 'antigravity',
        name: 'Antigravity',
        configPath: '~/.gemini/antigravity/mcp_config.json',
        integrationMode: 'MCP Server',
        installed: true,
        connected: webConnected.has('antigravity'),
      },
      {
        id: 'workbuddy',
        tool: 'workbuddy',
        name: 'WorkBuddy',
        configPath: '~/.workbuddy/mcp.json',
        integrationMode: 'MCP + CLI',
        installed: true,
        connected: webConnected.has('workbuddy'),
      },
      {
        id: 'qcode',
        tool: 'qcode',
        name: 'QCode',
        configPath: '~/.qcode/mcp.json',
        integrationMode: 'MCP + CLI',
        installed: true,
        connected: webConnected.has('qcode'),
      },
    ];
  }
  const now = Date.now();
  if (localAiToolsCache && now - localAiToolsCache.at < LOCAL_AI_TOOLS_CACHE_TTL_MS) {
    return localAiToolsCache.tools;
  }
  const tools = await invoke<DetectedAiTool[]>('detect_local_ai_tools');
  localAiToolsCache = { at: now, tools };
  return tools;
}

export interface AiToolProbePrefs {
  /** Built-in tool slugs hidden by the user from the detection list. */
  hiddenTools: string[];
  /** User-customized config/probe paths keyed by tool slug. */
  pathOverrides: Record<string, string>;
  /** Whether the detection panel starts collapsed to save vertical space. */
  collapsed: boolean;
}

const AI_TOOL_PROBE_PREFS_KEY = 'fp_ai_tool_probe_prefs_v1';
const AI_TOOL_PROBE_PREFS_EVENT = 'fp:ai-tool-probe-prefs-changed';

const DEFAULT_AI_TOOL_PROBE_PREFS: AiToolProbePrefs = {
  hiddenTools: [],
  pathOverrides: {},
  collapsed: false,
};

let probePrefsCache: AiToolProbePrefs | null = null;

function sanitizeProbePrefs(raw: unknown): AiToolProbePrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AI_TOOL_PROBE_PREFS };
  const obj = raw as Record<string, unknown>;
  const hiddenTools = Array.isArray(obj.hiddenTools)
    ? Array.from(
        new Set(
          obj.hiddenTools
            .filter((x): x is string => typeof x === 'string')
            .map((x) => normalizeAiToolSlug(x))
            .filter(Boolean),
        ),
      )
    : [];
  const pathOverrides: Record<string, string> = {};
  if (
    obj.pathOverrides &&
    typeof obj.pathOverrides === 'object' &&
    !Array.isArray(obj.pathOverrides)
  ) {
    for (const [k, v] of Object.entries(obj.pathOverrides as Record<string, unknown>)) {
      const slug = normalizeAiToolSlug(k);
      if (slug && typeof v === 'string' && v.trim()) {
        pathOverrides[slug] = v.trim();
      }
    }
  }
  return {
    hiddenTools,
    pathOverrides,
    collapsed: Boolean(obj.collapsed),
  };
}

export function loadAiToolProbePrefs(): AiToolProbePrefs {
  if (probePrefsCache !== null) return probePrefsCache;
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    probePrefsCache = { ...DEFAULT_AI_TOOL_PROBE_PREFS };
    return probePrefsCache;
  }
  try {
    const raw = window.localStorage.getItem(AI_TOOL_PROBE_PREFS_KEY);
    probePrefsCache = raw
      ? sanitizeProbePrefs(JSON.parse(raw))
      : { ...DEFAULT_AI_TOOL_PROBE_PREFS };
  } catch {
    probePrefsCache = { ...DEFAULT_AI_TOOL_PROBE_PREFS };
  }
  return probePrefsCache;
}

export function saveAiToolProbePrefs(patch: Partial<AiToolProbePrefs>): AiToolProbePrefs {
  const current = loadAiToolProbePrefs();
  const next = sanitizeProbePrefs({
    ...current,
    ...patch,
  });
  probePrefsCache = next;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(AI_TOOL_PROBE_PREFS_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(AI_TOOL_PROBE_PREFS_EVENT, { detail: next }));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function subscribeAiToolProbePrefs(listener: (prefs: AiToolProbePrefs) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    probePrefsCache = null;
    listener(loadAiToolProbePrefs());
  };
  window.addEventListener(AI_TOOL_PROBE_PREFS_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(AI_TOOL_PROBE_PREFS_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function resetAiToolProbePrefsForTests(): void {
  probePrefsCache = null;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.removeItem(AI_TOOL_PROBE_PREFS_KEY);
    } catch {
      // ignore
    }
  }
}

export type McpIdeTarget = 'claude' | 'cursor' | 'codex';

export interface IdeMcpConfigSpec {
  id: McpIdeTarget;
  label: string;
  configPathHint: string;
  format: 'json' | 'toml';
  snippet: string;
  cliCommand?: string;
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function parseMcpCommandFromJson(
  mcpConfigJson?: string,
  fallbackBinaryPath?: string,
): { command: string; args: string[] } {
  const fallback = {
    command: fallbackBinaryPath?.trim() || 'floatplan',
    args: ['mcp'],
  };
  if (!mcpConfigJson?.trim()) return fallback;
  try {
    const parsed = JSON.parse(mcpConfigJson) as {
      mcpServers?: Record<string, { command?: unknown; args?: unknown }>;
    };
    const servers = parsed?.mcpServers;
    if (!servers || typeof servers !== 'object') return fallback;
    const entry = servers['weilan-floating-todo'] ?? Object.values(servers)[0];
    if (!entry || typeof entry !== 'object') return fallback;
    const command =
      typeof entry.command === 'string' && entry.command.trim()
        ? entry.command.trim()
        : fallback.command;
    const args =
      Array.isArray(entry.args) && entry.args.every((item) => typeof item === 'string')
        ? (entry.args as string[])
        : fallback.args;
    return { command, args: args.length > 0 ? args : fallback.args };
  } catch {
    return fallback;
  }
}

export function buildIdeMcpConfig(
  ide: McpIdeTarget,
  options?: {
    mcpConfigJson?: string;
    binaryPath?: string;
  },
): IdeMcpConfigSpec {
  const { command, args } = parseMcpCommandFromJson(
    options?.mcpConfigJson,
    options?.binaryPath,
  );

  if (ide === 'codex') {
    const argsToml = args.map((a) => `"${escapeTomlString(a)}"`).join(', ');
    const snippet = [
      '[mcp_servers.weilan-floating-todo]',
      `command = "${escapeTomlString(command)}"`,
      `args = [${argsToml}]`,
      '',
      '[mcp_servers.weilan-floating-todo.env]',
      'FLOATPLAN_TOOL = "codex"',
    ].join('\n');
    return {
      id: 'codex',
      label: 'Codex',
      configPathHint: '~/.codex/config.toml',
      format: 'toml',
      snippet,
    };
  }

  const isClaude = ide === 'claude';
  const snippet = JSON.stringify(
    {
      mcpServers: {
        'weilan-floating-todo': {
          command,
          args,
          env: {
            FLOATPLAN_TOOL: ide,
          },
        },
      },
    },
    null,
    2,
  );

  const quotedCmd = command.includes(' ') ? `"${command}"` : command;
  const cliCommand = isClaude
    ? `claude mcp add weilan-floating-todo -- ${quotedCmd} ${args.join(' ')}`
    : undefined;

  return {
    id: ide,
    label: isClaude ? 'Claude Code' : 'Cursor',
    configPathHint: isClaude ? '~/.claude.json / .mcp.json' : '~/.cursor/mcp.json',
    format: 'json',
    snippet,
    cliCommand,
  };
}
