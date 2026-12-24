import React, { useEffect, useRef, useState } from 'react';
import { LiquidCapsuleCanvas, type SoundVisualSignal } from './LiquidCanvas';
import { CapsuleCornerPet } from './CapsuleCornerPet';
import { useCapsuleTilt } from '../lib/capsuleTilt';
import { hudStore } from '../stores/hudStore';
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
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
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
import { GlassCheckbox, GlassToggle } from './settings/SettingsControls';
import { CompanionPetSettingsCard } from './CompanionPetSettingsCard';
import { AiSquadSettingsCard } from './AiSquadSettingsCard';
import { AI_TOOL_COLORS, buildIdeMcpConfig, type McpIdeTarget } from '../lib/aiSquad';
import { CompactTimeSelect } from './TimeRangePicker';
import {
  THEME_PRESETS,
  type PresetId,
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  type CapsuleShaderStyle,
  resetAppearancePrefs,
  resolveActivePetVariant,
  resolvePetSizePx,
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
  onSimulateAiActivity?: () => void;
  onOpenQuickGuide?: () => void;
  activePreviewTaskTitle?: string;
  initialSection?: 'batchImport' | 'pet' | 'ai' | 'capsule';
  initialSectionNonce?: number;
}

type SettingsPage = 'appearance' | 'pet' | 'capsule' | 'reminders' | 'ai' | 'general';

