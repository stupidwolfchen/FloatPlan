import { isDesktopRuntime } from './platform';
import { buildParityDemoAiSessions, isParityDemoModeRequested } from './demoSeed';
import { invoke } from '@tauri-apps/api/core';
import type { AppearancePrefs, PetMood } from './appearance';

export type AiAgentStatus = 'needs_approval' | 'failed' | 'completed' | 'running' | 'idle';

export type AiIntegrationProtocol = 'mcp' | 'http' | 'cli';

export interface AiSquadSourceMeta {
  sourceApp?: string | null;
  sourceBundleId?: string | null;
  sourceWindowTitle?: string | null;
  sourcePid?: number | null;
  sourceCwd?: string | null;
}

export interface AiSquadSession {
  sessionId: string;
  tool: string;
  repo: string;
  stage: string;
  status: AiAgentStatus;
  prompt?: string | null;
  errorMsg?: string | null;
  boundTaskId?: string | null;
  startedAt: number;
  updatedAt: number;
  elapsedSecs: number;
  promoted: boolean;
  toolCalls: number;
  source?: AiSquadSourceMeta;
}

export interface AiSquadSnapshot {
  sessions: AiSquadSession[];
  filteredShortChatCount: number;
  totalTracked: number;
  discoveredTools?: string[];
}

export interface AiSquadEventInput {
  sessionId: string;
  tool: string;
  repo?: string;
  stage?: string;
  status?: AiAgentStatus;
  prompt?: string;
  errorMsg?: string;
  boundTaskId?: string;
  toolCalls?: number;
  sourceApp?: string;
  sourceBundleId?: string;
  sourceWindowTitle?: string;
  sourcePid?: number;
  sourceCwd?: string;
}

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

export type AiSquadToggles = Pick<
  AppearancePrefs,
  | 'aiSquadEnabled'
  | 'aiSquadCapsuleHud'
  | 'aiSquadGroupByRepo'
  | 'aiSquadPetSync'
  | 'aiSquadQuietFilter'
  | 'aiSquadForegroundSuppress'
  | 'aiSquadLongTaskCelebrate'
>;

export interface AiSquadArbitration {
  primary: AiSquadSession | null;
  moodOverride: PetMood | null;
  suppressed: boolean;
  activeCount: number;
  pendingApprovalCount: number;
  failedCount: number;
  visibleDots: string[];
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
 * Curated contrast-safe palette for user-defined or auto-discovered AI tools.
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
  if (!cleaned) return 'AI Agent';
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
  const existing = current.find((t) => t.tool === (prevSlug || slug)) ?? current.find((t) => t.tool === slug);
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

/**
 * Auto-registers any unknown AI tool reported via MCP/CLI/HTTP so users can
 * plug in arbitrary agents without waiting for a built-in preset.
 */
export function syncDiscoveredAiTools(toolNames: string[]): CustomAiTool[] {
  if (!toolNames.length) return loadCustomAiTools();
  const current = loadCustomAiTools();
  const knownCustom = new Set(current.map((t) => t.tool));
  let changed = false;
  const additions: CustomAiTool[] = [];

  for (const raw of toolNames) {
    const slug = normalizeAiToolSlug(raw);
    if (!slug) continue;
    if (slug in BUILTIN_AI_TOOL_LABELS || knownCustom.has(slug)) continue;
    knownCustom.add(slug);
    additions.push({
      id: `discovered-${slug}`,
      tool: slug,
      name: formatAiToolDisplayName(slug),
      color: hashAiToolColor(slug),
      protocol: 'http',
      discovered: true,
      createdAt: Date.now(),
    });
    changed = true;
  }

  return changed ? saveCustomAiTools([...additions, ...current]) : current;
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

export function getAiToolLabel(tool: string): string {
  const key = normalizeAiToolSlug(tool);
  if (!key) return 'AI Agent';
  const custom = loadCustomAiTools().find((t) => t.tool === key);
  if (custom?.name) return custom.name;
  return BUILTIN_AI_TOOL_LABELS[key] ?? formatAiToolDisplayName(tool);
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
  const slug = normalizeAiToolSlug(toolInput) || 'my-agent';
  const label = (displayName && displayName.trim()) || formatAiToolDisplayName(slug);
  const endpoint = `http://127.0.0.1:${apiPort}/api/v1/agents/event`;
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
    sessionId: `${slug}-session-1`,
    tool: slug,
    repo: 'my-project',
    stage: `${label} 正在执行任务`,
    status: 'running',
  });

