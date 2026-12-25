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
  AiIntegrationProtocol,
  AiToolProbePrefs,
  CUSTOM_AI_TOOL_PALETTE,
  CustomAiTool,
  DetectedAiTool,
  buildUniversalToolSnippets,
  configureLocalAiToolMcp,
  detectLocalAiTools,
  invalidateLocalAiToolsCache,
  getAiToolColor,
  hashAiToolColor,
  loadAiToolProbePrefs,
  loadCustomAiTools,
  normalizeAiToolSlug,
  removeCustomAiTool,
  saveAiToolProbePrefs,
  subscribeAiToolProbePrefs,
  subscribeCustomAiTools,
  upsertCustomAiTool,
} from '../lib/mcpTools';

interface McpToolsSettingsCardProps {
  locale: 'zh-CN' | 'en';
  apiPort?: number;
  apiToken?: string;
  binaryPath?: string;
}

const PROTOCOL_LABELS: Record<AiIntegrationProtocol, { zh: string; en: string }> = {
  mcp: { zh: 'MCP', en: 'MCP' },
  http: { zh: 'HTTP', en: 'HTTP' },
  cli: { zh: 'Shell', en: 'Shell' },
};

export const McpToolsSettingsCard: React.FC<McpToolsSettingsCardProps> = ({
  locale,
  apiPort = 21740,
  apiToken,
  binaryPath,
}) => {
  const isZh = locale === 'zh-CN';
  const [tools, setTools] = useState<DetectedAiTool[]>([]);
  const [customTools, setCustomTools] = useState<CustomAiTool[]>(() => loadCustomAiTools());
  const [probePrefs, setProbePrefs] = useState<AiToolProbePrefs>(() => loadAiToolProbePrefs());
  const [scanning, setScanning] = useState(false);
  const [busyToolSlug, setBusyToolSlug] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [editingCustomSlug, setEditingCustomSlug] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customSlugInput, setCustomSlugInput] = useState('');
  const [customConfigPath, setCustomConfigPath] = useState('');
  const [customProtocol, setCustomProtocol] = useState<AiIntegrationProtocol>('mcp');
  const [customColor, setCustomColor] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editingBuiltinTool, setEditingBuiltinTool] = useState<string | null>(null);
  const [builtinPathDraft, setBuiltinPathDraft] = useState('');

  useEffect(() => subscribeCustomAiTools(setCustomTools), []);
  useEffect(() => subscribeAiToolProbePrefs(setProbePrefs), []);

  const runScan = async (forceRefresh = false) => {
    setScanning(true);
    try {
      if (forceRefresh) invalidateLocalAiToolsCache();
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

  const updateProbePrefs = (patch: Partial<AiToolProbePrefs>) => {
    const next = saveAiToolProbePrefs(patch);
    setProbePrefs(next);
  };

  const showNotice = (msg: string, ok = true) => {
    setStatusNotice({ ok, msg });
    window.setTimeout(() => setStatusNotice(null), 3200);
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
      showNotice(res.message || (params.connect ? `${params.name} 已连接` : `${params.name} 已断开`), res.ok);
      await runScan();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : String(e), false);
    } finally {
      setBusyToolSlug(null);
    }
  };

  const hiddenSet = useMemo(() => new Set(probePrefs.hiddenTools), [probePrefs.hiddenTools]);
  const installedBuiltinTools = useMemo(
    () => tools.filter((t) => t.installed && !hiddenSet.has(normalizeAiToolSlug(t.tool))),
    [tools, hiddenSet],
  );
  const hiddenCount = useMemo(
    () => tools.filter((t) => t.installed && hiddenSet.has(normalizeAiToolSlug(t.tool))).length,
    [tools, hiddenSet],
  );
  const connectedCount = useMemo(
    () => installedBuiltinTools.filter((t) => t.connected).length,
    [installedBuiltinTools],
  );

  const derivedSlug = normalizeAiToolSlug(customSlugInput || customName) || 'my-tool';
  const resolvedColor = customColor || hashAiToolColor(derivedSlug);
  const composerSnippets = useMemo(
    () => buildUniversalToolSnippets(derivedSlug, customName, apiPort, { apiToken, binaryPath }),
    [derivedSlug, customName, apiPort, apiToken, binaryPath],
  );
  const activeSnippet =
    customProtocol === 'mcp'
      ? composerSnippets.mcpJson
      : customProtocol === 'http'
        ? composerSnippets.httpCurl
        : composerSnippets.shellHook;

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
    if (probePrefs.collapsed) updateProbePrefs({ collapsed: false });
  };

  const handleSaveCustomTool = async (writeConfig: boolean) => {
    const saved = upsertCustomAiTool({
      previousTool: editingCustomSlug ?? undefined,
      tool: customSlugInput || customName,
      name: customName,
      color: resolvedColor,
      protocol: customProtocol,
      configPath: customConfigPath,
      discovered: false,
    });
    if (!saved) return;
    if (writeConfig && saved.protocol === 'mcp' && saved.configPath) {
      await handleToggleMcpConnect({
        tool: saved.tool,
        name: saved.name,
        configPath: saved.configPath,
        connect: true,
      });
    } else {
      showNotice(isZh ? `已保存 ${saved.name} 配置` : `Saved ${saved.name}`);
    }
    resetCustomForm();
    setCustomFormOpen(false);
  };

  const copySnippet = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      showNotice(isZh ? '复制失败，请手动复制' : 'Copy failed', false);
    }
  };

  const handleHideBuiltinTool = (slug: string) => {
    if (hiddenSet.has(slug)) return;
    updateProbePrefs({ hiddenTools: [...probePrefs.hiddenTools, slug] });
  };

  const handleRestoreHiddenTools = () => {
    updateProbePrefs({ hiddenTools: [] });
  };

  const handleSaveBuiltinPath = (slug: string) => {
    const nextOverrides = { ...probePrefs.pathOverrides };
    const trimmed = builtinPathDraft.trim();
    if (trimmed) {
      nextOverrides[slug] = trimmed;
    } else {
      delete nextOverrides[slug];
    }
    updateProbePrefs({ pathOverrides: nextOverrides });
    setEditingBuiltinTool(null);
  };

  return (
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
              void runScan(true);
            }}
            disabled={scanning}
            className="fp-hit-target rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-0.5 text-[11px] text-[var(--fp-text-2)] hover:border-[var(--fp-border-strong)] hover:text-[var(--fp-accent)] transition-colors"
          >
            {scanning ? (isZh ? '扫描中…' : 'Scanning…') : isZh ? '扫描' : 'Scan'}
          </button>
        </div>
      </div>

      {!probePrefs.collapsed && (
        <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[var(--fp-border)] space-y-2">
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
                  className="min-w-0 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)] transition-colors"
                />
                <input
                  type="text"
                  value={customSlugInput}
                  onChange={(e) => setCustomSlugInput(e.target.value)}
                  placeholder={isZh ? '标识 slug（可选）' : 'Tool slug (optional)'}
                  className="min-w-0 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)] transition-colors"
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
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)] transition-colors"
              />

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

                <div className="flex items-center gap-1" title={isZh ? '标识颜色' : 'Tool color'}>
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

          <div className="max-h-[168px] overflow-y-auto fp-scroll pr-0.5 space-y-1.5">
            {customTools.map((ct) => {
              const snips = buildUniversalToolSnippets(ct.tool, ct.name, apiPort, {
                apiToken,
                binaryPath,
              });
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
                        {isZh ? PROTOCOL_LABELS[ct.protocol].zh : PROTOCOL_LABELS[ct.protocol].en}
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

            {installedBuiltinTools.length === 0 && customTools.length === 0 ? (
              <div className="text-[11px] text-[var(--fp-text-3)] py-1.5 px-1">
                {isZh
                  ? '未探测到本机已安装的 MCP 工具，可点击上方「自定义」手动配置路径'
                  : 'No installed MCP tools detected; click "Custom" above to configure manually'}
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
  );
};