const LAST_SETTINGS_PAGE_KEY = 'floatplan_last_settings_page_v1';
const VALID_SETTINGS_PAGES: ReadonlySet<SettingsPage> = new Set([
  'appearance',
  'pet',
  'capsule',
  'reminders',
  'ai',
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

const IS_MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const CAPSULE_SIZE_OPTIONS: Array<{
  value: CapsuleSize;
  label: string;
  hint: string;
}> = [
  { value: 'compact', label: 'compact', hint: '268×34' },
  { value: 'standard', label: 'standard', hint: '332×40' },
  { value: 'large', label: 'large', hint: '392×46' },
];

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
  const [activePage, setActivePageState] = useState<SettingsPage>(() => {
    if (initialSection === 'batchImport') return 'general';
    if (initialSection === 'ai') return 'ai';
    if (initialSection === 'pet') return 'pet';
    if (initialSection === 'capsule') return 'capsule';
    return readLastSettingsPage();
  });

  const setActivePage = (next: SettingsPage) => {
    writeLastSettingsPage(next);
    setActivePageState(next);
  };

  useEffect(() => {
    if (!initialSection) return;
    if (initialSection === 'ai') {
      setActivePage('ai');
    } else if (initialSection === 'batchImport') {
      setActivePage('general');
      setDataBackupOpen(true);
      setBatchImportOpen(true);
    } else if (initialSection === 'pet') {
      setActivePage('pet');
    } else if (initialSection === 'capsule') {
      setActivePage('capsule');
    }
  }, [initialSection, initialSectionNonce]);

  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [capsuleAdvancedOpen, setCapsuleAdvancedOpen] = useState(false);
  const [dataBackupOpen, setDataBackupOpen] = useState(() => initialSection === 'batchImport');
  const [aiManualSnippetOpen, setAiManualSnippetOpen] = useState(false);
  const [appearancePrefsSnap, setAppearancePrefsSnap] = useState(() => loadAppearancePrefs());

  const [notice, setNotice] = useState<string | null>(null);
  const [capsulePreviewStatus, setCapsulePreviewStatus] = useState<'size' | 'edge_peek' | null>(
    null,
  );
  const capsulePreviewStatusTimerRef = useRef<number | null>(null);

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

  const [themePreset, setThemePreset] = useState<PresetId>(
    () => loadAppearancePrefs().preset ?? 'celadon',
  );
  const [capsuleStyle, setCapsuleStyle] = useState<CapsuleShaderStyle>(
    () => loadAppearancePrefs().capsuleStyle ?? 'jade',
  );
  const [capsuleTiltEnabled, setCapsuleTiltEnabled] = useState<boolean>(
    () => loadAppearancePrefs().capsuleTiltEnabled !== false,
  );
  const [capsuleSoundReactive, setCapsuleSoundReactive] = useState<boolean>(
    () => loadAppearancePrefs().capsuleSoundReactive !== false,
  );
  const [previewHovered, setPreviewHovered] = useState(false);
  const [previewStageMode, setPreviewStageMode] = useState<'focus' | 'edge_peek' | 'dnd'>('focus');
  const [previewCarouselIdx, setPreviewCarouselIdx] = useState(0);
  const previewSurfaceRef = useRef<HTMLDivElement>(null);
  const previewContentRef = useRef<HTMLDivElement>(null);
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
  const [smartCaptureAssist, setSmartCaptureAssist] = useState<boolean>(() => {
    const p = loadAppearancePrefs();
    return (
      p.capturePlacementPreview !== false ||
      p.captureDisambiguation !== false ||
      p.captureConflictLoadSuggest !== false
    );
  });
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    () => Boolean(loadAppearancePrefs().reduceMotion),
  );

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setAppearancePrefsSnap(prefs);
      setCapsuleAutoCarousel(prefs.capsuleAutoCarousel !== false);
      setThemePreset(prefs.preset ?? 'celadon');
      setCapsuleStyle(prefs.capsuleStyle ?? 'jade');
      setCapsuleTiltEnabled(prefs.capsuleTiltEnabled !== false);
      setCapsuleSoundReactive(prefs.capsuleSoundReactive !== false);
      setCapsuleTimelineEnabled(prefs.capsuleTimelineEnabled !== false);
      setCapsuleDndBarrierEnabled(prefs.capsuleDndBarrierEnabled !== false);
      setCapsuleDndAutoFullscreen(Boolean(prefs.capsuleDndAutoFullscreen));
      setSmartCaptureAssist(
        prefs.capturePlacementPreview !== false ||
          prefs.captureDisambiguation !== false ||
          prefs.captureConflictLoadSuggest !== false,
      );
      setReduceMotion(Boolean(prefs.reduceMotion));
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
      if (e.key !== 'Escape') return;
      if (recordingSlot) return;
      if (embedded || !onClose) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [recordingSlot, onClose, embedded]);

  // Live 3D tilt hook synced with capsuleTiltEnabled on the capsule settings page
  useCapsuleTilt(previewSurfaceRef, previewContentRef, {
    enabled:
      activePage === 'capsule' &&
      capsuleTiltEnabled &&
      previewStageMode !== 'dnd' &&
      !appearancePrefsSnap.reduceMotion,
  });

  // Live multi-task carousel demo synced with capsuleAutoCarousel (pauses on hover)
  useEffect(() => {
    if (
      activePage !== 'capsule' ||
      !capsuleAutoCarousel ||
      previewHovered ||
      previewStageMode === 'dnd' ||
      appearancePrefsSnap.reduceMotion
    ) {
      if (!capsuleAutoCarousel) setPreviewCarouselIdx(0);
      return;
    }
    const id = window.setInterval(() => {
      setPreviewCarouselIdx((idx) => (idx + 1) % 2);
    }, 3400);
    return () => window.clearInterval(id);
  }, [activePage, capsuleAutoCarousel, previewHovered, previewStageMode, appearancePrefsSnap.reduceMotion]);

  // Keep previewStageMode valid if user disables edge-peek/auto-hide or DND barrier while viewing them
  useEffect(() => {
    if (previewStageMode === 'edge_peek' && (settings.capsuleAutoHide === false || settings.capsuleEdgePeek === false)) {
      setPreviewStageMode('focus');
    } else if (previewStageMode === 'dnd' && !capsuleDndBarrierEnabled) {
      setPreviewStageMode('focus');
    }
  }, [previewStageMode, settings.capsuleAutoHide, settings.capsuleEdgePeek, capsuleDndBarrierEnabled]);

  const samplePreviewSoundSignal = useRef<() => SoundVisualSignal>(() => {
    const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    return {
      kindCode: 2,
      energy: 0.34 + 0.12 * Math.sin(t * 1.1),
    };
  }).current;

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



  useEffect(() => {
    return () => {
      if (capsulePreviewStatusTimerRef.current) {
        window.clearTimeout(capsulePreviewStatusTimerRef.current);
        capsulePreviewStatusTimerRef.current = null;
      }

      void api.hideCapsulePreview();
    };
  }, []);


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
  }, [recordingSlot, settings, onSaveSettings, s]);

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
    if (activePage !== 'ai') return;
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
  }, [activePage, settings.aiApiEnabled, settings.aiApiPort, settings.aiApiToken, s.aiLoadError]);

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

  const navTabs: Array<{
    id: SettingsPage;
    icon: React.ReactNode;
    label: string;
    title: string;
  }> = [
    {
      id: 'appearance',
      icon: <Palette className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '外观' : 'Theme',
      title: isZh ? '外观与主题' : 'Appearance & Theme',
    },
    {
      id: 'pet',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '萌宠' : 'Pet',
      title: isZh ? '桌面萌宠' : 'Companion Pet',
    },
    {
      id: 'capsule',
      icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '胶囊' : 'Capsule',
      title: isZh ? '时间胶囊' : 'Focus Capsule',
    },
    {
      id: 'reminders',
      icon: <Bell className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '提醒' : 'Alerts',
      title: isZh ? '提醒与免打扰' : 'Alerts & DND',
    },
    {
      id: 'ai',
      icon: <Cpu className="w-3.5 h-3.5 shrink-0" />,
      label: 'AI',
      title: isZh ? 'AI 协作与监工' : 'AI Collaboration',
    },
    {
      id: 'general',
      icon: <Sliders className="w-3.5 h-3.5 shrink-0" />,
      label: isZh ? '通用' : 'General',
      title: isZh ? '通用与数据' : 'General & Data',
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

      {/* Direct 6-Category Icon + Short Label Tab Bar */}
      <div className="pb-2 border-b border-[var(--fp-border)] shrink-0">
        <div
          role="tablist"
          aria-label={s.title}
          className="grid grid-cols-6 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-1"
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
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-0.5 border transition-colors ${
                  active
                    ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border-[var(--fp-accent-border)] font-medium'
                    : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] hover:bg-[var(--fp-card)] border-transparent'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] leading-tight whitespace-nowrap">{tab.label}</span>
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
        <>
            {/* 1. 外观：主题、字体、窗口通透度与面板尺寸 */}
            {activePage === 'appearance' && (
              <>
                <div data-setting-id="sec-theme">
                  <ThemeTypographySection locale={locale} />
                </div>

                <section
                  data-setting-id="sec-motion"
                  className={`flex items-center justify-between gap-3 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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
                  <GlassToggle
                    checked={reduceMotion}
                    ariaLabel={isZh ? '减少动效' : 'Reduce Motion'}
                    onChange={(next: boolean) => {
                      setReduceMotion(next);
                      saveAppearancePrefs({ reduceMotion: next });
                    }}
                  />
                </section>

                <section
                  data-setting-id="sec-window"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[var(--fp-text)]">
                        {isZh ? '主面板窗口' : 'Main Panel Window'}
                      </div>
                      <div className="text-[11px] text-[var(--fp-text-3)]">
                        {isZh ? (
                          <>
                            调节主面板背景不透明度与默认尺寸（胶囊通透度在{' '}
                            <button
                              type="button"
                              onClick={() => setActivePage('capsule')}
                              className="text-[var(--fp-accent)] hover:underline"
                            >
                              胶囊页
                            </button>{' '}
                            调节）
                          </>
                        ) : (
                          <>
                            Adjust main panel opacity &amp; size (capsule opacity is in{' '}
                            <button
                              type="button"
                              onClick={() => setActivePage('capsule')}
                              className="text-[var(--fp-accent)] hover:underline"
                            >
                              Capsule
                            </button>
                            )
                          </>
                        )}
                      </div>
                    </div>
                    {Math.abs(settings.opacity - 0.92) > 0.005 && (
                      <button
                        type="button"
                        onClick={() => void onSaveSettings({ ...settings, opacity: 0.92 })}
                        className="text-[11px] text-[var(--fp-text-3)] hover:text-[var(--fp-accent)] transition-colors shrink-0"
                      >
                        {isZh ? '恢复默认' : 'Reset'}
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1 text-[11.5px]">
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

            {activePage === 'pet' && (
              <div data-setting-id="sec-pet">
                <CompanionPetSettingsCard locale={locale} />
              </div>
            )}

            {/* 2. 胶囊：顶置 1:1 全联动实时预览 + 核心配置 + 贴边轻探 + 高级交互 */}
            {activePage === 'capsule' && (
              <>
                {/* Top Hero: 1:1 WYSIWYG Live Capsule Preview synced with ALL capsule settings */}
                {(() => {
                  const previewDims =
                    settings.capsuleSize === 'compact'
                      ? { w: 268, h: 34, px: 'px-3', text: 'text-[11.5px]' }
                      : settings.capsuleSize === 'large'
                        ? { w: 392, h: 46, px: 'px-4', text: 'text-[13.5px]' }
                        : { w: 332, h: 40, px: 'px-3.5', text: 'text-[12.5px]' };
                  const isLiveTask = Boolean(activePreviewTaskTitle?.trim());
                  const primaryTitle = isLiveTask
                    ? activePreviewTaskTitle!.trim()
                    : isZh
                      ? '整理今日重点事项'
                      : "Review today's top priorities";
                  const secondaryTitle = isZh
                    ? '同步评审下周迭代方案'
                    : 'Review next sprint milestones';
                  const showingSecondTask = capsuleAutoCarousel && previewCarouselIdx === 1;
                  const previewTitle = showingSecondTask ? secondaryTitle : primaryTitle;
                  const previewPetActive =
                    (appearancePrefsSnap.petMode === 'capsule' ||
                      appearancePrefsSnap.petMode === 'both') &&
                    previewStageMode !== 'dnd';
                  const previewPetVariant = resolveActivePetVariant(appearancePrefsSnap);
                  const previewPetSizePx = resolvePetSizePx(appearancePrefsSnap.petSize, 'capsule');
                  const unlockedAccessories = getUnlockedPetAccessories(
                    appearancePrefsSnap.petRippleEnergy || 0,
                  );
                  const previewPetAccessory = unlockedAccessories.includes(
                    appearancePrefsSnap.petAccessory,
                  )
                    ? appearancePrefsSnap.petAccessory
                    : 'none';
                  const previewEdgePeekEnabled =
                    settings.capsuleAutoHide !== false && settings.capsuleEdgePeek !== false;
                  const previewPeekInterval = settings.capsuleEdgePeekIntervalMin ?? 15;
                  const previewFeatureBadges: string[] = [
                    THEME_PRESETS.find((st) => st.id === themePreset)?.[
                      isZh ? 'nameZh' : 'nameEn'
                    ] ?? themePreset,
                    ...(capsuleTiltEnabled ? [isZh ? '3D 倾角' : '3D Tilt'] : []),
                    ...(capsuleSoundReactive ? [isZh ? '声效光学' : 'Audio Optics'] : []),
                    ...(capsuleTimelineEnabled ? [isZh ? '时间轴' : 'Timeline'] : []),
                    ...(capsuleAutoCarousel ? [isZh ? '自动轮播' : 'Carousel'] : []),
                    ...(settings.capsuleAutoHide !== false
                      ? [isZh ? '自动贴边' : 'Auto-Hide']
                      : []),
                    ...(capsuleDndBarrierEnabled ? [isZh ? '勿扰灯条' : 'DND Bar'] : []),
                  ];

                  return (
                    <section
                      data-testid="capsule-live-preview"
                      className="rounded-xl border border-[var(--fp-border)] p-2.5 space-y-2"
                      style={{
                        backgroundImage:
                          'radial-gradient(circle at 16% 18%, var(--fp-accent-soft), transparent 56%), radial-gradient(circle at 86% 82%, var(--fp-emerald-soft), transparent 54%)',
                        backgroundColor: 'var(--fp-card)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium text-[var(--fp-text)]">
                            {isZh ? '实时全联动预览' : 'Live Synced Preview'}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--fp-text-3)]">
                            {activeSizeSpec.hint}px · {Math.round(capsuleOpacity * 100)}%
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            triggerRealCapsulePreview(
                              previewStageMode === 'edge_peek' ? 'edge_peek' : 'size',
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isZh ? '桌面实景' : 'Desktop'}</span>
                        </button>
                      </div>

                      {/* Preview State Mode Switcher: Focus / Edge Peek / DND Barrier */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5">
                          {(
                            [
                              { id: 'focus', label: isZh ? '专注态' : 'Focus', enabled: true },
                              {
                                id: 'edge_peek',
                                label: isZh ? '贴边轻探' : 'Edge Peek',
                                enabled: previewEdgePeekEnabled,
                              },
                              {
                                id: 'dnd',
                                label: isZh ? '勿扰灯条' : 'DND Bar',
                                enabled: capsuleDndBarrierEnabled,
                              },
                            ] as const
                          ).map((tab) => {
                            const active = previewStageMode === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                disabled={!tab.enabled}
                                onClick={() => setPreviewStageMode(tab.id)}
                                className={`rounded-md px-2 py-0.5 text-[10.5px] transition-colors ${
                                  active
                                    ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] font-medium'
                                    : tab.enabled
                                      ? 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)]'
                                      : 'text-[var(--fp-text-3)] opacity-45 cursor-not-allowed'
                                }`}
                              >
                                {tab.label}
                              </button>
                            );
                          })}
                        </div>
                        <span className="text-[10px] text-[var(--fp-text-3)] truncate">
                          {previewStageMode === 'dnd'
                            ? isZh
                              ? '投屏/勿扰缩为细灯条'
                              : '9px light bar during DND'
                            : previewStageMode === 'edge_peek'
                              ? isZh
                                ? `贴边每 ${previewPeekInterval} 分钟轻探 5 秒`
                                : `Peeks 5s every ${previewPeekInterval}m`
                              : isZh
                                ? '悬停体验倾角与折光，点击涟漪'
                                : 'Hover for tilt/optics, click for ripple'}
                        </span>
                      </div>

                      {/* Interactive Stage with subtle dot backdrop so capsuleOpacity is clearly visible */}
                      <div
                        className="relative flex items-center justify-center rounded-xl border border-[var(--fp-border)] px-2 overflow-visible"
                        style={{
                          paddingTop: previewPetActive
                            ? `${Math.max(20, Math.round(previewPetSizePx * 0.72))}px`
                            : '14px',
                          paddingBottom: '14px',
                          backgroundImage:
                            'radial-gradient(var(--fp-border-strong) 1px, transparent 1px), radial-gradient(ellipse 75% 85% at 22% 18%, var(--fp-wc-1), transparent 72%), radial-gradient(ellipse 70% 80% at 82% 85%, var(--fp-wc-2), transparent 70%)',
                          backgroundSize: '14px 14px, 100% 100%, 100% 100%',
                          backgroundColor: 'var(--fp-card-subtle)',
                        }}
                      >
                        {previewStageMode === 'dnd' ? (
                          <div
                            className="h-[18px] rounded-full glass-capsule fp-dnd-barrier-bar flex items-center justify-between gap-2 px-2.5 transition-[width] duration-200"
                            style={{
                              width: `min(100%, ${previewDims.w}px)`,
                              borderColor: 'var(--fp-amber-border, rgba(217,119,6,0.68))',
                              backgroundColor: 'rgba(245, 158, 11, 0.20)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: '#d97706' }}
                                aria-hidden="true"
                              />
                              <span className="text-[9.5px] font-medium text-[var(--fp-text-2)] truncate leading-none">
                                {isZh ? '勿扰中' : 'DND'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#d97706] animate-pulse"
                                aria-hidden="true"
                              />
                              <span className="text-[9px] text-[var(--fp-text-3)]">
                                {capsuleDndAutoFullscreen
                                  ? isZh
                                    ? '全屏自动切换'
                                    : 'Auto on fullscreen'
                                  : isZh
                                    ? '待确认提醒灯'
                                    : 'Approval dot'}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="relative shrink-0 overflow-visible transition-[width] duration-200"
                            style={{ width: `min(100%, ${previewDims.w}px)` }}
                          >
                            {previewPetActive && (
                              <div className="pointer-events-none absolute inset-0 overflow-visible z-20">
                                <CapsuleCornerPet
                                  variant={previewPetVariant}
                                  mood={previewStageMode === 'edge_peek' ? 'ai_waiting' : 'focusing'}
                                  locale={locale}
                                  size={previewPetSizePx}
                                  accessory={previewPetAccessory}
                                  dockEdge="top"
                                  reduceMotion={Boolean(appearancePrefsSnap.reduceMotion)}
                                />
                              </div>
                            )}
                            <div
                              ref={previewSurfaceRef}
                              onPointerEnter={() => setPreviewHovered(true)}
                              onPointerLeave={() => {
                                setPreviewHovered(false);
                                hudStore.setCapsulePointer(0.5, 0.5, false);
                              }}
                              onPointerMove={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width > 0 && rect.height > 0) {
                                  hudStore.setCapsulePointer(
                                    (e.clientX - rect.left) / rect.width,
                                    (e.clientY - rect.top) / rect.height,
                                    true,
                                  );
                                }
                              }}
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                if (rect.width > 0 && rect.height > 0) {
                                  hudStore.triggerCapsuleRipple(
                                    (e.clientX - rect.left) / rect.width,
                                    (e.clientY - rect.top) / rect.height,
                                    0.52,
                                    'tap',
                                  );
                                }
                              }}
                              title={
                                isZh
                                  ? '滑动体验折光与 3D 倾角，点击试玩水波涟漪'
                                  : 'Hover for optics & 3D tilt, click for ripples'
                              }
                              className={`relative z-10 overflow-hidden rounded-[13px] glass-capsule fp-capsule-liquid fp-capsule-aurora ${
                                previewStageMode === 'edge_peek'
                                  ? 'fp-capsule-aurora-amber fp-peek-care-glow'
                                  : 'fp-capsule-aurora-accent'
                              } ${previewHovered ? 'glass-capsule-hovered' : ''} ${previewDims.px} ${
                                capsuleTimelineEnabled
                                  ? settings.capsuleSize === 'compact'
                                    ? 'pb-[7px]'
                                    : 'pb-[9px]'
                                  : ''
                              } flex items-center justify-between gap-2 w-full cursor-pointer transition-[height] duration-200`}
                              style={
                                {
                                  height: `${previewDims.h}px`,
                                  '--capsule-opacity': String(capsuleOpacity),
                                  borderColor:
                                    previewStageMode === 'edge_peek'
                                      ? 'var(--fp-amber-border)'
                                      : undefined,
                                } as React.CSSProperties
                              }
                            >
                              <LiquidCapsuleCanvas
                                priority={previewStageMode === 'edge_peek' ? 'P1' : 'P2'}
                                progress={capsuleTimelineEnabled ? 0.56 : 0.62}
                                reduceMotion={Boolean(appearancePrefsSnap.reduceMotion)}
                                bloom={1.15}
                                styleId={capsuleStyle}
                                hovered={previewHovered}
                                soundReactive={capsuleSoundReactive}
                                sampleSoundSignal={samplePreviewSoundSignal}
                                surfaceOpacity={Math.max(0.28, Math.min(0.96, capsuleOpacity + 0.1))}
                              />
                              <div
                                ref={previewContentRef}
                                key={showingSecondTask ? 'sample-2' : 'sample-1'}
                                className={`relative z-[2] flex items-center gap-2 min-w-0 flex-1 ${
                                  capsuleAutoCarousel && !appearancePrefsSnap.reduceMotion
                                    ? 'fp-carousel-blur-up'
                                    : ''
                                }`}
                              >
                                <span
                                  className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                                    appearancePrefsSnap.reduceMotion ? '' : 'animate-pulse'
                                  }`}
                                  style={{
                                    backgroundColor:
                                      previewStageMode === 'edge_peek'
                                        ? 'var(--fp-amber)'
                                        : 'var(--fp-emerald)',
                                    boxShadow:
                                      previewStageMode === 'edge_peek'
                                        ? '0 0 6px var(--fp-amber-soft, rgba(245, 158, 11, 0.45))'
                                        : '0 0 6px var(--fp-emerald-soft, rgba(16, 185, 129, 0.45))',
                                  }}
                                  aria-hidden="true"
                                />
                                <span
                                  className={`${previewDims.text} font-medium truncate`}
                                  style={{ color: 'var(--fp-text)' }}
                                >
                                  {previewTitle}
                                </span>
                              </div>
                              <div className="relative z-[2] shrink-0 flex items-center gap-1">
                                {capsuleAutoCarousel && (
                                  <span
                                    className="rounded-full px-1.5 py-0.5 text-[9px] font-mono tabular-nums leading-none"
                                    style={{
                                      backgroundColor: 'var(--fp-card-subtle)',
                                      color: 'var(--fp-text-2)',
                                      border: '1px solid var(--fp-border)',
                                    }}
                                  >
                                    {showingSecondTask ? '2/2' : '1/2'}
                                  </span>
                                )}
                                <span
                                  className="rounded-full px-2 py-[3px] text-[9.5px] font-mono tabular-nums leading-none fp-capsule-timer-chip-active"
                                  style={{
                                    backgroundColor:
                                      previewStageMode === 'edge_peek'
                                        ? 'var(--fp-amber-soft)'
                                        : 'var(--fp-accent-soft)',
                                    color:
                                      previewStageMode === 'edge_peek'
                                        ? 'var(--fp-amber)'
                                        : 'var(--fp-accent)',
                                    borderColor:
                                      previewStageMode === 'edge_peek'
                                        ? 'var(--fp-amber-border)'
                                        : undefined,
                                  }}
                                >
                                  {previewStageMode === 'edge_peek'
                                    ? isZh
                                      ? '轻探'
                                      : 'Peek'
                                    : '18:24'}
                                </span>
                              </div>

                              {/* Live Bottom Day Timeline Rail synced with real FocusCapsule optics */}
                              {capsuleTimelineEnabled && (
                                <div
                                  className="pointer-events-none absolute inset-x-0 bottom-[1px] h-[11px] px-3 flex items-center z-20"
                                  aria-hidden="true"
                                >
                                  <div
                                    className="relative flex-1 h-[3px] rounded-full overflow-visible"
                                    style={{
                                      backgroundColor: appearancePrefsSnap.reduceMotion
                                        ? 'var(--fp-capsule-tl-track)'
                                        : 'transparent',
                                    }}
                                  >
                                    {appearancePrefsSnap.reduceMotion && (
                                      <div
                                        className="absolute left-0 top-0 bottom-0 rounded-full"
                                        style={{
                                          width: '56%',
                                          backgroundImage: 'var(--fp-capsule-tl-fill)',
                                          opacity: 0.95,
                                          boxShadow: 'var(--fp-capsule-tl-glow)',
                                        }}
                                      />
                                    )}
                                    {[25, 50, 75].map((pct) => (
                                      <span
                                        key={`prev-grid-${pct}`}
                                        className="absolute top-0 bottom-0 w-[1px] opacity-45"
                                        style={{ left: `${pct}%`, backgroundColor: 'var(--fp-text-2)' }}
                                      />
                                    ))}
                                    {[22, 56, 78].map((pct, i) => (
                                      <span
                                        key={`prev-tick-${pct}`}
                                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full ${
                                          i === 1 ? 'w-[7px] h-[7px] border-[1.5px]' : 'w-[2px] h-[5.5px] opacity-90'
                                        }`}
                                        style={
                                          i === 1
                                            ? {
                                                left: `${pct}%`,
                                                backgroundColor: '#ffffff',
                                                borderColor: 'var(--fp-accent)',
                                                boxShadow: 'var(--fp-capsule-orb-shadow)',
                                              }
                                            : {
                                                left: `${pct}%`,
                                                backgroundColor:
                                                  'color-mix(in srgb, var(--fp-accent) 78%, var(--fp-text-2))',
                                                boxShadow: '0 0 4px rgba(0,0,0,0.22)',
                                              }
                                        }
                                      />
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Opacity Slider directly under preview */}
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

                      {/* Active Feature Chips */}
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {previewFeatureBadges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded-md border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] px-1.5 py-0.5 text-[9.5px] text-[var(--fp-text-2)] leading-none"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>

                      {capsulePreviewStatus && (
                        <div className="text-[11px] text-[var(--fp-accent)]">
                          {capsulePreviewStatus === 'edge_peek'
                            ? isZh
                              ? '已在屏幕贴边位置演示 5 秒轻探（不抢焦点）'
                              : 'Previewing 5s edge peek (no focus steal)'
                            : isZh
                              ? `已在桌面真实位置预览（${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%），3 秒后自动收回`
                              : `Previewing at real position (${activeSizeSpec.hint}px · ${Math.round(capsuleOpacity * 100)}%), auto-hides in 3s`}
                        </div>
                      )}
                    </section>
                  );
                })()}

                {/* Size & Optical Material */}
                <section
                  data-setting-id="sec-capsule-size"
                  className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-[var(--fp-text)]">
                        {isZh ? '胶囊尺寸' : 'Capsule Size'}
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--fp-accent)]">
                        {activeSizeSpec.hint}
                      </span>
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5 shrink-0">
                      {CAPSULE_SIZE_OPTIONS.map((opt) => {
                        const active = settings.capsuleSize === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              updateField('capsuleSize', opt.value);
                              setPreviewStageMode('focus');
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
                  </div>

                  {/* v0.3 Capsule Optical Material Picker (4 orthogonal WebGL styles) */}
                  <div
                    data-setting-id="sec-capsule-optics-style"
                    className="pt-2 border-t border-[var(--fp-border)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--fp-text)]">
                        {isZh ? '胶囊光学与色板预设' : 'Capsule Optics & Theme Preset'}
                      </span>
                      <span className="text-[10.5px] text-[var(--fp-text-3)]">
                        {isZh ? '联动主面板与着色器' : 'Synced with panel & shader'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {THEME_PRESETS.map((opt) => {
                        const active = themePreset === opt.id;
                        const swatchBg =
                          opt.id === 'mist'
                            ? 'linear-gradient(120deg, #F9F7F2 0%, #B26140 52%, #1E5F52 100%)'
                            : opt.id === 'neon'
                              ? 'linear-gradient(120deg, #0F1216 0%, #3F6CC3 54%, #6DD3AF 100%)'
                              : 'linear-gradient(120deg, #0E1516 0%, #176969 52%, #66C6BD 100%)';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setThemePreset(opt.id);
                              setCapsuleStyle(opt.capsuleStyle);
                              setPreviewStageMode('focus');
                              saveAppearancePrefs({ preset: opt.id });
                              hudStore.triggerCapsuleRipple(0.5, 0.5, 0.48, 'tap');
                            }}
                            className={`text-left rounded-lg border p-2 transition-colors ${
                              active
                                ? 'bg-[var(--fp-accent-soft)] border-[var(--fp-accent-border)]'
                                : 'bg-[var(--fp-card-subtle)] border-[var(--fp-border)] hover:border-[var(--fp-border-strong)]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/30"
                                style={{ background: swatchBg }}
                              />
                              <span className="text-[11px] font-medium text-[var(--fp-text)] truncate">
                                {isZh ? opt.nameZh : opt.nameEn}
                              </span>
                            </div>
                            <div className="mt-1 text-[9.5px] leading-snug text-[var(--fp-text-3)] line-clamp-1">
                              {isZh ? opt.schemeZh.replace(/^方案 [A-C] · /, '') : opt.schemeEn.replace(/^Scheme [A-C] · /, '')}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Unified Edge Auto-Hide & Periodic Edge Peek (deduplicated) */}
                <section
                  data-setting-id="sec-edge-hide"
                  className="space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5"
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
                          onChange={(v) => {
                            updateField('capsuleEdgePeek', v);
                            if (v) setPreviewStageMode('edge_peek');
                          }}
                        />
                      </div>

                      {settings.capsuleEdgePeek !== false && (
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
                                    onClick={() => {
                                      updateField('capsuleEdgePeekIntervalMin', mins);
                                      setPreviewStageMode('edge_peek');
                                    }}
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
                              onClick={() => {
                                setPreviewStageMode('edge_peek');
                                triggerRealCapsulePreview('edge_peek');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--fp-accent)] hover:opacity-90 shrink-0"
                            >
                              <Eye className="w-3 h-3" />
                              <span>{isZh ? '预览' : 'Preview'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Collapsible Advanced Capsule Options (all linked live to the top preview) */}
                <section className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={capsuleAdvancedOpen}
                    onClick={() => setCapsuleAdvancedOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
                      {capsuleAdvancedOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                      )}
                      <span>{isZh ? '交互与显示细节' : 'Interaction & Display Details'}</span>
                    </span>
                    <span className="text-[10.5px] text-[var(--fp-text-3)] shrink-0">
                      {isZh ? '轮播 / 3D 倾角 / 时间轴 / 勿扰' : 'Carousel / Tilt / Timeline / DND'}
                    </span>
                  </button>
                  {capsuleAdvancedOpen && (
                    <div className="px-2.5 pb-2.5 pt-2 border-t border-[var(--fp-border)] space-y-2.5">
                      <div className={`flex items-center justify-between gap-2 ${reduceMotion ? 'opacity-65' : ''}`}>
                        <div className="min-w-0">
                          <div className="text-[var(--fp-text)]">
                            {isZh ? '多任务自动轮播' : 'Multi-Task Auto-Carousel'}
                          </div>
                          <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                            {reduceMotion
                              ? isZh
                                ? '已开启「外观 → 减少动效」，自动轮播暂不生效'
                                : 'Paused while Reduce Motion is enabled in Appearance'
                              : isZh
                                ? '多个专注任务每 6 秒柔和轮播，鼠标悬停自动暂停'
                                : 'Rotate multiple focused tasks every 6s; pauses on hover'}
                          </div>
                        </div>
                        <GlassToggle
                          checked={capsuleAutoCarousel}
                          disabled={reduceMotion}
                          ariaLabel={isZh ? '多任务自动轮播' : 'Multi-Task Auto-Carousel'}
                          onChange={(v) => {
                            setCapsuleAutoCarousel(v);
                            setPreviewStageMode('focus');
                            saveAppearancePrefs({ capsuleAutoCarousel: v });
                          }}
                        />
                      </div>

                      <div className={`pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2 ${reduceMotion ? 'opacity-65' : ''}`}>
                        <div className="min-w-0">
                          <div className="text-[var(--fp-text)]">
                            {isZh ? '3D 悬停微倾斜' : '3D Hover Micro-Tilt'}
                          </div>
                          <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                            {reduceMotion
                              ? isZh
                                ? '已开启「外观 → 减少动效」，3D 微倾斜暂不生效'
                                : 'Paused while Reduce Motion is enabled in Appearance'
                              : isZh
                                ? '悬停时呈现克制水晶立体倾角与微视差，拖拽或展开抽屉时自动归零'
                                : 'Subtle 3D crystal tilt on hover; auto-zeros while dragging or expanded'}
                          </div>
                        </div>
                        <GlassToggle
                          checked={capsuleTiltEnabled}
                          disabled={reduceMotion}
                          ariaLabel={isZh ? '3D 悬停微倾斜' : '3D Hover Micro-Tilt'}
                          onChange={(v) => {
                            setCapsuleTiltEnabled(v);
                            setPreviewStageMode('focus');
                            saveAppearancePrefs({ capsuleTiltEnabled: v });
                          }}
                        />
                      </div>

                      <div className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[var(--fp-text)]">
                            {isZh ? '白噪音光学联动' : 'Ambient Audio Optics'}
                          </div>
                          <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                            {isZh
                              ? '开启雨声/溪流/森林白噪音时，胶囊实时呈现微雨滴、水流漂移与斑驳光呼吸'
                              : 'Sync capsule optics with rain, stream, and forest ambient audio'}
                          </div>
                        </div>
                        <GlassToggle
                          checked={capsuleSoundReactive}
                          ariaLabel={isZh ? '白噪音光学联动' : 'Ambient Audio Optics'}
                          onChange={(v) => {
                            setCapsuleSoundReactive(v);
                            setPreviewStageMode('focus');
                            saveAppearancePrefs({ capsuleSoundReactive: v });
                          }}
                        />
                      </div>

                      {/* #46: Timeline edge & DND barrier */}
                      <div
                        data-setting-id="sec-capsule-timeline-dnd"
                        className="pt-2 border-t border-[var(--fp-border)] space-y-2.5"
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
                              setPreviewStageMode('focus');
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
                                ? '开启投屏免打扰时，胶囊缩为极简细灯条而非完全隐藏，仅透出待确认提示'
                                : 'Shrink capsule to a slim light bar during DND instead of hiding completely'}
                            </div>
                          </div>
                          <GlassToggle
                            checked={capsuleDndBarrierEnabled}
                            ariaLabel={isZh ? '勿扰结界灯条' : 'DND Barrier Light Bar'}
                            onChange={(v) => {
                              setCapsuleDndBarrierEnabled(v);
                              saveAppearancePrefs({
                                capsuleDndBarrierEnabled: v,
                                ...(!v ? { capsuleDndAutoFullscreen: false } : {}),
                              });
                              if (!v) setCapsuleDndAutoFullscreen(false);
                              if (v) setPreviewStageMode('dnd');
                            }}
                          />
                        </div>
                      </div>

                      {IS_MAC_PLATFORM && (() => {
                        const fullscreenPolicy: 'always_show' | 'auto_dnd' | 'hide' = !settings.capsuleShowOverFullscreen
                          ? 'hide'
                          : capsuleDndAutoFullscreen && capsuleDndBarrierEnabled
                            ? 'auto_dnd'
                            : 'always_show';
                        const policyOptions: Array<{
                          id: 'always_show' | 'auto_dnd' | 'hide';
                          labelZh: string;
                          labelEn: string;
                        }> = [
                          { id: 'always_show', labelZh: '正常悬浮', labelEn: 'Float' },
                          { id: 'auto_dnd', labelZh: '自动勿扰灯条', labelEn: 'Auto DND Bar' },
                          { id: 'hide', labelZh: '全屏隐藏', labelEn: 'Hide' },
                        ];
                        return (
                          <div className="pt-2 border-t border-[var(--fp-border)] space-y-1.5">
                            <div className="min-w-0">
                              <div className="text-[var(--fp-text)]">
                                {isZh ? '全屏应用时的行为' : 'Fullscreen App Behavior'}
                              </div>
                              <div className="text-[11px] text-[var(--fp-text-3)] leading-snug">
                                {isZh
                                  ? '当其他应用进入全屏（视频、演示、IDE）时胶囊的呈现策略（仅 macOS）'
                                  : 'How the capsule behaves when another app enters fullscreen (macOS)'}
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--fp-border-strong)] bg-[var(--fp-card-subtle)] p-0.5">
                              {policyOptions.map((opt) => {
                                const active = fullscreenPolicy === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      if (opt.id === 'always_show') {
                                        updateField('capsuleShowOverFullscreen', true);
                                        setCapsuleDndAutoFullscreen(false);
                                        saveAppearancePrefs({ capsuleDndAutoFullscreen: false });
                                        setPreviewStageMode('focus');
                                      } else if (opt.id === 'auto_dnd') {
                                        updateField('capsuleShowOverFullscreen', true);
                                        setCapsuleDndBarrierEnabled(true);
                                        setCapsuleDndAutoFullscreen(true);
                                        saveAppearancePrefs({
                                          capsuleDndBarrierEnabled: true,
                                          capsuleDndAutoFullscreen: true,
                                        });
                                        setPreviewStageMode('dnd');
                                      } else {
                                        updateField('capsuleShowOverFullscreen', false);
                                        setCapsuleDndAutoFullscreen(false);
                                        saveAppearancePrefs({ capsuleDndAutoFullscreen: false });
                                      }
                                    }}
                                    className={`rounded-md px-1.5 py-1 text-[11px] whitespace-nowrap transition-colors ${
                                      active
                                        ? 'bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] border border-[var(--fp-accent-border)] font-medium'
                                        : 'text-[var(--fp-text-2)] hover:text-[var(--fp-text)] border border-transparent'
                                    }`}
                                  >
                                    {isZh ? opt.labelZh : opt.labelEn}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* 3. 提醒与勿扰 */}
            {activePage === 'reminders' && (
              <>
                {/* Live DND / Mute Status Strip (quick controls live in main header Ambient panel) */}
                <section
                  data-setting-id="sec-dnd-status"
                  className="rounded-xl bg-[var(--fp-card-subtle)] border border-[var(--fp-border)] px-2.5 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MonitorOff
                        className="w-3.5 h-3.5 shrink-0"
                        style={{
                          color: presentationDnd
                            ? 'var(--fp-amber)'
                            : muteInfo.active
                              ? 'var(--fp-rose)'
                              : 'var(--fp-text-3)',
                        }}
                      />
                      <span className="text-[11.5px] font-medium text-[var(--fp-text)] truncate">
                        {presentationDnd
                          ? isZh
                            ? '投屏免打扰已开启'
                            : 'Presentation DND Active'
                          : muteInfo.active
                            ? `${isZh ? '临时静音' : 'Muted'} · ${muteInfo.label}`
                            : isZh
                              ? '提醒正常运行中'
                              : 'Alerts Active'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {presentationDnd && onTogglePresentationDnd && (
                        <button
                          type="button"
                          onClick={() => onTogglePresentationDnd()}
                          className="rounded-md border border-[var(--fp-amber-border)] bg-[var(--fp-amber-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-amber)] hover:opacity-90"
                        >
                          {isZh ? '退出勿扰' : 'Exit DND'}
                        </button>
                      )}
                      {muteInfo.active && (
                        <button
                          type="button"
                          onClick={() => applyMute('off')}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] hover:opacity-90"
                        >
                          <BellOff className="w-2.5 h-2.5" />
                          {s.unmuteBtn}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-[10.5px] text-[var(--fp-text-3)] leading-snug">
                    {isZh
                      ? '「投屏免打扰」与「临时静音」快捷开关已统一收口至主面板顶栏「专注氛围」'
                      : 'Presentation DND & Temporary Mute quick switches live in the top header Ambient menu'}
                  </div>
                </section>

                {/* Persistent Alert Preferences */}
                <section
                  data-setting-id="sec-alert-persistent"
                  className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--fp-text)]">{s.soundLabel}</div>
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
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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
              </>
            )}

            {/* 4. AI 协作小队 */}
            {activePage === 'ai' && (
              <>
                <section
                  data-setting-id="sec-ai-master"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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
                  className={`rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden`}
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

                      {/* Manual IDE MCP Config + HTTP Token + curl (collapsed by default to avoid duplicating auto-probe above) */}
                      <div className="pt-2 border-t border-[var(--fp-border)] space-y-2">
                        <button
                          type="button"
                          aria-expanded={aiManualSnippetOpen}
                          onClick={() => setAiManualSnippetOpen((o) => !o)}
                          className="w-full flex items-center justify-between gap-2 text-left text-[11.5px] font-medium text-[var(--fp-text-2)] hover:text-[var(--fp-text)] transition-colors"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {aiManualSnippetOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                            )}
                            <span>
                              {isZh ? '手动配置片段与 HTTP Token' : 'Manual MCP Snippets & HTTP Token'}
                            </span>
                          </span>
                          <span className="text-[10px] text-[var(--fp-text-3)] font-mono">
                            JSON / curl
                          </span>
                        </button>
                        {aiManualSnippetOpen && (
                          <div className="space-y-2.5 pt-1">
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

                          </div>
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
            {activePage === 'general' && (
              <>
                <section
                  data-setting-id="sec-general-prefs"
                  className={`space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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

                  <div
                    data-setting-id="sec-capture-assist"
                    className="pt-2 border-t border-[var(--fp-border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[var(--fp-text)]">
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
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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

                {/* Collapsible Data Export & Backup */}
                <section
                  data-setting-id="sec-data-backup"
                  className="rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={dataBackupOpen}
                    onClick={() => setDataBackupOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 p-2.5 text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[var(--fp-text)] font-medium">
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

                  {/* Batch Paste Import sub-section inside Data & Backup */}
                  <div data-setting-id="sec-batch-import" className="pt-2 border-t border-[var(--fp-border)] space-y-2">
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
                          {isZh ? '批量粘贴导入（文本 / Markdown / CSV）' : 'Batch Paste Import (Text / Markdown / CSV)'}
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
                  </div>
                  </div>
                  )}
                </section>

                {/* Global Reset All Settings (#39) */}
                <section
                  data-setting-id="sec-reset-all"
                  className={`space-y-2 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5`}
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

                <div className="flex items-center justify-between px-1.5 pt-1 text-[11px] text-[var(--fp-text-3)]">
                  <span data-testid="settings-build-info" className="font-mono">
                    {BUILD_INFO.label}
                  </span>
                  {onOpenQuickGuide && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        onOpenQuickGuide();
                      }}
                      className="text-[11px] font-medium hover:underline"
                      style={{ color: 'var(--fp-accent)' }}
                    >
                      {isZh ? '使用引导' : 'Quick Guide'}
                    </button>
                  )}
                </div>
              </>
            )}
        </>
      </div>
    </div>
  );
};