  const httpCurl = `curl -sS -X POST ${endpoint} \\\n  -H "Authorization: Bearer ${token}" \\\n  -H "Content-Type: application/json" \\\n  -d '${payload}'`;

  const shellHook = `# 在任意 AI CLI / 自动化脚本执行前后触发微澜胶囊状态\ncurl -sS -X POST ${endpoint} -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d '{"sessionId":"'${slug}'-'$$'","tool":"${slug}","repo":"'"$(basename "$PWD")"'","stage":"等待确认","status":"needs_approval"}' >/dev/null 2>&1 || true`;

  return { mcpJson, httpCurl, shellHook };
}

const PRIORITY_RANK: Record<AiAgentStatus, number> = {
  needs_approval: 0,
  failed: 1,
  completed: 2,
  running: 3,
  idle: 4,
};

export function sortAiSquadSessions(sessions: AiSquadSession[]): AiSquadSession[] {
  return [...sessions].sort((a, b) => {
    const diff = PRIORITY_RANK[a.status] - PRIORITY_RANK[b.status];
    if (diff !== 0) return diff;
    return b.elapsedSecs - a.elapsedSecs;
  });
}

export function groupSessionsByRepo(
  sessions: AiSquadSession[],
): Array<{ repo: string; items: AiSquadSession[]; pendingApprovals: number }> {
  const map = new Map<string, AiSquadSession[]>();
  for (const s of sortAiSquadSessions(sessions)) {
    const key = s.repo || 'Workspace';
    const arr = map.get(key) ?? [];
    arr.push(s);
    map.set(key, arr);
  }
  return Array.from(map.entries()).map(([repo, items]) => ({
    repo,
    items,
    pendingApprovals: items.filter((i) => i.status === 'needs_approval').length,
  }));
}

export function arbitrateAiSquad(
  sessions: AiSquadSession[],
  toggles: AiSquadToggles,
  options: {
    foregroundIsTarget?: boolean;
    focusedSessionId?: string | null;
    longTaskThresholdSecs?: number;
  } = {},
): AiSquadArbitration {
  if (!toggles.aiSquadEnabled) {
    return {
      primary: null,
      moodOverride: null,
      suppressed: false,
      activeCount: 0,
      pendingApprovalCount: 0,
      failedCount: 0,
      visibleDots: [],
    };
  }

  const visible = sortAiSquadSessions(
    toggles.aiSquadQuietFilter ? sessions.filter((s) => s.promoted) : sessions,
  );
  const p0 = visible.filter((s) => s.status === 'needs_approval');
  const p1 = visible.filter((s) => s.status === 'failed');
  const p2 = visible.filter((s) => s.status === 'completed');
  const p3 = visible.filter((s) => s.status === 'running');
  const suppressed = Boolean(toggles.aiSquadForegroundSuppress && options.foregroundIsTarget);
  const longThreshold = options.longTaskThresholdSecs ?? 15;

  let primary: AiSquadSession | null = null;
  if (p0.length > 0) {
    primary = p0[0];
  } else if (p1.length > 0) {
    primary = p1[0];
  } else if (p2.length > 0 && toggles.aiSquadLongTaskCelebrate && p2[0].elapsedSecs >= longThreshold) {
    primary = p2[0];
  } else if (p3.length > 0) {
    primary = p3.find((s) => s.sessionId === options.focusedSessionId) ?? p3[0];
  } else if (visible.length > 0) {
    primary = visible[0];
  }

  let moodOverride: PetMood | null = null;
  if (toggles.aiSquadPetSync && !suppressed && visible.length > 0) {
    if (p0.length > 0 || p1.length > 0) {
      moodOverride = 'reminder';
    } else if (
      p2.length > 0 &&
      toggles.aiSquadLongTaskCelebrate &&
      p2[0].elapsedSecs >= longThreshold
    ) {
      moodOverride = 'celebrating';
    }
  }

  // Cap tool color dots to 3 so 240/280/340px capsules never overflow horizontally.
  const visibleDots = visible.slice(0, 3).map((s) => getAiToolColor(s.tool));

  return {
    primary,
    moodOverride,
    suppressed,
    activeCount: p0.length + p1.length + p3.length,
    pendingApprovalCount: p0.length,
    failedCount: p1.length,
    visibleDots,
  };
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
  return invoke<ConfigureMcpResult>('configure_local_ai_tool_mcp', {
    tool: slug,
    configPath: params.configPath,
    connect: params.connect,
    apiPort: port,
  });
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
        integrationMode: 'Hooks + MCP',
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
  return invoke<DetectedAiTool[]>('detect_local_ai_tools');
}

