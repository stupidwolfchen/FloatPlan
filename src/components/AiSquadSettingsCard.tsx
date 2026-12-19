import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  EyeOff,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Unlink2,
} from 'lucide-react';
import {
  AppearancePrefs,
  loadAppearancePrefs,
  saveAppearancePrefs,
  subscribeAppearance,
} from '../lib/appearance';
import {
  AiIntegrationProtocol,
  AiToolProbePrefs,
  CUSTOM_AI_TOOL_PALETTE,
  CustomAiTool,
  DetectedAiTool,
  buildUniversalToolSnippets,
  configureLocalAiToolMcp,
  detectLocalAiTools,
  getAiToolColor,
  hashAiToolColor,
  loadAiToolProbePrefs,
  loadCustomAiTools,
  normalizeAiToolSlug,
  removeCustomAiTool,
  saveAiToolProbePrefs,
  shouldAutoRevealAiSquadControls,
  subscribeAiToolProbePrefs,
  subscribeCustomAiTools,
  upsertAiSquadEvent,
  upsertCustomAiTool,
} from '../lib/aiSquad';

interface AiSquadSettingsCardProps {
  locale: 'zh-CN' | 'en';
  aiApiEnabled: boolean;
  apiPort?: number;
  apiToken?: string;
  binaryPath?: string;
  /** 'summary' renders master switch + granular rules only; 'mcp' renders local MCP probe/connect only; 'all' renders both */
  sectionMode?: 'all' | 'summary' | 'mcp';
  onToggleMaster?: (next: boolean) => void;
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
  const visuallyOn = checked && !disabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[28px] min-w-[36px] shrink-0 items-center justify-center rounded-full ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className={`relative inline-flex h-[18px] w-[34px] items-center rounded-full border transition-colors duration-200 ${
          visuallyOn
            ? 'bg-[var(--fp-accent)] border-[var(--fp-accent)]'
            : 'bg-[var(--fp-card-subtle)] border-[var(--fp-border-strong)]'
        }`}
      >
        <span
          className={`inline-block h-[12px] w-[12px] rounded-full shadow-sm transition-transform duration-200 ${
            visuallyOn ? 'translate-x-[17px] bg-white' : checked ? 'translate-x-[17px] bg-[var(--fp-text-3)]' : 'translate-x-[2px] bg-[var(--fp-text-3)]'
          }`}
        />
      </span>
    </button>
  );
}

const PROTOCOL_LABELS: Record<AiIntegrationProtocol, { zh: string; en: string }> = {
  mcp: { zh: 'MCP', en: 'MCP' },
  http: { zh: 'HTTP', en: 'HTTP' },
  cli: { zh: 'Shell', en: 'Shell' },
};

const IS_DEV = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);

