import React, { useEffect, useRef, useState } from 'react';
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
  Minus,
  MonitorOff,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { BUILD_INFO } from '../lib/buildInfo';
import { getPlatformCapabilities } from '../lib/platform';
import type {
  AiIntegrationInfo,
  BackupStatus,
  PeriodicReminder,
  QuietTimeRange,
  Settings,
} from '../types';
import { api, DEFAULT_SETTINGS } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { formatMuteStatusLabel } from '../lib/reminders';
import { parseBatchImportText } from '../lib/batchImport';
import { useImeGuard } from '../lib/ime';
import { ThemeTypographySection } from './settings/ThemeTypographySection';
import { GlassCheckbox, GlassToggle } from './settings/SettingsControls';
import { CompanionPetSettingsCard } from './CompanionPetSettingsCard';
import { McpToolsSettingsCard } from './McpToolsSettingsCard';
import { AI_TOOL_COLORS, buildIdeMcpConfig, type McpIdeTarget } from '../lib/mcpTools';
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
  presentationDnd?: boolean;
  onTogglePresentationDnd?: () => void;
  onSaveSettings: (next: Settings) => Promise<void>;
  onClose?: () => void;
  embedded?: boolean;
  onImported: () => Promise<void>;
  onPreviewPeriodic?: () => void;
  onPreviewTaskAlert?: () => void;
  onOpenQuickGuide?: () => void;
  activePreviewTaskTitle?: string;
  initialSection?: 'batchImport' | 'pet' | 'ai' | 'capsule';
  initialSectionNonce?: number;
}

type SettingsPage = 'appearance' | 'reminders' | 'general';

const LAST_SETTINGS_PAGE_KEY = 'floatplan_last_settings_page_v4';
const VALID_SETTINGS_PAGES: ReadonlySet<SettingsPage> = new Set([
  'appearance',
  'reminders',
  'general',
]);
let lastVisitedSettingsPage: SettingsPage = 'appearance';

