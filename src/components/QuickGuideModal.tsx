import React, { useRef } from 'react';
import {
  BookOpen,
  Headphones,
  MonitorOff,
  MoreHorizontal,
  Repeat,
  RotateCcw,
  Sparkles,
  Timer,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import type { ResolvedLocale } from '../lib/i18n';
import { formatShortcutDisplay } from '../lib/shortcuts';
import { useDialogFocusTrap } from '../lib/useDialogFocusTrap';

interface QuickGuideModalProps {
  open: boolean;
  exiting?: boolean;
  locale: ResolvedLocale;
  shortcutQuickCapture: string;
  shortcutToggleMode: string;
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({
  open,
  exiting = false,
  locale,
  shortcutQuickCapture,
  shortcutToggleMode,
  onClose,
  onReplayOnboarding,
}) => {
  const isEn = locale === 'en';
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(open && !exiting, dialogRef, onClose);

  if (!open) return null;

  const qcKey = formatShortcutDisplay(shortcutQuickCapture || 'Alt+Space');
  const modeKey = formatShortcutDisplay(shortcutToggleMode || 'Alt+M');

  const cards = [
    {
      icon: Zap,
      iconStyle: { color: 'var(--fp-accent)', backgroundColor: 'var(--fp-accent-soft)' },
      title: isEn ? 'Quick Capture & Smart Parsing' : '全局极速录入 & 智能识别',
      badge: qcKey,
      body: isEn
        ? 'Press the shortcut or click "+" at bottom-right to jot down a task. Type "Tomorrow 9:00 !must Weekly report weekdays" to auto-fill time, priority, and recurrence.'
        : '按快捷键或点右下角「+」记一笔。支持自然语言，如输入「明早9点 必做 写周报 工作日」，自动识别时间、优先级与重复周期。',
    },
    {
      icon: Timer,
      iconStyle: { color: 'var(--fp-emerald)', backgroundColor: 'var(--fp-emerald-soft)' },
      title: isEn ? 'Floating Time Capsule' : '时间胶囊 & 专注队列',
      badge: modeKey,
      body: isEn
        ? 'Keep up to 4 tasks in the Focus zone (1 active timer + 3 standby). Double-click the capsule to expand/collapse, or drag it to a screen edge to auto-dock.'
        : '专注区最多容纳 4 项任务（1 项进行中计时 + 3 项待命），胶囊光晕随优先级变色。双击胶囊可展开主面板，拖到屏幕边缘自动贴边收起。',
    },
    {
      icon: Undo2,
      iconStyle: { color: 'var(--fp-accent)', backgroundColor: 'var(--fp-accent-soft)' },
      title: isEn ? 'Check Off, Undo & More Menu' : '勾选完成、撤销与更多菜单',
      badge: isEn ? '⌘Z / …' : '⌘Z / 右键',
      body: isEn
        ? 'Click the left circle to complete a task, click the title to expand details, or use the "…" / right-click menu to edit, rename, defer, or delete. Press ⌘Z / Ctrl+Z anytime to undo.'
        : '点左侧圆圈划掉任务，点标题展开子步骤与详情；点右侧「…」或右键可编辑、重命名、顺延或删除。误操作随时按 ⌘Z / Ctrl+Z 撤销。',
    },
    {
      icon: Repeat,
      iconStyle: { color: 'var(--fp-amber)', backgroundColor: 'var(--fp-amber-soft)' },
      title: isEn ? 'Recurring Rhythms' : '重复任务（每日 / 工作日 / 每周）',
      badge: isEn ? 'Auto-schedule' : '自动续期',
      body: isEn
        ? 'Mark a task Daily, Weekdays, or Weekly. Once checked off, Floating Todo automatically schedules the next occurrence with its subtasks reset.'
        : '给日报、周会或习惯设置周期后，每次勾选完成都会自动排入下一期（工作日自动跳过周末），并重置子步骤。',
    },
    {
      icon: Headphones,
      iconStyle: { color: 'var(--fp-violet)', backgroundColor: 'var(--fp-violet-soft)' },
      title: isEn ? 'Ambient Sound & Presentation DND' : '微澜环境音 & 投屏免打扰',
      badge: isEn ? 'Rain · Stream · Forest' : '微雨 · 溪流 · 林风',
      body: isEn
        ? 'Tap the headphones icon in the header for soft Rain, Stream, or Forest audio, or toggle Presentation DND to hide the capsule & mute alerts during meetings.'
        : '点击顶部耳机图标可开启离线白噪音（微雨/溪流/林风），或一键开启「投屏免打扰」隐藏胶囊并静音提醒。',
    },
    {
      icon: Sparkles,
      iconStyle: { color: 'var(--fp-rose)', backgroundColor: 'var(--fp-rose-soft)' },
      title: isEn ? 'Trajectory & Privacy Share Poster' : '轨迹复盘 & 微澜回声海报',
      badge: isEn ? '7d / 30d' : '7天 / 30天',
      body: isEn
        ? 'Switch to Trajectory to review your focus rhythm and generate a 3:4 shareable poster — toggle "Hide Task Titles" to protect work privacy.'
        : '切到「轨迹」查看专注节奏与嫩芽成长，一键生成 3:4 情绪海报；开启「隐藏任务名」可在保护工作隐私的前提下分享。',
    },
  ];

  return (
    <div
      data-no-drag="true"
      onPointerDown={(e) => e.stopPropagation()}
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 ${
        exiting ? 'fp-backdrop-exit' : 'fp-backdrop-enter'
      }`}
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(8px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`w-full max-w-[384px] max-h-full flex flex-col rounded-[20px] shadow-2xl overflow-hidden focus:outline-none ${
          exiting ? 'fp-modal-exit' : 'fp-surface-enter'
        }`}
        style={{
          backgroundColor: 'rgba(var(--fp-surface-rgb), 0.99)',
          border: '1px solid var(--fp-border-strong)',
          color: 'var(--fp-text)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? '30-Second Quick Guide' : '30 秒上手速查卡'}
      >
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid var(--fp-border)' }}
        >
          <div className="flex items-center gap-2">
            <span
              className="w-7 h-7 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }}
            >
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div>
              <h2 className="text-[13.5px] font-semibold leading-tight" style={{ color: 'var(--fp-text)' }}>
                {isEn ? '30-Second Quick Guide' : '微澜待办 30 秒速查卡'}
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--fp-text-3)' }}>
                {isEn ? 'Core gestures, shortcuts & calm focus rituals' : '核心手势、快捷键与沉浸玩法'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-3)' }}
            title={isEn ? 'Close' : '关闭'}
            aria-label={isEn ? 'Close quick guide' : '关闭速查卡'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto fp-scroll fp-scroll-shadow px-3.5 py-3 space-y-2.5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl px-3 py-2.5"
                style={{
                  backgroundColor: 'rgba(var(--fp-card-rgb), 0.96)',
                  border: '1px solid var(--fp-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                      style={card.iconStyle}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--fp-text)' }}>
                      {card.title}
                    </span>
                  </div>
                  <span
                    className="shrink-0 text-[10.5px] font-mono px-1.5 py-0.5 rounded-md"
                    style={{
                      backgroundColor: 'var(--fp-card-subtle)',
                      color: 'var(--fp-text-2)',
                      border: '1px solid var(--fp-border)',
                    }}
                  >
                    {card.badge}
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed pl-8" style={{ color: 'var(--fp-text-2)' }}>
                  {card.body}
                </p>
              </div>
            );
          })}

          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-[11px]"
            style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
          >
            <MoreHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-2)' }} />
            <span>
              {isEn
                ? 'Tip: Click any task in Calendar or Upcoming 7 Days to edit its schedule and priority directly.'
                : '提示：日历与「未来 7 天规划」中的任务也支持直接点击编辑时间与优先级。'}
            </span>
          </div>

          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-[11px]"
            style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
          >
            <MonitorOff className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-2)' }} />
            <span>
              {isEn
                ? 'Tip: You can also toggle Presentation DND anytime from the system tray icon.'
                : '提示：隐藏胶囊后，随时可点击系统托盘图标再次恢复窗口或退出投屏免打扰。'}
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 shrink-0"
          style={{
            borderTop: '1px solid var(--fp-border)',
            backgroundColor: 'rgba(var(--fp-card-rgb), 0.92)',
          }}
        >
          {onReplayOnboarding ? (
            <button
              type="button"
              onClick={() => {
                onReplayOnboarding();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-[11.5px] transition-colors px-2 py-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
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
            className="px-4 py-1.5 rounded-xl text-[12px] font-medium hover:opacity-90 transition-opacity"
            style={{ backgroundColor: 'var(--fp-accent)', color: 'var(--fp-on-accent)' }}
          >
            {isEn ? 'Got it' : '开始专注'}
          </button>
        </div>
      </div>
    </div>
  );
};