export const AiSquadSettingsCard: React.FC<AiSquadSettingsCardProps> = ({
  locale,
  aiApiEnabled,
  apiPort = 21740,
  apiToken,
  binaryPath,
  sectionMode = 'all',
  onToggleMaster,
}) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [tools, setTools] = useState<DetectedAiTool[]>([]);
  const [customTools, setCustomTools] = useState<CustomAiTool[]>(() => loadCustomAiTools());
  const [probePrefs, setProbePrefs] = useState<AiToolProbePrefs>(() => loadAiToolProbePrefs());
  const [scanning, setScanning] = useState(false);
  const [busyToolSlug, setBusyToolSlug] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  // Custom tool add/edit form state
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [editingCustomSlug, setEditingCustomSlug] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customSlugInput, setCustomSlugInput] = useState('');
  const [customConfigPath, setCustomConfigPath] = useState('');
  const [customProtocol, setCustomProtocol] = useState<AiIntegrationProtocol>('mcp');
  const [customColor, setCustomColor] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Built-in tool custom config path inline editor
  const [editingBuiltinTool, setEditingBuiltinTool] = useState<string | null>(null);
  const [builtinPathDraft, setBuiltinPathDraft] = useState('');
  // Progressive disclosure: hide granular AI monitor toggles when no local AI agent is found
  const [userExpandedSquad, setUserExpandedSquad] = useState(false);
  const [granularRulesOpen, setGranularRulesOpen] = useState(false);
  const [scanCompleted, setScanCompleted] = useState(false);

  useEffect(() => subscribeAppearance(setPrefs), []);
  useEffect(() => subscribeCustomAiTools(setCustomTools), []);
  useEffect(() => subscribeAiToolProbePrefs(setProbePrefs), []);

  const runScan = async () => {
    setScanning(true);
    try {
      const list = await detectLocalAiTools();
      setTools(list);
    } catch {
      setTools([]);
    } finally {
      setScanning(false);
      setScanCompleted(true);
    }
  };

  useEffect(() => {
    void runScan();
  }, []);

  const updateToggle = <K extends keyof AppearancePrefs>(key: K, value: AppearancePrefs[K]) => {
    const next = saveAppearancePrefs({ [key]: value } as Partial<AppearancePrefs>);
    setPrefs(next);
  };

  const updateProbePrefs = (patch: Partial<AiToolProbePrefs>) => {
    const next = saveAiToolProbePrefs(patch);
    setProbePrefs(next);
  };

  const showNotice = (msg: string, ok = true) => {
    setStatusNotice({ ok, msg });
    window.setTimeout(() => setStatusNotice(null), 3200);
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
    showNotice(
      isZh ? `已向胶囊发送 ${displayName} 测试脉冲` : `Sent test pulse for ${displayName}`,
    );
  };

  const handleToggleMcpConnect = async (params: {
    tool: string;
    name: string;
    configPath: string;
    connect: boolean;
  }) => {
    const slug = normalizeAiToolSlug(params.tool) || params.tool;
    setBusyToolSlug(slug);
    try {
      const res = await configureLocalAiToolMcp({
        tool: slug,
        configPath: params.configPath,
        connect: params.connect,
        apiPort,
      });
      await runScan();
      showNotice(
        res.message ||
          (params.connect
            ? isZh
              ? `已一键连接 ${params.name}`
              : `Connected ${params.name}`
            : isZh
              ? `已断开 ${params.name}`
              : `Disconnected ${params.name}`),
        res.ok,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showNotice(isZh ? `配置写入失败：${msg}` : `Config write failed: ${msg}`, false);
    } finally {
      setBusyToolSlug(null);
    }
  };

  const copySnippet = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      showNotice(isZh ? '复制失败，请手动选中复制' : 'Copy failed; please copy manually', false);
    }
  };

  const resetCustomForm = () => {
    setEditingCustomSlug(null);
    setCustomName('');
    setCustomSlugInput('');
    setCustomConfigPath('');
    setCustomProtocol('mcp');
    setCustomColor('');
  };

  const openEditCustomTool = (ct: CustomAiTool) => {
    setEditingCustomSlug(ct.tool);
    setCustomName(ct.name);
    setCustomSlugInput(ct.tool);
    setCustomConfigPath(ct.configPath ?? '');
    setCustomProtocol(ct.protocol);
    setCustomColor(ct.color);
    setCustomFormOpen(true);
    if (probePrefs.collapsed) {
      updateProbePrefs({ collapsed: false });
    }
  };

  const derivedSlug = useMemo(
    () => normalizeAiToolSlug(customSlugInput || customName) || 'my-agent',
    [customSlugInput, customName],
  );
  const resolvedColor = customColor || hashAiToolColor(derivedSlug);
  const liveSnippets = useMemo(
    () =>
      buildUniversalToolSnippets(derivedSlug, customName.trim() || 'My Agent', apiPort, {
        apiToken,
        binaryPath,
      }),
    [derivedSlug, customName, apiPort, apiToken, binaryPath],
  );
  const activeSnippet =
    customProtocol === 'mcp'
      ? liveSnippets.mcpJson
      : customProtocol === 'http'
        ? liveSnippets.httpCurl
        : liveSnippets.shellHook;

  const handleSaveCustomTool = async (alsoConnectMcp: boolean) => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const saved = upsertCustomAiTool({
      previousTool: editingCustomSlug ?? undefined,
      tool: customSlugInput.trim() || trimmed,
      name: trimmed,
      color: resolvedColor,
      protocol: customProtocol,
      configPath: customConfigPath,
      discovered: false,
    });
    if (!saved) return;
    const wasEditing = Boolean(editingCustomSlug);
    resetCustomForm();
    setCustomFormOpen(false);
    if (alsoConnectMcp && saved.protocol === 'mcp' && saved.configPath) {
      await handleToggleMcpConnect({
        tool: saved.tool,
        name: saved.name,
        configPath: saved.configPath,
        connect: true,
      });
    } else {
      showNotice(
        wasEditing
          ? isZh
            ? `已更新「${saved.name}」配置`
            : `Updated "${saved.name}" config`
          : isZh
            ? `已添加「${saved.name}」（标识：${saved.tool}）`
            : `Added "${saved.name}" (tool: ${saved.tool})`,
      );
    }
  };

  const handleHideBuiltinTool = (toolSlug: string) => {
    if (probePrefs.hiddenTools.includes(toolSlug)) return;
    updateProbePrefs({ hiddenTools: [...probePrefs.hiddenTools, toolSlug] });
    if (editingBuiltinTool === toolSlug) {
      setEditingBuiltinTool(null);
    }
  };

  const handleRestoreHiddenTools = () => {
    updateProbePrefs({ hiddenTools: [] });
    showNotice(isZh ? '已恢复全部隐藏的内置工具' : 'Restored all hidden tools');
  };

  const handleSaveBuiltinPath = (toolSlug: string) => {
    const nextOverrides = { ...probePrefs.pathOverrides };
    const trimmed = builtinPathDraft.trim();
    if (trimmed) {
      nextOverrides[toolSlug] = trimmed;
    } else {
      delete nextOverrides[toolSlug];
    }
    updateProbePrefs({ pathOverrides: nextOverrides });
    setEditingBuiltinTool(null);
    showNotice(
      trimmed
        ? isZh
          ? '已保存自定义配置路径'
          : 'Saved custom config path'
        : isZh
          ? '已恢复默认配置路径'
          : 'Restored default config path',
    );
  };

  const squadActive = aiApiEnabled && prefs.aiSquadEnabled;
  const hiddenSet = useMemo(() => new Set(probePrefs.hiddenTools), [probePrefs.hiddenTools]);
  const installedBuiltinTools = useMemo(
    () => tools.filter((t) => t.installed && !hiddenSet.has(normalizeAiToolSlug(t.tool))),
    [tools, hiddenSet],
  );
  const connectedCount = installedBuiltinTools.filter((t) => t.connected).length;
  const hiddenCount = tools.filter(
    (t) => t.installed && hiddenSet.has(normalizeAiToolSlug(t.tool)),
  ).length;
  const showSquadControls = shouldAutoRevealAiSquadControls({
    installedBuiltinCount: installedBuiltinTools.length,
    customToolCount: customTools.length,
    userExpanded: userExpandedSquad,
  });

  const granularToggleItems: Array<{
    key:
      | 'aiSquadCapsuleHud'
      | 'aiSquadGroupByRepo'
      | 'aiSquadPetSync'
      | 'aiSquadQuietFilter'
      | 'aiSquadForegroundSuppress'
      | 'aiSquadLongTaskCelebrate';
    labelZh: string;
    labelEn: string;
    descZh: string;
    descEn: string;
  }> = [
    {
      key: 'aiSquadCapsuleHud',
      labelZh: '胶囊右端 AI 小队灯阵',
      labelEn: 'Capsule AI Squad light array',
      descZh: '右端 8px 微点沉淀各 Agent 状态，仅「等待」轻呼吸；悬停轻探摘要，点击直达终端',
      descEn: 'Restrained 8px micro-dots on capsule right; only approval waits breathe; click jumps to terminal',
    },
    {
      key: 'aiSquadQuietFilter',
      labelZh: '短对话静默防刷屏',
      labelEn: 'Quiet short-chat filter',
      descZh: '过滤不足 45 秒的短交互，仅在耗时任务或需审批时浮现',
      descEn: 'Hide quick chats under 45s; surface long runs or approvals only',
    },
    {
      key: 'aiSquadForegroundSuppress',
      labelZh: '当前窗口前台免打扰',
      labelEn: 'Foreground window suppress',
      descZh: '正在看对应 IDE/终端窗口时自动静默，不重复打扰',
      descEn: 'Auto-mute alerts when the source IDE/terminal is already focused',
    },
    {
      key: 'aiSquadGroupByRepo',
      labelZh: '同仓库会话自动合并',
      labelEn: 'Group sessions by repo',
      descZh: '同一项目多 Agent 并行时归并展示，减少视觉碎片',
      descEn: 'Merge parallel agent sessions under the same repository',
    },
    {
      key: 'aiSquadPetSync',
      labelZh: '桌面萌宠情绪联动',
      labelEn: 'Companion pet mood sync',
      descZh: 'AI 等待审批或完成长任务时同步联动萌宠陪伴状态',
      descEn: 'Sync desktop companion pet mood with AI approval/completion',
    },
    {
      key: 'aiSquadLongTaskCelebrate',
      labelZh: '长任务完成轻庆祝',
      labelEn: 'Long-task completion glow',
      descZh: '超过 5 分钟的后台构建/重构完成后给予柔和收工提示',
      descEn: 'Show a gentle completion cue after 5m+ background AI runs',
    },
  ];

  if (sectionMode === 'all' && scanCompleted && !showSquadControls) {
    return (
      <div className="pt-2.5 border-t border-[var(--fp-border)]">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-[var(--fp-text)] truncate">
              {isZh ? 'AI 编程监工（未检测到本机工具）' : 'AI Coding Monitor (No local agent detected)'}
            </div>
            <div className="text-[10.5px] text-[var(--fp-text-3)]">
              {isZh
                ? '日常待办无需配置；若使用 Claude Code / Cursor / Codex 可随时展开'
                : 'Not needed for everyday tasks; expand anytime for Claude Code / Cursor / Codex'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUserExpandedSquad(true)}
            className="fp-hit-target shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-2 py-1 text-[11px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
          >
            <ChevronRight className="w-3 h-3" />
            <span>{isZh ? '展开配置' : 'Configure'}</span>
          </button>
        </div>
      </div>
    );
  }

  const masterChecked = onToggleMaster ? squadActive : prefs.aiSquadEnabled;
  const enabledRulesCount = granularToggleItems.filter((item) => prefs[item.key]).length;

  return (
    <div className={`${sectionMode === 'all' ? 'pt-2.5 border-t border-[var(--fp-border)]' : ''} space-y-2.5`}>
      {sectionMode !== 'mcp' && (
        <>
          {/* Master Switch */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-[var(--fp-text)]">
                {isZh ? 'AI 小队监工（协作监听）' : 'AI Squad Monitor (Collab Watch)'}
              </div>
              <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                {isZh
                  ? '运行中静默陪伴，仅在等待确认或报错时于胶囊轻提醒；关闭后本地接口停止监听'
                  : 'Quiet while running; nudges capsule only on approval or error. Local API stops when off.'}
              </div>
            </div>
            <TogglePill
              checked={masterChecked}
              disabled={!onToggleMaster && !aiApiEnabled}
              onChange={(v) => {
                if (onToggleMaster) {
                  onToggleMaster(v);
                } else {
                  updateToggle('aiSquadEnabled', v);
                }
              }}
              label={isZh ? 'AI 小队监工（协作监听）' : 'AI Squad Monitor (Collab Watch)'}
            />
          </div>

          {/* Collapsible 6 Granular Anti-Noise & Sync Rules */}
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] overflow-hidden">
            <button
              type="button"
              onClick={() => setGranularRulesOpen((v) => !v)}
              aria-expanded={granularRulesOpen}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:opacity-90"
            >
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--fp-text-2)]">
                {granularRulesOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                )}
                <span>
                  {squadActive
                    ? isZh
                      ? '降噪与联动规则（6 项默认已调优）'
                      : 'Anti-noise & sync rules (6 smart defaults)'
                    : isZh
                      ? '降噪与联动规则（总开关已关闭 · 已暂停）'
                      : 'Anti-noise & sync rules (Paused while monitor is off)'}
                </span>
              </span>
              <span
                className={`text-[10.5px] font-mono shrink-0 rounded-full px-1.5 py-0.5 ${
                  squadActive
                    ? 'text-[var(--fp-accent)] bg-[var(--fp-accent-soft)]'
                    : 'text-[var(--fp-text-3)] bg-[var(--fp-card)] border border-[var(--fp-border)]'
                }`}
              >
                {squadActive
                  ? isZh
                    ? `${enabledRulesCount}/6 开启`
                    : `${enabledRulesCount}/6 on`
                  : isZh
                    ? '已暂停'
                    : 'Paused'}
              </span>
            </button>

            {granularRulesOpen && (
              <div className="px-2.5 pb-2 pt-1.5 border-t border-[var(--fp-border)] space-y-1.5">
                {!squadActive && (
                  <div className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-1.5 text-[11px] text-[var(--fp-text-3)]">
                    {isZh
                      ? '「AI 小队监工」总开关当前关闭，以下 6 项均处于未生效状态；开启总开关后自动恢复。'
                      : 'AI Squad Monitor is off — all 6 rules below are paused until re-enabled.'}
                  </div>
                )}
                {granularToggleItems.map((item) => (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-2 py-0.5 ${
                      !squadActive ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-medium text-[var(--fp-text)]">
                        {isZh ? item.labelZh : item.labelEn}
                      </div>
                      <div className="text-[10.5px] text-[var(--fp-text-3)] leading-snug">
                        {isZh ? item.descZh : item.descEn}
                      </div>
                    </div>
                    <TogglePill
                      checked={prefs[item.key]}
                      disabled={!squadActive}
                      onChange={(v) => updateToggle(item.key, v)}
                      label={isZh ? item.labelZh : item.labelEn}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {sectionMode !== 'summary' && (
      /* Collapsible, Height-Bounded MCP Tool Detection & One-Click Connect + Custom Config */
      <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-2.5 py-2">
          <button
            type="button"
            onClick={() => updateProbePrefs({ collapsed: !probePrefs.collapsed })}
            className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left hover:opacity-90"
            aria-expanded={!probePrefs.collapsed}
          >
            {probePrefs.collapsed ? (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--fp-text-3)]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--fp-text-3)]" />
            )}
            <span className="text-[11.5px] font-semibold text-[var(--fp-text)] truncate">
              {isZh ? '本机 MCP 工具探测与连接' : 'Local MCP Tool Connect'}
            </span>
            <span className="shrink-0 rounded-full bg-[var(--fp-card)] border border-[var(--fp-border)] px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-[var(--fp-text-3)]">
              {connectedCount}/{installedBuiltinTools.length}
              {customTools.length > 0 ? ` +${customTools.length}` : ''}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (customFormOpen && !editingCustomSlug) {
                  setCustomFormOpen(false);
                } else {
                  resetCustomForm();
                  setCustomFormOpen(true);
                  if (probePrefs.collapsed) updateProbePrefs({ collapsed: false });
                }
              }}
              className="fp-hit-target inline-flex items-center gap-0.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3 h-3" />
              <span>{isZh ? '自定义' : 'Custom'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (probePrefs.collapsed) updateProbePrefs({ collapsed: false });
                void runScan();
              }}
              disabled={scanning}
              className="fp-hit-target rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-2 py-0.5 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
            >
              {scanning ? (isZh ? '扫描中…' : 'Scanning…') : isZh ? '扫描' : 'Scan'}
            </button>
          </div>
        </div>

        {!probePrefs.collapsed && (
          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[var(--fp-border)] space-y-2">
            {/* Custom Tool Composer / Editor (Height-Bounded) */}
            {customFormOpen && (
              <div className="rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-card)] p-2.5 space-y-2 max-h-[250px] overflow-y-auto fp-scroll">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-[var(--fp-text)]">
                    {editingCustomSlug
                      ? isZh
                        ? '编辑自定义工具配置'
                        : 'Edit Custom Tool'
                      : isZh
                        ? '自定义工具配置'
                        : 'Custom Tool Config'}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--fp-text-3)]">
                    tool: {derivedSlug}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder={isZh ? '工具名（如 Cline / Dify）' : 'Tool name (e.g. Cline)'}
                    className="min-w-0 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
                  />
                  <input
                    type="text"
                    value={customSlugInput}
                    onChange={(e) => setCustomSlugInput(e.target.value)}
                    placeholder={isZh ? '标识 slug（可选）' : 'Tool slug (optional)'}
                    className="min-w-0 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
                  />
                </div>

                <input
                  type="text"
                  value={customConfigPath}
                  onChange={(e) => setCustomConfigPath(e.target.value)}
                  placeholder={
                    isZh
                      ? '配置文件路径（填写后支持一键写入，如 ~/.cline/mcp.json）'
                      : 'Config path (enables 1-click write, e.g. ~/.cline/mcp.json)'
                  }
                  className="w-full rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
                />

                {/* Protocol & Color Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5">
                    {(['mcp', 'http', 'cli'] as AiIntegrationProtocol[]).map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => setCustomProtocol(proto)}
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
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
                    {CUSTOM_AI_TOOL_PALETTE.slice(0, 6).map((hex) => {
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

                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void copySnippet(activeSnippet, 'composer')}
                    className="fp-hit-target inline-flex items-center gap-1 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)]"
                  >
                    {copiedKey === 'composer' ? (
                      <>
                        <Check className="w-3 h-3 text-[var(--fp-emerald)]" />
                        <span>{isZh ? '已复制片段' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{isZh ? '复制片段' : 'Copy snippet'}</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        resetCustomForm();
                        setCustomFormOpen(false);
                      }}
                      className="rounded-lg px-2 py-1 text-[11px] text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
                    >
                      {isZh ? '取消' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={!customName.trim()}
                      onClick={() => void handleSaveCustomTool(false)}
                      className="rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-text)] disabled:opacity-40"
                    >
                      {isZh ? '保存' : 'Save'}
                    </button>
                    {customProtocol === 'mcp' && customConfigPath.trim() && (
                      <button
                        type="button"
                        disabled={!customName.trim()}
                        onClick={() => void handleSaveCustomTool(true)}
                        className="rounded-lg bg-[var(--fp-accent)] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-40 hover:opacity-95"
                      >
                        {isZh ? '保存并写入' : 'Save & Write'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Strictly Height-Bounded Scrollable Tool List (max-h-[168px]) */}
            <div className="max-h-[168px] overflow-y-auto fp-scroll pr-0.5 space-y-1.5">
              {/* Custom Tools */}
              {customTools.map((ct) => {
                const snips = buildUniversalToolSnippets(ct.tool, ct.name, apiPort, { apiToken, binaryPath });
                const snipText =
                  ct.protocol === 'mcp'
                    ? snips.mcpJson
                    : ct.protocol === 'http'
                      ? snips.httpCurl
                      : snips.shellHook;
                const isBusy = busyToolSlug === ct.tool;
                return (
                  <div
                    key={ct.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--fp-text)]">
                        <span
                          className="inline-block h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: ct.color }}
                        />
                        <span className="truncate">{ct.name}</span>
                        <span className="text-[11px] text-[var(--fp-text-3)] shrink-0">
                          {ct.discovered
                            ? isZh
                              ? '自动发现'
                              : 'Auto'
                            : isZh
                              ? PROTOCOL_LABELS[ct.protocol].zh
                              : PROTOCOL_LABELS[ct.protocol].en}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[var(--fp-text-3)] truncate">
                        {ct.configPath ? ct.configPath : `tool: ${ct.tool}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {ct.protocol === 'mcp' && ct.configPath ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleToggleMcpConnect({
                              tool: ct.tool,
                              name: ct.name,
                              configPath: ct.configPath!,
                              connect: true,
                            })
                          }
                          className="fp-hit-target inline-flex items-center gap-1 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-50"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>{isBusy ? (isZh ? '写入中…' : 'Writing…') : isZh ? '写入' : 'Write'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void copySnippet(snipText, ct.id)}
                          className="fp-hit-target rounded-md border border-[var(--fp-border)] px-1.5 py-0.5 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)]"
                        >
                          {copiedKey === ct.id ? (isZh ? '已复制' : 'Copied') : isZh ? '配置' : 'Copy'}
                        </button>
                      )}
                      {IS_DEV && squadActive && (
                        <button
                          type="button"
                          onClick={() => void handleTestPulse(ct.tool, ct.name, ct.id)}
                          className="fp-hit-target rounded-md border border-[var(--fp-border)] px-1.5 py-0.5 text-[11px] text-[var(--fp-text-2)]"
                        >
                          {isZh ? '脉冲' : 'Pulse'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditCustomTool(ct)}
                        className="fp-hit-target p-1 rounded-md text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors"
                        title={isZh ? '编辑自定义配置' : 'Edit custom tool'}
                        aria-label={isZh ? '编辑自定义工具' : 'Edit custom tool'}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCustomAiTool(ct.tool)}
                        className="fp-hit-target p-1 rounded-md text-[var(--fp-text-3)] hover:text-rose-500 transition-colors"
                        title={isZh ? '移除' : 'Remove'}
                        aria-label={isZh ? '移除自定义工具' : 'Remove custom tool'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Built-in Installed Tools Only (One-Click Connect / Disconnect) */}
              {installedBuiltinTools.length === 0 && customTools.length === 0 ? (
                <div className="text-[11px] text-[var(--fp-text-3)] py-1.5 px-1">
                  {isZh
                    ? '未探测到本机已安装的 AI 工具，可点击上方「自定义」手动配置路径'
                    : 'No installed AI tools detected; click "Custom" above to configure manually'}
                </div>
              ) : (
                installedBuiltinTools.map((tool) => {
                  const slug = normalizeAiToolSlug(tool.tool);
                  const customPath = probePrefs.pathOverrides[slug];
                  const effectivePath = customPath || tool.configPath;
                  const isEditingPath = editingBuiltinTool === slug;
                  const isBusy = busyToolSlug === slug;
                  return (
                    <div
                      key={tool.id}
                      className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2.5 py-1.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--fp-text)]">
                            <span
                              className="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: tool.connected
                                  ? getAiToolColor(tool.tool)
                                  : 'var(--fp-text-3)',
                                opacity: tool.connected ? 1 : 0.45,
                              }}
                            />
                            <span className="truncate">{tool.name}</span>
                            {tool.connected && (
                              <span className="text-[11px] text-[var(--fp-emerald)] shrink-0">
                                {isZh ? '已连接' : 'Connected'}
                              </span>
                            )}
                          </div>
                          <div
                            className="font-mono text-[11px] text-[var(--fp-text-3)] truncate"
                            title={effectivePath}
                          >
                            {customPath
                              ? `${isZh ? '自定义: ' : 'Custom: '}${effectivePath}`
                              : effectivePath}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleToggleMcpConnect({
                                tool: slug,
                                name: tool.name,
                                configPath: effectivePath,
                                connect: !tool.connected,
                              })
                            }
                            className={`fp-hit-target inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                              tool.connected
                                ? 'border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-rose-500 hover:border-rose-400/50'
                                : 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] hover:opacity-90'
                            }`}
                            title={
                              tool.connected
                                ? isZh
                                  ? '从配置文件移除微澜 MCP 项'
                                  : 'Remove FloatPlan MCP from config'
                                : isZh
                                  ? '一键写入微澜 MCP 配置到该工具'
                                  : 'One-click write FloatPlan MCP config'
                            }
                          >
                            {tool.connected ? (
                              <>
                                <Unlink2 className="w-3 h-3" />
                                <span>{isBusy ? '…' : isZh ? '断开' : 'Disconnect'}</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3 h-3" />
                                <span>{isBusy ? '…' : isZh ? '一键连接' : 'Connect'}</span>
                              </>
                            )}
                          </button>

                          {IS_DEV && tool.connected && squadActive && (
                            <button
                              type="button"
                              onClick={() => void handleTestPulse(tool.tool, tool.name, tool.id)}
                              className="fp-hit-target rounded-md border border-[var(--fp-border)] px-1.5 py-0.5 text-[11px] text-[var(--fp-text-2)]"
                            >
                              {isZh ? '脉冲' : 'Pulse'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingPath) {
                                setEditingBuiltinTool(null);
                              } else {
                                setEditingBuiltinTool(slug);
                                setBuiltinPathDraft(customPath ?? tool.configPath);
                              }
                            }}
                            className="fp-hit-target p-1 rounded-md text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors"
                            title={isZh ? '自定义配置路径' : 'Customize config path'}
                            aria-label={isZh ? '自定义配置路径' : 'Customize config path'}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHideBuiltinTool(slug)}
                            className="fp-hit-target p-1 rounded-md text-[var(--fp-text-3)] hover:text-[var(--fp-text)] transition-colors"
                            title={isZh ? '隐藏此工具' : 'Hide tool'}
                            aria-label={isZh ? '隐藏此工具' : 'Hide tool'}
                          >
                            <EyeOff className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {isEditingPath && (
                        <div className="flex items-center gap-1 pt-1 border-t border-[var(--fp-border)]">
                          <input
                            type="text"
                            value={builtinPathDraft}
                            onChange={(e) => setBuiltinPathDraft(e.target.value)}
                            placeholder={tool.configPath}
                            className="flex-1 min-w-0 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--fp-text)] focus:outline-none focus:border-[var(--fp-accent)]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveBuiltinPath(slug)}
                            className="fp-hit-target rounded-md bg-[var(--fp-accent)] px-2 py-0.5 text-[11px] font-medium text-white"
                          >
                            {isZh ? '保存' : 'Save'}
                          </button>
                          {customPath && (
                            <button
                              type="button"
                              onClick={() => {
                                setBuiltinPathDraft('');
                                const nextOverrides = { ...probePrefs.pathOverrides };
                                delete nextOverrides[slug];
                                updateProbePrefs({ pathOverrides: nextOverrides });
                                setEditingBuiltinTool(null);
                              }}
                              className="fp-hit-target p-1 rounded-md text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
                              title={isZh ? '还原默认路径' : 'Reset default path'}
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {hiddenCount > 0 && (
              <div className="flex items-center justify-end pt-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={handleRestoreHiddenTools}
                  className="inline-flex items-center gap-1 text-[var(--fp-accent)] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    {isZh ? `恢复已隐藏 (${hiddenCount})` : `Restore hidden (${hiddenCount})`}
                  </span>
                </button>
              </div>
            )}

            {statusNotice && (
              <div
                className={`text-[11px] ${
                  statusNotice.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                }`}
              >
                {statusNotice.msg}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
