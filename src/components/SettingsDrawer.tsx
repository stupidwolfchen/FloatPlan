import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellOff,
  BellRing,
  Check,
  Copy,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  Keyboard,
  Minus,
  Pause,
  Play,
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
  Settings,
} from '../types';
import { api } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { isRemindersMuted } from '../lib/reminders';
import { ThemeTypographySection } from './settings/ThemeTypographySection';
import { FocusStatusGlyph, SproutBadge } from './VisualFeedback';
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

type SettingsTab = 'appearance' | 'reminders' | 'shortcuts' | 'general';
type ShortcutSlot = 'quickCapture' | 'clickThrough' | 'toggleMode';

const IS_MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const CAPSULE_SIZE_OPTIONS: Array<{
  value: CapsuleSize;
  label: string;
  hint: string;
  width: number;
  pillHeightClass: string;
  pxClass: string;
  dotClass: string;
  statusClass: string;
  titleClass: string;
  metaClass: string;
}> = [
  {
    value: 'compact',
    label: 'compact',
    hint: '224×30',
    width: 224,
    pillHeightClass: 'h-[28px]',
    pxClass: 'px-2',
    dotClass: 'w-1.5 h-1.5',
    statusClass: 'text-[9.5px]',
    titleClass: 'text-[11px]',
    metaClass: 'text-[9.5px]',
  },
  {
    value: 'standard',
    label: 'standard',
    hint: '264×34',
    width: 264,
    pillHeightClass: 'h-[32px]',
    pxClass: 'px-2.5',
    dotClass: 'w-2 h-2',
    statusClass: 'text-[10.5px]',
    titleClass: 'text-[12px]',
    metaClass: 'text-[10px]',
  },
  {
    value: 'large',
    label: 'large',
    hint: '328×40',
    width: 328,
    pillHeightClass: 'h-[38px]',
    pxClass: 'px-3',
    dotClass: 'w-2.5 h-2.5',
    statusClass: 'text-[11px]',
    titleClass: 'text-[13px]',
    metaClass: 'text-[10.5px]',
  },
];

const GlassToggle: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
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

