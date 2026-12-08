import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BellOff,
  BellRing,
  Check,
  Database,
  Download,
  Eye,
  Keyboard,
  Minus,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackupStatus,
  CapsuleSize,
  PeriodicReminder,
  ReminderPosition,
  Settings,
} from '../types';
import { api } from '../lib/api';
import { isRemindersMuted } from '../lib/reminders';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutString,
  formatShortcutDisplay,
} from '../lib/shortcuts';

interface SettingsDrawerProps {
  settings: Settings;
  backupStatus: BackupStatus;
  logicalToday: string;
  onSaveSettings: (next: Settings) => Promise<void>;
  onClose: () => void;
  onImported: () => Promise<void>;
  onPreviewPeriodic: () => void;
  onPreviewTaskAlert: () => void;
}

type SettingsTab = 'appearance' | 'reminders' | 'shortcuts' | 'general';
type ShortcutSlot = 'quickCapture' | 'clickThrough' | 'toggleMode';

const TABS: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
  { id: 'appearance', label: '外观', icon: <Sparkles className="w-3 h-3" /> },
  { id: 'reminders', label: '提醒', icon: <BellRing className="w-3 h-3" /> },
  { id: 'shortcuts', label: '快捷键', icon: <Keyboard className="w-3 h-3" /> },
  { id: 'general', label: '通用', icon: <Sliders className="w-3 h-3" /> },
];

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
    label: '紧凑',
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
    label: '标准',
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
    label: '宽大',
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

