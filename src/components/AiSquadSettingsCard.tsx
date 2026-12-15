import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import {
  AppearancePrefs,
  loadAppearancePrefs,
  saveAppearancePrefs,
  subscribeAppearance,
} from '../lib/appearance';
import {
  AiIntegrationProtocol,
  CUSTOM_AI_TOOL_PALETTE,
  CustomAiTool,
  DetectedAiTool,
  buildUniversalToolSnippets,
  detectLocalAiTools,
  getAiToolColor,
  hashAiToolColor,
  loadCustomAiTools,
  normalizeAiToolSlug,
  removeCustomAiTool,
  subscribeCustomAiTools,
  upsertAiSquadEvent,
  upsertCustomAiTool,
} from '../lib/aiSquad';

interface AiSquadSettingsCardProps {
  locale: 'zh-CN' | 'en';
  aiApiEnabled: boolean;
  apiPort?: number;
  extraDisplayControls?: React.ReactNode;
}

function TogglePill({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border transition-colors duration-200 ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-[var(--fp-accent)] border-[var(--fp-accent)]'
          : 'bg-[var(--fp-card-subtle)] border-[var(--fp-border-strong)]'
      }`}
    >
      <span
        className={`inline-block h-[12px] w-[12px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

const PROTOCOL_LABELS: Record<AiIntegrationProtocol, { zh: string; en: string }> = {
  mcp: { zh: 'MCP 协议', en: 'MCP Server' },
  http: { zh: 'HTTP Webhook', en: 'HTTP Webhook' },
  cli: { zh: 'Shell Hook', en: 'Shell Hook' },
};

export const AiSquadSettingsCard: React.FC<AiSquadSettingsCardProps> = ({
  locale,
  aiApiEnabled,
  apiPort = 21740,
  extraDisplayControls,
}) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [tools, setTools] = useState<DetectedAiTool[]>([]);
  const [customTools, setCustomTools] = useState<CustomAiTool[]>(() => loadCustomAiTools());
  const [scanning, setScanning] = useState(false);
  const [showUninstalled, setShowUninstalled] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pulseNotice, setPulseNotice] = useState<string | null>(null);

  // Universal custom AI tool composer state
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<AiIntegrationProtocol>('mcp');
  const [customColor, setCustomColor] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => subscribeAppearance(setPrefs), []);
  useEffect(() => subscribeCustomAiTools(setCustomTools), []);

  const runScan = async () => {
    setScanning(true);
    try {
      const list = await detectLocalAiTools();
      setTools(list);
    } catch {
      setTools([]);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void runScan();
  }, []);

  const updateToggle = <K extends keyof AppearancePrefs>(key: K, value: AppearancePrefs[K]) => {
    const next = saveAppearancePrefs({ [key]: value } as Partial<AppearancePrefs>);
    setPrefs(next);
  };

  const showTempNotice = (msg: string) => {
    setPulseNotice(msg);
    window.setTimeout(() => setPulseNotice(null), 2600);
  };

  const handleTestPulse = async (toolSlug: string, displayName: string, idKey: string) => {
    await upsertAiSquadEvent({
      sessionId: `pulse-${idKey}`,
      tool: toolSlug,
      repo: 'FloatPlan',
      stage: isZh ? `${displayName} 连接测试脉冲` : `${displayName} test pulse`,
      status: 'needs_approval',
      prompt: isZh ? '测试脉冲：点击胶囊或主面板验证联动' : 'Test pulse: verify capsule sync',
      toolCalls: 3,
    });
    showTempNotice(
      isZh ? `已向胶囊发送 ${displayName} 测试脉冲` : `Sent test pulse for ${displayName}`,
    );
  };

  const copySnippet = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      showTempNotice(isZh ? '复制失败，请手动选中复制' : 'Copy failed; please copy manually');
    }
  };

  const derivedSlug = useMemo(
    () => normalizeAiToolSlug(customName) || 'my-agent',
    [customName],
  );
  const resolvedColor = customColor || hashAiToolColor(derivedSlug);
  const liveSnippets = useMemo(
    () => buildUniversalToolSnippets(derivedSlug, customName.trim() || 'My Agent', apiPort),
    [derivedSlug, customName, apiPort],
  );
  const activeSnippet =
    customProtocol === 'mcp'
      ? liveSnippets.mcpJson
      : customProtocol === 'http'
        ? liveSnippets.httpCurl
        : liveSnippets.shellHook;

  const handleAddCustomTool = async (alsoPulse: boolean) => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const saved = upsertCustomAiTool({
      name: trimmed,
      color: resolvedColor,
      protocol: customProtocol,
      discovered: false,
    });
    if (!saved) return;
    setCustomName('');
    setCustomColor('');
    if (alsoPulse && squadActive) {
      await handleTestPulse(saved.tool, saved.name, saved.id);
    } else {
      showTempNotice(
        isZh
          ? `已添加「${saved.name}」（标识：${saved.tool}）`
          : `Added "${saved.name}" (tool: ${saved.tool})`,
      );
    }
  };

  const squadActive = aiApiEnabled && prefs.aiSquadEnabled;
  const installedTools = tools.filter((t) => t.installed);
  const uninstalledTools = tools.filter((t) => !t.installed);

  const displaySwitches: Array<{
    key: keyof AppearancePrefs;
    title: string;
    desc: string;
  }> = [
    {
      key: 'aiSquadCapsuleHud',
      title: isZh ? '胶囊聚合状态灯与编队入口' : 'Capsule Compact AI Badge',
      desc: isZh
        ? '在 240/280/340px 胶囊内固定宽度展示焦点与最多 3 颗来源色点'
        : 'Fixed-width focus pill + max 3 tool dots across 240/280/340px tiers',
    },
    {
      key: 'aiSquadGroupByRepo',
      title: isZh ? '按仓库 / 项目自动折叠编队' : 'Group Sessions by Repo',
      desc: isZh
        ? '同仓库多个并发 Agent 自动归组折叠，减少编队列表条目'
        : 'Collapse concurrent agents working on the same repository',
    },
    {
      key: 'aiSquadPetSync',
      title: isZh ? '桌面萌宠统一情绪仲裁' : 'Companion Pet Mood Sync',
      desc: isZh
        ? 'AI 等待审批或报错时萌宠切提醒态，平稳运行时安静陪跑'
        : 'Sync pet reminder/focus/celebrate moods with AI squad priority',
    },
  ];

  const antiNoiseSwitches: Array<{
    key: keyof AppearancePrefs;
    title: string;
    desc: string;
  }> = [
    {
      key: 'aiSquadQuietFilter',
      title: isZh ? '短对话静默过滤（8 秒延迟显形）' : 'Quiet Short-Chat Filter (8s)',
      desc: isZh
        ? '8 秒内结束的短问答在观察期静默丢弃，仅长任务或待审批才显形'
        : 'Silently drop quick Q&As under 8s unless approval or error occurs',
    },
    {
      key: 'aiSquadForegroundSuppress',
      title: isZh ? '前台终端 / IDE 自动静默' : 'Foreground Window Suppression',
      desc: isZh
        ? '正盯着目标终端或 IDE 窗口时暂停胶囊抢占与萌宠气泡提醒'
        : 'Suppress alerts while the agent terminal/IDE is already focused',
    },
    {
      key: 'aiSquadLongTaskCelebrate',
      title: isZh ? '仅长任务完工轻庆祝（≥15 秒）' : 'Celebrate Long Tasks Only (≥15s)',
      desc: isZh
        ? '避免短平快后台任务频繁触发完工播报与庆祝动画'
        : 'Avoid celebration noise for quick background completions',
    },
  ];

  return (
    <div className="pt-2.5 border-t border-[var(--fp-border)] space-y-2.5">
      {/* Master Switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[var(--fp-text)]">
            {isZh ? 'AI 小队多 Agent 实时监工' : 'AI Squad Multi-Agent HUD'}
          </div>
          <div className="text-[10.5px] text-[var(--fp-text-3)]">
            {isZh
              ? '按功能维度精细控制胶囊联动、萌宠情绪与防打扰策略'
              : 'Granular feature switches for capsule HUD, pet sync & anti-noise'}
          </div>
        </div>
        <TogglePill
          checked={prefs.aiSquadEnabled}
          disabled={!aiApiEnabled}
          onChange={(v) => updateToggle('aiSquadEnabled', v)}
          label={isZh ? 'AI 小队实时监工' : 'AI Squad HUD'}
        />
      </div>

      {/* Local AI Auto-Discovery + Open Universal Protocol */}
      <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-semibold text-[var(--fp-text)]">
              {isZh ? 'AI 工具接入（内置探测 + 任意工具）' : 'AI Tools (Auto-Detected + Any Tool)'}
            </div>
            <div className="text-[10px] text-[var(--fp-text-3)]">
              {isZh
                ? '支持 MCP / HTTP / Shell Hook 接入任意 Agent，首次上报自动发现'
                : 'Connect any agent via MCP, HTTP, or Shell Hook; auto-discovered on first event'}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setCustomFormOpen((v) => !v)}
              className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3 h-3" />
              <span>{isZh ? '接入任意工具' : 'Add Any Tool'}</span>
            </button>
            <button
              type="button"
              onClick={() => void runScan()}
              disabled={scanning}
              className="rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
            >
              {scanning ? (isZh ? '扫描中…' : 'Scanning…') : isZh ? '扫描' : 'Scan'}
            </button>
          </div>
        </div>

        {/* Universal Custom AI Tool Composer */}
        {customFormOpen && (
          <div className="rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-card)] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--fp-text)]">
                {isZh ? '接入自定义 AI 工具 / Agent' : 'Connect Any Custom AI Tool'}
              </span>
              <span className="font-mono text-[9.5px] text-[var(--fp-text-3)]">
                tool: {derivedSlug}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={
                  isZh ? '输入工具名，如 Cline / Aider / Dify / 自研 Agent' : 'Tool name (e.g. Cline, Aider, Dify)'
                }
                className="flex-1 min-w-0 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
              />
            </div>

            {/* Color & Protocol Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5">
                {(['mcp', 'http', 'cli'] as AiIntegrationProtocol[]).map((proto) => (
                  <button
                    key={proto}
                    type="button"
                    onClick={() => setCustomProtocol(proto)}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                      customProtocol === proto
                        ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] shadow-sm'
                        : 'text-[var(--fp-text-3)] hover:text-[var(--fp-text)]'
                    }`}
                  >
                    {isZh ? PROTOCOL_LABELS[proto].zh : PROTOCOL_LABELS[proto].en}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1" title={isZh ? '胶囊状态色点' : 'Capsule dot color'}>
                {CUSTOM_AI_TOOL_PALETTE.slice(0, 7).map((hex) => {
                  const selected = resolvedColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCustomColor(hex)}
                      aria-label={`color ${hex}`}
                      className={`w-3.5 h-3.5 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-offset-1 ring-[var(--fp-accent)]' : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Live Copyable Universal Config Snippet */}
            <div className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-medium text-[var(--fp-text-2)]">
                  {customProtocol === 'mcp'
                    ? isZh
                      ? '通用 MCP 配置（任意支持 MCP 的工具均可粘贴）'
                      : 'Universal MCP JSON (paste into any MCP-compatible tool)'
                    : customProtocol === 'http'
                      ? isZh
                        ? `本地 HTTP 上报（POST 127.0.0.1:${apiPort}/api/v1/agents/event）`
                        : `Local HTTP Webhook (POST 127.0.0.1:${apiPort}/api/v1/agents/event)`
                      : isZh
                        ? 'Shell Hook 一行命令（挂入任意 CLI / 脚本）'
                        : 'Shell Hook 1-liner (any CLI or automation script)'}
                </span>
                <button
                  type="button"
                  onClick={() => void copySnippet(activeSnippet, 'composer')}
                  className="inline-flex items-center gap-0.5 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-1.5 py-0.5 text-[9.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)]"
                >
                  {copiedKey === 'composer' ? (
                    <>
                      <Check className="w-2.5 h-2.5 text-[var(--fp-emerald)]" />
                      <span>{isZh ? '已复制' : 'Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-2.5 h-2.5" />
                      <span>{isZh ? '复制' : 'Copy'}</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="font-mono text-[9.5px] leading-relaxed text-[var(--fp-text-2)] overflow-x-auto whitespace-pre-wrap break-all max-h-[96px]">
                {activeSnippet}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setCustomFormOpen(false)}
                className="rounded-lg px-2 py-1 text-[10.5px] text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
              >
                {isZh ? '收起' : 'Close'}
              </button>
              <button
                type="button"
                disabled={!customName.trim()}
                onClick={() => void handleAddCustomTool(true)}
                className="rounded-lg bg-[var(--fp-accent)] px-2.5 py-1 text-[10.5px] font-medium text-white disabled:opacity-40 hover:opacity-95 transition-opacity"
              >
                {isZh ? '添加并测试脉冲' : 'Add & Test Pulse'}
              </button>
            </div>
          </div>
        )}

        {/* Custom / Auto-Discovered Tools List */}
        {customTools.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-medium text-[var(--fp-text-3)]">
              {isZh ? `自定义 / 自动发现 (${customTools.length})` : `Custom & Discovered (${customTools.length})`}
            </div>
            {customTools.map((ct) => {
              const snips = buildUniversalToolSnippets(ct.tool, ct.name, apiPort);
              const snipText =
                ct.protocol === 'mcp'
                  ? snips.mcpJson
                  : ct.protocol === 'http'
                    ? snips.httpCurl
                    : snips.shellHook;
              return (
                <div
                  key={ct.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--fp-text)]">
                      <span
                        className="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: ct.color }}
                      />
                      <span className="truncate">{ct.name}</span>
                      <span className="text-[9.5px] text-[var(--fp-text-3)] shrink-0">
                        {ct.discovered
                          ? isZh
                            ? '自动发现'
                            : 'Auto-discovered'
                          : isZh
                            ? PROTOCOL_LABELS[ct.protocol].zh
                            : PROTOCOL_LABELS[ct.protocol].en}
                      </span>
                    </div>
                    <div className="font-mono text-[9.5px] text-[var(--fp-text-3)] truncate">
                      tool: {ct.tool}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copySnippet(snipText, ct.id)}
                      className="rounded-md border border-[var(--fp-border)] px-1.5 py-0.5 text-[9.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)]"
                      title={isZh ? '复制接入配置' : 'Copy snippet'}
                    >
                      {copiedKey === ct.id ? (isZh ? '已复制' : 'Copied') : isZh ? '配置' : 'Config'}
                    </button>
                    {squadActive && (
                      <button
                        type="button"
                        onClick={() => void handleTestPulse(ct.tool, ct.name, ct.id)}
                        className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--fp-accent)]"
                      >
                        {isZh ? '脉冲' : 'Pulse'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeCustomAiTool(ct.tool)}
                      className="p-0.5 text-[var(--fp-text-3)] hover:text-rose-500 transition-colors"
                      title={isZh ? '移除' : 'Remove'}
                      aria-label={isZh ? '移除自定义工具' : 'Remove custom tool'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Built-in Local Auto-Detected Presets */}
        {installedTools.length === 0 ? (
          <div className="text-[10.5px] text-[var(--fp-text-3)] py-1">
            {isZh
              ? '未探测到内置预设工具，可点击上方「接入任意工具」直接配置'
              : 'No preset tools detected; click "Add Any Tool" above to connect any agent'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {installedTools.map((tool) => (
              <div
                key={tool.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--fp-text)]">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: tool.connected ? getAiToolColor(tool.tool) : 'var(--fp-text-3)',
                        opacity: tool.connected ? 1 : 0.45,
                      }}
                    />
                    <span>{tool.name}</span>
                    <span className="text-[9.5px] text-[var(--fp-text-3)]">
                      {tool.connected
                        ? isZh
                          ? `已接入 · ${tool.integrationMode}`
                          : `Connected · ${tool.integrationMode}`
                        : isZh
                          ? '已安装 · 待接入'
                          : 'Installed'}
                    </span>
                  </div>
                  <div className="font-mono text-[9.5px] text-[var(--fp-text-3)] truncate">
                    {tool.configPath}
                  </div>
                </div>
                {tool.connected && squadActive && (
                  <button
                    type="button"
                    onClick={() => void handleTestPulse(tool.tool, tool.name, tool.id)}
                    className="shrink-0 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--fp-accent)]"
                  >
                    {isZh ? '测试脉冲' : 'Pulse'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {uninstalledTools.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowUninstalled((v) => !v)}
              className="text-[10px] text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)]"
            >
              {showUninstalled
                ? isZh
                  ? `收起内置预设 (${uninstalledTools.length})`
                  : `Hide presets (${uninstalledTools.length})`
                : isZh
                  ? `查看其余内置预设 (${uninstalledTools.length})`
                  : `Show other presets (${uninstalledTools.length})`}
            </button>
            {showUninstalled && (
              <div className="mt-1.5 space-y-1 opacity-65">
                {uninstalledTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-1 text-[10.5px]"
                  >
                    <span>{tool.name}</span>
                    <span className="text-[9.5px] text-[var(--fp-text-3)]">
                      {isZh ? '未安装' : 'Not installed'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {pulseNotice && (
          <div className="text-[10.5px] text-[var(--fp-accent)]">{pulseNotice}</div>
        )}
      </div>

      {/* Collapsible Display & Anti-Noise Granular Switches */}
      <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] overflow-hidden">
        <button
          type="button"
          onClick={() => setDetailsOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--fp-card)] transition-colors"
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--fp-text)]">
            {detailsOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
            )}
            <span>{isZh ? '展示与防打扰细项' : 'Display & Anti-Noise Rules'}</span>
          </span>
          <span className="text-[10px] font-mono text-[var(--fp-text-3)]">
            {isZh ? '6 项策略' : '6 rules'}
          </span>
        </button>

        {detailsOpen && (
          <div className="px-2.5 pb-2.5 pt-1 border-t border-[var(--fp-border)] space-y-2.5">
            {extraDisplayControls}

            <div className="space-y-2">
              <div className="text-[10.5px] font-semibold text-[var(--fp-accent)]">
                {isZh ? '展示与联动维度' : 'Display & Sync'}
              </div>
              {displaySwitches.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--fp-text)]">{item.title}</div>
                    <div className="text-[10px] text-[var(--fp-text-3)]">{item.desc}</div>
                  </div>
                  <TogglePill
                    checked={Boolean(prefs[item.key])}
                    disabled={!squadActive}
                    onChange={(v) => updateToggle(item.key, v as never)}
                    label={item.title}
                  />
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[var(--fp-border)] space-y-2">
              <div className="text-[10.5px] font-semibold text-[var(--fp-accent)]">
                {isZh ? '防打扰与静默过滤维度' : 'Anti-Disturbance & Filtering'}
              </div>
              {antiNoiseSwitches.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--fp-text)]">{item.title}</div>
                    <div className="text-[10px] text-[var(--fp-text-3)]">{item.desc}</div>
                  </div>
                  <TogglePill
                    checked={Boolean(prefs[item.key])}
                    disabled={!squadActive}
                    onChange={(v) => updateToggle(item.key, v as never)}
                    label={item.title}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