const GlassCheckbox: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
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
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [notice, setNotice] = useState<string | null>(null);
  const [edgePeekPreviewOpen, setEdgePeekPreviewOpen] = useState(false);
  const [edgePeekPhase, setEdgePeekPhase] = useState<'docked' | 'peeking' | 'done'>('docked');
  const [edgePeekRunId, setEdgePeekRunId] = useState(0);
  const edgePeekTimersRef = useRef<number[]>([]);

  const clearEdgePeekTimers = () => {
    for (const id of edgePeekTimersRef.current) {
      window.clearTimeout(id);
    }
    edgePeekTimersRef.current = [];
  };

  const triggerEdgePeekPreview = () => {
    clearEdgePeekTimers();
    setEdgePeekPreviewOpen(true);
    setEdgePeekPhase('docked');
    setEdgePeekRunId((n) => n + 1);
    const t1 = window.setTimeout(() => {
      setEdgePeekPhase('peeking');
    }, 550);
    const t2 = window.setTimeout(() => {
      setEdgePeekPhase('done');
    }, 5550);
    edgePeekTimersRef.current = [t1, t2];
  };

  const closeEdgePeekPreview = () => {
    clearEdgePeekTimers();
    setEdgePeekPreviewOpen(false);
    setEdgePeekPhase('docked');
  };

  useEffect(() => {
    return () => {
      for (const id of edgePeekTimersRef.current) {
        window.clearTimeout(id);
      }
      edgePeekTimersRef.current = [];
    };
  }, []);
  const [recordingSlot, setRecordingSlot] = useState<ShortcutSlot | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);
  const [aiInfo, setAiInfo] = useState<AiIntegrationInfo | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'token' | 'mcp' | 'cli' | 'curl' | null>(null);
  const [aiFeedback, setAiFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const isZh = locale === 'zh-CN';
  const [previewRunning, setPreviewRunning] = useState(true);
  const [previewHovered, setPreviewHovered] = useState(false);
  const [previewDone, setPreviewDone] = useState(false);
  const [enableClickThroughLock, setEnableClickThroughLock] = useState<boolean>(
    () => loadAppearancePrefs().enableClickThroughLock,
  );
  const [showFocusStateBadges, setShowFocusStateBadges] = useState<boolean>(
    () => loadAppearancePrefs().showFocusStateBadges,
  );
  const [aiAmbientFeedback, setAiAmbientFeedback] = useState<boolean>(
    () => loadAppearancePrefs().aiAmbientFeedback,
  );

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setEnableClickThroughLock(Boolean(prefs.enableClickThroughLock));
      setShowFocusStateBadges(Boolean(prefs.showFocusStateBadges));
      setAiAmbientFeedback(prefs.aiAmbientFeedback !== false);
    });
  }, []);

  const triggerPreviewComplete = () => {
    if (previewDone) return;
    setPreviewDone(true);
    window.setTimeout(() => {
      setPreviewDone(false);
    }, 1500);
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'appearance', label: s.tabs.appearance, icon: <Sparkles className="w-3 h-3" /> },
    { id: 'reminders', label: s.tabs.reminders, icon: <BellRing className="w-3 h-3" /> },
    { id: 'shortcuts', label: s.tabs.shortcuts, icon: <Keyboard className="w-3 h-3" /> },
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
    if (activeTab !== 'general') return;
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
    key: 'token' | 'mcp' | 'cli' | 'curl',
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
    };
    updateField('periodicReminders', [...settings.periodicReminders, nextRule]);
  };

  const handleDeleteReminder = (id: string) => {
    updateField(
      'periodicReminders',
      settings.periodicReminders.filter((r) => r.id !== id),
    );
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
  const activeSizeHint = activeSizeSpec.hint;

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
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] text-[var(--fp-text)] transition-colors"
              title={s.backTitle}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display text-sm font-semibold text-[var(--fp-text)]">{s.title}</h2>
            <span
              className="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
              title={isZh ? `当前版本 v${pkg.version}` : `Version v${pkg.version}`}
            >
              v{pkg.version}
              {onOpenQuickGuide && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenQuickGuide();
                  }}
                  className="ml-2 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--fp-accent-soft)',
                    color: 'var(--fp-accent)',
                  }}
                >
                  {locale === 'zh-CN' ? '30 秒速查卡' : 'Quick Guide'}
                </button>
              )}
            </span>
          </div>
          <span className="text-[10.5px] font-mono text-[var(--fp-text-3)]">
            {backupStatus.dbOk ? s.dbOk : s.dbErr}
          </span>
        </div>

        <div
          role="tablist"
          aria-label={s.title}
          className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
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
      <div className="flex-1 overflow-y-auto fp-scroll py-3 space-y-3 pr-1 text-xs">
        {activeTab === 'appearance' && (
          <>
            <ThemeTypographySection locale={locale} />

            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--fp-text)]">{isZh ? '窗口通透度' : 'Window Opacity'}</span>
                {(Math.abs(settings.opacity - 0.92) > 0.005 || Math.abs(capsuleOpacity - 0.84) > 0.005) && (
                  <button
                    type="button"
                    onClick={() => void onSaveSettings({ ...settings, opacity: 0.92, capsuleOpacity: 0.84 })}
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

              <div className="pt-2 border-t border-[var(--fp-border)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[var(--fp-text)]">{s.capsuleSizeLabel}</span>
                    <span className="ml-1.5 font-mono text-[10px] text-[var(--fp-accent)]">
                      {activeSizeHint}
                    </span>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5">
                    {CAPSULE_SIZE_OPTIONS.map((opt) => {
                      const active = settings.capsuleSize === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateField('capsuleSize', opt.value)}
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
                </div>

                {/* Interactive 1:1 Theme-Aware Capsule Live Preview */}
                <div
                  className="rounded-xl px-2.5 py-2 overflow-x-auto fp-scroll transition-colors"
                  style={{
                    border: '1px solid var(--fp-border)',
                    backgroundColor: 'var(--fp-card-subtle)',
                    backgroundImage:
                      'radial-gradient(circle at 18% 25%, var(--fp-accent-soft), transparent 58%), radial-gradient(circle at 82% 78%, var(--fp-emerald-soft), transparent 58%)',
                  }}
                >
                  <div className="flex flex-col items-center gap-2 min-w-max">
                    <div
                      onMouseEnter={() => setPreviewHovered(true)}
                      onMouseLeave={() => setPreviewHovered(false)}
                      className={`glass-capsule rounded-full flex items-center justify-between gap-2 select-none transition-all duration-200 ${activeSizeSpec.pillHeightClass} ${activeSizeSpec.pxClass}`}
                      style={{
                        width: `${activeSizeSpec.width}px`,
                        backgroundColor: `rgba(var(--fp-capsule-rgb), ${
                          previewHovered ? Math.min(1, capsuleOpacity + 0.12) : capsuleOpacity
                        })`,
                        borderColor: previewDone
                          ? 'var(--fp-emerald-border)'
                          : previewRunning
                            ? 'var(--fp-accent-border)'
                            : 'var(--fp-border-strong)',
                      }}
                    >
                      {previewDone ? (
                        <div className="flex items-center justify-center gap-1.5 w-full fp-surface-enter">
                          <SproutBadge size={16} />
                          <span
                            className={`font-medium ${activeSizeSpec.titleClass}`}
                            style={{ color: 'var(--fp-emerald)' }}
                          >
                            {isZh ? '专注完成！继续保持节奏' : 'Done! Great momentum'}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <FocusStatusGlyph focusState="focusing" isRunning={previewRunning} size="sm" />
                            <span
                              className={`truncate font-medium ${activeSizeSpec.titleClass}`}
                              style={{ color: 'var(--fp-text)' }}
                            >
                              {s.capsulePreviewTitle}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewRunning((r) => !r)}
                              className="p-1 rounded-full transition-colors hover:bg-[var(--fp-card-subtle)]"
                              style={{ color: 'var(--fp-accent)' }}
                              title={
                                previewRunning
                                  ? isZh
                                    ? '暂停专注预览'
                                    : 'Pause preview'
                                  : isZh
                                    ? '继续专注预览'
                                    : 'Resume preview'
                              }
                            >
                              {previewRunning ? (
                                <Pause className="w-2.5 h-2.5" />
                              ) : (
                                <Play className="w-2.5 h-2.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={triggerPreviewComplete}
                              className="p-1 rounded-full transition-colors hover:bg-[var(--fp-emerald-soft)]"
                              style={{ color: 'var(--fp-emerald)' }}
                              title={isZh ? '体验完成动效' : 'Preview completion'}
                            >
                              <Check className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                    <span className="text-[10px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
                      {isZh
                        ? `悬停/点击胶囊按钮可实时交互 · ${activeSizeSpec.hint}px · 透明度 ${Math.round(capsuleOpacity * 100)}%`
                        : `Hover or click controls to preview · ${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%`}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">{s.capsuleAutoHideLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.capsuleAutoHideHint}</div>
                </div>
                <GlassToggle
                  checked={settings.capsuleAutoHide !== false}
                  onChange={(v) => updateField('capsuleAutoHide', v)}
                />
              </div>

              {settings.capsuleAutoHide !== false && (
                <div className="pt-2 border-t border-[var(--fp-border)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[var(--fp-text)]">
                        {isZh ? '贴边定时轻探（默认开启）' : 'Periodic Edge Peek'}
                      </div>
                      <div className="text-[10.5px] text-[var(--fp-text-3)]">
                        {isZh
                          ? '贴边后定时弹出 5 秒展示进行中任务，随后自动收起'
                          : 'Briefly peek out from screen edge to show active focus task, then auto-hide'}
                      </div>
                    </div>
                    <GlassToggle
                      checked={settings.capsuleEdgePeek !== false}
                      onChange={(v) => updateField('capsuleEdgePeek', v)}
                    />
                  </div>
                  {settings.capsuleEdgePeek !== false && (
                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] text-[var(--fp-text-3)]">
                          {isZh ? '轻探间隔' : 'Peek interval'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--fp-card-subtle)] p-0.5 border border-[var(--fp-border)]">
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
                            onClick={triggerEdgePeekPreview}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                            title={isZh ? '预览贴边定时轻探动画效果' : 'Preview periodic edge peek'}
                          >
                            <Eye className="w-3 h-3" />
                            <span>
                              {edgePeekPreviewOpen
                                ? isZh
                                  ? '重播'
                                  : 'Replay'
                                : isZh
                                  ? '预览'
                                  : 'Preview'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {edgePeekPreviewOpen && (
                        <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-2.5 space-y-2 fp-surface-enter">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span
                              className="inline-flex items-center gap-1.5 font-medium"
                              style={{
                                color:
                                  edgePeekPhase === 'peeking'
                                    ? 'var(--fp-accent)'
                                    : 'var(--fp-text-2)',
                              }}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  edgePeekPhase === 'peeking' ? 'animate-pulse' : ''
                                }`}
                                style={{
                                  backgroundColor:
                                    edgePeekPhase === 'peeking'
                                      ? 'var(--fp-accent)'
                                      : 'var(--fp-text-3)',
                                }}
                              />
                              {edgePeekPhase === 'docked'
                                ? isZh
                                  ? '已贴边待机，准备轻探…'
                                  : 'Docked at screen edge…'
                                : edgePeekPhase === 'peeking'
                                  ? isZh
                                    ? '轻探弹出中 · 5 秒后自动收回'
                                    : 'Peeking out · auto-hides in 5s'
                                  : isZh
                                    ? `已自动贴边收回（每 ${settings.capsuleEdgePeekIntervalMin ?? 15} 分钟重复）`
                                    : `Auto-retracted (repeats every ${settings.capsuleEdgePeekIntervalMin ?? 15}m)`}
                            </span>
                            <button
                              type="button"
                              onClick={closeEdgePeekPreview}
                              className="text-[var(--fp-text-3)] hover:text-[var(--fp-text)] transition-colors"
                            >
                              {isZh ? '收起' : 'Close'}
                            </button>
                          </div>

                          <div
                            className="relative h-[52px] rounded-lg border border-[var(--fp-border)] overflow-hidden flex items-center justify-end pr-0"
                            style={{ backgroundColor: 'var(--fp-card)' }}
                          >
                            {/* Subtle mock desktop content lines on the left */}
                            <div className="absolute left-3 inset-y-2.5 flex flex-col justify-center gap-1.5 opacity-25 pointer-events-none">
                              <div className="w-16 h-1.5 rounded-full bg-[var(--fp-text-3)]" />
                              <div className="w-24 h-1.5 rounded-full bg-[var(--fp-text-3)]" />
                            </div>

                            {edgePeekPhase === 'peeking' ? (
                              <div
                                key={`peek-${edgePeekRunId}`}
                                className="relative overflow-hidden mr-1.5 h-[30px] max-w-[210px] rounded-full glass-capsule px-2.5 flex items-center gap-2 fp-undock-spring shadow-sm"
                                style={{
                                  borderColor: 'var(--fp-accent-border)',
                                  backgroundImage:
                                    'linear-gradient(96deg, var(--fp-accent-soft) 0%, transparent 62%)',
                                }}
                              >
                                <span className="inline-flex items-end gap-[2px] h-3 shrink-0">
                                  <span className="fp-eq-bar fp-eq-1" />
                                  <span className="fp-eq-bar fp-eq-2" />
                                  <span className="fp-eq-bar fp-eq-3" />
                                </span>
                                <span
                                  className="text-[11px] font-medium truncate"
                                  style={{ color: 'var(--fp-text)' }}
                                >
                                  {isZh ? '专注中 · 完成今日核心事项' : 'Focusing · Finish key task'}
                                </span>
                                <span
                                  className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full fp-edge-peek-bar"
                                  style={{ backgroundColor: 'var(--fp-accent)' }}
                                />
                              </div>
                            ) : (
                              <div
                                className="w-[6px] h-[30px] rounded-l-full transition-all duration-300"
                                style={{
                                  backgroundColor: 'var(--fp-accent)',
                                  boxShadow: '0 0 8px var(--fp-accent-soft)',
                                }}
                                title={isZh ? '屏幕右边缘贴边手柄' : 'Edge-docked handle'}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {IS_MAC_PLATFORM && (
                <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[var(--fp-text)]">{s.fullscreenOverlayLabel}</div>
                    <div className="text-[10.5px] text-[var(--fp-text-3)]">
                      {s.fullscreenOverlayHint}
                    </div>
                  </div>
                  <GlassToggle
                    checked={settings.capsuleShowOverFullscreen}
                    onChange={(v) => updateField('capsuleShowOverFullscreen', v)}
                  />
                </div>
              )}

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">{s.panelSizeLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.panelSizeHint}</div>
                </div>
                <button
                  type="button"
                  onClick={handleResetSize}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[11px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)] shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  {s.resetSizeBtn}
                </button>
              </div>
            </section>

            {notice && <div className="text-[11px] text-[var(--fp-accent)] px-1 break-all">{notice}</div>}
          </>
        )}

        {activeTab === 'reminders' && (
          <>
            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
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
                  <span className="text-[11px] text-[var(--fp-text-3)]">{s.soundLabel}</span>
                  <GlassToggle
                    checked={settings.soundEnabled}
                    onChange={(v) => updateField('soundEnabled', v)}
                  />
                </div>
              </div>

              <p className="text-[10.5px] text-[var(--fp-text-3)] leading-relaxed pt-1.5 border-t border-[var(--fp-border)]">
                {isZh
                  ? '提醒到达时，时间胶囊会从贴边轻滑出并灵动展开提示；主面板模式下在顶部轻横幅展示，不弹出多余窗口。'
                  : 'Alerts expand smoothly inside the Focus Capsule (or top banner in panel mode) with zero extra popup windows.'}
              </p>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onPreviewPeriodic}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] py-1.5 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                >
                  <Eye className="w-3 h-3" />
                  {s.previewPeriodicBtn}
                </button>
                <button
                  type="button"
                  onClick={onPreviewTaskAlert}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-rose-border)] bg-[var(--fp-rose-soft)] py-1.5 text-[11px] font-medium text-[var(--fp-rose)] hover:opacity-90"
                >
                  <Eye className="w-3 h-3" />
                  {s.previewTaskBtn}
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-[var(--fp-border)]">
                <button
                  type="button"
                  onClick={() => applyMute('1h')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
                >
                  {s.mute1h}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('2h')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
                >
                  {s.mute2h}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('today')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
                >
                  {s.muteToday}
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('forever')}
                  className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-1 text-[10.5px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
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
            </section>

            <section className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[var(--fp-text)] font-medium">{s.periodicSectionTitle}</span>
                  <span className="ml-1.5 text-[10.5px] text-[var(--fp-text-3)]">
                    {s.periodicSectionHint}
                  </span>
                </div>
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

                        <button
                          type="button"
                          onClick={() =>
                            updateReminder(rule.id, { weekdaysOnly: !rule.weekdaysOnly })
                          }
                          className="inline-flex items-center gap-1.5 font-sans text-[var(--fp-text)]"
                        >
                          <GlassCheckbox
                            checked={rule.weekdaysOnly}
                            onChange={(v) => updateReminder(rule.id, { weekdaysOnly: v })}
                          />
                          <span>{s.weekdaysLabel}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'shortcuts' && (
          <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[var(--fp-text)] font-medium">{s.shortcutsTitle}</div>
                <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.shortcutsHint}</div>
              </div>
              <button
                type="button"
                onClick={handleResetShortcuts}
                className="shrink-0 inline-flex items-center gap-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)]"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                {s.resetShortcutsBtn}
              </button>
            </div>

            <div className="space-y-2 pt-1 border-t border-[var(--fp-border)]">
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
                className={`text-[11px] pt-0.5 ${
                  shortcutFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                }`}
              >
                {shortcutFeedback.msg}
              </div>
            )}
          </section>
        )}

        {activeTab === 'general' && (
          <>
            <section className="space-y-3 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">{s.languageLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.languageHint}</div>
                </div>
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
                <div>
                  <div className="text-[var(--fp-text)]">{s.rolloverHourLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.rolloverHourHint}</div>
                </div>
                <select
                  value={settings.rolloverHour}
                  onChange={(e) => updateField('rolloverHour', parseInt(e.target.value, 10))}
                  className="rounded-lg bg-[var(--fp-input-bg)] border border-[var(--fp-border-strong)] px-2.5 py-1 text-[var(--fp-text)] font-mono focus:border-[var(--fp-accent-border)] focus:outline-none"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">{s.autostartLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.autostartHint}</div>
                </div>
                <GlassToggle
                  checked={settings.autostartEnabled}
                  onChange={(v) => updateField('autostartEnabled', v)}
                />
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">
                    {isZh ? '显示鼠标穿透锁定入口' : 'Show Click-Through Lock'}
                  </div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">
                    {isZh
                      ? '默认隐藏；开启后在主面板顶部显示穿透锁定按钮'
                      : 'Hidden by default; shows click-through lock icon in header'}
                  </div>
                </div>
                <GlassToggle
                  checked={enableClickThroughLock}
                  onChange={(v) => {
                    setEnableClickThroughLock(v);
                    saveAppearancePrefs({ enableClickThroughLock: v });
                  }}
                />
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">
                    {isZh ? '显示并行等待状态标签' : 'Show Parallel Waiting States'}
                  </div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">
                    {isZh
                      ? '默认隐藏普通任务的状态切换；AI 协作或外部来源任务会自动显示'
                      : 'Hidden for manual tasks by default; auto-shown for AI-managed tasks'}
                  </div>
                </div>
                <GlassToggle
                  checked={showFocusStateBadges}
                  onChange={(v) => {
                    setShowFocusStateBadges(v);
                    saveAppearancePrefs({ showFocusStateBadges: v });
                  }}
                />
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                    <Cpu className="w-3.5 h-3.5 text-[var(--fp-accent)] shrink-0" />
                    <span>{s.aiTitle}</span>
                  </div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.aiSubtitle}</div>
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
                <div>
                  <div className="text-[var(--fp-text)]">{s.aiEnableLabel}</div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">{s.aiEnableHint}</div>
                </div>
                <GlassToggle
                  checked={settings.aiApiEnabled}
                  onChange={(v) => updateField('aiApiEnabled', v)}
                />
              </div>

              <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[var(--fp-text)]">
                    {isZh ? 'AI 操作轻感知提示' : 'Ambient AI Awareness'}
                  </div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)]">
                    {isZh
                      ? 'AI 新增或修改任务时以微光条和卡片涟漪轻提示，不弹窗、不抢焦点'
                      : 'Subtle top ribbon & card ripple when AI updates tasks; zero interruption'}
                  </div>
                </div>
                <GlassToggle
                  checked={aiAmbientFeedback}
                  onChange={(v) => {
                    setAiAmbientFeedback(v);
                    saveAppearancePrefs({ aiAmbientFeedback: v });
                  }}
                />
              </div>

              {onSimulateAiActivity && (
                <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-[var(--fp-text-3)]">
                    {isZh ? '测试 AI 后台新增任务时的静默感知效果' : 'Preview non-intrusive AI sync feedback'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSimulateAiActivity();
                      onClose();
                    }}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                  >
                    <Sparkles className="w-3 h-3" />
                    {isZh ? '模拟 AI 协作' : 'Simulate AI Sync'}
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--fp-border)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--fp-text-2)]">{s.aiTokenLabel}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowToken((v) => !v)}
                      title={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                      aria-label={showToken ? s.aiTokenHideTitle : s.aiTokenShowTitle}
                      className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)] hover:text-[var(--fp-text)] transition-colors"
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
                      className="p-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)] hover:text-[var(--fp-accent)] transition-colors"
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
                          : 'border-[var(--fp-border)] bg-[var(--fp-card-subtle)] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)] hover:text-[var(--fp-text)]'
                      }`}
                    >
                      <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--fp-text)] truncate select-all">
                  {showToken ? effectiveToken : '••••••••••••••••'}
                </div>

                {confirmRegen && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2.5 py-1.5">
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
                        className="rounded-md border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] hover:bg-[var(--fp-card-subtle)] disabled:opacity-50"
                      >
                        {s.aiTokenCancelBtn}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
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
                            : 'border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]'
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

              {aiFeedback && (
                <div
                  className={`text-[11px] break-all ${
                    aiFeedback.ok ? 'text-[var(--fp-accent)]' : 'text-[var(--fp-rose)]'
                  }`}
                >
                  {aiFeedback.msg}
                </div>
              )}
            </section>

            <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                  <Database className="w-3.5 h-3.5 text-[var(--fp-accent)]" />
                  {s.sqliteTitle}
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
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
                >
                  <Download className="w-3 h-3" />
                  {s.exportMdBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] py-1.5 text-[11px] text-[var(--fp-text)] hover:bg-[var(--fp-card-subtle)]"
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
              {notice && <div className="text-[11px] text-[var(--fp-accent)] break-all">{notice}</div>}
            </section>

            <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-medium text-[var(--fp-text)]">
                  {isZh ? '微澜 RippleDesk' : 'RippleDesk'}
                </span>
                <span className="text-[var(--fp-text-3)]">·</span>
                <span className="text-[var(--fp-text-2)]">
                  {isZh ? '当前版本' : 'Version'}
                </span>
              </div>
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