function readLastSettingsPage(): SettingsPage {
  try {
    const raw = window.sessionStorage.getItem(LAST_SETTINGS_PAGE_KEY) as SettingsPage | null;
    if (raw && VALID_SETTINGS_PAGES.has(raw)) {
      lastVisitedSettingsPage = raw;
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return lastVisitedSettingsPage;
}

function writeLastSettingsPage(page: SettingsPage): void {
  lastVisitedSettingsPage = page;
  try {
    window.sessionStorage.setItem(LAST_SETTINGS_PAGE_KEY, page);
  } catch {
    // ignore storage errors
  }
}

type ShortcutSlot = 'quickCapture' | 'toggleMode';

function resolveInitialPage(
  initialSection?: SettingsDrawerProps['initialSection'],
): SettingsPage {
  if (initialSection === 'pet') return 'appearance';
  if (
    initialSection === 'capsule' ||
    initialSection === 'batchImport' ||
    initialSection === 'ai'
  ) {
    return 'general';
  }
  return readLastSettingsPage();
}

const SEGMENTED_GROUP_CLASS =
  'inline-flex items-center gap-0.5 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5 shrink-0';

const segmentedBtnClass = (active: boolean): string =>
  `rounded-[10px] px-2 py-0.5 text-[11px] whitespace-nowrap transition-colors ${
    active
      ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
      : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] font-medium'
  }`;

const SUBTLE_ROW_CLASS =
  'flex items-center justify-between gap-2.5 rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2';

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  backupStatus,
  logicalToday,
  locale,
  presentationDnd = false,
  onTogglePresentationDnd,
  onSaveSettings,
  onClose,
  embedded = false,
  onImported,
  onOpenQuickGuide,
  initialSection,
  initialSectionNonce = 0,
}) => {
  const s = getMessages(locale).settings;
  const isZh = locale === 'zh-CN';
  const platformCaps = getPlatformCapabilities();
  const { isImeEvent, imeInputProps } = useImeGuard();

  const desktopOnlyBadge = !platformCaps.isDesktop ? (
    <span
      data-testid="desktop-only-badge"
      className="ml-1.5 inline-flex items-center rounded px-1.5 py-[1px] text-[9.5px] font-medium align-middle"
      style={{
        backgroundColor: 'var(--fp-amber-soft)',
        border: '1px solid var(--fp-amber-border)',
        color: 'var(--fp-amber)',
      }}
    >
      {isZh ? '桌面端效果' : 'Desktop Only'}
    </span>
  ) : null;

  const [devSectionOpen, setDevSectionOpen] = useState<boolean>(() => initialSection === 'ai');
  const [activePage, setActivePageState] = useState<SettingsPage>(() =>
    resolveInitialPage(initialSection),
  );

  const setActivePage = (next: SettingsPage) => {
    writeLastSettingsPage(next);
    setActivePageState(next);
  };

  useEffect(() => {
    if (!initialSection) return;
    if (initialSection === 'ai') {
      setActivePage('general');
      setDevSectionOpen(true);
    } else if (initialSection === 'batchImport') {
      setActivePage('general');
      setDataBackupOpen(true);
      setBatchImportOpen(true);
    } else if (initialSection === 'capsule') {
      setActivePage('general');
    } else if (initialSection === 'pet') {
      setActivePage('appearance');
    }
  }, [initialSection, initialSectionNonce]);

  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [dataBackupOpen, setDataBackupOpen] = useState(() => initialSection === 'batchImport');
  const [notice, setNotice] = useState<string | null>(null);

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

  const [smartCaptureAssist, setSmartCaptureAssist] = useState<boolean>(() => {
    const p = loadAppearancePrefs();
    return (
      p.capturePlacementPreview !== false ||
      p.captureDisambiguation !== false ||
      p.captureConflictLoadSuggest !== false
    );
  });

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setSmartCaptureAssist(
        prefs.capturePlacementPreview !== false ||
          prefs.captureDisambiguation !== false ||
          prefs.captureConflictLoadSuggest !== false,
      );
    });
  }, []);

  // Reset scroll on page switch & keep mute remaining countdown live while on Reminders page
  useEffect(() => {
    if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0;
    if (activePage !== 'reminders') return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [activePage]);

  // Esc closes SettingsDrawer when rendered standalone (non-embedded)
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (isImeEvent(e)) return;
      if (e.key !== 'Escape') return;
      if (recordingSlot) return;
      if (embedded || !onClose) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [recordingSlot, onClose, embedded, isImeEvent]);

  const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    void onSaveSettings({ ...settings, [key]: value });
  };

  const handleToggleAiMaster = (next: boolean) => {
    void onSaveSettings({ ...settings, aiApiEnabled: next });
  };

  useEffect(() => {
    if (!recordingSlot) return;

    const handleKeyDown = async (e: KeyboardEvent) => {
      if (isImeEvent(e)) return;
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
      const tm = recordingSlot === 'toggleMode' ? nextShortcut : settings.shortcutToggleMode;

      try {
        const updated = await api.updateShortcuts(qc, tm);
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
  }, [recordingSlot, settings, onSaveSettings, s, isImeEvent]);

  const handleResetShortcuts = async () => {
    try {
      const updated = await api.updateShortcuts(
        DEFAULT_SHORTCUTS.quickCapture,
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
          DEFAULT_SHORTCUTS.toggleMode,
        );
      } catch {
        // Ignore shortcut reset failure in browser preview
      }
      await onSaveSettings(restored);
      setConfirmResetAll(false);
      setNotice(
        isZh
          ? '已恢复全部默认设置（外观跟随系统、语言自动、提醒与停靠已重置）'
          : 'All settings restored to defaults (system theme, auto language, alerts & dock reset)',
      );
    } finally {
      setResettingAll(false);
    }
  };

  const handleExport = async (format: 'json' | 'md') => {
    const path = await api.exportToFile(
      format,
      logicalToday,
      format === 'json' ? loadAppearancePrefs() : undefined,
    );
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

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activePage !== 'general' || !devSectionOpen) return;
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
  }, [
    activePage,
    devSectionOpen,
    settings.aiApiEnabled,
    settings.aiApiPort,
    settings.aiApiToken,
    s.aiLoadError,
  ]);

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

  const applyMuteOff = () => {
    void onSaveSettings({ ...settings, remindersMuted: false, remindersMutedUntil: null });
  };

  const muteInfo = formatMuteStatusLabel(
    settings.remindersMuted,
    settings.remindersMutedUntil,
    locale,
    new Date(nowTick),
  );

  const shortcutItems: Array<{ slot: ShortcutSlot; label: string; value: string }> = [
    {
      slot: 'quickCapture',
      label: s.shortcutLabels.quickCapture,
      value: settings.shortcutQuickCapture,
    },
    {
      slot: 'toggleMode',
      label: s.shortcutLabels.toggleMode,
      value: settings.shortcutToggleMode,
    },
  ];

  const aiEnabled = aiInfo?.enabled ?? settings.aiApiEnabled;
  const aiRunning = Boolean(aiInfo?.running) && settings.aiApiEnabled;
  const aiHost = aiInfo?.host ?? '127.0.0.1';
  const aiPort = aiInfo?.port ?? settings.aiApiPort;
  const effectiveToken = aiInfo?.token ?? settings.aiApiToken;

  const navTabs: Array<{
    id: SettingsPage;
    icon: React.ReactNode;
    label: string;
    title: string;
  }> = [
    {
      id: 'appearance',
      icon: <Palette className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '外观与萌宠' : 'Theme & Pet',
      title: isZh ? '外观主题与静态陪伴' : 'Appearance & Static Pet',
    },
    {
      id: 'reminders',
      icon: <Bell className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '提醒与节律' : 'Alerts',
      title: isZh ? '提醒与专注节律' : 'Alerts & Rhythm',
    },
    {
      id: 'general',
      icon: <Sliders className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '通用与停靠' : 'General & Dock',
      title: isZh ? '通用、停靠、快捷键与数据' : 'General, Dock, Shortcuts & Data',
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 fp-surface-enter">
      {!embedded && (
        <div className="pb-2 shrink-0 flex items-center justify-between gap-2">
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
          </div>
          <span className="text-[10.5px] font-mono text-[var(--fp-text-3)] shrink-0">
            {backupStatus.dbOk ? s.dbOk : s.dbErr}
          </span>
        </div>
      )}

      {/* 3-Tab Bento Segmented Bar */}
      <div className="pb-2 border-b border-[var(--fp-border)] shrink-0">
        <div
          role="tablist"
          aria-label={s.title}
          className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5"
        >
          {navTabs.map((tab) => {
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={tab.title}
                onClick={() => setActivePage(tab.id)}
                className={`flex items-center justify-center gap-1 rounded-[10px] py-1.5 px-1.5 min-w-0 transition-colors ${
                  active
                    ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                    : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] font-medium'
                }`}
              >
                {tab.icon}
                <span className="text-[11px] leading-tight truncate whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Category Content */}
      <div
        ref={contentScrollRef}
        className="flex-1 overflow-y-auto fp-scroll fp-scroll-shadow py-2.5 space-y-2.5 pr-1 text-[12.5px]"
      >
        {/* 1. 外观与萌宠 */}
        {activePage === 'appearance' && (
          <>
            <div data-setting-id="sec-theme">
              <ThemeTypographySection locale={locale} />
            </div>

            <section
              data-setting-id="sec-window"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <div className="font-medium text-xs text-[var(--fp-text)]">
                    {isZh ? '主面板窗口' : 'Main Panel Window'}
                  </div>
                  <div className="text-[11px] text-[var(--fp-text-3)]">
                    {isZh ? '调节主面板背景不透明度' : 'Adjust main panel background opacity'}
                  </div>
                </div>
                {Math.abs(settings.opacity - 0.96) > 0.005 && (
                  <button
                    type="button"
                    onClick={() => void onSaveSettings({ ...settings, opacity: 0.96 })}
                    className="text-[11px] text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors shrink-0"
                  >
                    {isZh ? '恢复默认' : 'Reset'}
                  </button>
                )}
              </div>

              <div className="rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--fp-text-2)]">
                    {isZh ? '主面板不透明度' : 'Panel Opacity'}
                  </span>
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
            </section>

            <div data-setting-id="sec-pet">
              <CompanionPetSettingsCard locale={locale} />
            </div>
          </>
        )}

        {/* 2. 提醒与节律 */}
        {activePage === 'reminders' && (
          <>
            {(presentationDnd || muteInfo.active) && (
              <section
                data-setting-id="sec-dnd-status"
                className="fp-bento-card rounded-2xl p-2.5 space-y-2"
              >
                <div className={SUBTLE_ROW_CLASS}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MonitorOff
                      className="w-3.5 h-3.5 shrink-0"
                      style={{
                        color: presentationDnd ? 'var(--fp-amber)' : 'var(--fp-rose)',
                      }}
                    />
                    <span className="text-[11.5px] font-medium text-[var(--fp-text)] truncate">
                      {presentationDnd
                        ? isZh
                          ? '投屏免打扰已开启'
                          : 'Presentation DND Active'
                        : `${isZh ? '临时静音' : 'Muted'} · ${muteInfo.label}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {presentationDnd && onTogglePresentationDnd && (
                      <button
                        type="button"
                        onClick={() => onTogglePresentationDnd()}
                        className="rounded-lg border border-[var(--fp-amber-border)] bg-[var(--fp-amber-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-amber)] hover:opacity-90"
                      >
                        {isZh ? '退出勿扰' : 'Exit DND'}
                      </button>
                    )}
                    {muteInfo.active && (
                      <button
                        type="button"
                        onClick={applyMuteOff}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-wash)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                      >
                        <BellOff className="w-2.5 h-2.5" />
                        {s.unmuteBtn}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

            <section
              data-setting-id="sec-cn-holidays"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[var(--fp-text)]">
                    {isZh
                      ? '工作日跳过中国法定节假日（含调休上班）'
                      : 'Skip CN statutory holidays on Weekdays'}
                  </div>
                  <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                    {isZh
                      ? '内置 2026–2027 法定节假日与调休工作日表，仅影响「工作日」重复规则'
                      : 'Offline 2026–2027 holiday & makeup-workday calendar for Weekday recurrence'}
                  </div>
                </div>
                <GlassToggle
                  checked={Boolean(settings.respectCnHolidays)}
                  ariaLabel={
                    isZh
                      ? '工作日跳过中国法定节假日（含调休上班）'
                      : 'Skip CN statutory holidays on Weekdays'
                  }
                  onChange={(v) => updateField('respectCnHolidays', v)}
                />
              </div>
            </section>

            {/* Persistent Alert Preferences */}
            <section
              data-setting-id="sec-alert-persistent"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[var(--fp-text)]">
                    {s.soundLabel}
                  </div>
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
            </section>

            {/* Periodic Break Rules */}
            <section
              data-setting-id="sec-periodic"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <div className="text-[var(--fp-text)] font-medium text-xs">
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
                  className="inline-flex items-center gap-1 rounded-[10px] bg-[var(--accent-wash)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  {s.addRuleBtn}
                </button>
              </div>

              {settings.periodicReminders.length === 0 ? (
                <div className="rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 text-[11.5px] text-[var(--fp-text-3)]">
                  {s.noRulesHint}
                </div>
              ) : (
                <div className="space-y-2">
                  {settings.periodicReminders.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 space-y-1.5"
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
                          {...imeInputProps}
                          aria-label={isZh ? '提醒名称' : 'Reminder title'}
                          onChange={(e) => updateReminder(rule.id, { title: e.target.value })}
                          className="flex-1 min-w-0 bg-transparent text-[12px] text-[var(--fp-text)] border-b border-[var(--fp-border)] pb-0.5 focus:border-[var(--fp-accent-border)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteReminder(rule.id)}
                          className="p-1.5 rounded-lg hover:bg-[var(--fp-rose-soft)] text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] shrink-0 transition-colors"
                          title={s.deleteRuleTitle}
                          aria-label={s.deleteRuleTitle}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 flex-wrap text-[11px] text-[var(--fp-text-2)] font-mono">
                        <div className="inline-flex items-center gap-1">
                          <span>{s.everyPrefix}</span>
                          <div className="inline-flex items-center rounded-lg border border-[var(--fp-border)] bg-[var(--fp-input-bg)] overflow-hidden">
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
                            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-input-bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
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
                                  className="p-1 rounded-lg text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] hover:bg-[var(--fp-rose-soft)] transition-colors"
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
          </>
        )}

        {/* 3. 通用与停靠 */}
        {activePage === 'general' && (
          <>
            <section
              data-setting-id="sec-edge-dock"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className="px-0.5">
                <div className="font-medium text-xs text-[var(--fp-text)]">
                  {isZh ? '边缘停靠与耳签' : 'Edge Dock & Ear Tab'}
                </div>
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <span className="text-[12px] text-[var(--fp-text)]">
                  {isZh ? '停靠屏幕侧' : 'Dock edge'}
                </span>
                <div className={SEGMENTED_GROUP_CLASS}>
                  {(['left', 'right'] as const).map((edge) => {
                    const active = (settings.drawerDockEdge ?? 'right') === edge;
                    return (
                      <button
                        key={edge}
                        type="button"
                        onClick={() => {
                          void (async () => {
                            try {
                              await api.setDrawerDockEdge(edge);
                            } catch {
                              // ignore outside Tauri
                            }
                            await onSaveSettings({ ...settings, drawerDockEdge: edge });
                          })();
                        }}
                        className={segmentedBtnClass(active)}
                      >
                        {edge === 'left' ? (isZh ? '左' : 'Left') : isZh ? '右' : 'Right'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <span className="text-[12px] text-[var(--fp-text)]">
                  {isZh ? '悬停耳签弹出快操卡' : 'Hover ear tab for quick actions'}
                </span>
                <GlassToggle
                  checked={settings.drawerHoverOpen !== false}
                  ariaLabel={isZh ? '悬停耳签弹出快操卡' : 'Hover ear tab for quick actions'}
                  onChange={(v) => updateField('drawerHoverOpen', v)}
                />
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <span className="text-[12px] text-[var(--fp-text)]">
                  {isZh ? '图钉常驻主面板' : 'Pin drawer open'}
                </span>
                <GlassToggle
                  checked={Boolean(settings.drawerPinned)}
                  ariaLabel={isZh ? '图钉常驻主面板' : 'Pin drawer open'}
                  onChange={(pinned) => {
                    void (async () => {
                      try {
                        await api.setDrawerPinned(pinned);
                      } catch {
                        // ignore outside Tauri
                      }
                      await onSaveSettings({ ...settings, drawerPinned: pinned });
                    })();
                  }}
                />
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <span className="text-[12px] text-[var(--fp-text)]">
                  {isZh ? '盯紧横条显示专注计时' : 'Show timer on focus strip'}
                </span>
                <GlassToggle
                  checked={Boolean(settings.showCapsuleTimer)}
                  ariaLabel={isZh ? '盯紧横条显示专注计时' : 'Show timer on focus strip'}
                  onChange={(v) => updateField('showCapsuleTimer', v)}
                />
              </div>
            </section>

            <section
              data-setting-id="sec-general-prefs"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--fp-text)]">{s.languageLabel}</div>
                  <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                    {isZh
                      ? '默认跟随系统语言，可随时切换中文或英文'
                      : 'Follows system language by default'}
                  </div>
                </div>
                <div className={SEGMENTED_GROUP_CLASS}>
                  {s.languageOptions.map((opt) => {
                    const active = (settings.language ?? 'auto') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateField('language', opt.value)}
                        className={segmentedBtnClass(active)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--fp-text)]">{s.rolloverHourLabel}</div>
                  <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                    {s.rolloverHourHint}
                  </div>
                </div>
                <select
                  value={settings.rolloverHour}
                  aria-label={s.rolloverHourLabel}
                  onChange={(e) => updateField('rolloverHour', parseInt(e.target.value, 10))}
                  className="rounded-lg bg-[var(--fp-input-bg)] border border-[var(--fp-border)] px-2 py-1 text-[11.5px] text-[var(--fp-text)] font-mono focus:border-[var(--fp-accent-border)] focus:outline-none shrink-0"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--fp-text)]">{s.autostartLabel}</div>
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

              <div data-setting-id="sec-capture-assist" className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="text-[12px] text-[var(--fp-text)]">
                    {isZh ? '智能录入辅助' : 'Smart Capture Assist'}
                  </div>
                  <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                    {isZh
                      ? '速记窗实时提供落位预览、含糊时间消歧与冲突空档建议'
                      : 'Live parse preview, fuzzy time chips & conflict free-slot suggestions'}
                  </div>
                </div>
                <GlassToggle
                  checked={smartCaptureAssist}
                  ariaLabel={isZh ? '智能录入辅助' : 'Smart Capture Assist'}
                  onChange={(v) => {
                    setSmartCaptureAssist(v);
                    saveAppearancePrefs({
                      capturePlacementPreview: v,
                      captureDisambiguation: v,
                      captureConflictLoadSuggest: v,
                    });
                  }}
                />
              </div>
            </section>

            {/* Global Shortcuts */}
            <section
              data-setting-id="sec-shortcuts"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium text-xs">
                  <Keyboard className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  {s.shortcutsTitle}
                  {desktopOnlyBadge}
                </span>
                <button
                  type="button"
                  onClick={handleResetShortcuts}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  {s.resetShortcutsBtn}
                </button>
              </div>

              <div className="space-y-1.5">
                {shortcutItems.map((item) => {
                  const isRecording = recordingSlot === item.slot;
                  return (
                    <div key={item.slot} className={SUBTLE_ROW_CLASS}>
                      <span className="text-[12px] text-[var(--fp-text)]">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShortcutFeedback(null);
                          setRecordingSlot(isRecording ? null : item.slot);
                        }}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                          isRecording
                            ? 'border-[var(--fp-accent)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] motion-safe:animate-pulse'
                            : 'border-[var(--fp-border)] bg-[var(--fp-card)] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] hover:bg-[var(--fp-accent-soft)]'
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
                  className={`text-[11px] px-0.5 ${
                    shortcutFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                  }`}
                >
                  {shortcutFeedback.msg}
                </div>
              )}
            </section>

            {/* Collapsible Data Export & Backup */}
            <section
              data-setting-id="sec-data-backup"
              className="fp-bento-card rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={dataBackupOpen}
                onClick={() => setDataBackupOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium text-xs">
                  {dataBackupOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  )}
                  <Database className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  <span>{s.sqliteTitle}</span>
                </span>
                <span className="text-[10.5px] text-[var(--fp-text-3)] shrink-0">
                  {s.sqliteStatus(backupStatus.dbOk, backupStatus.backupCount)}
                </span>
              </button>
              {dataBackupOpen && (
                <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-2">
                  {backupStatus.lastBackupAt && (
                    <div className="text-[11px] text-[var(--fp-text-3)] font-mono">
                      {s.lastBackup(backupStatus.lastBackupAt)}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExport('md')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--fp-card-subtle)] py-1.5 px-1 text-[11px] text-[var(--fp-text)] hover:bg-[var(--fp-card-hover)] transition-colors"
                    >
                      <Download className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.exportMdBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('json')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--fp-card-subtle)] py-1.5 px-1 text-[11px] text-[var(--fp-text)] hover:bg-[var(--fp-card-hover)] transition-colors"
                    >
                      <Download className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.exportJsonBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleImport}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--accent-wash)] py-1.5 px-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                    >
                      <Upload className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.importJsonBtn}</span>
                    </button>
                  </div>
                  {notice && (
                    <div className="text-[11px] text-[var(--fp-accent)] break-all">{notice}</div>
                  )}

                  {/* Batch Paste Import sub-section inside Data & Backup */}
                  <div
                    data-setting-id="sec-batch-import"
                    className="rounded-xl bg-[var(--fp-card-subtle)] px-2.5 py-2 space-y-2"
                  >
                    <button
                      type="button"
                      aria-expanded={batchImportOpen}
                      onClick={() => setBatchImportOpen((o) => !o)}
                      className="w-full flex items-center justify-between gap-2 text-left text-[11.5px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {batchImportOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                        )}
                        <Upload className="w-3 h-3 text-[var(--fp-accent)]" />
                        <span>
                          {isZh
                            ? '批量粘贴导入（文本 / Markdown / CSV）'
                            : 'Batch Paste Import (Text / Markdown / CSV)'}
                        </span>
                      </span>
                      <span className="text-[10.5px] text-[var(--fp-text-3)] shrink-0">
                        {isZh ? '迁移' : 'Migrate'}
                      </span>
                    </button>
                    {batchImportOpen && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] leading-relaxed text-[var(--fp-text-3)]">
                          {isZh
                            ? '可直接粘贴备忘录 / Markdown 清单或 CSV 表格；每行一条，缩进行自动识别为子步骤，支持自动解析「必做 / P0-P3 / 18:00 / 30m」。'
                            : 'Paste notes, Markdown checklists, or CSV tables. Indented lines become subtasks; inline priority/time/duration tokens are parsed automatically.'}
                        </div>
                        <textarea
                          value={batchImportText}
                          {...imeInputProps}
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
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-input-bg)] px-2.5 py-2 text-[11.5px] leading-relaxed text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)] font-mono"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div
                            onClick={() => setBatchIncludeCompleted((v) => !v)}
                            className="inline-flex items-center gap-1 text-[var(--fp-text-2)] cursor-pointer select-none"
                          >
                            <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                              <GlassCheckbox
                                checked={batchIncludeCompleted}
                                onChange={setBatchIncludeCompleted}
                                label={isZh ? '包含已完成项' : 'Include completed'}
                              />
                            </span>
                            <span>{isZh ? '包含已完成项' : 'Include completed'}</span>
                          </div>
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
                              className="rounded-lg border border-[var(--fp-border)] px-2.5 py-1.5 text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)]"
                            >
                              {isZh ? '清空' : 'Clear'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              !batchPreview || batchPreview.tasks.length === 0 || batchImporting
                            }
                            onClick={handleBatchPasteImport}
                            className="inline-flex items-center justify-center gap-1 rounded-[10px] bg-[var(--accent-wash)] px-3 py-1.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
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
                  </div>
                </div>
              )}
            </section>

            {/* Global Reset All Settings */}
            <section
              data-setting-id="sec-reset-all"
              className="fp-bento-card rounded-2xl p-2.5 space-y-2"
            >
              <div className={SUBTLE_ROW_CLASS}>
                <div className="min-w-0">
                  <div className="font-medium text-[12px] text-[var(--fp-text)]">
                    {isZh ? '恢复全部默认设置' : 'Reset All Settings'}
                  </div>
                  <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                    {isZh
                      ? '全局重置外观、停靠、提醒、快捷键与通用偏好（不影响你的任务数据）'
                      : 'Reset appearance, dock, alerts, shortcuts & general prefs (keeps your tasks)'}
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
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] px-2.5 py-2">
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
                      className="rounded-lg bg-[var(--fp-rose)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      {isZh ? '确认重置' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      disabled={resettingAll}
                      onClick={() => setConfirmResetAll(false)}
                      className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-1 text-[11px] text-[var(--fp-text-2)]"
                    >
                      {isZh ? '取消' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}

              {notice && !dataBackupOpen && (
                <div className="text-[11px] text-[var(--fp-accent)] px-0.5 break-all">
                  {notice}
                </div>
              )}
            </section>

            {/* Developer & Extensions (collapsed by default) */}
            <section
              data-setting-id="sec-developer-extensions"
              className="fp-bento-card rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setDevSectionOpen((v) => !v)}
                aria-expanded={devSectionOpen}
                className="flex w-full items-center justify-between gap-2 p-2.5 text-left transition-colors hover:bg-[var(--fp-card-subtle)]"
              >
                <div className="inline-flex min-w-0 items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--fp-text-3)]" />
                  <span className="text-xs font-medium text-[var(--fp-text)]">
                    {isZh ? '开发者与扩展' : 'Developer & Extensions'}
                  </span>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[var(--fp-text-3)] transition-transform duration-150 ${
                    devSectionOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {devSectionOpen && (
                <div className="space-y-2 border-t border-[var(--fp-border)] p-2.5">
                  <section
                    data-setting-id="sec-ai-master"
                    className="space-y-2 rounded-xl bg-[var(--fp-card-subtle)] p-2.5"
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
                            : 'bg-[var(--fp-card)] border border-[var(--fp-border)] text-[var(--fp-text-3)]'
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

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--fp-border)]">
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-[var(--fp-text)]">
                          {s.aiEnableLabel}
                        </div>
                        <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                          {s.aiEnableHint}
                        </div>
                      </div>
                      <GlassToggle
                        checked={settings.aiApiEnabled}
                        onChange={handleToggleAiMaster}
                        ariaLabel={s.aiEnableLabel}
                      />
                    </div>
                  </section>

                  {/* Local MCP Tool Auto-Probe & One-Click Connect */}
                  <section
                    data-setting-id="sec-ai-mcp-probe"
                    className="rounded-xl bg-[var(--fp-card-subtle)] p-2.5"
                  >
                    <McpToolsSettingsCard
                      locale={locale}
                      apiPort={aiInfo?.port ?? settings.aiApiPort}
                      apiToken={aiInfo?.token || settings.aiApiToken}
                      binaryPath={aiInfo?.binaryPath}
                    />
                  </section>

                  {/* Manual IDE MCP Config + HTTP Token + curl */}
                  <section
                    data-setting-id="sec-ai-advanced"
                    className="rounded-xl bg-[var(--fp-card-subtle)] overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={aiAdvancedOpen}
                      onClick={() => setAiAdvancedOpen((o) => !o)}
                      className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card)]/40 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium text-[12px]">
                        {aiAdvancedOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                        )}
                        <Terminal className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                        <span>
                          {isZh
                            ? '手动配置片段与 HTTP Token'
                            : 'Manual MCP Snippets & HTTP Token'}
                        </span>
                      </span>
                      <span className="text-[10.5px] text-[var(--fp-text-3)] font-mono shrink-0">
                        JSON / curl
                      </span>
                    </button>

                    {aiAdvancedOpen && (
                      <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-2.5">
                        {(() => {
                          const ideTabs: Array<{ id: McpIdeTarget; label: string; color: string }> =
                            [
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
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-[var(--fp-text)] text-[12px]">
                                  {isZh ? 'IDE MCP 配置一键复制' : '1-Click IDE MCP Config'}
                                </span>
                                <span className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card)] px-1.5 py-0.5 text-[9.5px] font-mono uppercase text-[var(--fp-text-3)]">
                                  {activeIdeMcp.format}
                                </span>
                              </div>

                              <div
                                role="tablist"
                                aria-label={isZh ? '选择编程工具' : 'Select coding tool'}
                                className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5"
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
                                      className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-1.5 py-1 text-[11px] transition-colors ${
                                        active
                                          ? 'bg-[var(--fp-card)] text-[var(--fp-accent)] font-semibold'
                                          : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] font-medium'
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

                              <pre className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] p-2 font-mono text-[10px] leading-[1.45] text-[var(--fp-text)] max-h-[112px] overflow-auto fp-scroll select-all whitespace-pre">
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
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent-wash)] py-1.5 px-2 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 transition-colors"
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
                                        : 'border-[var(--fp-border)] bg-[var(--fp-card)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] hover:border-[var(--fp-accent-border)]'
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
                            <span className="text-[11.5px] text-[var(--fp-text-2)] shrink-0">
                              Token
                            </span>
                            <div className="flex-1 min-w-0 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-1 font-mono text-[10.5px] text-[var(--fp-text)] truncate select-all">
                              {showToken ? effectiveToken : '••••••••••••••••'}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setShowToken((v) => !v)}
                                title={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                                aria-label={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                                className="p-1.5 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                              >
                                {showToken ? (
                                  <EyeOff className="w-3 h-3" />
                                ) : (
                                  <Eye className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyAiSnippet('token', effectiveToken, s.aiTokenLabel)
                                }
                                title={s.aiTokenCopyTitle}
                                aria-label={s.aiTokenCopyTitle}
                                className="p-1.5 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card)] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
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
                                    : 'border-[var(--fp-border)] bg-[var(--fp-card)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)]'
                                }`}
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`}
                                />
                              </button>
                            </div>
                          </div>

                          {confirmRegen && (
                            <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--accent-wash)] px-2 py-1.5">
                              <span className="text-[11px] text-[var(--fp-text)]">
                                {s.aiTokenRegenConfirmText}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={regenerating}
                                  onClick={() => void handleRegenerateToken()}
                                  className="rounded-md bg-[var(--accent-wash)] px-2 py-0.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-50"
                                >
                                  {s.aiTokenConfirmBtn}
                                </button>
                                <button
                                  type="button"
                                  disabled={regenerating}
                                  onClick={() => setConfirmRegen(false)}
                                  className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 py-0.5 text-[11px] text-[var(--fp-text-2)] disabled:opacity-50"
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
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] py-1.5 px-2 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors disabled:opacity-50"
                          >
                            {copiedKey === 'curl' ? (
                              <Check className="w-3 h-3 text-[var(--fp-accent)] shrink-0" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" />
                            )}
                            <span>{copiedKey === 'curl' ? s.aiCopiedLabel : s.aiCopyCurlBtn}</span>
                          </button>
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
                </div>
              )}
            </section>

            <section className="fp-bento-card rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-[var(--fp-text)] truncate">
                  {isZh ? '微澜待办 Floating Todo' : 'Floating Todo'}
                </span>
                <span className="text-[10.5px] font-mono text-[var(--fp-text-3)] shrink-0">
                  {backupStatus.dbOk ? s.dbOk : s.dbErr}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenQuickGuide && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose?.();
                      onOpenQuickGuide();
                    }}
                    className="fp-btn-secondary px-2 py-0.5 text-[11px]"
                  >
                    {isZh ? '速查卡' : 'Guide'}
                  </button>
                )}
                <span
                  data-testid="settings-build-info"
                  className="font-mono text-[10.5px] text-[var(--fp-text-3)] shrink-0"
                  title={
                    isZh
                      ? '当前构建版本与 commit 短哈希（与 Web 演示页对齐）'
                      : 'Build version & short commit hash'
                  }
                >
                  {BUILD_INFO.label}
                </span>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