export async function listAiSquadSessions(quietFilter = true): Promise<AiSquadSnapshot> {
  if (isParityDemoModeRequested()) {
    const sessions = buildParityDemoAiSessions();
    return {
      sessions,
      filteredShortChatCount: 0,
      totalTracked: sessions.length,
      discoveredTools: Array.from(new Set(sessions.map((s) => s.tool))),
    };
  }
  if (!isTauriRuntime()) {
    return { sessions: [], filteredShortChatCount: 0, totalTracked: 0, discoveredTools: [] };
  }
  const snap = await invoke<AiSquadSnapshot>('list_ai_squad_sessions', { quietFilter });
  const observed = [
    ...(snap.discoveredTools ?? []),
    ...snap.sessions.map((s) => s.tool),
  ];
  if (observed.length > 0) {
    syncDiscoveredAiTools(observed);
  }
  return snap;
}

export async function upsertAiSquadEvent(event: AiSquadEventInput): Promise<AiSquadSession | null> {
  syncDiscoveredAiTools([event.tool]);
  if (!isTauriRuntime()) return null;
  return invoke<AiSquadSession>('upsert_ai_squad_event', { event });
}

export async function dismissAiSquadSession(sessionId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('dismiss_ai_squad_session', { sessionId });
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
  if (obj.pathOverrides && typeof obj.pathOverrides === 'object' && !Array.isArray(obj.pathOverrides)) {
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
    probePrefsCache = raw ? sanitizeProbePrefs(JSON.parse(raw)) : { ...DEFAULT_AI_TOOL_PROBE_PREFS };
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

export interface AiStatusBadgeMeta {
  label: string;
  tone: 'amber' | 'rose' | 'emerald' | 'accent' | 'muted';
}

export function formatAiElapsed(elapsedSecs: number, locale: 'zh-CN' | 'en' = 'zh-CN'): string {
  const safe = Number.isFinite(elapsedSecs) && elapsedSecs > 0 ? Math.floor(elapsedSecs) : 0;
  if (safe < 60) {
    return locale === 'zh-CN' ? `${safe}秒` : `${safe}s`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return secs > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${mins}m`;
}

export function buildAiStatusMeta(
  status: AiAgentStatus,
  locale: 'zh-CN' | 'en' = 'zh-CN',
): AiStatusBadgeMeta {
  const isZh = locale === 'zh-CN';
  switch (status) {
    case 'needs_approval':
      return { label: isZh ? '等待' : 'Wait', tone: 'amber' };
    case 'failed':
      return { label: isZh ? '异常' : 'Err', tone: 'rose' };
    case 'completed':
      return { label: isZh ? '完成' : 'Done', tone: 'emerald' };
    case 'running':
      return { label: isZh ? '运行' : 'Run', tone: 'accent' };
    default:
      return { label: isZh ? '空闲' : 'Idle', tone: 'muted' };
  }
}

export function buildAiSessionTitle(
  session: Pick<AiSquadSession, 'repo' | 'stage' | 'source'>,
): string {
  const repo = (session.repo || '').trim();
  const stage = (session.stage || '').trim();
  const winTitle = (session.source?.sourceWindowTitle || '').trim();
  if (repo && stage) {
    return `${repo} · ${stage}`;
  }
  if (winTitle) return winTitle;
  return repo || stage || 'AI Session';
}

export function extractAiSessionPreviewLines(
  session: Pick<AiSquadSession, 'prompt' | 'errorMsg' | 'stage' | 'status'>,
  maxLines = 2,
  maxCharsPerLine = 96,
): string[] {
  const raw =
    session.status === 'failed' && session.errorMsg?.trim()
      ? session.errorMsg
      : session.prompt?.trim()
        ? session.prompt
        : session.errorMsg?.trim()
          ? session.errorMsg
          : session.stage || '';

  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^```[\w-]*\s*$/, '').trim())
    .filter(Boolean);

  return lines.slice(0, Math.max(1, maxLines)).map((line) =>
    line.length > maxCharsPerLine ? `${line.slice(0, maxCharsPerLine - 1).trimEnd()}…` : line,
  );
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

/**
 * Progressive disclosure helper for AI Squad settings:
 * Hide the 7 granular supervisor toggles by default when no local AI coding agent
 * is detected, unless the user explicitly expands the advanced section.
 */
export function shouldAutoRevealAiSquadControls(params: {
  installedBuiltinCount: number;
  customToolCount: number;
  userExpanded: boolean;
}): boolean {
  return params.installedBuiltinCount > 0 || params.customToolCount > 0 || params.userExpanded;
}

export interface AiSquadBarDot {
  id: string;
  color: string;
  breathing: boolean;
  label: string;
}

export interface AiSquadBarSummary {
  dots: AiSquadBarDot[];
  overflowCount: number;
  summaryText: string;
  tone: 'amber' | 'rose' | 'emerald' | 'accent' | 'muted';
  actionKind: 'inspect' | 'configure' | 'enable';
  actionLabel: string;
  hasItems: boolean;
}

/**
 * Pure summary helper for the always-visible MainPanel AI Squad status bar (#101).
 * Priority: needs_approval > failed > running > completed > idle standby > disabled.
 */
export function summarizeAiSquadBar(
  sessions: AiSquadSession[],
  enabled: boolean,
  attentionTaskCount: number,
  locale: 'zh-CN' | 'en' = 'zh-CN',
): AiSquadBarSummary {
  const isZh = locale === 'zh-CN';
  if (!enabled) {
    return {
      dots: [],
      overflowCount: 0,
      summaryText: isZh ? 'AI 监工已暂停' : 'AI monitor paused',
      tone: 'muted',
      actionKind: 'enable',
      actionLabel: isZh ? '开启' : 'Enable',
      hasItems: false,
    };
  }

  const ordered = sortAiSquadSessions(sessions);
  const approvalCount =
    ordered.filter((s) => s.status === 'needs_approval').length + Math.max(0, attentionTaskCount);
  const failedCount = ordered.filter((s) => s.status === 'failed').length;
  const runningCount = ordered.filter((s) => s.status === 'running').length;
  const completedCount = ordered.filter((s) => s.status === 'completed').length;
  const hasItems = ordered.length > 0 || attentionTaskCount > 0;

  if (!hasItems) {
    return {
      dots: [],
      overflowCount: 0,
      summaryText: isZh ? 'AI 小队待命中' : 'AI squad standing by',
      tone: 'muted',
      actionKind: 'configure',
      actionLabel: isZh ? '配置' : 'Setup',
      hasItems: false,
    };
  }

  const dots: AiSquadBarDot[] = ordered.slice(0, 4).map((sess) => {
    const isWait = sess.status === 'needs_approval';
    const isFailed = sess.status === 'failed';
    const isDone = sess.status === 'completed';
    const isIdle = sess.status === 'idle';
    const color = isWait
      ? '#d97706'
      : isFailed
        ? '#e11d48'
        : isDone
          ? '#10b981'
          : isIdle
            ? 'var(--fp-text-3)'
            : getAiToolColor(sess.tool);
    return {
      id: sess.sessionId,
      color,
      breathing: isWait,
      label: `${getAiToolLabel(sess.tool)} · ${buildAiStatusMeta(sess.status, locale).label}`,
    };
  });

  // Include virtual amber dots for task-level needs_attention items if room remains
  const extraAttentionDots = Math.min(Math.max(0, attentionTaskCount), Math.max(0, 4 - dots.length));
  for (let i = 0; i < extraAttentionDots; i += 1) {
    dots.push({
      id: `task-attention-${i}`,
      color: '#d97706',
      breathing: true,
      label: isZh ? '任务等待确认' : 'Task needs review',
    });
  }

  const totalCount = ordered.length + Math.max(0, attentionTaskCount);
  const overflowCount = Math.max(0, totalCount - dots.length);

  let summaryText: string;
  let tone: AiSquadBarSummary['tone'];
  if (approvalCount > 0) {
    summaryText = isZh
      ? `${approvalCount} 个等待确认`
      : `${approvalCount} awaiting review`;
    tone = 'amber';
  } else if (failedCount > 0) {
    summaryText = isZh
      ? `${failedCount} 个执行异常`
      : `${failedCount} failed`;
    tone = 'rose';
  } else if (runningCount > 0) {
    summaryText = isZh
      ? `${runningCount} 个 AI 运行中`
      : `${runningCount} running`;
    tone = 'accent';
  } else if (completedCount > 0) {
    summaryText = isZh
      ? `${completedCount} 个已完成`
      : `${completedCount} completed`;
    tone = 'emerald';
  } else {
    summaryText = isZh
      ? `${ordered.length} 个会话在线`
      : `${ordered.length} online`;
    tone = 'muted';
  }

  return {
    dots,
    overflowCount,
    summaryText,
    tone,
    actionKind: 'inspect',
    actionLabel: isZh ? '查看' : 'View',
    hasItems: true,
  };
}
