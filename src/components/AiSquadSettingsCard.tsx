import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  AppearancePrefs,
  loadAppearancePrefs,
  saveAppearancePrefs,
  subscribeAppearance,
} from '../lib/appearance';
import {
  DetectedAiTool,
  detectLocalAiTools,
  upsertAiSquadEvent,
} from '../lib/aiSquad';

interface AiSquadSettingsCardProps {
  locale: 'zh-CN' | 'en';
  aiApiEnabled: boolean;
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

export const AiSquadSettingsCard: React.FC<AiSquadSettingsCardProps> = ({
  locale,
  aiApiEnabled,
  extraDisplayControls,
}) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [tools, setTools] = useState<DetectedAiTool[]>([]);
  const [scanning, setScanning] = useState(false);
  const [showUninstalled, setShowUninstalled] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pulseNotice, setPulseNotice] = useState<string | null>(null);

  useEffect(() => subscribeAppearance(setPrefs), []);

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

  const handleTestPulse = async (tool: DetectedAiTool) => {
    await upsertAiSquadEvent({
      sessionId: `pulse-${tool.id}`,
      tool: tool.tool,
      repo: 'FloatPlan',
      stage: isZh ? `${tool.name} 连接测试脉冲` : `${tool.name} test pulse`,
      status: 'needs_approval',
      prompt: isZh ? '测试脉冲：点击胶囊或主面板验证联动' : 'Test pulse: verify capsule sync',
      toolCalls: 3,
    });
    setPulseNotice(
      isZh ? `已向胶囊发送 ${tool.name} 测试脉冲` : `Sent test pulse for ${tool.name}`,
    );
    window.setTimeout(() => setPulseNotice(null), 2600);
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

      {/* Local AI Auto-Discovery */}
      <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px] font-semibold text-[var(--fp-text)]">
              {isZh ? '本机已配置 AI 自动探测' : 'Detected Local AI Tools'}
            </div>
            <div className="text-[10px] text-[var(--fp-text-3)]">
              {isZh
                ? '仅检测 PATH 与配置文件路径，不读取任何 API Key'
                : 'Checks PATH & config paths only; never reads API keys'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void runScan()}
            disabled={scanning}
            className="rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
          >
            {scanning ? (isZh ? '扫描中…' : 'Scanning…') : isZh ? '重新扫描' : 'Rescan'}
          </button>
        </div>

        {installedTools.length === 0 ? (
          <div className="text-[10.5px] text-[var(--fp-text-3)] py-1">
            {isZh ? '暂未检测到本机已安装的 CLI / IDE AI 工具' : 'No local AI CLI/IDE tools detected'}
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
                      className={`inline-block h-1.5 w-1.5 rounded-full ${
                        tool.connected ? 'bg-[var(--fp-emerald)]' : 'bg-[var(--fp-text-3)] opacity-50'
                      }`}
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
                    onClick={() => void handleTestPulse(tool)}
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
                  ? `收起未安装工具 (${uninstalledTools.length})`
                  : `Hide uninstalled (${uninstalledTools.length})`
                : isZh
                  ? `查看支持但未安装的工具 (${uninstalledTools.length})`
                  : `Show other supported tools (${uninstalledTools.length})`}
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
