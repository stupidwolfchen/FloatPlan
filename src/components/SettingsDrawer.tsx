import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  Keyboard,
  Layers,
  Minus,
  MonitorOff,
  MousePointerClick,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BUILD_INFO } from '../lib/buildInfo';
import { getPlatformCapabilities } from '../lib/platform';
import type {
  AiIntegrationInfo,
  BackupStatus,
  CapsuleSize,
  PeriodicReminder,
  QuietTimeRange,
  Settings,
} from '../types';
import { api, DEFAULT_SETTINGS } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { formatMuteStatusLabel } from '../lib/reminders';
import { parseBatchImportText } from '../lib/batchImport';
import { ThemeTypographySection } from './settings/ThemeTypographySection';
import { CompanionPetSettingsCard } from './CompanionPetSettingsCard';
import { AiSquadSettingsCard } from './AiSquadSettingsCard';
import { AI_TOOL_COLORS, buildIdeMcpConfig, type McpIdeTarget } from '../lib/aiSquad';
import { CompactTimeSelect } from './TimeRangePicker';
import {
  loadAppearancePrefs,
  resetAppearancePrefs,
  saveAppearancePrefs,
  subscribeAppearance,
} from '../lib/appearance';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutString,
  formatShortcutDisplay,
} from '../lib/shortcuts';

interface SettingsDrawerProps {
  settings: Settings;
  backupStatus: BackupStatus;
  logicalToday: string;
  locale: ResolvedLocale;
  clickThrough?: boolean;
  onToggleClickThrough?: () => void;
  presentationDnd?: boolean;
  onTogglePresentationDnd?: () => void;
  onSaveSettings: (next: Settings) => Promise<void>;
  onClose?: () => void;
  embedded?: boolean;
  onImported: () => Promise<void>;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
  onSimulateAiActivity?: () => void;
  onOpenQuickGuide?: () => void;
  activePreviewTaskTitle?: string;
  initialSection?: 'batchImport' | 'pet' | 'ai';
  initialSectionNonce?: number;
}

type SettingsTab = 'appearance' | 'capsule' | 'reminders_ai' | 'general';
type ShortcutSlot = 'quickCapture' | 'clickThrough' | 'toggleMode';

interface SettingSearchEntry {
  id: string;
  tab: SettingsTab;
  anchor: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  keywords: string;
  expand?: 'aiAdvanced' | 'batchImport';
}

const IS_MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const CAPSULE_SIZE_OPTIONS: Array<{
  value: CapsuleSize;
  label: string;
  hint: string;
}> = [
  { value: 'compact', label: 'compact', hint: '260×30' },
  { value: 'standard', label: 'standard', hint: '320×34' },
  { value: 'large', label: 'large', hint: '380×40' },
];

const SETTING_SEARCH_INDEX: SettingSearchEntry[] = [
  {
    id: 'theme',
    tab: 'appearance',
    anchor: 'sec-theme',
    titleZh: '主题配色与跟随系统',
    titleEn: 'Theme & System Appearance',
    descZh: '切换浅色、深色或跟随系统主题',
    descEn: 'Switch light, dark, or follow system theme',
    keywords: '主题 配色 深色 浅色 跟随系统 theme dark light system appearance',
  },
  {
    id: 'font',
    tab: 'appearance',
    anchor: 'sec-theme',
    titleZh: '全局字体',
    titleEn: 'Global Typography',
    descZh: '选择推荐字体预设或本机系统字体',
    descEn: 'Pick recommended font presets or local system fonts',
    keywords: '字体 排版 衬线 等宽 font typography serif mono',
  },
  {
    id: 'pet',
    tab: 'appearance',
    anchor: 'sec-pet',
    titleZh: '桌面陪伴萌宠（选择 / 关闭 / 大小 / 配饰）',
    titleEn: 'Desktop Companion Pet (Choice / Size / Accessories)',
    descZh: '切换澜仔/团子/阿獭、按时段轮换、3档大小、昵称与涟漪配饰',
    descEn: 'Switch Dew/Mochi/Pip, time auto-shift, 3 sizes, nickname, and ripple accessories',
    keywords: '萌宠 宠物 陪伴 澜仔 团子 阿獭 大小 关闭 轮换 配饰 涟漪 活跃度 安静 气泡 勿扰 探头 边框散步 小动作 pet companion dew mochi otter size accessory quiet bubble dnd corner peek',
  },
  {
    id: 'reduce-motion',
    tab: 'appearance',
    anchor: 'sec-motion',
    titleZh: '减少动效（减弱界面与萌宠动画）',
    titleEn: 'Reduce Motion (Calm UI & Pet Animations)',
    descZh: '关闭萌宠呼吸、弹跳与窗口过渡动画，适合专注防分心与低功耗',
    descEn: 'Disable pet bounce, float, and transition animations for calm focus',
    keywords: '减少动效 动效 动画 减弱动态效果 静止 reduce motion animation pet calm',
  },
  {
    id: 'opacity',
    tab: 'appearance',
    anchor: 'sec-window',
    titleZh: '窗口与通透度',
    titleEn: 'Window & Opacity',
    descZh: '调节主面板与时间胶囊透明度、重置默认面板尺寸',
    descEn: 'Adjust panel & capsule opacity and reset default window size',
    keywords: '透明度 通透度 面板尺寸 窗口 opacity window size reset',
  },
  {
    id: 'capsule-size',
    tab: 'capsule',
    anchor: 'sec-capsule-size',
    titleZh: '胶囊尺寸与多任务轮播',
    titleEn: 'Capsule Size & Auto-Carousel',
    descZh: '切换紧凑/标准/宽大尺寸、多任务轮播及全屏显示',
    descEn: 'Adjust capsule size, multi-task carousel, and fullscreen visibility',
    keywords: '胶囊 尺寸 预览 轮播 全屏置顶 时间轴 勿扰 结界 capsule size preview carousel fullscreen timeline dnd',
  },
  {
    id: 'capsule-timeline-dnd',
    tab: 'capsule',
    anchor: 'sec-capsule-timeline-dnd',
    titleZh: '时间轴底边与勿扰结界',
    titleEn: 'Timeline Edge & DND Barrier',
    descZh: '底边显示今日时间轴与迷你日程；勿扰时缩为 9px 细灯条，可选全屏自动勿扰',
    descEn: 'Day timeline rail with mini schedule; 9px light bar during DND with optional auto-fullscreen',
    keywords: '时间轴 日程 勿扰 结界 灯条 全屏 自动 timeline schedule dnd barrier light bar fullscreen',
  },
  {
    id: 'click-through',
    tab: 'capsule',
    anchor: 'sec-click-through',
    titleZh: '鼠标穿透',
    titleEn: 'Mouse Click-Through',
    descZh: '直接开关窗口鼠标穿透（与顶栏按钮、Alt+L 同步）',
    descEn: 'Toggle window click-through directly (synced with header & Alt+L)',
    keywords: '鼠标穿透 穿透 锁定 click-through lock alt+l',
  },
  {
    id: 'edge-hide',
    tab: 'capsule',
    anchor: 'sec-edge-hide',
    titleZh: '贴边自动隐藏与定时轻探',
    titleEn: 'Edge Auto-Hide & Periodic Peek',
    descZh: '拖拽胶囊贴边自动隐藏，定时轻探 5 秒不抢焦点',
    descEn: 'Dock capsule to screen edge and peek softly for 5s without focus steal',
    keywords: '贴边 自动隐藏 轻探 间隔 edge hide peek dock',
  },
  {
    id: 'sound-dnd',
    tab: 'reminders_ai',
    anchor: 'sec-alert-persistent',
    titleZh: '提示音与投屏免打扰',
    titleEn: 'Alert Sound & Presentation DND',
    descZh: '开关提醒提示音、投屏免打扰（与顶栏同步）及弹窗预览',
    descEn: 'Toggle alert sounds, presentation DND (synced with header), and previews',
    keywords: '提示音 声音 投屏 免打扰 预览 sound audio presentation dnd mute',
  },
  {
    id: 'temp-mute',
    tab: 'reminders_ai',
    anchor: 'sec-temp-mute',
    titleZh: '临时静音（1h / 2h / 今日 / 持续）',
    titleEn: 'Temporary Mute (1h / 2h / Today / Always)',
    descZh: '临时静默所有提醒，与顶栏氛围面板同状态同步倒计时',
    descEn: 'Temporarily silence alerts with live countdown synced with header',
    keywords: '临时静音 静音 屏蔽 免打扰 1小时 2小时 今日 持续 mute quiet dnd',
  },
  {
    id: 'periodic',
    tab: 'reminders_ai',
    anchor: 'sec-periodic',
    titleZh: '定期休息提醒',
    titleEn: 'Periodic Break Rules',
    descZh: '自定义久坐提醒间隔、生效时段、工作日与午休免打扰时段',
    descEn: 'Customize break intervals, active hours, weekdays, and quiet hours',
    keywords: '定期 休息 久坐 提醒 午休 periodic break rest quiet hours',
  },
  {
    id: 'ai-master',
    tab: 'reminders_ai',
    anchor: 'sec-ai-master',
    titleZh: 'AI 小队监工（协作监听）',
    titleEn: 'AI Squad Monitor (Collab Watch)',
    descZh: '开启或关闭 AI 协作监听与 6 项降噪联动规则',
    descEn: 'Toggle AI collaboration monitoring and 6 anti-noise rules',
    keywords: 'ai 小队 监工 协作 监听 降噪 squad monitor agent claude cursor codex',
  },
  {
    id: 'ai-advanced',
    tab: 'reminders_ai',
    anchor: 'sec-ai-advanced',
    titleZh: 'AI 高级配置（MCP / HTTP / CLI / Token）',
    titleEn: 'AI Advanced (MCP / HTTP / CLI / Token)',
    descZh: '本机 MCP 工具探测、IDE 一键配置、Token 与 curl 接口示例',
    descEn: 'Local MCP tool detection, IDE config, API token, and curl examples',
    keywords: 'mcp token cli curl http 接口 端口 高级 api port',
    expand: 'aiAdvanced',
  },
  {
    id: 'language',
    tab: 'general',
    anchor: 'sec-general-prefs',
    titleZh: '界面语言 / 跨日结转 / 开机自启 / 子任务联动',
    titleEn: 'Language / Rollover / Autostart / Subtasks',
    descZh: '切换语言（默认自动）、凌晨结转时间、开机自启与子任务自动完成',
    descEn: 'Language (auto default), day rollover hour, autostart, and subtask completion',
    keywords: '语言 中文 英文 自动 结转 跨日 开机自启 子任务 language auto rollover autostart subtask',
  },
  {
    id: 'quick-capture-assist',
    tab: 'general',
    anchor: 'sec-capture-assist',
    titleZh: '快速录入辅助（落位预览 / 消歧 / 空档建议）',
    titleEn: 'Quick Capture Assist (Preview / Disambiguation / Load)',
    descZh: '实时复述解析结果与提交撤销、含糊时段消歧芯片、冲突检测与负荷空档建议',
    descEn: 'Live placement summary with undo, fuzzy time chips, and conflict/load slot suggestions',
    keywords: '录入 落位 预览 消歧 冲突 负荷 空档 capture preview disambiguation conflict slot load',
  },
  {
    id: 'shortcuts',
    tab: 'general',
    anchor: 'sec-shortcuts',
    titleZh: '全局快捷键',
    titleEn: 'Global Shortcuts',
    descZh: '自定义快速记录、鼠标穿透、胶囊切换快捷键',
    descEn: 'Customize quick capture, click-through, and capsule toggle shortcuts',
    keywords: '快捷键 全局 热键 alt+space alt+l alt+m shortcut hotkey',
  },
  {
    id: 'export-backup',
    tab: 'general',
    anchor: 'sec-data-backup',
    titleZh: '导出与数据备份（Markdown / JSON）',
    titleEn: 'Export & Data Backup (Markdown / JSON)',
    descZh: '导出 Markdown 或 JSON、导入备份文件、查看本地 SQLite 状态',
    descEn: 'Export Markdown/JSON, import backup files, and check SQLite health',
    keywords: '导出 导入 备份 markdown json sqlite 数据 export import backup data',
  },
  {
    id: 'batch-import',
    tab: 'general',
    anchor: 'sec-batch-import',
    titleZh: '批量粘贴导入',
    titleEn: 'Batch Paste Import',
    descZh: '从 Microsoft To Do、备忘录、Markdown 或 CSV 批量导入任务',
    descEn: 'Bulk import tasks from To Do, notes, Markdown checklists, or CSV',
    keywords: '批量 粘贴 导入 迁移 csv todo markdown batch paste import migrate',
    expand: 'batchImport',
  },
  {
    id: 'reset-all',
    tab: 'general',
    anchor: 'sec-reset-all',
    titleZh: '恢复全部默认设置',
    titleEn: 'Reset All Settings to Defaults',
    descZh: '将外观、胶囊、提醒、快捷键与通用偏好恢复为出厂默认值',
    descEn: 'Restore appearance, capsule, alert, shortcut, and general defaults',
    keywords: '恢复默认 重置 出厂设置 reset default restore',
  },
];

