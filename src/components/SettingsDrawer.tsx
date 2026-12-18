import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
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
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import pkg from '../../package.json';
import type {
  AiIntegrationInfo,
  BackupStatus,
  CapsuleSize,
  PeriodicReminder,
  QuietTimeRange,
  Settings,
} from '../types';
import { api } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { isRemindersMuted } from '../lib/reminders';
import { parseBatchImportText } from '../lib/batchImport';
import { ThemeTypographySection } from './settings/ThemeTypographySection';
import { AiSquadSettingsCard } from './AiSquadSettingsCard';
import { AI_TOOL_COLORS, buildIdeMcpConfig, type McpIdeTarget } from '../lib/aiSquad';
import { CompactTimeSelect } from './TimeRangePicker';
import {
  loadAppearancePrefs,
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
  onSaveSettings: (next: Settings) => Promise<void>;
  onClose: () => void;
  onImported: () => Promise<void>;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
  onSimulateAiActivity?: () => void;
  onOpenQuickGuide?: () => void;
}

type SettingsTab = 'appearance' | 'capsule' | 'ai' | 'general';
type ShortcutSlot = 'quickCapture' | 'clickThrough' | 'toggleMode';

const IS_MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const CAPSULE_SIZE_OPTIONS: Array<{
  value: CapsuleSize;
  label: string;
  hint: string;
}> = [
  { value: 'compact', label: 'compact', hint: '240×30' },
  { value: 'standard', label: 'standard', hint: '280×34' },
  { value: 'large', label: 'large', hint: '340×40' },
];

