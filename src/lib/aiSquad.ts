import { invoke } from '@tauri-apps/api/core';
import type { AppearancePrefs, PetMood } from './appearance';

export type AiAgentStatus = 'needs_approval' | 'failed' | 'completed' | 'running' | 'idle';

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
  opencode: '#0284c7',
  desktop: '#9333ea',
};

export function getAiToolColor(tool: string): string {
  return AI_TOOL_COLORS[tool.toLowerCase()] ?? '#0f766e';
}

export function getAiToolLabel(tool: string): string {
  switch (tool.toLowerCase()) {
    case 'claude':
      return 'Claude Code';
    case 'cursor':
      return 'Cursor';
    case 'codex':
      return 'Codex';
    case 'opencode':
      return 'OpenCode';
    case 'desktop':
      return 'Claude Desktop';
    default:
      return tool || 'AI Agent';
  }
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
    } else if (p3.length > 0) {
      moodOverride = 'focusing';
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
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function detectLocalAiTools(): Promise<DetectedAiTool[]> {
  if (!isTauriRuntime()) {
    return [
      {
        id: 'claude-code',
        tool: 'claude',
        name: 'Claude Code',
        configPath: '~/.claude/settings.json',
        integrationMode: 'Hooks + MCP',
        installed: true,
        connected: true,
      },
      {
        id: 'cursor',
        tool: 'cursor',
        name: 'Cursor IDE',
        configPath: '~/.cursor/mcp.json',
        integrationMode: 'MCP Server',
        installed: true,
        connected: false,
      },
    ];
  }
  return invoke<DetectedAiTool[]>('detect_local_ai_tools');
}

export async function listAiSquadSessions(quietFilter = true): Promise<AiSquadSnapshot> {
  if (!isTauriRuntime()) {
    return { sessions: [], filteredShortChatCount: 0, totalTracked: 0 };
  }
  return invoke<AiSquadSnapshot>('list_ai_squad_sessions', { quietFilter });
}

export async function upsertAiSquadEvent(event: AiSquadEventInput): Promise<AiSquadSession | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AiSquadSession>('upsert_ai_squad_event', { event });
}

export async function dismissAiSquadSession(sessionId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('dismiss_ai_squad_session', { sessionId });
}