const GlassToggle: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}> = ({ checked, disabled, onChange, ariaLabel }) => {
  const visuallyOn = checked && !disabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[28px] min-w-[40px] shrink-0 items-center justify-center rounded-full ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className="relative inline-flex h-5 w-9 items-center rounded-full border transition-colors"
        style={{
          borderColor: visuallyOn ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
          backgroundColor: visuallyOn ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
        }}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
          style={{
            backgroundColor: visuallyOn ? 'var(--fp-accent)' : 'var(--fp-text-3)',
            boxShadow: visuallyOn ? '0 0 6px var(--fp-accent-border)' : 'none',
          }}
        />
      </span>
    </button>
  );
};

const GlassCheckbox: React.FC<{ checked: boolean; onChange: (next: boolean) => void; label?: string }> = ({
  checked,
  onChange,
  label,
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center shrink-0 rounded-md"
  >
    <span
      className="w-4 h-4 rounded-[5px] border flex items-center justify-center transition-colors"
      style={{
        backgroundColor: checked ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
        borderColor: checked ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
      }}
    >
      {checked && <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-accent)' }} />}
    </span>
  </button>
);

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  backupStatus,
  logicalToday,
  locale,
  clickThrough = false,
  onToggleClickThrough,
  presentationDnd = false,
  onTogglePresentationDnd,
  onSaveSettings,
  onClose,
  embedded = false,
  onImported,
  onPreviewPeriodic,
  onPreviewTaskAlert,
  onSimulateAiActivity,
  onOpenQuickGuide,
  activePreviewTaskTitle,
  initialSection,
  initialSectionNonce = 0,
}) => {
  const s = getMessages(locale).settings;
  const isZh = locale === 'zh-CN';
  const platformCaps = getPlatformCapabilities();
  const desktopOnlyBadge = !platformCaps.isDesktop ? (
    <span
      data-testid="desktop-only-badge"
      className="ml-1.5 inline-flex items-center rounded px-1.5 py-[1px] text-[9.5px] font-medium align-middle"
      style={{
        backgroundColor: 'var(--fp-amber-soft, rgba(245,158,11,0.12))',
        border: '1px solid var(--fp-amber-border, rgba(245,158,11,0.34))',
        color: 'var(--fp-amber, #b45309)',
      }}
    >
      {isZh ? '桌面端效果' : 'Desktop Only'}
    </span>
  ) : null;
  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    initialSection === 'batchImport'
      ? 'general'
      : initialSection === 'ai'
        ? 'reminders_ai'
        : 'appearance',
  );

  useEffect(() => {
    if (!initialSection) return;
    let targetTab: SettingsTab = 'appearance';
    let targetAnchor = 'sec-pet';
    if (initialSection === 'ai') {
      targetTab = 'reminders_ai';
      targetAnchor = 'sec-ai-master';
    } else if (initialSection === 'batchImport') {
      targetTab = 'general';
      targetAnchor = 'sec-batch-import';
      setBatchImportOpen(true);
    }
    setActiveTab(targetTab);
    const t = window.setTimeout(() => {
      const el = document.querySelector(`[data-setting-id="${targetAnchor}"]`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [initialSection, initialSectionNonce]);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedAnchor, setHighlightedAnchor] = useState<string | null>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [capsulePreviewStatus, setCapsulePreviewStatus] = useState<'size' | 'edge_peek' | null>(
    null,
  );
  const capsulePreviewStatusTimerRef = useRef<number | null>(null);
  const [gestureHintReplayed, setGestureHintReplayed] = useState(false);
  const [reminderPreviewStatus, setReminderPreviewStatus] = useState<'periodic' | 'task' | null>(
    null,
  );
  const reminderPreviewStatusTimerRef = useRef<number | null>(null);

  const [recordingSlot, setRecordingSlot] = useState<ShortcutSlot | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  const [aiInfo, setAiInfo] = useState<AiIntegrationInfo | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'token' | 'mcp' | 'mcp-cli' | 'curl' | null>(null);
  const [selectedMcpIde, setSelectedMcpIde] = useState<McpIdeTarget>('claude');
  const [aiFeedback, setAiFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [aiAdvancedOpen, setAiAdvancedOpen] = useState(false);
  const [batchImportOpen, setBatchImportOpen] = useState(() => initialSection === 'batchImport');
  const [batchImportText, setBatchImportText] = useState('');
  const [batchIncludeCompleted, setBatchIncludeCompleted] = useState(false);
  const [batchImporting, setBatchImporting] = useState(false);
  const [batchImportNotice, setBatchImportNotice] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const copyTimerRef = useRef<number | null>(null);

  const [capsuleAutoCarousel, setCapsuleAutoCarousel] = useState<boolean>(
    () => loadAppearancePrefs().capsuleAutoCarousel,
  );
  const [capsuleTimelineEnabled, setCapsuleTimelineEnabled] = useState<boolean>(
    () => loadAppearancePrefs().capsuleTimelineEnabled !== false,
  );
  const [capsuleDndBarrierEnabled, setCapsuleDndBarrierEnabled] = useState<boolean>(
    () => loadAppearancePrefs().capsuleDndBarrierEnabled !== false,
  );
  const [capsuleDndAutoFullscreen, setCapsuleDndAutoFullscreen] = useState<boolean>(
    () => Boolean(loadAppearancePrefs().capsuleDndAutoFullscreen),
  );
  const [capturePlacementPreview, setCapturePlacementPreview] = useState<boolean>(
    () => loadAppearancePrefs().capturePlacementPreview !== false,
  );
  const [captureDisambiguation, setCaptureDisambiguation] = useState<boolean>(
    () => loadAppearancePrefs().captureDisambiguation !== false,
  );
  const [captureConflictLoadSuggest, setCaptureConflictLoadSuggest] = useState<boolean>(
    () => loadAppearancePrefs().captureConflictLoadSuggest !== false,
  );
  const [enableClickThroughLock, setEnableClickThroughLock] = useState<boolean>(
    () => loadAppearancePrefs().enableClickThroughLock,
  );
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    () => Boolean(loadAppearancePrefs().reduceMotion),
  );

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setCapsuleAutoCarousel(prefs.capsuleAutoCarousel !== false);
      setCapsuleTimelineEnabled(prefs.capsuleTimelineEnabled !== false);
      setCapsuleDndBarrierEnabled(prefs.capsuleDndBarrierEnabled !== false);
      setCapsuleDndAutoFullscreen(Boolean(prefs.capsuleDndAutoFullscreen));
      setCapturePlacementPreview(prefs.capturePlacementPreview !== false);
      setCaptureDisambiguation(prefs.captureDisambiguation !== false);
      setCaptureConflictLoadSuggest(prefs.captureConflictLoadSuggest !== false);
      setEnableClickThroughLock(Boolean(prefs.enableClickThroughLock));
      setReduceMotion(Boolean(prefs.reduceMotion));
    });
  }, []);

  // Keep mute remaining countdown live while on Reminders & AI tab
  useEffect(() => {
    if (activeTab !== 'reminders_ai') return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [activeTab]);

  // Esc closes SettingsDrawer when not embedded (otherwise only clears active search)
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (recordingSlot) return;
      if (searchQuery.trim()) {
        e.preventDefault();
        setSearchQuery('');
        return;
      }
      if (embedded || !onClose) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [recordingSlot, searchQuery, onClose, embedded]);

  const triggerRealCapsulePreview = (kind: 'size' | 'edge_peek', overrideSize?: CapsuleSize) => {
    const targetSize = overrideSize ?? settings.capsuleSize;
    const opacity = Math.max(0.55, Math.min(1, settings.capsuleOpacity ?? 0.92));
    if (capsulePreviewStatusTimerRef.current) {
      window.clearTimeout(capsulePreviewStatusTimerRef.current);
      capsulePreviewStatusTimerRef.current = null;
    }
    setCapsulePreviewStatus(kind);
    capsulePreviewStatusTimerRef.current = window.setTimeout(
      () => {
        setCapsulePreviewStatus(null);
        capsulePreviewStatusTimerRef.current = null;
      },
      kind === 'edge_peek' ? 6200 : 3400,
    );

    void api
      .showCapsulePreview({
        kind,
        capsuleSize: targetSize,
        dockEdge: settings.capsuleDockEdge ?? 'none',
        opacity,
        locale,
        runId: Date.now(),
      })
      .catch(() => {
        setCapsulePreviewStatus(null);
      });
  };

  const triggerReminderPreview = (kind: 'periodic' | 'task') => {
    if (reminderPreviewStatusTimerRef.current) {
      window.clearTimeout(reminderPreviewStatusTimerRef.current);
      reminderPreviewStatusTimerRef.current = null;
    }
    setReminderPreviewStatus(kind);
    reminderPreviewStatusTimerRef.current = window.setTimeout(() => {
      setReminderPreviewStatus(null);
      reminderPreviewStatusTimerRef.current = null;
    }, 5200);
    if (kind === 'periodic') {
      onPreviewPeriodic();
    } else {
      onPreviewTaskAlert();
    }
  };

  useEffect(() => {
    return () => {
      if (capsulePreviewStatusTimerRef.current) {
        window.clearTimeout(capsulePreviewStatusTimerRef.current);
        capsulePreviewStatusTimerRef.current = null;
      }
      if (reminderPreviewStatusTimerRef.current) {
        window.clearTimeout(reminderPreviewStatusTimerRef.current);
        reminderPreviewStatusTimerRef.current = null;
        void api.hideReminderPopup();
      }
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
      void api.hideCapsulePreview();
    };
  }, []);

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'appearance', label: isZh ? '外观' : 'Theme', icon: <Sparkles className="w-3 h-3" /> },
    { id: 'capsule', label: isZh ? '胶囊' : 'Capsule', icon: <Layers className="w-3 h-3" /> },
    { id: 'reminders_ai', label: isZh ? '提醒与AI' : 'Alerts & AI', icon: <Bell className="w-3 h-3" /> },
    { id: 'general', label: isZh ? '通用' : 'General', icon: <Sliders className="w-3 h-3" /> },
  ];

  const tabLabelMap: Record<SettingsTab, string> = {
    appearance: isZh ? '外观' : 'Theme',
    capsule: isZh ? '胶囊' : 'Capsule',
    reminders_ai: isZh ? '提醒与 AI' : 'Alerts & AI',
    general: isZh ? '通用与数据' : 'General & Data',
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return SETTING_SEARCH_INDEX.filter((item) => {
      const hay = `${item.titleZh} ${item.titleEn} ${item.descZh} ${item.descEn} ${item.keywords}`.toLowerCase();
      return tokens.every((tk) => hay.includes(tk));
    });
  }, [searchQuery]);

  const jumpToSearchResult = (entry: SettingSearchEntry) => {
    setActiveTab(entry.tab);
    if (entry.expand === 'aiAdvanced') setAiAdvancedOpen(true);
    if (entry.expand === 'batchImport') setBatchImportOpen(true);
    setSearchQuery('');
    setHighlightedAnchor(entry.anchor);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedAnchor(null), 2200);
    window.requestAnimationFrame(() => {
      const el = contentScrollRef.current?.querySelector<HTMLElement>(
        `[data-setting-id="${entry.anchor}"]`,
      );
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    void onSaveSettings({ ...settings, [key]: value });
  };

  const handleToggleAiMaster = (next: boolean) => {
    saveAppearancePrefs({ aiSquadEnabled: next });
    void onSaveSettings({ ...settings, aiApiEnabled: next });
  };

  useEffect(() => {
    if (!recordingSlot) return;

    const handleKeyDown = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingSlot(null);
        setShortcutFeedback(null);
        return;
      }

      const nextShortcut = eventToShortcutString({
        code: e.code,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
      });
      if (!nextShortcut) return;

      const qc =
        recordingSlot === 'quickCapture' ? nextShortcut : settings.shortcutQuickCapture;
      const ct =
        recordingSlot === 'clickThrough' ? nextShortcut : settings.shortcutClickThrough;
      const tm = recordingSlot === 'toggleMode' ? nextShortcut : settings.shortcutToggleMode;

      try {
        const updated = await api.updateShortcuts(qc, ct, tm);
        await onSaveSettings(updated);
        setShortcutFeedback({
          ok: true,
          msg: s.shortcutUpdated(formatShortcutDisplay(nextShortcut)),
        });
      } catch (err) {
        setShortcutFeedback({
          ok: false,
          msg: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setRecordingSlot(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [recordingSlot, settings, onSaveSettings, s]);

  const handleResetShortcuts = async () => {
    try {
      const updated = await api.updateShortcuts(
        DEFAULT_SHORTCUTS.quickCapture,
        DEFAULT_SHORTCUTS.clickThrough,
        DEFAULT_SHORTCUTS.toggleMode,
      );
      await onSaveSettings(updated);
      setRecordingSlot(null);
      setShortcutFeedback({ ok: true, msg: s.shortcutResetOk });
    } catch (err) {
      setShortcutFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleResetAllDefaults = async () => {
    if (resettingAll) return;
    setResettingAll(true);
    try {
      resetAppearancePrefs();
      const restored: Settings = {
        ...DEFAULT_SETTINGS,
        aiApiToken: settings.aiApiToken || DEFAULT_SETTINGS.aiApiToken,
      };
      try {
        await api.updateShortcuts(
          DEFAULT_SHORTCUTS.quickCapture,
          DEFAULT_SHORTCUTS.clickThrough,
          DEFAULT_SHORTCUTS.toggleMode,
        );
      } catch {
        // Ignore shortcut reset failure in browser preview
      }
      await onSaveSettings(restored);
      setConfirmResetAll(false);
      setNotice(
        isZh
          ? '已恢复全部默认设置（外观跟随系统、语言自动、提醒与胶囊已重置）'
          : 'All settings restored to defaults (system theme, auto language, alerts & capsule reset)',
      );
    } finally {
      setResettingAll(false);
    }
  };

  const handleExport = async (format: 'json' | 'md') => {
    const path = await api.exportToFile(format, logicalToday);
    if (path) {
      setNotice(s.exportedNotice(path));
    }
  };

  const handleImport = async () => {
    const count = await api.importFromFile();
    if (count > 0) {
      setNotice(s.importedNotice(count));
      await onImported();
    }
  };

  const batchPreview = batchImportText.trim()
    ? parseBatchImportText(batchImportText, {
        logicalToday,
        rolloverHour: settings.rolloverHour,
        locale,
        includeCompleted: batchIncludeCompleted,
      })
    : null;

  const handleBatchPasteImport = async () => {
    if (!batchPreview || batchPreview.tasks.length === 0 || batchImporting) return;
    setBatchImporting(true);
    setBatchImportNotice(null);
    try {
      let createdTasks = 0;
      let createdSubtasks = 0;
      for (const item of batchPreview.tasks) {
        const created = await api.createTask({
          title: item.title,
          priority: item.priority,
          estimatedMin: item.estimatedMin,
          startAt: item.startAt,
          dueAt: item.dueAt,
          notes: item.notes,
          scheduledDate: item.scheduledDate || logicalToday,
          recurrence: item.recurrence,
        });
        createdTasks += 1;
        for (const subTitle of item.subtasks) {
          await api.addSubtask(created.id, subTitle);
          createdSubtasks += 1;
        }
      }
      setBatchImportText('');
      setBatchImportNotice(
        isZh
          ? `已导入 ${createdTasks} 条任务${createdSubtasks > 0 ? `（含 ${createdSubtasks} 个子步骤）` : ''}`
          : `Imported ${createdTasks} task${createdTasks === 1 ? '' : 's'}${createdSubtasks > 0 ? ` (${createdSubtasks} subtasks)` : ''}`,
      );
      await onImported();
    } catch (err) {
      setBatchImportNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBatchImporting(false);
    }
  };

  const handleResetSize = async () => {
    const updated = await api.resetPanelSize();
    await onSaveSettings(updated);
    setNotice(s.resetSizeNotice);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'reminders_ai') return;
    let cancelled = false;
    api
      .getAiIntegrationInfo()
      .then((info) => {
        if (!cancelled) {
          setAiInfo(info);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAiFeedback({
            ok: false,
            msg: err instanceof Error && err.message ? err.message : s.aiLoadError,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, settings.aiApiEnabled, settings.aiApiPort, settings.aiApiToken, s.aiLoadError]);

  const handleCopyAiSnippet = async (
    key: 'token' | 'mcp' | 'mcp-cli' | 'curl',
    text: string,
    label: string,
  ) => {
    if (!text) return;
    try {
      if (!navigator?.clipboard?.writeText) {
        throw new Error(s.aiCopyError);
      }
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setAiFeedback({ ok: true, msg: s.aiCopiedNotice(label) });
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setAiFeedback({ ok: false, msg: s.aiCopyError });
    }
  };

  const handleRegenerateToken = async () => {
    if (regenerating) return;
    setRegenerating(true);
    try {
      const nextInfo = await api.regenerateAiApiToken();
      setAiInfo(nextInfo);
      setConfirmRegen(false);
      setAiFeedback({ ok: true, msg: s.aiTokenRegeneratedNotice });
      await onImported();
    } catch (err) {
      setAiFeedback({
        ok: false,
        msg: err instanceof Error && err.message ? err.message : s.aiRegenError,
      });
    } finally {
      setRegenerating(false);
    }
  };

  const updateReminder = (id: string, patch: Partial<PeriodicReminder>) => {
    const nextList = settings.periodicReminders.map((r) =>
      r.id === id ? { ...r, ...patch } : r,
    );
    updateField('periodicReminders', nextList);
  };

  const handleAddReminder = () => {
    const nextRule: PeriodicReminder = {
      id: `rule-${Date.now()}`,
      title: s.defaultRuleTitle,
      intervalMin: 60,
      startTime: '09:00',
      endTime: '18:00',
      weekdaysOnly: true,
      enabled: true,
      quietRanges: [{ startTime: '12:00', endTime: '13:30' }],
    };
    updateField('periodicReminders', [...settings.periodicReminders, nextRule]);
  };

  const handleDeleteReminder = (id: string) => {
    updateField(
      'periodicReminders',
      settings.periodicReminders.filter((r) => r.id !== id),
    );
  };

  const handleAddQuietRange = (ruleId: string) => {
    const rule = settings.periodicReminders.find((r) => r.id === ruleId);
    if (!rule) return;
    const existing = rule.quietRanges ?? [];
    const hasLunch = existing.some((q) => q.startTime === '12:00' && q.endTime === '13:30');
    const nextRange: QuietTimeRange = hasLunch
      ? { startTime: '18:00', endTime: '19:00' }
      : { startTime: '12:00', endTime: '13:30' };
    updateReminder(ruleId, { quietRanges: [...existing, nextRange] });
  };

  const handleUpdateQuietRange = (
    ruleId: string,
    index: number,
    patch: Partial<QuietTimeRange>,
  ) => {
    const rule = settings.periodicReminders.find((r) => r.id === ruleId);
    if (!rule) return;
    const nextRanges = (rule.quietRanges ?? []).map((q, i) =>
      i === index ? { ...q, ...patch } : q,
    );
    updateReminder(ruleId, { quietRanges: nextRanges });
  };

  const handleRemoveQuietRange = (ruleId: string, index: number) => {
    const rule = settings.periodicReminders.find((r) => r.id === ruleId);
    if (!rule) return;
    const nextRanges = (rule.quietRanges ?? []).filter((_, i) => i !== index);
    updateReminder(ruleId, { quietRanges: nextRanges });
  };

  const applyMute = (mode: '1h' | '2h' | 'today' | 'forever' | 'off') => {
    const now = new Date();
    if (mode === 'off') {
      void onSaveSettings({ ...settings, remindersMuted: false, remindersMutedUntil: null });
    } else if (mode === 'forever') {
      void onSaveSettings({ ...settings, remindersMuted: true, remindersMutedUntil: null });
    } else if (mode === '1h') {
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: new Date(now.getTime() + 3_600_000).toISOString(),
      });
    } else if (mode === '2h') {
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: new Date(now.getTime() + 7_200_000).toISOString(),
      });
    } else {
      const endOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
      ).toISOString();
      void onSaveSettings({
        ...settings,
        remindersMuted: false,
        remindersMutedUntil: endOfToday,
      });
    }
  };

  const muteInfo = formatMuteStatusLabel(
    settings.remindersMuted,
    settings.remindersMutedUntil,
    locale,
    new Date(nowTick),
  );

  const shortcutItems: Array<{ slot: ShortcutSlot; label: string; value: string }> = [
    { slot: 'quickCapture', label: s.shortcutLabels.quickCapture, value: settings.shortcutQuickCapture },
    { slot: 'clickThrough', label: s.shortcutLabels.clickThrough, value: settings.shortcutClickThrough },
    { slot: 'toggleMode', label: s.shortcutLabels.toggleMode, value: settings.shortcutToggleMode },
  ];

  const capsuleOpacity = settings.capsuleOpacity ?? 0.84;
  const activeSizeSpec =
    CAPSULE_SIZE_OPTIONS.find((o) => o.value === settings.capsuleSize) ?? CAPSULE_SIZE_OPTIONS[1];

  const aiEnabled = aiInfo?.enabled ?? settings.aiApiEnabled;
  const aiRunning = Boolean(aiInfo?.running) && settings.aiApiEnabled;
  const aiHost = aiInfo?.host ?? '127.0.0.1';
  const aiPort = aiInfo?.port ?? settings.aiApiPort;
  const effectiveToken = aiInfo?.token ?? settings.aiApiToken;

  const sectionHighlightClass = (anchor: string) =>
    highlightedAnchor === anchor
      ? 'ring-2 ring-[var(--fp-focus-ring)] ring-offset-1 ring-offset-transparent transition-shadow'
      : '';

  return (
    <div className="flex-1 flex flex-col min-h-0 fp-surface-enter">
      {/* Header + Search + 4-Tab Bar */}
      <div className="space-y-2 pb-2.5 border-b border-[var(--fp-border)] shrink-0">
        {!embedded && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] text-[var(--fp-text)] transition-colors shrink-0"
                  title={`${s.backTitle} (Esc)`}
                  aria-label={s.backTitle}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <h2 className="font-display text-sm font-semibold text-[var(--fp-text)] shrink-0">
                {s.title}
              </h2>
              <span
                className="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium shrink-0"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  border: '1px solid var(--fp-border)',
                  color: 'var(--fp-text-2)',
                }}
              >
                {BUILD_INFO.label}
              </span>
              {onOpenQuickGuide && (
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onOpenQuickGuide();
                  }}
                  className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-85 shrink-0"
                  style={{
                    backgroundColor: 'var(--fp-accent-soft)',
                    color: 'var(--fp-accent)',
                  }}
                >
                  {isZh ? '30 秒速查卡' : 'Quick Guide'}
                </button>
              )}
            </div>
            <span className="text-[10.5px] font-mono text-[var(--fp-text-3)] shrink-0">
              {backupStatus.dbOk ? s.dbOk : s.dbErr}
            </span>
          </div>
        )}

        {/* Settings Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--fp-text-3)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isZh
                ? '搜索设置：穿透、导出、免打扰、AI、快捷键…'
                : 'Search settings: click-through, export, DND, AI…'
            }
            aria-label={isZh ? '搜索设置项' : 'Search settings'}
            className="w-full rounded-xl border border-[var(--fp-border-strong)] bg-[var(--fp-input-bg)] pl-8 pr-7 py-1.5 text-[12px] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:border-[var(--fp-accent-border)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label={isZh ? '清空搜索' : 'Clear search'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* 4-Tab Bar */}
        <div
          role="tablist"
          aria-label={s.title}
          className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-1"
        >
          {tabs.map((tab, tabIdx) => {
            const active = activeTab === tab.id && !searchQuery.trim();
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active || (tabIdx === 0 && Boolean(searchQuery.trim())) ? 0 : -1}
                onKeyDown={(e) => {
                  const nextIdx =
                    e.key === 'ArrowRight'
                      ? (tabIdx + 1) % tabs.length
                      : e.key === 'ArrowLeft'
                        ? (tabIdx - 1 + tabs.length) % tabs.length
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? tabs.length - 1
                            : -1;
                  if (nextIdx !== -1) {
                    e.preventDefault();
                    setSearchQuery('');
                    setActiveTab(tabs[nextIdx].id);
                    const tabBtns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                    tabBtns?.[nextIdx]?.focus();
                  }
                }}
                onClick={() => {
                  setSearchQuery('');
                  setActiveTab(tab.id);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border border-[var(--fp-accent-border)] shadow-sm'
                    : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)] border border-transparent'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Results Overlay OR Tab Content */}
      <div
        ref={contentScrollRef}
        className="flex-1 overflow-y-auto fp-scroll fp-scroll-shadow py-2.5 space-y-2.5 pr-1 text-[12.5px]"
      >
        {searchQuery.trim() ? (
          <div className="space-y-1.5">
            {searchResults.length === 0 ? (
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card)] px-3 py-5 text-center text-[12px] text-[var(--fp-text-3)]">
                {isZh
                  ? `未找到与「${searchQuery.trim()}」相关的设置项`
                  : `No settings matched "${searchQuery.trim()}"`}
              </div>
            ) : (
              searchResults.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => jumpToSearchResult(entry)}
                  className="w-full text-left rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card)] hover:border-[var(--fp-accent-border)] px-3 py-2.5 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--fp-text)]">
                      {isZh ? entry.titleZh : entry.titleEn}
                    </div>
                    <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                      {isZh ? entry.descZh : entry.descEn}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-2)]">
                    {tabLabelMap[entry.tab]}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : (
          <>
            {/* 1. 外观：主题、字体、窗口通透度与面板尺寸 */}
            {activeTab === 'appearance' && (
              <>
                <div data-setting-id="sec-theme" className={sectionHighlightClass('sec-theme')}>
                  <ThemeTypographySection locale={locale} />
                </div>

                <div data-setting-id="sec-pet" className={sectionHighlightClass('sec-pet')}>
                  <CompanionPetSettingsCard locale={locale} />
                </div>

                <section
                  data-setting-id="sec-motion"
                  className={`flex items-center justify-between gap-3 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-motion')}`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--fp-text)]">
                      {isZh ? '减少动效' : 'Reduce Motion'}
                    </div>
                    <div className="text-[11px] text-[var(--fp-text-3)]">
                      {isZh
                        ? '减弱萌宠弹跳、呼吸与界面过渡动画，保持桌面极致沉静'
                        : 'Disable pet bounce and UI motion for a calmer desktop'}
                    </div>
                  </div>
                  <GlassCheckbox
                    checked={reduceMotion}
                    label={isZh ? '减少动效' : 'Reduce Motion'}
                    onChange={(next: boolean) => {
                      setReduceMotion(next);
                      saveAppearancePrefs({ reduceMotion: next });
                    }}
                  />
                </section>

                <section
                  data-setting-id="sec-window"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-window')}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[var(--fp-text)]">
                        {isZh ? '窗口与通透度' : 'Window & Opacity'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)]">
                        {isZh
                          ? '分别调节主面板与时间胶囊的磨砂背景不透明度'
                          : 'Adjust background opacity for main panel and focus capsule'}
                      </div>
                    </div>
                    {(Math.abs(settings.opacity - 0.92) > 0.005 ||
                      Math.abs(capsuleOpacity - 0.84) > 0.005) && (
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveSettings({ ...settings, opacity: 0.92, capsuleOpacity: 0.84 })
                        }
                        className="text-[11px] text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors shrink-0"
                      >
                        {isZh ? '恢复默认' : 'Reset'}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1 text-[11.5px]">
                        <span className="text-[var(--fp-text-2)]">{isZh ? '主面板' : 'Panel'}</span>
                        <span className="font-mono tabular-nums text-[var(--fp-accent)]">
                          {Math.round(settings.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={1}
                        step={0.01}
                        aria-label={isZh ? '主面板不透明度' : 'Panel opacity'}
                        value={settings.opacity}
                        onChange={(e) => updateField('opacity', parseFloat(e.target.value))}
                        className="w-full fp-range"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1 text-[11.5px]">
                        <span className="text-[var(--fp-text-2)]">{isZh ? '时间胶囊' : 'Capsule'}</span>
                        <span className="font-mono tabular-nums text-[var(--fp-accent)]">
                          {Math.round(capsuleOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.01}
                        aria-label={isZh ? '时间胶囊不透明度' : 'Capsule opacity'}
                        value={capsuleOpacity}
                        onChange={(e) => updateField('capsuleOpacity', parseFloat(e.target.value))}
                        className="w-full fp-range"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.panelSizeLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {s.panelSizeHint}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetSize}
                      className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2.5 py-1.5 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {s.resetSizeBtn}
                    </button>
                  </div>
                </section>

                {notice && (
                  <div className="text-[11.5px] text-[var(--fp-accent)] px-1 break-all">{notice}</div>
                )}
              </>
            )}

            {/* 2. 胶囊：尺寸预览、轮播、鼠标穿透直接开关、贴边与轻探 */}
            {activeTab === 'capsule' && (
              <>
                <section
                  data-setting-id="sec-capsule-size"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-capsule-size')}`}
                >
                  <div className="font-medium text-[var(--fp-text)]">
                    {isZh ? '尺寸与轮播' : 'Size & Carousel'}
                  </div>

                  <div className="pt-1.5 border-t border-[var(--fp-border)] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[var(--fp-text)]">{isZh ? '胶囊尺寸' : 'Size'}</span>
                        <span className="font-mono text-[10.5px] text-[var(--fp-accent)]">
                          {activeSizeSpec.hint}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5">
                          {CAPSULE_SIZE_OPTIONS.map((opt) => {
                            const active = settings.capsuleSize === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => {
                                  updateField('capsuleSize', opt.value);
                                  triggerRealCapsulePreview('size', opt.value);
                                }}
                                className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                                  active
                                    ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border border-[var(--fp-accent-border)] font-medium'
                                    : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] border border-transparent'
                                }`}
                                title={opt.hint}
                              >
                                {s.capsuleSizes.find((o) => o.value === opt.value)?.label ?? opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerRealCapsulePreview('size')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isZh ? '预览' : 'Preview'}</span>
                        </button>
                      </div>
                    </div>
                    {capsulePreviewStatus === 'size' && (
                      <div className="text-[11px] text-[var(--fp-accent)]">
                        {isZh
                          ? `已在桌面真实位置预览（${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%），3 秒后自动收回`
                          : `Previewing at real position (${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%), auto-hides in 3s`}
                      </div>
                    )}

                    {/* #40: Inline 1:1 WYSIWYG Live Capsule Preview (syncs live with size, opacity & theme) */}
                    {(() => {
                      const previewDims =
                        settings.capsuleSize === 'compact'
                          ? { w: 260, h: 30, px: 'px-2.5', text: 'text-[11px]' }
                          : settings.capsuleSize === 'large'
                            ? { w: 380, h: 40, px: 'px-3.5', text: 'text-[13px]' }
                            : { w: 320, h: 34, px: 'px-3', text: 'text-[12px]' };
                      const isLiveTask = Boolean(activePreviewTaskTitle?.trim());
                      const previewTitle = isLiveTask
                        ? activePreviewTaskTitle!.trim()
                        : isZh
                          ? '整理今日重点事项'
                          : "Review today's top priorities";
                      return (
                        <div
                          data-testid="capsule-live-preview"
                          className="mt-2 rounded-xl border border-[var(--fp-border)] p-2.5 space-y-2"
                          style={{
                            backgroundImage:
                              'radial-gradient(circle at 18% 20%, var(--fp-accent-soft), transparent 58%), radial-gradient(circle at 85% 80%, var(--fp-emerald-soft), transparent 55%)',
                            backgroundColor: 'var(--fp-card-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="font-medium text-[var(--fp-text-2)]">
                              {isZh ? '实时效果预览（1:1 尺寸与通透度）' : 'Live 1:1 Preview (Size, Opacity & Theme)'}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--fp-text-3)]">
                              {activeSizeSpec.hint}px · {Math.round(capsuleOpacity * 100)}%
                            </span>
                          </div>
                          <div className="flex items-center justify-center py-1 overflow-x-auto">
                            <div
                              className={`relative overflow-hidden rounded-full glass-capsule ${previewDims.px} flex items-center justify-between gap-2 shrink-0 transition-[width,height] duration-200`}
                              style={{
                                width: `min(100%, ${previewDims.w}px)`,
                                height: `${previewDims.h}px`,
                                backgroundColor: `rgba(var(--fp-capsule-rgb), ${capsuleOpacity})`,
                                borderColor: 'var(--fp-accent-border)',
                                backgroundImage:
                                  'linear-gradient(96deg, var(--fp-accent-soft) 0%, transparent 60%)',
                              }}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                                  <span className="fp-eq-bar fp-eq-1" />
                                  <span className="fp-eq-bar fp-eq-2" />
                                  <span className="fp-eq-bar fp-eq-3" />
                                </span>
                                <span
                                  className={`${previewDims.text} font-medium truncate`}
                                  style={{ color: 'var(--fp-text)' }}
                                >
                                  {previewTitle}
                                </span>
                              </div>
                              <span
                                className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium leading-none"
                                style={{
                                  backgroundColor: isLiveTask ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                                  color: isLiveTask ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                                  border: '1px solid var(--fp-border-strong)',
                                }}
                              >
                                {isLiveTask ? (isZh ? '当前任务' : 'Live') : isZh ? '示例' : 'Sample'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <span className="text-[10.5px] text-[var(--fp-text-2)] shrink-0">
                              {isZh ? '胶囊透明度' : 'Opacity'}
                            </span>
                            <input
                              type="range"
                              min={0.2}
                              max={1}
                              step={0.01}
                              aria-label={isZh ? '实时预览胶囊不透明度' : 'Live preview capsule opacity'}
                              value={capsuleOpacity}
                              onChange={(e) => updateField('capsuleOpacity', parseFloat(e.target.value))}
                              className="flex-1 fp-range"
                            />
                            <span className="font-mono tabular-nums text-[10.5px] text-[var(--fp-accent)] w-8 text-right shrink-0">
                              {Math.round(capsuleOpacity * 100)}%
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '多任务自动轮播' : 'Multi-Task Auto-Carousel'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '多个专注任务每 6 秒柔和轮播，鼠标悬停自动暂停'
                          : 'Rotate multiple focused tasks every 6s; pauses on hover'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={capsuleAutoCarousel}
                      ariaLabel={isZh ? '多任务自动轮播' : 'Multi-Task Auto-Carousel'}
                      onChange={(v) => {
                        setCapsuleAutoCarousel(v);
                        saveAppearancePrefs({ capsuleAutoCarousel: v });
                      }}
                    />
                  </div>

                  {/* #46: Timeline edge & DND barrier */}
                  <div
                    data-setting-id="sec-capsule-timeline-dnd"
                    className={`pt-2 border-t border-[var(--fp-border)] space-y-2.5 ${sectionHighlightClass('sec-capsule-timeline-dnd')}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[var(--fp-text)]">
                          {isZh ? '胶囊时间轴底边' : 'Capsule Timeline Edge'}
                        </div>
                        <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                          {isZh
                            ? '底边 3px 细线呈现今日时间进度与任务刻度，点击展开迷你日程，萌宠随时间移动'
                            : '3px bottom rail for today’s timeline & ticks; click for mini schedule and time-linked pet'}
                        </div>
                      </div>
                      <GlassToggle
                        checked={capsuleTimelineEnabled}
                        ariaLabel={isZh ? '胶囊时间轴底边' : 'Capsule Timeline Edge'}
                        onChange={(v) => {
                          setCapsuleTimelineEnabled(v);
                          saveAppearancePrefs({ capsuleTimelineEnabled: v });
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[var(--fp-text)]">
                          {isZh ? '勿扰结界灯条' : 'DND Barrier Light Bar'}
                        </div>
                        <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                          {isZh
                            ? '投屏/勿扰时胶囊自动缩为 9px 细灯条，只透出待确认灯，结束后轻探期间汇总'
                            : 'Shrink capsule to a 9px light bar during DND; surface approvals only & recap on exit'}
                        </div>
                      </div>
                      <GlassToggle
                        checked={capsuleDndBarrierEnabled}
                        ariaLabel={isZh ? '勿扰结界灯条' : 'DND Barrier Light Bar'}
                        onChange={(v) => {
                          setCapsuleDndBarrierEnabled(v);
                          saveAppearancePrefs({ capsuleDndBarrierEnabled: v });
                        }}
                      />
                    </div>

                    <div
                      className={`pl-3 border-l-2 border-[var(--fp-border)] flex items-center justify-between gap-2 ${
                        capsuleDndBarrierEnabled ? '' : 'opacity-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[var(--fp-text)]">
                          {isZh ? '全屏自动进入勿扰结界' : 'Auto-Enter DND on Fullscreen'}
                        </div>
                        <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                          {isZh
                            ? '检测到其他应用全屏时自动收拢为灯条，退出全屏恢复（默认关闭，仅 macOS）'
                            : 'Auto-collapse when another app is fullscreen and restore on exit (off by default, macOS)'}
                        </div>
                      </div>
                      <GlassToggle
                        checked={capsuleDndAutoFullscreen}
                        disabled={!capsuleDndBarrierEnabled}
                        ariaLabel={isZh ? '全屏自动进入勿扰结界' : 'Auto-Enter DND on Fullscreen'}
                        onChange={(v) => {
                          setCapsuleDndAutoFullscreen(v);
                          saveAppearancePrefs({ capsuleDndAutoFullscreen: v });
                        }}
                      />
                    </div>
                  </div>

                  {/* #43: Replay 3-part capsule gesture tip */}
                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '胶囊手势引导条' : 'Capsule Gesture Tip'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '单击快切 · 右键快捷菜单 · 悬停工具栏 · 滚轮切任务'
                          : 'Click: switch · Right-click: menu · Hover: toolbar · Wheel: cycle'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          window.localStorage.removeItem('floatplan_capsule_first_hint_v1');
                        } catch {
                          // ignore
                        }
                        window.dispatchEvent(new CustomEvent('floatplan:replay-capsule-hint'));
                        setGestureHintReplayed(true);
                        window.setTimeout(() => setGestureHintReplayed(false), 2600);
                      }}
                      className="shrink-0 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      {gestureHintReplayed
                        ? isZh
                          ? '已重新显示'
                          : 'Shown'
                        : isZh
                          ? '重新显示'
                          : 'Replay Tip'}
                    </button>
                  </div>

                  {IS_MAC_PLATFORM && (
                    <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[var(--fp-text)]">{s.fullscreenOverlayLabel}</div>
                        <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                          {s.fullscreenOverlayHint}
                        </div>
                      </div>
                      <GlassToggle
                        checked={settings.capsuleShowOverFullscreen}
                        ariaLabel={s.fullscreenOverlayLabel}
                        onChange={(v) => updateField('capsuleShowOverFullscreen', v)}
                      />
                    </div>
                  )}
                </section>

                {/* Direct Click-Through Section (#36) */}
                <section
                  data-setting-id="sec-click-through"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-click-through')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 font-medium text-[var(--fp-text)]">
                        <MousePointerClick className="w-3.5 h-3.5 text-[var(--fp-accent)] shrink-0" />
                        <span>{isZh ? '鼠标穿透' : 'Mouse Click-Through'}</span>
                        {desktopOnlyBadge}
                        <kbd className="rounded border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1 py-0.5 font-mono text-[10px] text-[var(--fp-text-3)]">
                          {formatShortcutDisplay(settings.shortcutClickThrough)}
                        </kbd>
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '开启后点击直接穿透窗口操作下层应用，与顶栏按钮和快捷键同状态同步'
                          : 'Clicks pass through the window to apps beneath; synced with header & shortcut'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={clickThrough}
                      disabled={!onToggleClickThrough}
                      ariaLabel={isZh ? '鼠标穿透开关' : 'Toggle click-through'}
                      onChange={() => onToggleClickThrough?.()}
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '顶栏显示穿透锁定按钮' : 'Show Click-Through Button in Header'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '次级入口：开启后在主面板顶部工具栏固定显示一键穿透图标'
                          : 'Secondary shortcut: pin a click-through toggle icon in the top header'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={enableClickThroughLock}
                      ariaLabel={isZh ? '顶栏显示穿透锁定按钮' : 'Show click-through button in header'}
                      onChange={(v) => {
                        setEnableClickThroughLock(v);
                        saveAppearancePrefs({ enableClickThroughLock: v });
                      }}
                    />
                  </div>
                </section>

                {/* Edge Auto-Hide & Periodic Edge Peek */}
                <section
                  data-setting-id="sec-edge-hide"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-edge-hide')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--fp-text)]">
                        {s.capsuleAutoHideLabel}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {s.capsuleAutoHideHint}
                      </div>
                    </div>
                    <GlassToggle
                      checked={settings.capsuleAutoHide !== false}
                      ariaLabel={s.capsuleAutoHideLabel}
                      onChange={(v) => updateField('capsuleAutoHide', v)}
                    />
                  </div>

                  {settings.capsuleAutoHide !== false && (
                    <div className="pt-2 border-t border-[var(--fp-border)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[var(--fp-text)]">
                            {isZh ? '贴边定时轻探' : 'Periodic Edge Peek'}
                          </div>
                          <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                            {isZh
                              ? '贴边后定时探出 5 秒展示进行中任务，不抢焦点、自动收回'
                              : 'Briefly peek 5s from screen edge without stealing focus'}
                          </div>
                        </div>
                        <GlassToggle
                          checked={settings.capsuleEdgePeek !== false}
                          ariaLabel={isZh ? '贴边定时轻探' : 'Periodic Edge Peek'}
                          onChange={(v) => updateField('capsuleEdgePeek', v)}
                        />
                      </div>

                      {settings.capsuleEdgePeek !== false && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] text-[var(--fp-text-2)]">
                              {isZh ? '轻探间隔' : 'Interval'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <div className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--fp-card-subtle)] p-0.5 border border-[var(--fp-border)]">
                                {[10, 15, 30].map((mins) => {
                                  const active = (settings.capsuleEdgePeekIntervalMin ?? 15) === mins;
                                  return (
                                    <button
                                      key={mins}
                                      type="button"
                                      onClick={() => updateField('capsuleEdgePeekIntervalMin', mins)}
                                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono transition-colors ${
                                        active
                                          ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] font-medium'
                                          : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)]'
                                      }`}
                                    >
                                      {isZh ? `${mins}分钟` : `${mins}m`}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() => triggerRealCapsulePreview('edge_peek')}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                              >
                                <Eye className="w-3 h-3" />
                                <span>{isZh ? '预览' : 'Preview'}</span>
                              </button>
                            </div>
                          </div>
                          {capsulePreviewStatus === 'edge_peek' && (
                            <div className="text-[11px] text-[var(--fp-accent)]">
                              {isZh
                                ? '已在屏幕贴边位置演示 5 秒轻探（不抢焦点、鼠标穿透）'
                                : 'Previewing 5s edge peek (click-through, no focus steal)'}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* 3. 提醒与 AI：提醒偏好/临时静音/定期休息 + AI 小队监工与 MCP 配置 */}
            {activeTab === 'reminders_ai' && (
              <>
                <div className="px-1 fp-section-label">
                  {isZh ? '提醒与免打扰' : 'REMINDERS & DND'}
                </div>
                {/* Persistent Alert Preferences */}
                <section
                  data-setting-id="sec-alert-persistent"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-alert-persistent')}`}
                >
                  <div className="font-medium text-[var(--fp-text)]">
                    {isZh ? '提醒与免打扰设置' : 'Alerts & Do Not Disturb'}
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.soundLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '任务到期或完成时播放柔和轻提示音'
                          : 'Play a gentle chime when tasks are due or completed'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={settings.soundEnabled}
                      ariaLabel={s.soundLabel}
                      onChange={(v) => updateField('soundEnabled', v)}
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-[var(--fp-text)]">
                        <MonitorOff className="w-3.5 h-3.5 text-[var(--fp-amber)] shrink-0" />
                        <span>{isZh ? '投屏免打扰' : 'Presentation DND'}</span>
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '隐藏桌面胶囊并静音提醒与环境音，与顶栏「专注氛围」面板实时同步'
                          : 'Hide capsule and silence alerts & ambient sound; synced with top header'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={presentationDnd}
                      disabled={!onTogglePresentationDnd}
                      ariaLabel={isZh ? '投屏免打扰' : 'Presentation DND'}
                      onChange={() => onTogglePresentationDnd?.()}
                    />
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[var(--fp-border)]">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerReminderPreview('periodic')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 text-[11.5px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {s.previewPeriodicBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerReminderPreview('task')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] py-1.5 text-[11.5px] font-medium text-[var(--fp-rose)] hover:opacity-90"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {s.previewTaskBtn}
                      </button>
                    </div>
                    {reminderPreviewStatus && (
                      <div
                        className={`text-[11px] ${
                          reminderPreviewStatus === 'task'
                            ? 'text-[var(--fp-rose)]'
                            : 'text-[var(--fp-accent)]'
                        }`}
                      >
                        {reminderPreviewStatus === 'task'
                          ? isZh
                            ? '已在时间胶囊位置演示 5 秒任务提醒（不抢焦点、鼠标穿透）'
                            : 'Previewing 5s task alert at capsule position (click-through, no focus steal)'
                          : isZh
                            ? '已在时间胶囊位置演示 5 秒定期休息提醒（不抢焦点、鼠标穿透）'
                            : 'Previewing 5s rest reminder at capsule position (click-through, no focus steal)'}
                      </div>
                    )}
                  </div>
                </section>

                {/* Separate Temporary Mute Group (#37) */}
                <section
                  data-setting-id="sec-temp-mute"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-temp-mute')}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[var(--fp-text)] font-medium">
                          {isZh ? '临时静音' : 'Temporary Mute'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-mono tabular-nums ${
                            muteInfo.active
                              ? 'bg-[var(--fp-rose-soft)] border border-[var(--fp-rose-border)] text-[var(--fp-rose)]'
                              : 'bg-[var(--fp-accent-soft)] border border-[var(--fp-accent-border)] text-[var(--fp-accent)]'
                          }`}
                        >
                          {muteInfo.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '快捷临时静默所有提醒，不改下方规则；与顶栏氛围面板同状态同步'
                          : 'Temporarily silence alerts without changing rules below; synced with header'}
                      </div>
                    </div>
                    {muteInfo.active && (
                      <button
                        type="button"
                        onClick={() => applyMute('off')}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                      >
                        <BellOff className="w-3 h-3" />
                        {s.unmuteBtn}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-[var(--fp-border)]">
                    {(
                      [
                        { mode: '1h' as const, label: s.mute1h },
                        { mode: '2h' as const, label: s.mute2h },
                        { mode: 'today' as const, label: s.muteToday },
                        { mode: 'forever' as const, label: s.muteForever },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() => applyMute(item.mode)}
                        className="rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] font-medium text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Periodic Break Rules */}
                <section
                  data-setting-id="sec-periodic"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-periodic')}`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[var(--fp-text)] font-medium">
                        {s.periodicSectionTitle}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)]">
                        {isZh
                          ? '按设定间隔轻柔提醒起身活动，支持工作日与免打扰时段'
                          : 'Gentle periodic break nudges with weekday & quiet-hour rules'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddReminder}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      {s.addRuleBtn}
                    </button>
                  </div>

                  {settings.periodicReminders.length === 0 ? (
                    <div className="text-[11.5px] text-[var(--fp-text-3)] py-1">{s.noRulesHint}</div>
                  ) : (
                    <div className="space-y-2">
                      {settings.periodicReminders.map((rule) => (
                        <div
                          key={rule.id}
                          className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 space-y-1.5"
                        >
                          <div className="flex items-center gap-1.5">
                            <GlassCheckbox
                              checked={rule.enabled}
                              label={rule.title}
                              onChange={(v) => updateReminder(rule.id, { enabled: v })}
                            />
                            <input
                              type="text"
                              value={rule.title}
                              aria-label={isZh ? '提醒名称' : 'Reminder title'}
                              onChange={(e) => updateReminder(rule.id, { title: e.target.value })}
                              className="flex-1 min-w-0 bg-transparent text-[12px] text-[var(--fp-text)] border-b border-[var(--fp-border)] pb-0.5 focus:border-[var(--fp-accent-border)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleDeleteReminder(rule.id)}
                              className="p-1.5 rounded hover:bg-[var(--fp-rose-soft)] text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] shrink-0 transition-colors"
                              title={s.deleteRuleTitle}
                              aria-label={s.deleteRuleTitle}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 flex-wrap text-[11px] text-[var(--fp-text-2)] font-mono">
                            <div className="inline-flex items-center gap-1">
                              <span>{s.everyPrefix}</span>
                              <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-input-bg)] overflow-hidden">
                                <button
                                  type="button"
                                  aria-label={isZh ? '减少间隔' : 'Decrease interval'}
                                  onClick={() =>
                                    updateReminder(rule.id, {
                                      intervalMin: Math.max(5, rule.intervalMin - 5),
                                    })
                                  }
                                  className="p-1 text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)]"
                                >
                                  <Minus className="w-2.5 h-2.5" />
                                </button>
                                <input
                                  type="number"
                                  min={5}
                                  max={480}
                                  step={5}
                                  value={rule.intervalMin}
                                  aria-label={isZh ? '间隔分钟' : 'Interval minutes'}
                                  onChange={(e) =>
                                    updateReminder(rule.id, {
                                      intervalMin: Math.max(
                                        5,
                                        Math.min(480, parseInt(e.target.value, 10) || 60),
                                      ),
                                    })
                                  }
                                  className="fp-no-spinner w-8 bg-transparent py-0.5 text-center text-[var(--fp-accent)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  aria-label={isZh ? '增加间隔' : 'Increase interval'}
                                  onClick={() =>
                                    updateReminder(rule.id, {
                                      intervalMin: Math.min(480, rule.intervalMin + 5),
                                    })
                                  }
                                  className="p-1 text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)]"
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                </button>
                              </div>
                              <span>{s.minSuffix}</span>
                            </div>

                            <div className="inline-flex items-center gap-1">
                              <CompactTimeSelect
                                value={rule.startTime}
                                onChange={(val) => updateReminder(rule.id, { startTime: val })}
                                ariaLabel="Start time"
                              />
                              <span className="text-[var(--fp-text-3)]">→</span>
                              <CompactTimeSelect
                                value={rule.endTime}
                                onChange={(val) => updateReminder(rule.id, { endTime: val })}
                                ariaLabel="End time"
                              />
                            </div>

                            <div
                              onClick={() =>
                                updateReminder(rule.id, { weekdaysOnly: !rule.weekdaysOnly })
                              }
                              className="inline-flex items-center gap-1 font-sans text-[var(--fp-text)] cursor-pointer select-none"
                            >
                              <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                                <GlassCheckbox
                                  checked={rule.weekdaysOnly}
                                  onChange={(v) => updateReminder(rule.id, { weekdaysOnly: v })}
                                  label={s.weekdaysLabel}
                                />
                              </span>
                              <span>{s.weekdaysLabel}</span>
                            </div>
                          </div>

                          <div className="pt-1.5 border-t border-[var(--fp-border)] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-[var(--fp-text-2)]">
                                {isZh ? '免打扰时段（如午休不提醒）' : 'Quiet hours (skip breaks)'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAddQuietRange(rule.id)}
                                className="inline-flex items-center gap-0.5 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-input-bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
                              >
                                <Plus className="w-2.5 h-2.5" />
                                <span>{isZh ? '添加时段' : 'Add quiet'}</span>
                              </button>
                            </div>

                            {(rule.quietRanges ?? []).length > 0 && (
                              <div className="space-y-1">
                                {(rule.quietRanges ?? []).map((qr, qIdx) => (
                                  <div
                                    key={`${rule.id}-quiet-${qIdx}`}
                                    className="flex items-center justify-between gap-1.5 text-[11px] font-mono"
                                  >
                                    <div className="inline-flex items-center gap-1">
                                      <CompactTimeSelect
                                        value={qr.startTime}
                                        onChange={(val) =>
                                          handleUpdateQuietRange(rule.id, qIdx, { startTime: val })
                                        }
                                        ariaLabel="Quiet start time"
                                      />
                                      <span className="text-[var(--fp-text-3)]">→</span>
                                      <CompactTimeSelect
                                        value={qr.endTime}
                                        onChange={(val) =>
                                          handleUpdateQuietRange(rule.id, qIdx, { endTime: val })
                                        }
                                        ariaLabel="Quiet end time"
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveQuietRange(rule.id, qIdx)}
                                      className="p-1 rounded text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] hover:bg-[var(--fp-rose-soft)] transition-colors"
                                      title={isZh ? '删除免打扰时段' : 'Remove quiet range'}
                                      aria-label={isZh ? '删除免打扰时段' : 'Remove quiet range'}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <div className="pt-2 px-1 fp-section-label">
                  {isZh ? 'AI 小队监工' : 'AI SQUAD MONITOR'}
                </div>
                <section
                  data-setting-id="sec-ai-master"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-ai-master')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium min-w-0">
                      <Cpu className="w-3.5 h-3.5 text-[var(--fp-accent)] shrink-0" />
                      <span className="truncate">{s.aiTitle}</span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-mono shrink-0 ${
                        aiRunning
                          ? 'bg-[var(--fp-accent-soft)] border border-[var(--fp-accent-border)] text-[var(--fp-accent)]'
                          : 'bg-[var(--fp-card-subtle)] border border-[var(--fp-border-strong)] text-[var(--fp-text-3)]'
                      }`}
                    >
                      {aiRunning
                        ? s.aiStatusRunning(aiHost, aiPort)
                        : aiEnabled
                          ? s.aiStatusStopped
                          : isZh
                            ? '未监听'
                            : 'Not listening'}
                    </span>
                  </div>

                  <AiSquadSettingsCard
                    locale={locale}
                    aiApiEnabled={settings.aiApiEnabled}
                    apiPort={aiInfo?.port ?? settings.aiApiPort}
                    apiToken={aiInfo?.token || settings.aiApiToken}
                    binaryPath={aiInfo?.binaryPath}
                    sectionMode="summary"
                    onToggleMaster={handleToggleAiMaster}
                  />
                </section>

                {/* Single Default-Collapsed Advanced Section: MCP Probe + IDE Config + Token + curl (#38) */}
                <section
                  data-setting-id="sec-ai-advanced"
                  className={`rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden ${sectionHighlightClass('sec-ai-advanced')}`}
                >
                  <button
                    type="button"
                    aria-expanded={aiAdvancedOpen}
                    onClick={() => setAiAdvancedOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                      {aiAdvancedOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      )}
                      <Terminal className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                      <span>
                        {isZh
                          ? '高级配置（MCP 探测 · IDE 配置 · Token · HTTP）'
                          : 'Advanced (MCP Probe · IDE Config · Token · HTTP)'}
                      </span>
                    </span>
                    <span className="text-[10.5px] text-[var(--fp-text-3)] shrink-0">
                      {isZh ? '开发者' : 'Dev'}
                    </span>
                  </button>

                  {aiAdvancedOpen && (
                    <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-3">
                      {/* Local MCP Tool Probe & Connect */}
                      <AiSquadSettingsCard
                        locale={locale}
                        aiApiEnabled={settings.aiApiEnabled}
                        apiPort={aiInfo?.port ?? settings.aiApiPort}
                        apiToken={aiInfo?.token || settings.aiApiToken}
                        binaryPath={aiInfo?.binaryPath}
                        sectionMode="mcp"
                      />

                      {/* Single IDE MCP Config + CLI Copy Block (no duplicate buttons below) */}
                      {(() => {
                        const ideTabs: Array<{ id: McpIdeTarget; label: string; color: string }> = [
                          { id: 'claude', label: 'Claude Code', color: AI_TOOL_COLORS.claude },
                          { id: 'cursor', label: 'Cursor', color: AI_TOOL_COLORS.cursor },
                          { id: 'codex', label: 'Codex', color: AI_TOOL_COLORS.codex },
                        ];
                        const activeIdeMcp = buildIdeMcpConfig(selectedMcpIde, {
                          mcpConfigJson: aiInfo?.mcpConfigJson,
                          binaryPath: aiInfo?.binaryPath,
                        });
                        const isMcpCopied = copiedKey === 'mcp';
                        const isCliCmdCopied = copiedKey === 'mcp-cli';
                        return (
                          <div className="space-y-2 pt-2 border-t border-[var(--fp-border)]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[var(--fp-text)] text-[12px]">
                                {isZh ? 'IDE MCP 配置一键复制' : '1-Click IDE MCP Config'}
                              </span>
                              <span className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[9.5px] font-mono uppercase text-[var(--fp-text-3)]">
                                {activeIdeMcp.format}
                              </span>
                            </div>

                            <div
                              role="tablist"
                              aria-label={isZh ? '选择 AI 编程工具' : 'Select AI coding tool'}
                              className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5"
                            >
                              {ideTabs.map((tab) => {
                                const active = selectedMcpIde === tab.id;
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setSelectedMcpIde(tab.id)}
                                    className={`inline-flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] transition-colors ${
                                      active
                                        ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border border-[var(--fp-accent-border)] font-medium'
                                        : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] border border-transparent'
                                    }`}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: tab.color }}
                                    />
                                    <span className="truncate">{tab.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--fp-text-3)]">
                              <span className="shrink-0">
                                {isZh ? '配置文件路径' : 'Config file'}
                              </span>
                              <code className="font-mono text-[10.5px] text-[var(--fp-text-2)] truncate">
                                {activeIdeMcp.configPathHint}
                              </code>
                            </div>

                            <pre className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 font-mono text-[10px] leading-[1.45] text-[var(--fp-text)] max-h-[112px] overflow-auto fp-scroll select-all whitespace-pre">
                              {activeIdeMcp.snippet}
                            </pre>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyAiSnippet(
                                    'mcp',
                                    activeIdeMcp.snippet,
                                    `${activeIdeMcp.label} MCP`,
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 px-2 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 transition-colors"
                              >
                                {isMcpCopied ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {isMcpCopied
                                    ? s.aiCopiedLabel
                                    : isZh
                                      ? `复制 ${activeIdeMcp.label} MCP 配置`
                                      : `Copy ${activeIdeMcp.label} MCP Config`}
                                </span>
                              </button>

                              {activeIdeMcp.cliCommand && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyAiSnippet(
                                      'mcp-cli',
                                      activeIdeMcp.cliCommand!,
                                      `${activeIdeMcp.label} CLI`,
                                    )
                                  }
                                  title={activeIdeMcp.cliCommand}
                                  className={`shrink-0 inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 px-2.5 text-[11px] transition-colors ${
                                    isCliCmdCopied
                                      ? 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]'
                                      : 'border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] hover:border-[var(--fp-accent-border)]'
                                  }`}
                                >
                                  {isCliCmdCopied ? (
                                    <Check className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <Terminal className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>{isCliCmdCopied ? s.aiCopiedLabel : 'CLI'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Local HTTP Token + Single curl Copy */}
                      <div className="space-y-2 pt-2 border-t border-[var(--fp-border)]">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11.5px] text-[var(--fp-text-2)] shrink-0">Token</span>
                          <div className="flex-1 min-w-0 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[10.5px] text-[var(--fp-text)] truncate select-all">
                            {showToken ? effectiveToken : '••••••••••••••••'}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowToken((v) => !v)}
                              title={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                              aria-label={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                              className="p-1.5 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                            >
                              {showToken ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyAiSnippet('token', effectiveToken, s.aiTokenLabel)
                              }
                              title={s.aiTokenCopyTitle}
                              aria-label={s.aiTokenCopyTitle}
                              className="p-1.5 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
                            >
                              {copiedKey === 'token' ? (
                                <Check className="w-3 h-3 text-[var(--fp-accent)]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRegen((v) => !v)}
                              title={s.aiTokenRegenerateTitle}
                              aria-label={s.aiTokenRegenerateTitle}
                              className={`p-1.5 rounded-md border transition-colors ${
                                confirmRegen
                                  ? 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]'
                                  : 'border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)]'
                              }`}
                            >
                              <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {confirmRegen && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1.5">
                            <span className="text-[11px] text-[var(--fp-text)]">
                              {s.aiTokenRegenConfirmText}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={regenerating}
                                onClick={() => void handleRegenerateToken()}
                                className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-50"
                              >
                                {s.aiTokenConfirmBtn}
                              </button>
                              <button
                                type="button"
                                disabled={regenerating}
                                onClick={() => setConfirmRegen(false)}
                                className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-0.5 text-[11px] text-[var(--fp-text-2)] disabled:opacity-50"
                              >
                                {s.aiTokenCancelBtn}
                              </button>
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={!aiInfo?.curlExample}
                          onClick={() =>
                            void handleCopyAiSnippet(
                              'curl',
                              aiInfo?.curlExample ?? '',
                              s.aiCopyCurlBtn,
                            )
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 px-2 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors disabled:opacity-50"
                        >
                          {copiedKey === 'curl' ? (
                            <Check className="w-3 h-3 text-[var(--fp-accent)] shrink-0" />
                          ) : (
                            <Copy className="w-3 h-3 shrink-0" />
                          )}
                          <span>{copiedKey === 'curl' ? s.aiCopiedLabel : s.aiCopyCurlBtn}</span>
                        </button>

                        {(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV && onSimulateAiActivity && (
                          <button
                            type="button"
                            onClick={() => {
                              onSimulateAiActivity();
                              onClose?.();
                            }}
                            className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
                          >
                            <Sparkles className="w-3 h-3" />
                            {isZh ? '模拟 AI 协作感知' : 'Simulate AI Sync'}
                          </button>
                        )}
                      </div>

                      {aiFeedback && (
                        <div
                          className={`text-[11px] break-all ${
                            aiFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                          }`}
                        >
                          {aiFeedback.msg}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* 5. 通用与数据：基础偏好、全局快捷键、可见导出与备份、批量导入、全局恢复默认 */}
            {activeTab === 'general' && (
              <>
                <section
                  data-setting-id="sec-general-prefs"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-general-prefs')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.languageLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh ? '默认跟随系统语言，可随时切换中文或英文' : 'Follows system language by default'}
                      </div>
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5 shrink-0">
                      {s.languageOptions.map((opt) => {
                        const active = (settings.language ?? 'auto') === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateField('language', opt.value)}
                            className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                              active
                                ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border border-[var(--fp-accent-border)] font-medium'
                                : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] border border-transparent'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.rolloverHourLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {s.rolloverHourHint}
                      </div>
                    </div>
                    <select
                      value={settings.rolloverHour}
                      aria-label={s.rolloverHourLabel}
                      onChange={(e) => updateField('rolloverHour', parseInt(e.target.value, 10))}
                      className="rounded-lg bg-[var(--fp-input-bg)] border border-[var(--fp-border-strong)] px-2 py-1 text-[11.5px] text-[var(--fp-text)] font-mono focus:border-[var(--fp-accent-border)] focus:outline-none shrink-0"
                    >
                      {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.autostartLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {s.autostartHint}
                      </div>
                    </div>
                    <GlassToggle
                      checked={settings.autostartEnabled}
                      ariaLabel={s.autostartLabel}
                      onChange={(v) => updateField('autostartEnabled', v)}
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">{s.autoCompleteSubtasksLabel}</div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {s.autoCompleteSubtasksHint}
                      </div>
                    </div>
                    <GlassToggle
                      checked={settings.autoCompleteOnSubtasksDone !== false}
                      ariaLabel={s.autoCompleteSubtasksLabel}
                      onChange={(v) => updateField('autoCompleteOnSubtasksDone', v)}
                    />
                  </div>
                </section>

                {/* #58: Quick Capture Assist */}
                <section
                  data-setting-id="sec-capture-assist"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-capture-assist')}`}
                >
                  <div className="text-[var(--fp-text)] font-medium">
                    {isZh ? '快速录入辅助' : 'Quick Capture Assist'}
                  </div>

                  <div className="pt-1.5 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '落位预览卡与提交复述' : 'Placement Preview & Undo Summary'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '速记窗实时一句话复述解析结果，提交后同款 Toast 复述并支持一键撤销'
                          : 'Show live one-line parse summary in capture overlays and matching undo toast on save'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={capturePlacementPreview}
                      ariaLabel={isZh ? '落位预览卡与提交复述' : 'Placement Preview & Undo Summary'}
                      onChange={(v) => {
                        setCapturePlacementPreview(v);
                        saveAppearancePrefs({ capturePlacementPreview: v });
                      }}
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '含糊时间消歧芯片' : 'Fuzzy Time Disambiguation'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '仅在真含糊（如「周五」「晚上」）时提供点选芯片，明确表达不打扰'
                          : 'Show quick-pick chips only for vague expressions like “Fri” or “evening”'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={captureDisambiguation}
                      ariaLabel={isZh ? '含糊时间消歧芯片' : 'Fuzzy Time Disambiguation'}
                      onChange={(v) => {
                        setCaptureDisambiguation(v);
                        saveAppearancePrefs({ captureDisambiguation: v });
                      }}
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '冲突与负荷空档建议' : 'Conflict & Free-Slot Suggestions'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '时间撞车时提示冲突与当天负荷并推荐空档；未指定时间时仅在已有排期时轻量提示'
                          : 'Warn on overlaps with one-click free slot; softly suggest a slot when the day has tasks'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={captureConflictLoadSuggest}
                      ariaLabel={isZh ? '冲突与负荷空档建议' : 'Conflict & Free-Slot Suggestions'}
                      onChange={(v) => {
                        setCaptureConflictLoadSuggest(v);
                        saveAppearancePrefs({ captureConflictLoadSuggest: v });
                      }}
                    />
                  </div>
                </section>

                {/* Global Shortcuts */}
                <section
                  data-setting-id="sec-shortcuts"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-shortcuts')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                      <Keyboard className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                      {s.shortcutsTitle}
                      {desktopOnlyBadge}
                    </span>
                    <button
                      type="button"
                      onClick={handleResetShortcuts}
                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      {s.resetShortcutsBtn}
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-1.5 border-t border-[var(--fp-border)]">
                    {shortcutItems.map((item) => {
                      const isRecording = recordingSlot === item.slot;
                      return (
                        <div key={item.slot} className="flex items-center justify-between gap-2">
                          <span className="text-[var(--fp-text)]">{item.label}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setShortcutFeedback(null);
                              setRecordingSlot(isRecording ? null : item.slot);
                            }}
                            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                              isRecording
                                ? 'border-[var(--fp-accent)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] motion-safe:animate-pulse'
                                : 'border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] hover:bg-[var(--fp-accent-soft)]'
                            }`}
                          >
                            {isRecording ? s.pressShortcutPrompt : formatShortcutDisplay(item.value)}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {shortcutFeedback && (
                    <div
                      className={`text-[11px] ${
                        shortcutFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                      }`}
                    >
                      {shortcutFeedback.msg}
                    </div>
                  )}
                </section>

                {/* Always-Visible Data Export & Backup (#35) */}
                <section
                  data-setting-id="sec-data-backup"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-data-backup')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                      <Database className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                      <span>{s.sqliteTitle}</span>
                    </span>
                    <span className="text-[11px] text-[var(--fp-accent)]">
                      {s.sqliteStatus(backupStatus.dbOk, backupStatus.backupCount)}
                    </span>
                  </div>
                  {backupStatus.lastBackupAt && (
                    <div className="text-[11px] text-[var(--fp-text-3)] font-mono">
                      {s.lastBackup(backupStatus.lastBackupAt)}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExport('md')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 px-1 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      <Download className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.exportMdBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('json')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 px-1 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      <Download className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.exportJsonBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleImport}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 px-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                    >
                      <Upload className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.importJsonBtn}</span>
                    </button>
                  </div>
                  {notice && (
                    <div className="text-[11px] text-[var(--fp-accent)] break-all">{notice}</div>
                  )}
                </section>

                {/* Collapsible Batch Paste Import */}
                <section
                  data-setting-id="sec-batch-import"
                  className={`rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden ${sectionHighlightClass('sec-batch-import')}`}
                >
                  <button
                    type="button"
                    aria-expanded={batchImportOpen}
                    onClick={() => setBatchImportOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                      {batchImportOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      )}
                      <Upload className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                      <span>
                        {isZh ? '批量粘贴导入（文本 / Markdown / CSV）' : 'Batch Paste Import (Text / Markdown / CSV)'}
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--fp-text-3)] shrink-0">
                      {isZh ? '迁移入口' : 'Migrate'}
                    </span>
                  </button>
                  {batchImportOpen && (
                    <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-2">
                      <div className="text-[11px] leading-relaxed text-[var(--fp-text-3)]">
                        {isZh
                          ? '可直接粘贴 Microsoft To Do / 备忘录 / Markdown 清单或 CSV 表格；每行一条，缩进行自动识别为子步骤，支持自动解析「必做 / P0-P3 / 18:00 / 30m」。'
                          : 'Paste from Microsoft To Do, notes, Markdown checklists, or CSV tables. Indented lines become subtasks; inline priority/time/duration tokens are parsed automatically.'}
                      </div>
                      <textarea
                        value={batchImportText}
                        onChange={(e) => {
                          setBatchImportText(e.target.value);
                          if (batchImportNotice) setBatchImportNotice(null);
                        }}
                        rows={5}
                        placeholder={
                          isZh
                            ? '- [ ] 整理周报 必做 18:00 30m\n  - 汇总本周进度\n- [ ] 预约体检'
                            : '- [ ] Ship weekly notes !high 18:00 30m\n  - Summarize highlights\n- [ ] Book checkup'
                        }
                        className="w-full rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-input-bg)] px-2.5 py-2 text-[11.5px] leading-relaxed text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)] font-mono"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <label className="inline-flex items-center gap-1.5 text-[var(--fp-text-2)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={batchIncludeCompleted}
                            onChange={(e) => setBatchIncludeCompleted(e.target.checked)}
                            className="accent-[var(--fp-accent)]"
                          />
                          <span>{isZh ? '包含已完成项' : 'Include completed'}</span>
                        </label>
                        {batchPreview && (
                          <span className="text-[10.5px] text-[var(--fp-text-3)]">
                            {isZh
                              ? `识别为 ${batchPreview.format.toUpperCase()} · ${batchPreview.tasks.length} 条任务${batchPreview.totalSubtasks > 0 ? ` · ${batchPreview.totalSubtasks} 子步骤` : ''}${batchPreview.skippedCompleted > 0 ? `（已跳过 ${batchPreview.skippedCompleted} 条已完成）` : ''}`
                              : `${batchPreview.format.toUpperCase()} · ${batchPreview.tasks.length} tasks${batchPreview.totalSubtasks > 0 ? ` · ${batchPreview.totalSubtasks} subtasks` : ''}`}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        {batchImportText && (
                          <button
                            type="button"
                            onClick={() => {
                              setBatchImportText('');
                              setBatchImportNotice(null);
                            }}
                            className="rounded-lg border border-[var(--fp-border-strong)] px-2.5 py-1.5 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)]"
                          >
                            {isZh ? '清空' : 'Clear'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!batchPreview || batchPreview.tasks.length === 0 || batchImporting}
                          onClick={handleBatchPasteImport}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-3 py-1.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Upload className="w-3 h-3" />
                          {batchImporting
                            ? isZh
                              ? '正在导入...'
                              : 'Importing...'
                            : isZh
                              ? `导入 ${batchPreview?.tasks.length ?? 0} 条任务`
                              : `Import ${batchPreview?.tasks.length ?? 0} Tasks`}
                        </button>
                      </div>
                      {batchImportNotice && (
                        <div className="text-[11px] text-[var(--fp-accent)] break-all">
                          {batchImportNotice}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Global Reset All Settings (#39) */}
                <section
                  data-setting-id="sec-reset-all"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5 ${sectionHighlightClass('sec-reset-all')}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--fp-text)]">
                        {isZh ? '恢复全部默认设置' : 'Reset All Settings'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                        {isZh
                          ? '全局重置外观、胶囊、提醒、快捷键与通用偏好（不影响你的任务数据）'
                          : 'Reset appearance, capsule, alerts, shortcuts & general prefs (keeps your tasks)'}
                      </div>
                    </div>
                    {!confirmResetAll && (
                      <button
                        type="button"
                        onClick={() => setConfirmResetAll(true)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--fp-rose)] hover:opacity-90 transition-opacity"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isZh ? '恢复默认' : 'Reset All'}</span>
                      </button>
                    )}
                  </div>

                  {confirmResetAll && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] px-2.5 py-2">
                      <span className="text-[11px] text-[var(--fp-rose)]">
                        {isZh
                          ? '确认将所有设置项恢复为出厂默认值？'
                          : 'Restore all settings to factory defaults?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={resettingAll}
                          onClick={() => void handleResetAllDefaults()}
                          className="rounded-md bg-[var(--fp-rose)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {isZh ? '确认重置' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={resettingAll}
                          onClick={() => setConfirmResetAll(false)}
                          className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card)] px-2 py-1 text-[11px] text-[var(--fp-text-2)]"
                        >
                          {isZh ? '取消' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-[var(--fp-text)] truncate">
                      {isZh ? '微澜待办 Floating Todo' : 'Floating Todo'}
                    </span>
                    <span className="text-[10.5px] font-mono text-[var(--fp-text-3)] shrink-0">
                      {backupStatus.dbOk ? s.dbOk : s.dbErr}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {embedded && onOpenQuickGuide && (
                      <button
                        type="button"
                        onClick={onOpenQuickGuide}
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-85"
                        style={{
                          backgroundColor: 'var(--fp-accent-soft)',
                          color: 'var(--fp-accent)',
                        }}
                      >
                        {isZh ? '速查卡' : 'Guide'}
                      </button>
                    )}
                    <span
                      data-testid="settings-build-info"
                      className="font-mono font-medium rounded-md px-1.5 py-0.5 shrink-0"
                      style={{
                        backgroundColor: 'var(--fp-accent-soft)',
                        color: 'var(--fp-accent)',
                      }}
                      title={isZh ? '当前构建版本与 commit 短哈希（与 Web 演示页对齐）' : 'Build version & short commit hash'}
                    >
                      {BUILD_INFO.label}
                    </span>
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