const GlassToggle: React.FC<{ checked: boolean; onChange: (next: boolean) => void; ariaLabel?: string }> = ({
  checked,
  onChange,
  ariaLabel,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors"
    style={{
      borderColor: checked ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
      backgroundColor: checked ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
    }}
  >
    <span
      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      }`}
      style={{
        backgroundColor: checked ? 'var(--fp-accent)' : 'var(--fp-text-3)',
        boxShadow: checked ? '0 0 6px var(--fp-accent-border)' : 'none',
      }}
    />
  </button>
);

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
    className="w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors"
    style={{
      backgroundColor: checked ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
      borderColor: checked ? 'var(--fp-accent-border)' : 'var(--fp-border-strong)',
    }}
  >
    {checked && <Check className="w-2.5 h-2.5" style={{ color: 'var(--fp-accent)' }} />}
  </button>
);

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  backupStatus,
  logicalToday,
  locale,
  onSaveSettings,
  onClose,
  onImported,
  onPreviewPeriodic,
  onPreviewTaskAlert,
  onSimulateAiActivity,
  onOpenQuickGuide,
}) => {
  const s = getMessages(locale).settings;
  const isZh = locale === 'zh-CN';
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [notice, setNotice] = useState<string | null>(null);
  const [capsulePreviewStatus, setCapsulePreviewStatus] = useState<'size' | 'edge_peek' | null>(
    null,
  );
  const capsulePreviewStatusTimerRef = useRef<number | null>(null);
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
  const [copiedKey, setCopiedKey] = useState<'token' | 'mcp' | 'mcp-cli' | 'cli' | 'curl' | null>(null);
  const [selectedMcpIde, setSelectedMcpIde] = useState<McpIdeTarget>('claude');
  const [aiFeedback, setAiFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [aiDevOpen, setAiDevOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [batchImportText, setBatchImportText] = useState('');
  const [batchIncludeCompleted, setBatchIncludeCompleted] = useState(false);
  const [batchImporting, setBatchImporting] = useState(false);
  const [batchImportNotice, setBatchImportNotice] = useState<string | null>(null);
  const [capsuleMoreOpen, setCapsuleMoreOpen] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const [capsuleAutoCarousel, setCapsuleAutoCarousel] = useState<boolean>(
    () => loadAppearancePrefs().capsuleAutoCarousel,
  );
  const [enableClickThroughLock, setEnableClickThroughLock] = useState<boolean>(
    () => loadAppearancePrefs().enableClickThroughLock,
  );

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setCapsuleAutoCarousel(prefs.capsuleAutoCarousel !== false);
      setEnableClickThroughLock(Boolean(prefs.enableClickThroughLock));
    });
  }, []);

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
      void api.hideCapsulePreview();
    };
  }, []);

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'appearance', label: s.tabs.appearance, icon: <Sparkles className="w-3 h-3" /> },
    {
      id: 'capsule',
      label: isZh ? '胶囊与提醒' : 'Capsule & Alerts',
      icon: <Layers className="w-3 h-3" />,
    },
    { id: 'ai', label: 'AI', icon: <Cpu className="w-3 h-3" /> },
    { id: 'general', label: s.tabs.general, icon: <Sliders className="w-3 h-3" /> },
  ];

  const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    void onSaveSettings({ ...settings, [key]: value });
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
    if (activeTab !== 'ai') return;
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
    key: 'token' | 'mcp' | 'mcp-cli' | 'cli' | 'curl',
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

  const muted = isRemindersMuted(settings);
  const muteUntilLabel =
    settings.remindersMutedUntil && !settings.remindersMuted
      ? (() => {
          const d = new Date(settings.remindersMutedUntil);
          if (Number.isNaN(d.getTime())) return '';
          return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        })()
      : '';

  const shortcutItems: Array<{ slot: ShortcutSlot; label: string; value: string }> = [
    { slot: 'quickCapture', label: s.shortcutLabels.quickCapture, value: settings.shortcutQuickCapture },
    { slot: 'clickThrough', label: s.shortcutLabels.clickThrough, value: settings.shortcutClickThrough },
    { slot: 'toggleMode', label: s.shortcutLabels.toggleMode, value: settings.shortcutToggleMode },
  ];

  const capsuleOpacity = settings.capsuleOpacity ?? 0.84;
  const activeSizeSpec =
    CAPSULE_SIZE_OPTIONS.find((o) => o.value === settings.capsuleSize) ?? CAPSULE_SIZE_OPTIONS[1];

  const aiEnabled = aiInfo?.enabled ?? settings.aiApiEnabled;
  const aiRunning = Boolean(aiInfo?.running);
  const aiHost = aiInfo?.host ?? '127.0.0.1';
  const aiPort = aiInfo?.port ?? settings.aiApiPort;
  const effectiveToken = aiInfo?.token ?? settings.aiApiToken;

  return (
    <div className="flex-1 flex flex-col min-h-0 fp-surface-enter">
      {/* Header + 4-Tab Bar */}
      <div className="space-y-2 pb-2.5 border-b border-[var(--fp-border)] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] text-[var(--fp-text)] transition-colors shrink-0"
              title={s.backTitle}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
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
              v{pkg.version}
            </span>
            {onOpenQuickGuide && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuickGuide();
                }}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85 shrink-0"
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

        <div
          role="tablist"
          aria-label={s.title}
          className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-1"
        >
          {tabs.map((tab, tabIdx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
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
                    setActiveTab(tabs[nextIdx].id);
                    const tabBtns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                    tabBtns?.[nextIdx]?.focus();
                  }
                }}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap ${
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

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto fp-scroll py-2.5 space-y-2.5 pr-1 text-xs">
        {/* 1. 外观：主题、字体、窗口通透度与面板尺寸 */}
        {activeTab === 'appearance' && (
          <>
            <ThemeTypographySection locale={locale} />

            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--fp-text)]">
                  {isZh ? '窗口与通透度' : 'Window & Opacity'}
                </span>
                {(Math.abs(settings.opacity - 0.92) > 0.005 ||
                  Math.abs(capsuleOpacity - 0.84) > 0.005) && (
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveSettings({ ...settings, opacity: 0.92, capsuleOpacity: 0.84 })
                    }
                    className="text-[10px] text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors"
                  >
                    {isZh ? '恢复默认' : 'Reset'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1 text-[11px]">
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
                    value={settings.opacity}
                    onChange={(e) => updateField('opacity', parseFloat(e.target.value))}
                    className="w-full fp-range"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1 text-[11px]">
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
                    value={capsuleOpacity}
                    onChange={(e) => updateField('capsuleOpacity', parseFloat(e.target.value))}
                    className="w-full fp-range"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <span className="text-[var(--fp-text)]" title={s.panelSizeHint}>
                  {s.panelSizeLabel}
                </span>
                <button
                  type="button"
                  onClick={handleResetSize}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  {s.resetSizeBtn}
                </button>
              </div>
            </section>

            {notice && (
              <div className="text-[11px] text-[var(--fp-accent)] px-1 break-all">{notice}</div>
            )}
          </>
        )}

        {/* 2. 胶囊：尺寸预览、轮播、贴边与轻探、置顶与穿透 */}
        {activeTab === 'capsule' && (
          <>
            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="font-medium text-[var(--fp-text)]">
                {isZh ? '尺寸与行为' : 'Size & Behavior'}
              </div>

              <div className="pt-1.5 border-t border-[var(--fp-border)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[var(--fp-text)]">{isZh ? '胶囊尺寸' : 'Size'}</span>
                    <span className="font-mono text-[10px] text-[var(--fp-accent)]">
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
                            className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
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
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                      title={isZh ? '在真实位置预览当前尺寸' : 'Preview at real desktop position'}
                    >
                      <Eye className="w-3 h-3" />
                      <span>{isZh ? '预览' : 'Preview'}</span>
                    </button>
                  </div>
                </div>
                {capsulePreviewStatus === 'size' && (
                  <div className="text-[10px] text-[var(--fp-accent)]">
                    {isZh
                      ? `已在桌面真实位置预览（${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%），3 秒后自动收回`
                      : `Previewing at real position (${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%)`}
                  </div>
                )}
              </div>

              <div className="pt-1.5 border-t border-[var(--fp-border)]">
                <button
                  type="button"
                  onClick={() => setCapsuleMoreOpen((v) => !v)}
                  className="w-full flex items-center justify-between text-[11px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] py-0.5 transition-colors"
                >
                  <span className="inline-flex items-center gap-1">
                    {capsuleMoreOpen ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>{isZh ? '更多胶囊选项' : 'More capsule options'}</span>
                  </span>
                  <span className="text-[10px] text-[var(--fp-text-3)]">
                    {capsuleMoreOpen
                      ? isZh
                        ? '收起'
                        : 'Hide'
                      : isZh
                        ? '轮播 / 全屏置顶 / 穿透'
                        : 'Carousel / Fullscreen / Lock'}
                  </span>
                </button>

                {capsuleMoreOpen && (
                  <div className="mt-2 space-y-2 pt-2 border-t border-[var(--fp-border)]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[var(--fp-text)]"
                        title={
                          isZh
                            ? '多个专注任务每 6 秒柔和轮播，悬停自动暂停'
                            : 'Rotate multiple focused tasks every 6s (pauses on hover)'
                        }
                      >
                        {isZh ? '多任务自动轮播' : 'Multi-Task Auto-Carousel'}
                      </span>
                      <GlassToggle
                        checked={capsuleAutoCarousel}
                        onChange={(v) => {
                          setCapsuleAutoCarousel(v);
                          saveAppearancePrefs({ capsuleAutoCarousel: v });
                        }}
                      />
                    </div>

                    {IS_MAC_PLATFORM && (
                      <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                        <span className="text-[var(--fp-text)]" title={s.fullscreenOverlayHint}>
                          {s.fullscreenOverlayLabel}
                        </span>
                        <GlassToggle
                          checked={settings.capsuleShowOverFullscreen}
                          onChange={(v) => updateField('capsuleShowOverFullscreen', v)}
                        />
                      </div>
                    )}

                    <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                      <span
                        className="text-[var(--fp-text)]"
                        title={
                          isZh
                            ? '开启后在顶栏显示鼠标穿透锁定按钮'
                            : 'Show click-through lock icon in header'
                        }
                      >
                        {isZh ? '顶栏显示穿透锁定' : 'Show Click-Through Lock'}
                      </span>
                      <GlassToggle
                        checked={enableClickThroughLock}
                        onChange={(v) => {
                          setEnableClickThroughLock(v);
                          saveAppearancePrefs({ enableClickThroughLock: v });
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--fp-text)]" title={s.capsuleAutoHideHint}>
                  {s.capsuleAutoHideLabel}
                </span>
                <GlassToggle
                  checked={settings.capsuleAutoHide !== false}
                  onChange={(v) => updateField('capsuleAutoHide', v)}
                />
              </div>

              {settings.capsuleAutoHide !== false && (
                <div className="pt-2 border-t border-[var(--fp-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[var(--fp-text)]"
                      title={
                        isZh
                          ? '贴边后定时探出 5 秒展示进行中任务，不抢焦点、自动收回'
                          : 'Briefly peek 5s from screen edge without stealing focus'
                      }
                    >
                      {isZh ? '贴边定时轻探' : 'Periodic Edge Peek'}
                    </span>
                    <GlassToggle
                      checked={settings.capsuleEdgePeek !== false}
                      onChange={(v) => updateField('capsuleEdgePeek', v)}
                    />
                  </div>

                  {settings.capsuleEdgePeek !== false && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--fp-text-2)]">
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
                                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-mono transition-colors ${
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
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                            title={
                              isZh
                                ? '在真实贴边位置演示 5 秒轻探'
                                : 'Preview 5s edge peek at real screen edge'
                            }
                          >
                            <Eye className="w-3 h-3" />
                            <span>{isZh ? '预览' : 'Preview'}</span>
                          </button>
                        </div>
                      </div>
                      {capsulePreviewStatus === 'edge_peek' && (
                        <div className="text-[10px] text-[var(--fp-accent)]">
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

            {/* 提醒状态、声音、快捷静音与预览 */}
            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--fp-text)] font-medium">{s.remindersStatusTitle}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-mono ${
                      muted
                        ? 'bg-[var(--fp-rose-soft)] border border-[var(--fp-rose-border)] text-[var(--fp-rose)]'
                        : 'bg-[var(--fp-accent-soft)] border border-[var(--fp-accent-border)] text-[var(--fp-accent)]'
                    }`}
                  >
                    {settings.remindersMuted
                      ? s.mutedForever
                      : muted && muteUntilLabel
                        ? s.mutedUntil(muteUntilLabel)
                        : s.alertsEnabled}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[var(--fp-text-2)]">{s.soundLabel}</span>
                  <GlassToggle
                    checked={settings.soundEnabled}
                    onChange={(v) => updateField('soundEnabled', v)}
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-[var(--fp-border)]">
                <button
                  type="button"
                  onClick={() => applyMute('1h')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                >
                  {s.mute1h}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('2h')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                >
                  {s.mute2h}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('today')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                >
                  {s.muteToday}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('forever')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                >
                  {s.muteForever}
                </button>
                {muted && (
                  <button
                    type="button"
                    onClick={() => applyMute('off')}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                  >
                    <BellOff className="w-3 h-3" />
                    {s.unmuteBtn}
                  </button>
                )}
              </div>

              <div className="space-y-1.5 pt-1.5 border-t border-[var(--fp-border)]">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerReminderPreview('periodic')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                    title={
                      isZh
                        ? '在时间胶囊位置演示 5 秒定期休息提醒'
                        : 'Preview 5s rest reminder at capsule position'
                    }
                  >
                    <Eye className="w-3 h-3" />
                    {s.previewPeriodicBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerReminderPreview('task')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] py-1.5 text-[11px] font-medium text-[var(--fp-rose)] hover:opacity-90"
                    title={
                      isZh
                        ? '在时间胶囊位置演示 5 秒任务提醒'
                        : 'Preview 5s task alert at capsule position'
                    }
                  >
                    <Eye className="w-3 h-3" />
                    {s.previewTaskBtn}
                  </button>
                </div>
                {reminderPreviewStatus && (
                  <div
                    className={`text-[10px] ${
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

            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[var(--fp-text)] font-medium">{s.periodicSectionTitle}</span>
                <button
                  type="button"
                  onClick={handleAddReminder}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                >
                  <Plus className="w-3 h-3" />
                  {s.addRuleBtn}
                </button>
              </div>

              {settings.periodicReminders.length === 0 ? (
                <div className="text-[11px] text-[var(--fp-text-3)] py-1">{s.noRulesHint}</div>
              ) : (
                <div className="space-y-2">
                  {settings.periodicReminders.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <GlassCheckbox
                          checked={rule.enabled}
                          onChange={(v) => updateReminder(rule.id, { enabled: v })}
                        />
                        <input
                          type="text"
                          value={rule.title}
                          onChange={(e) => updateReminder(rule.id, { title: e.target.value })}
                          className="flex-1 min-w-0 bg-transparent text-xs text-[var(--fp-text)] border-b border-[var(--fp-border)] pb-0.5 focus:border-[var(--fp-accent-border)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteReminder(rule.id)}
                          className="p-1 rounded hover:bg-[var(--fp-rose-soft)] text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] shrink-0 transition-colors"
                          title={s.deleteRuleTitle}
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
                          className="inline-flex items-center gap-1.5 font-sans text-[var(--fp-text)] cursor-pointer select-none"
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
                          <span className="text-[10.5px] text-[var(--fp-text-2)]">
                            {isZh ? '免打扰时段（如午休不提醒）' : 'Quiet hours (skip breaks)'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddQuietRange(rule.id)}
                            className="inline-flex items-center gap-0.5 rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-input-bg)] px-1.5 py-0.5 text-[10px] text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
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
                                  className="p-0.5 rounded text-[var(--fp-text-3)] hover:text-[var(--fp-rose)] hover:bg-[var(--fp-rose-soft)] transition-colors"
                                  title={isZh ? '删除免打扰时段' : 'Remove quiet range'}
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

        {/* 4. AI：AI 接口、AI 小队监工、展示与防打扰细项、开发者凭证 */}
        {activeTab === 'ai' && (
          <>
            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium min-w-0">
                  <Cpu className="w-3.5 h-3.5 text-[var(--fp-accent)] shrink-0" />
                  <span>{s.aiTitle}</span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono shrink-0 ${
                    aiRunning
                      ? 'bg-[var(--fp-accent-soft)] border border-[var(--fp-accent-border)] text-[var(--fp-accent)]'
                      : 'bg-[var(--fp-card-subtle)] border border-[var(--fp-border-strong)] text-[var(--fp-text-3)]'
                  }`}
                >
                  {aiRunning
                    ? s.aiStatusRunning(aiHost, aiPort)
                    : aiEnabled
                      ? s.aiStatusStopped
                      : s.aiStatusDisabled}
                </span>
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <span className="text-[var(--fp-text)]" title={s.aiEnableHint}>
                  {s.aiEnableLabel}
                </span>
                <GlassToggle
                  checked={settings.aiApiEnabled}
                  onChange={(v) => updateField('aiApiEnabled', v)}
                />
              </div>

              <AiSquadSettingsCard
                locale={locale}
                aiApiEnabled={settings.aiApiEnabled}
                apiPort={aiInfo?.port ?? settings.aiApiPort}
                apiToken={aiInfo?.token || settings.aiApiToken}
                binaryPath={aiInfo?.binaryPath}
              />
            </section>

            {/* Per-IDE 1-Click MCP Config Tabs (Claude Code / Cursor / Codex) */}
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
                <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--fp-text)]">
                      {isZh ? 'MCP 配置一键复制' : '1-Click MCP Config'}
                    </span>
                    <span className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[9.5px] font-mono uppercase text-[var(--fp-text-3)]">
                      {activeIdeMcp.format}
                    </span>
                  </div>

                  {/* Segmented IDE switcher */}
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
                          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1 text-[10.5px] transition-colors ${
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

                  {/* Target config file path hint */}
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--fp-text-3)]">
                    <span className="shrink-0">
                      {isZh ? '配置文件路径' : 'Config file'}
                    </span>
                    <code className="font-mono text-[10px] text-[var(--fp-text-2)] truncate">
                      {activeIdeMcp.configPathHint}
                    </code>
                  </div>

                  {/* Compact config snippet preview */}
                  <pre className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2 font-mono text-[10px] leading-[1.45] text-[var(--fp-text)] max-h-[112px] overflow-auto fp-scroll select-all whitespace-pre">
                    {activeIdeMcp.snippet}
                  </pre>

                  {/* 1-Click Copy buttons */}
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
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border py-1.5 px-2 text-[11px] font-medium transition-colors ${
                        isMcpCopied
                          ? 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]'
                          : 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] hover:opacity-90'
                      }`}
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
                            ? `一键复制 ${activeIdeMcp.label} 配置`
                            : `Copy ${activeIdeMcp.label} Config`}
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
                        className={`shrink-0 inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 px-2 text-[10.5px] transition-colors ${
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

                  {aiFeedback && !aiDevOpen && (
                    <div
                      className={`text-[10.5px] break-all ${
                        aiFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                      }`}
                    >
                      {aiFeedback.msg}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Collapsible Developer Access & Token */}
            <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden">
              <button
                type="button"
                onClick={() => setAiDevOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                  {aiDevOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  )}
                  <Terminal className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  <span>{isZh ? '高级接口（HTTP / CLI / Token）' : 'Advanced API (HTTP / CLI / Token)'}</span>
                </span>
                <span className="text-[11px] font-mono text-[var(--fp-text-3)]">
                  HTTP · CLI
                </span>
              </button>

              {aiDevOpen && (
                <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--fp-text-2)] shrink-0">Token</span>
                    <div className="flex-1 min-w-0 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2 py-1 font-mono text-[10.5px] text-[var(--fp-text)] truncate select-all">
                      {showToken ? effectiveToken : '••••••••••••••••'}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowToken((v) => !v)}
                        title={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                        aria-label={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                        className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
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
                        className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors"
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
                        className={`p-1 rounded-md border transition-colors ${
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
                      <span className="text-[10.5px] text-[var(--fp-text)]">
                        {s.aiTokenRegenConfirmText}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => void handleRegenerateToken()}
                          className="rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 disabled:opacity-50"
                        >
                          {s.aiTokenConfirmBtn}
                        </button>
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => setConfirmRegen(false)}
                          className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] disabled:opacity-50"
                        >
                          {s.aiTokenCancelBtn}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    {(
                      [
                        {
                          key: 'mcp' as const,
                          text: aiInfo?.mcpConfigJson ?? '',
                          label: s.aiCopyMcpBtn,
                          Icon: Copy,
                          accent: false,
                        },
                        {
                          key: 'cli' as const,
                          text: aiInfo?.cliExample ?? '',
                          label: s.aiCopyCliBtn,
                          Icon: Terminal,
                          accent: false,
                        },
                        {
                          key: 'curl' as const,
                          text: aiInfo?.curlExample ?? '',
                          label: s.aiCopyCurlBtn,
                          Icon: Copy,
                          accent: true,
                        },
                      ] as const
                    ).map(({ key, text, label, Icon, accent }) => {
                      const isCopied = copiedKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={!text}
                          onClick={() => void handleCopyAiSnippet(key, text, label)}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 px-1 text-[10.5px] transition-colors disabled:opacity-50 ${
                            isCopied
                              ? 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]'
                              : accent
                                ? 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] hover:opacity-90'
                                : 'border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)]'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 text-[var(--fp-accent)] shrink-0" />
                          ) : (
                            <Icon className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{isCopied ? s.aiCopiedLabel : label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV && onSimulateAiActivity && (
                    <button
                      type="button"
                      onClick={() => {
                        onSimulateAiActivity();
                        onClose();
                      }}
                      className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] py-1 text-[10.5px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      <Sparkles className="w-3 h-3" />
                      {isZh ? '模拟 AI 协作感知' : 'Simulate AI Sync'}
                    </button>
                  )}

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

        {/* 5. 通用：基础偏好、全局快捷键、折叠数据备份与版本 */}
        {activeTab === 'general' && (
          <>
            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--fp-text)]">{s.languageLabel}</span>
                <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5">
                  {s.languageOptions.map((opt) => {
                    const active = (settings.language ?? 'auto') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateField('language', opt.value)}
                        className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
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
                <span className="text-[var(--fp-text)]" title={s.rolloverHourHint}>
                  {s.rolloverHourLabel}
                </span>
                <select
                  value={settings.rolloverHour}
                  onChange={(e) => updateField('rolloverHour', parseInt(e.target.value, 10))}
                  className="rounded-lg bg-[var(--fp-input-bg)] border border-[var(--fp-border-strong)] px-2 py-0.5 text-[11px] text-[var(--fp-text)] font-mono focus:border-[var(--fp-accent-border)] focus:outline-none"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <span className="text-[var(--fp-text)]" title={s.autostartHint}>
                  {s.autostartLabel}
                </span>
                <GlassToggle
                  checked={settings.autostartEnabled}
                  onChange={(v) => updateField('autostartEnabled', v)}
                />
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <span className="text-[var(--fp-text)]" title={s.autoCompleteSubtasksHint}>
                  {s.autoCompleteSubtasksLabel}
                </span>
                <GlassToggle
                  checked={settings.autoCompleteOnSubtasksDone !== false}
                  onChange={(v) => updateField('autoCompleteOnSubtasksDone', v)}
                />
              </div>
            </section>

            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                  <Keyboard className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  {s.shortcutsTitle}
                </span>
                <button
                  type="button"
                  onClick={handleResetShortcuts}
                  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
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
                        className={`rounded-lg border px-2.5 py-0.5 font-mono text-[11px] transition-colors ${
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

            <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden">
              <button
                type="button"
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
                  <span>{isZh ? '批量粘贴导入（文本 / Markdown / CSV）' : 'Batch Paste Import (Text / Markdown / CSV)'}</span>
                </span>
                <span className="text-[10.5px] text-[var(--fp-text-3)] shrink-0">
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

            <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden">
              <button
                type="button"
                onClick={() => setBackupOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                  {backupOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                  )}
                  <Database className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  <span>{s.sqliteTitle}</span>
                </span>
                <span className="text-[11px] text-[var(--fp-accent)]">
                  {s.sqliteStatus(backupStatus.dbOk, backupStatus.backupCount)}
                </span>
              </button>
              {backupOpen && (
                <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-2">
                  {backupStatus.lastBackupAt && (
                    <div className="text-[10.5px] text-[var(--fp-text-3)] font-mono">
                      {s.lastBackup(backupStatus.lastBackupAt)}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExport('md')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      {s.exportMdBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('json')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] text-[var(--fp-text)] hover:border-[var(--fp-accent-border)] transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      {s.exportJsonBtn}
                    </button>
                    <button
                      type="button"
                      onClick={handleImport}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                    >
                      <Upload className="w-3 h-3" />
                      {s.importJsonBtn}
                    </button>
                  </div>
                  {notice && (
                    <div className="text-[11px] text-[var(--fp-accent)] break-all">{notice}</div>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[var(--fp-text)]">
                {isZh ? '微澜待办 Floating Todo' : 'Floating Todo'}
              </span>
              <span
                className="font-mono font-medium rounded-md px-1.5 py-0.5 shrink-0"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }}
              >
                v{pkg.version}
              </span>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
