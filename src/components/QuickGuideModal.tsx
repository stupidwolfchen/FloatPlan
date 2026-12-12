import React, { useEffect } from 'react';
import {
  BookOpen,
  Headphones,
  MonitorOff,
  Repeat,
  Sparkles,
  Timer,
  X,
  Zap,
  RotateCcw,
} from 'lucide-react';
import type { ResolvedLocale } from '../lib/i18n';
import { formatShortcutDisplay } from '../lib/shortcuts';

interface QuickGuideModalProps {
  open: boolean;
  locale: ResolvedLocale;
  shortcutQuickCapture: string;
  shortcutToggleMode: string;
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({
  open,
  locale,
  shortcutQuickCapture,
  shortcutToggleMode,
  onClose,
  onReplayOnboarding,
}) => {
  const isEn = locale === 'en';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const qcKey = formatShortcutDisplay(shortcutQuickCapture || 'Alt+Space');
  const modeKey = formatShortcutDisplay(shortcutToggleMode || 'Alt+M');

  const cards = [
    {
      icon: Zap,
      accent: 'text-[var(--fp-accent)] bg-[var(--fp-accent-soft)]',
      title: isEn ? 'Quick Capture & Smart Parsing' : '全局极速录入 & 智能识别',
      badge: qcKey,
      body: isEn
        ? 'Press anywhere to jot down a task. Type "Tomorrow 9:00 !must Weekly report weekdays" to auto-fill time, priority, and recurrence.'
        : '随时随地按下快捷键记一笔。支持自然语言，如输入「明早9点 必做 写周报 工作日」，自动识别时间、优先级与重复周期。',
    },
    {
      icon: Timer,
      accent: 'text-[var(--fp-emerald)] bg-[var(--fp-emerald-soft)]',
      title: isEn ? 'Floating Time Capsule' : '时间胶囊 & 贴边吸附',
      badge: modeKey,
      body: isEn
        ? 'Focus up to 4 tasks in parallel. Double-click the capsule to expand/collapse, or drag it to a screen edge to auto-dock gently.'
        : '最多并行专注 4 项任务，胶囊光晕随优先级变色。双击胶囊可展开主面板，拖到屏幕左右边缘会自动贴边收起不遮挡。',
    },
    {
      icon: Repeat,
      accent: 'text-[var(--fp-amber)] bg-[var(--fp-amber-soft)]',
      title: isEn ? 'Recurring Rhythms' : '重复任务（每日 / 工作日 / 每周）',
      badge: isEn ? 'Auto-schedule' : '自动续期',
      body: isEn
        ? 'Mark a task Daily, Weekdays, or Weekly. Once checked off, RippleDesk automatically schedules the next occurrence with its subtasks reset.'
        : '给日报、周会或习惯设置周期后，每次勾选完成都会自动排入下一期（工作日自动跳过周末），并重置子步骤。',
    },
    {
      icon: Headphones,
      accent: 'text-[var(--fp-violet)] bg-[var(--fp-violet-soft)]',
      title: isEn ? 'Ambient Sound & Presentation DND' : '微澜环境音 & 投屏免打扰',
      badge: isEn ? 'Rain · Stream · Forest' : '微雨 · 溪流 · 林风',
      body: isEn
        ? 'Tap the sound icon in the header for soft Rain, Stream, or Forest audio. Toggle Presentation DND (or from the tray) to hide the capsule & mute alerts during meetings.'
        : '点击顶部耳机图标可开启离线白噪音（微雨/溪流/林风）；开会或共享屏幕时，一键开启「投屏免打扰」即可隐藏胶囊并静音提醒。',
    },
    {
      icon: Sparkles,
      accent: 'text-[var(--fp-rose)] bg-[var(--fp-rose-soft)]',
      title: isEn ? 'Trajectory & Privacy Share Poster' : '轨迹复盘 & 微澜回声海报',
      badge: isEn ? '7d / 30d' : '7天 / 30天',
      body: isEn
        ? 'Switch to Trajectory to review your focus rhythm and generate a 3:4 shareable poster — toggle "Hide Task Titles" to protect work privacy.'
        : '切到「轨迹」查看专注节奏与嫩芽成长，一键生成 3:4 情绪海报；开启「隐藏任务名」可在保护工作隐私的前提下分享。',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3"
      style={{ background: 'rgba(15, 23, 42, 0.36)', backdropFilter: 'blur(6px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[384px] max-h-[88vh] flex flex-col rounded-[20px] border border-[var(--fp-border-strong)] bg-[var(--fp-bg-elevated)] shadow-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? '30-Second Quick Guide' : '30 秒上手速查卡'}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--fp-border)]">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-[var(--fp-accent-soft)] text-[var(--fp-accent)] flex items-center justify-center">
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div>
              <h2 className="text-[13.5px] font-semibold text-[var(--fp-text-1)] leading-tight">
                {isEn ? '30-Second Quick Guide' : '微澜 30 秒速查卡'}
              </h2>
              <p className="text-[11px] text-[var(--fp-text-3)]">
                {isEn ? 'Core gestures, shortcuts & calm focus rituals' : '核心手势、快捷键与沉浸玩法'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--fp-text-3)] hover:text-[var(--fp-text-1)] hover:bg-[var(--fp-surface-hover)] transition-colors"
            title={isEn ? 'Close' : '关闭'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${card.accent}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[12.5px] font-semibold text-[var(--fp-text-1)] truncate">
                      {card.title}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10.5px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--fp-surface-hover)] text-[var(--fp-text-2)] border border-[var(--fp-border)]">
                    {card.badge}
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--fp-text-2)] pl-8">
                  {card.body}
                </p>
              </div>
            );
          })}

          <div className="flex items-center gap-2 rounded-xl bg-[var(--fp-surface-hover)] px-3 py-2 text-[11px] text-[var(--fp-text-3)]">
            <MonitorOff className="w-3.5 h-3.5 shrink-0 text-[var(--fp-text-2)]" />
            <span>
              {isEn
                ? 'Tip: You can also toggle Presentation DND anytime from the system tray icon.'
                : '提示：隐藏胶囊后，随时可点击系统托盘图标再次恢复窗口或退出投屏免打扰。'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-[var(--fp-border)] bg-[var(--fp-surface)]">
          {onReplayOnboarding ? (
            <button
              type="button"
              onClick={() => {
                onReplayOnboarding();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--fp-text-2)] hover:text-[var(--fp-accent)] transition-colors px-2 py-1 rounded-lg hover:bg-[var(--fp-surface-hover)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Load Starter Tasks' : '重新加载示范任务'}</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl text-[12px] font-medium bg-[var(--fp-accent)] text-white hover:opacity-90 transition-opacity"
          >
            {isEn ? 'Got it' : '开始专注'}
          </button>
        </div>
      </div>
    </div>
  );
};