const REMINDER_POS_OPTIONS: Array<{ value: ReminderPosition; label: string }> = [
  { value: 'top-right', label: '右上角' },
  { value: 'top-left', label: '左上角' },
  { value: 'top-center', label: '顶部居中' },
  { value: 'bottom-right', label: '右下角' },
  { value: 'bottom-left', label: '左下角' },
  { value: 'custom', label: '自定义(拖拽)' },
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
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
      checked
        ? 'border-sky-400/50 bg-sky-400/30'
        : 'border-white/15 bg-[#1e2430]/75'
    }`}
  >
    <span
      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
        checked
          ? 'translate-x-[18px] bg-sky-200 shadow-[0_0_6px_rgba(125,211,252,0.7)]'
          : 'translate-x-[3px] bg-slate-400'
      }`}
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
    className={`w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
      checked
        ? 'bg-sky-400/30 border-sky-300/70'
        : 'border-slate-300/40 bg-white/5 hover:border-sky-300/70'
    }`}
  >
    {checked && <Check className="w-2.5 h-2.5 text-sky-100" />}
  </button>
);

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  backupStatus,
  logicalToday,
  onSaveSettings,
  onClose,
  onImported,
  onPreviewPeriodic,
  onPreviewTaskAlert,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [notice, setNotice] = useState<string | null>(null);
  const [recordingSlot, setRecordingSlot] = useState<ShortcutSlot | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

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
          msg: `已更新快捷键为 ${formatShortcutDisplay(nextShortcut)}`,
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
  }, [recordingSlot, settings, onSaveSettings]);

  const handleResetShortcuts = async () => {
    try {
      const updated = await api.updateShortcuts(
        DEFAULT_SHORTCUTS.quickCapture,
        DEFAULT_SHORTCUTS.clickThrough,
        DEFAULT_SHORTCUTS.toggleMode,
      );
      await onSaveSettings(updated);
      setRecordingSlot(null);
      setShortcutFeedback({ ok: true, msg: '已恢复默认全局快捷键' });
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
      setNotice(`已导出到 ${path}`);
    }
  };

  const handleImport = async () => {
    const count = await api.importFromFile();
    if (count > 0) {
      setNotice(`已导入 ${count} 条任务`);
      await onImported();
    }
  };

  const handleResetSize = async () => {
    const updated = await api.resetPanelSize();
    await onSaveSettings(updated);
    setNotice('已恢复默认窗口尺寸 (420×660)');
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
      title: '喝水休息一下',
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
    { slot: 'quickCapture', label: '极速录入浮窗', value: settings.shortcutQuickCapture },
    { slot: 'clickThrough', label: '鼠标穿透锁定', value: settings.shortcutClickThrough },
    { slot: 'toggleMode', label: '切换面板 / 胶囊', value: settings.shortcutToggleMode },
  ];

  const capsuleOpacity = settings.capsuleOpacity ?? 0.72;
  const activeSizeSpec =
    CAPSULE_SIZE_OPTIONS.find((o) => o.value === settings.capsuleSize) ?? CAPSULE_SIZE_OPTIONS[1];
  const activeSizeHint = activeSizeSpec.hint;

  return (
    <div className="flex-1 flex flex-col min-h-0 fp-surface-enter">
      {/* Header + 4-Tab Bar */}
      <div className="space-y-2 pb-2.5 border-b border-white/10 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition-colors"
              title="返回任务列表"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display text-sm font-semibold text-slate-50">偏好设置</h2>
          </div>
          <span className="text-[10.5px] font-mono text-slate-400">
            {backupStatus.dbOk ? 'SQLite 正常' : 'SQLite 异常'}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="设置分类"
          className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-[#1e2430]/70 p-1"
        >
          {TABS.map((tab) => {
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
                    ? 'bg-sky-400/20 text-sky-100 border border-sky-400/40 shadow-sm'
                    : 'text-slate-300 hover:text-slate-100 hover:bg-white/5 border border-transparent'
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
            <section className="space-y-3 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-200">面板透明度</span>
                  <span className="font-mono tabular-nums text-sky-200">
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

              <div className="pt-2 border-t border-white/10">
                <div className="flex justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-200">时间胶囊透明度</span>
                    <span className="text-[10px] text-slate-400">悬停自动轻微提亮</span>
                  </div>
                  <span className="font-mono tabular-nums text-sky-200">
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

              <div className="pt-2 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-200">时间胶囊尺寸</span>
                    <span className="ml-1.5 font-mono text-[10px] text-sky-200/80">
                      {activeSizeHint}
                    </span>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-white/15 bg-[#1e2430]/75 p-0.5">
                    {CAPSULE_SIZE_OPTIONS.map((opt) => {
                      const active = settings.capsuleSize === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateField('capsuleSize', opt.value)}
                          className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                            active
                              ? 'bg-sky-400/25 text-sky-100 border border-sky-400/40'
                              : 'text-slate-300 hover:text-slate-100 border border-transparent'
                          }`}
                          title={opt.hint}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 1:1 Real-Size Capsule Live Preview */}
                <div
                  className="rounded-xl border border-white/10 px-2.5 py-3 overflow-x-auto fp-scroll"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 20% 25%, rgba(56, 189, 248, 0.22), transparent 55%), radial-gradient(circle at 80% 75%, rgba(148, 163, 184, 0.18), transparent 55%), linear-gradient(135deg, rgba(20, 25, 35, 0.9), rgba(32, 39, 52, 0.85))',
                  }}
                >
                  <div className="flex flex-col items-center gap-2 min-w-max">
                    <div
                      className={`glass-capsule rounded-full flex items-center justify-between gap-2 select-none ${activeSizeSpec.pillHeightClass} ${activeSizeSpec.pxClass}`}
                      style={{
                        width: `${activeSizeSpec.width}px`,
                        backgroundColor: `rgba(52, 58, 70, ${capsuleOpacity})`,
                      }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span
                          className={`rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)] shrink-0 ${activeSizeSpec.dotClass}`}
                        />
                        <span
                          className={`shrink-0 font-medium text-sky-200/90 ${activeSizeSpec.statusClass}`}
                        >
                          专注
                        </span>
                        <span
                          className={`truncate font-medium text-slate-50 ${activeSizeSpec.titleClass}`}
                        >
                          完成核心接口联调
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded-full bg-white/10 px-1.5 py-0.2 font-mono tabular-nums text-slate-200 ${activeSizeSpec.metaClass}`}
                        >
                          2/3
                        </span>
                        {settings.showCapsuleTimer && (
                          <span
                            className={`font-mono tabular-nums text-sky-200 ${activeSizeSpec.metaClass}`}
                          >
                            18:45
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      1:1 实时预览 · {activeSizeSpec.hint}px · 透明度 {Math.round(capsuleOpacity * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-slate-200">胶囊显示专注计时</div>
                  <div className="text-[10.5px] text-slate-400">
                    有预估显示倒计时，无预估显示正计时
                  </div>
                </div>
                <GlassToggle
                  checked={settings.showCapsuleTimer}
                  onChange={(v) => updateField('showCapsuleTimer', v)}
                />
              </div>

              {IS_MAC_PLATFORM && (
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-200">全屏应用上方显示（macOS）</div>
                    <div className="text-[10.5px] text-slate-400">
                      含时间胶囊、极速录入与独立提醒浮窗
                    </div>
                  </div>
                  <GlassToggle
                    checked={settings.capsuleShowOverFullscreen}
                    onChange={(v) => updateField('capsuleShowOverFullscreen', v)}
                  />
                </div>
              )}

              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <div>
                  <div className="text-slate-200">主面板尺寸</div>
                  <div className="text-[10.5px] text-slate-400">拖拽边缘可自由调整并记忆</div>
                </div>
                <button
                  type="button"
                  onClick={handleResetSize}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <RotateCcw className="w-3 h-3" />
                  恢复 420×660
                </button>
              </div>
            </section>

            {notice && <div className="text-[11px] text-sky-200 px-1 break-all">{notice}</div>}
          </>
        )}

        {activeTab === 'reminders' && (
          <>
            <section className="space-y-2.5 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-slate-200 font-medium">提醒与免打扰</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-mono ${
                      muted
                        ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                        : 'bg-sky-400/15 border border-sky-400/35 text-sky-200'
                    }`}
                  >
                    {settings.remindersMuted
                      ? '持续屏蔽'
                      : muted && muteUntilLabel
                        ? `静音至 ${muteUntilLabel}`
                        : '已开启'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">提示音</span>
                  <GlassToggle
                    checked={settings.soundEnabled}
                    onChange={(v) => updateField('soundEnabled', v)}
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1.5 border-t border-white/10">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">浮窗位置</span>
                  {settings.reminderPosition === 'custom' &&
                    settings.reminderX !== null &&
                    settings.reminderY !== null && (
                      <span className="font-mono text-[10px] text-sky-200/85">
                        ({settings.reminderX}, {settings.reminderY})
                      </span>
                    )}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {REMINDER_POS_OPTIONS.map((opt) => {
                    const active = settings.reminderPosition === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateField('reminderPosition', opt.value)}
                        className={`rounded-lg border px-1.5 py-1 text-[10.5px] transition-colors ${
                          active
                            ? 'border-sky-400/50 bg-sky-400/20 text-sky-100'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onPreviewPeriodic}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/15 py-1.5 text-[11px] text-sky-100 hover:bg-sky-400/25"
                >
                  <Eye className="w-3 h-3" />
                  预览定期提醒
                </button>
                <button
                  type="button"
                  onClick={onPreviewTaskAlert}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/15 py-1.5 text-[11px] text-red-100 hover:bg-red-500/25"
                >
                  <Eye className="w-3 h-3" />
                  预览任务告警
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => applyMute('1h')}
                  className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-slate-200 hover:bg-white/10"
                >
                  静音 1h
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('2h')}
                  className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-slate-200 hover:bg-white/10"
                >
                  静音 2h
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('today')}
                  className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-slate-200 hover:bg-white/10"
                >
                  今日屏蔽
                </button>
                <button
                  type="button"
                  onClick={() => applyMute('forever')}
                  className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] text-slate-200 hover:bg-white/10"
                >
                  持续屏蔽
                </button>
                {muted && (
                  <button
                    type="button"
                    onClick={() => applyMute('off')}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-400/45 bg-sky-400/20 px-2 py-1 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/30"
                  >
                    <BellOff className="w-3 h-3" />
                    恢复提醒
                  </button>
                )}
              </div>
            </section>

            <section className="space-y-2 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-slate-200 font-medium">定期休息提醒</span>
                  <span className="ml-1.5 text-[10.5px] text-slate-400">仅悬浮轻提示</span>
                </div>
                <button
                  type="button"
                  onClick={handleAddReminder}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[11px] text-sky-100 hover:bg-sky-400/25"
                >
                  <Plus className="w-3 h-3" />
                  新增
                </button>
              </div>

              {settings.periodicReminders.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-1">暂无定期提醒规则</div>
              ) : (
                <div className="space-y-2">
                  {settings.periodicReminders.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-xl border border-white/10 bg-[#303745]/60 p-2 space-y-1.5"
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
                          className="flex-1 min-w-0 bg-transparent text-xs text-slate-100 border-b border-white/10 pb-0.5 focus:border-sky-400/50 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteReminder(rule.id)}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 shrink-0 transition-colors"
                          title="删除规则"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 flex-wrap text-[11px] text-slate-300 font-mono">
                        <div className="inline-flex items-center gap-1">
                          <span>每</span>
                          <div className="inline-flex items-center rounded-lg border border-white/15 bg-[#282E3A]/85 overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                updateReminder(rule.id, {
                                  intervalMin: Math.max(5, rule.intervalMin - 5),
                                })
                              }
                              className="p-1 text-slate-300 hover:bg-white/10"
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
                              className="fp-no-spinner w-8 bg-transparent py-0.5 text-center text-sky-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateReminder(rule.id, {
                                  intervalMin: Math.min(480, rule.intervalMin + 5),
                                })
                              }
                              className="p-1 text-slate-300 hover:bg-white/10"
                            >
                              <Plus className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <span>分</span>
                        </div>

                        <div className="inline-flex items-center gap-1">
                          <input
                            type="time"
                            value={rule.startTime}
                            onChange={(e) => updateReminder(rule.id, { startTime: e.target.value })}
                            className="rounded-lg bg-[#282E3A]/85 border border-white/15 px-1.5 py-0.5 text-slate-200 focus:border-sky-400/50 focus:outline-none"
                          />
                          <span>-</span>
                          <input
                            type="time"
                            value={rule.endTime}
                            onChange={(e) => updateReminder(rule.id, { endTime: e.target.value })}
                            className="rounded-lg bg-[#282E3A]/85 border border-white/15 px-1.5 py-0.5 text-slate-200 focus:border-sky-400/50 focus:outline-none"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            updateReminder(rule.id, { weekdaysOnly: !rule.weekdaysOnly })
                          }
                          className="inline-flex items-center gap-1.5 font-sans text-slate-200"
                        >
                          <GlassCheckbox
                            checked={rule.weekdaysOnly}
                            onChange={(v) => updateReminder(rule.id, { weekdaysOnly: v })}
                          />
                          <span>工作日</span>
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
          <section className="space-y-2.5 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-slate-200 font-medium">全局快捷键</div>
                <div className="text-[10.5px] text-slate-400">
                  点击右侧胶囊后按下新组合键（需含 Cmd/Ctrl/Alt），Esc 取消
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetShortcuts}
                className="shrink-0 inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                恢复默认
              </button>
            </div>

            <div className="space-y-2 pt-1 border-t border-white/10">
              {shortcutItems.map((item) => {
                const isRecording = recordingSlot === item.slot;
                return (
                  <div key={item.slot} className="flex items-center justify-between gap-2">
                    <span className="text-slate-200">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShortcutFeedback(null);
                        setRecordingSlot(isRecording ? null : item.slot);
                      }}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        isRecording
                          ? 'border-sky-300 bg-sky-400/25 text-sky-100 motion-safe:animate-pulse'
                          : 'border-white/15 bg-white/10 text-slate-200 hover:border-sky-400/45 hover:bg-sky-400/15'
                      }`}
                    >
                      {isRecording ? '请按下组合键...' : formatShortcutDisplay(item.value)}
                    </button>
                  </div>
                );
              })}
            </div>

            {shortcutFeedback && (
              <div
                className={`text-[11px] pt-0.5 ${
                  shortcutFeedback.ok ? 'text-sky-200' : 'text-rose-300'
                }`}
              >
                {shortcutFeedback.msg}
              </div>
            )}
          </section>
        )}

        {activeTab === 'general' && (
          <>
            <section className="space-y-3 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div>
                <div className="flex justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-200">每日容量上限</span>
                    <span className="text-[10px] text-slate-400">用于判断今日是否超载</span>
                  </div>
                  <span className="font-mono tabular-nums text-sky-200">
                    {(settings.dailyCapacityMin / 60).toFixed(1)}h
                  </span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={720}
                  step={30}
                  value={settings.dailyCapacityMin}
                  onChange={(e) => updateField('dailyCapacityMin', parseInt(e.target.value, 10))}
                  className="w-full fp-range"
                />
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <div>
                  <div className="text-slate-200">跨日结转时间点</div>
                  <div className="text-[10.5px] text-slate-400">凌晨该时刻前任务仍归属前一天</div>
                </div>
                <select
                  value={settings.rolloverHour}
                  onChange={(e) => updateField('rolloverHour', parseInt(e.target.value, 10))}
                  className="rounded-lg bg-[#373F4E]/80 border border-white/15 px-2.5 py-1 text-slate-100 font-mono focus:border-sky-400/50 focus:outline-none"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <div>
                  <div className="text-slate-200">开机自动启动</div>
                  <div className="text-[10.5px] text-slate-400">登录系统后后台静默启动</div>
                </div>
                <GlassToggle
                  checked={settings.autostartEnabled}
                  onChange={(v) => updateField('autostartEnabled', v)}
                />
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl bg-[#282E3A]/60 border border-white/10 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
                  <Database className="w-3.5 h-3.5 text-sky-300" />
                  本地 SQLite 存储
                </span>
                <span className="text-[11px] text-sky-200">
                  {backupStatus.dbOk ? '正常' : '异常'} · {backupStatus.backupCount} 份快照
                </span>
              </div>
              {backupStatus.lastBackupAt && (
                <div className="text-[11px] text-slate-400 font-mono">
                  最近快照：{backupStatus.lastBackupAt}（保留最近 7 天）
                </div>
              )}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <Download className="w-3 h-3" />
                  Markdown
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <Download className="w-3 h-3" />
                  导出 JSON
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-400/40 bg-sky-400/15 py-1.5 text-[11px] text-sky-100 hover:bg-sky-400/25"
                >
                  <Upload className="w-3 h-3" />
                  导入 JSON
                </button>
              </div>
              {notice && <div className="text-[11px] text-sky-200 break-all">{notice}</div>}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
