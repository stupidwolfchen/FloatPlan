import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  PanelRightOpen,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type {
  CapsuleSize,
  FocusState,
  InlineTaskAlert,
  PeriodicReminder,
  Settings,
  Task,
} from '../types';
import { api, isTauriEnv } from '../lib/api';
import {
  loadAppearancePrefs,
  subscribeAppearance,
  type CapsuleShaderStyle,
} from '../lib/appearance';
import type { UnifiedCapturePayload } from './TaskCaptureBar';
import { LiquidCapsuleCanvas } from './LiquidCanvas';
import { LiveProgressBar, LiveTimerText } from './LiveTimerText';
import type { ResolvedLocale } from '../lib/i18n';
import { getTaskElapsedSec } from '../lib/sorting';
import capsuleTokens from '../../shared/capsule-tokens.json';

interface FocusCapsuleProps {
  focusedTasks: Task[];
  todayPendingTasks?: Task[];
  todayAllTasks?: Task[];
  todayCompletedCount?: number;
  todayFocusedSec: number;
  presentationDnd?: boolean;
  dndExitSummary?: string | null;
  onDismissDndSummary?: () => void;
  onTogglePresentationDnd?: () => void;
  settings: Settings;
  locale: ResolvedLocale;
  activePeriodicReminder: PeriodicReminder | null;
  activeTaskAlert: InlineTaskAlert | null;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onDismissTaskAlert: () => void;
  onFocusAlertTask: (taskId: string) => void;
  onDeferAlertTask: (taskId: string) => void;
  onExpandPanel: () => void;
  onOpenCapsuleSettings?: () => void;
  onToggleFocus: (id: string) => void;
  onStopFocus: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onUndoComplete?: (id: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onUpdateEstimate?: (taskId: string, nextMin: number) => void;
  onSetFocusState: (id: string, state: FocusState) => void;
  onJumpToSource: (id: string) => void;
  rolloverHour?: number;
  logicalToday?: string;
  onQuickCreateAndFocus?: (payload: UnifiedCapturePayload) => Promise<void>;
  onTaskCompletedInCapsule?: () => void;
  embedded?: boolean;
}

const PURE_CAPSULE_HINT_KEY = 'floatplan_pure_capsule_hint_v3_dismissed';

const CAPSULE_DIMENSIONS: Record<CapsuleSize, { width: number; height: number }> = {
  compact: {
    width: capsuleTokens.capsule.widths.compact,
    height: capsuleTokens.capsule.height,
  },
  standard: {
    width: capsuleTokens.capsule.widths.standard,
    height: capsuleTokens.capsule.height,
  },
  large: {
    width: capsuleTokens.capsule.widths.wide,
    height: capsuleTokens.capsule.height,
  },
};

function getPriorityDotColor(priority: Task['priority']): string {
  switch (priority) {
    case 'P0':
      return 'var(--fp-rose)';
    case 'P1':
      return 'var(--fp-amber)';
    case 'P2':
      return 'var(--brand-primary)';
    case 'P3':
    default:
      return 'var(--fp-emerald)';
  }
}

function readHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(PURE_CAPSULE_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHintDismissed(): void {
  try {
    window.localStorage.setItem(PURE_CAPSULE_HINT_KEY, '1');
  } catch {
    // Ignore storage errors.
  }
}

export const FocusCapsule: React.FC<FocusCapsuleProps> = ({
  focusedTasks,
  settings,
  locale,
  onExpandPanel,
  onToggleFocus,
  onToggleComplete,
  onTaskCompletedInCapsule,
  embedded = false,
}) => {
  const isZh = locale === 'zh-CN';
  const activeTask = focusedTasks[0] ?? null;
  const dims = CAPSULE_DIMENSIONS[settings.capsuleSize] ?? CAPSULE_DIMENSIONS.standard;
  const pillRadius = capsuleTokens.capsule.borderRadius;
  const progressRailHeight = capsuleTokens.capsule.progressRailHeight;
  const dragStartRef = useRef<{ x: number; y: number; moved: boolean; dragStarted: boolean } | null>(null);
  const [shaderStyle, setShaderStyle] = useState<CapsuleShaderStyle>(
    () => loadAppearancePrefs().capsuleStyle,
  );
  const [hovered, setHovered] = useState(false);
  const [hintDismissed, setHintDismissed] = useState<boolean>(() => readHintDismissed());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setShaderStyle(prefs.capsuleStyle);
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (ev: MediaQueryListEvent) => setPrefersReducedMotion(ev.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const isRunning = Boolean(activeTask && activeTask.focusStartedAt !== null);
  const priorityColor = activeTask ? getPriorityDotColor(activeTask.priority) : 'var(--brand-primary)';
  const showHint = !hintDismissed && !embedded && Boolean(activeTask);

  useEffect(() => {
    if (!isTauriEnv() || embedded) return;
    const bottomExtra = showHint ? 28 : 0;
    void api.setCapsuleLayout(0, bottomExtra, dims.width + 20, dims.height + 16);
  }, [dims.width, dims.height, showHint, embedded]);

  const dismissHint = () => {
    writeHintDismissed();
    setHintDismissed(true);
  };

  const handleComplete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTask) return;
    dismissHint();
    onToggleComplete(activeTask.id);
    onTaskCompletedInCapsule?.();
  };

  const handleTogglePause = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTask) return;
    dismissHint();
    onToggleFocus(activeTask.id);
  };

  const handleExpand = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    dismissHint();
    onExpandPanel();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = { x: e.screenX, y: e.screenY, moved: false, dragStarted: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    if (Math.hypot(e.screenX - start.x, e.screenY - start.y) > 4) {
      start.moved = true;
      if (!start.dragStarted && isTauriEnv() && !embedded) {
        start.dragStarted = true;
        void api.startWindowDrag().then(() => api.finishCapsuleDrag());
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || start.moved) return;
    if ((e.target as HTMLElement).closest('button')) return;
    handleExpand();
  };

  const capsuleOpacity = useMemo(() => {
    const raw = Number.isFinite(settings.capsuleOpacity) ? settings.capsuleOpacity : 0.92;
    return Math.max(0.55, Math.min(1, raw));
  }, [settings.capsuleOpacity]);

  const progressRatio = useMemo(() => {
    if (!activeTask) return 0;
    if (activeTask.subtasks.length > 0) {
      const done = activeTask.subtasks.filter((s) => s.completed).length;
      return Math.min(1, done / activeTask.subtasks.length);
    }
    if (activeTask.estimatedMin && activeTask.estimatedMin > 0) {
      return Math.min(1, getTaskElapsedSec(activeTask, new Date()) / (activeTask.estimatedMin * 60));
    }
    return isRunning ? 0.35 : 0;
  }, [activeTask, isRunning]);

  const titleText = activeTask
    ? activeTask.title
    : isZh
      ? '暂无专注任务'
      : 'No active task';

  const pillNode = (
    <div
      data-testid="pure-focus-capsule"
      className="group relative flex shrink-0 select-none items-center overflow-hidden border transition-opacity duration-150"
      style={{
        width: `${dims.width}px`,
        height: `${dims.height}px`,
        borderRadius: `${pillRadius}px`,
        borderColor: 'var(--border-default)',
        borderWidth: `${capsuleTokens.capsule.strokeWidth}px`,
        backgroundColor: 'var(--bg-surface)',
        opacity: capsuleOpacity,
        boxShadow: 'var(--shadow-md, 0 8px 24px rgba(15, 23, 42, 0.12))',
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStartRef.current = null;
      }}
      role="region"
      aria-label={isZh ? '纯净单任务专注胶囊' : 'Pure single-task focus capsule'}
    >
      <LiquidCapsuleCanvas
        className="pointer-events-none absolute inset-0"
        priority={activeTask ? activeTask.priority : 'idle'}
        progress={progressRatio}
        reduceMotion={prefersReducedMotion || !isRunning}
        styleId={shaderStyle}
        hovered={hovered}
        radiusPx={pillRadius}
        surfaceOpacity={capsuleOpacity}
      />

      <div className="relative z-10 flex h-full w-full items-center gap-2 px-2.5">
        {activeTask ? (
          <button
            type="button"
            onClick={handleComplete}
            aria-label={isZh ? `完成任务：${activeTask.title}` : `Complete task: ${activeTask.title}`}
            title={isZh ? '完成当前任务' : 'Complete current task'}
            className="group/chk relative flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border transition-colors hover:border-[var(--fp-emerald)] hover:bg-[var(--fp-emerald-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{
              borderColor: 'var(--fp-border-strong)',
              backgroundColor: 'var(--fp-card)',
            }}
          >
            <span
              className="h-2 w-2 rounded-full transition-opacity group-hover/chk:opacity-0"
              style={{ backgroundColor: priorityColor }}
              aria-hidden="true"
            />
            <Check
              className="absolute h-3 w-3 opacity-0 transition-opacity group-hover/chk:opacity-100 group-focus-visible/chk:opacity-100"
              style={{ color: 'var(--fp-emerald)' }}
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span
            className="ml-1 h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: 'var(--fp-text-3)', opacity: 0.45 }}
            aria-hidden="true"
          />
        )}

        <div
          role="button"
          tabIndex={0}
          onClick={handleExpand}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleExpand();
            }
          }}
          className="flex min-w-0 flex-1 cursor-grab items-center gap-2 text-left active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] rounded-md"
          title={titleText}
        >
          <span
            className="min-w-0 flex-1 truncate text-[12.5px] font-medium leading-none tracking-[-0.01em]"
            style={{ color: activeTask ? 'var(--fp-text)' : 'var(--fp-text-3)' }}
          >
            {titleText}
          </span>
          {activeTask && settings.showCapsuleTimer && (
            <LiveTimerText
              task={activeTask}
              mode="elapsed"
              className="shrink-0 text-[11px] font-medium"
              title={isZh ? '已专注时长' : 'Elapsed focus time'}
            />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {activeTask && (
            <button
              type="button"
              onClick={handleTogglePause}
              aria-label={
                isRunning
                  ? isZh
                    ? '暂停专注'
                    : 'Pause focus'
                  : isZh
                    ? '继续专注'
                    : 'Resume focus'
              }
              title={isRunning ? (isZh ? '暂停' : 'Pause') : isZh ? '继续' : 'Resume'}
              className="flex h-6 w-6 items-center justify-center rounded-full opacity-0 transition-opacity duration-150 hover:bg-[var(--fp-card-subtle)] group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleExpand}
            aria-label={isZh ? '展开抽屉' : 'Expand drawer'}
            title={isZh ? '展开抽屉' : 'Expand drawer'}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <PanelRightOpen className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {activeTask && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden"
          style={{ height: `${progressRailHeight}px` }}
        >
          <LiveProgressBar
            task={activeTask}
            isUrgent={activeTask.priority === 'P0'}
            accentColor={isRunning ? 'var(--brand-primary)' : 'var(--fp-text-3)'}
            suppressAmbientShimmer={!isRunning}
          />
        </div>
      )}
    </div>
  );

  if (embedded) {
    return pillNode;
  }

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-1.5 bg-transparent px-2">
      {pillNode}
      {showHint && (
        <div
          className="flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-default)',
            color: 'var(--fp-text-2)',
          }}
        >
          <span>
            {isZh
              ? '点左侧圆点完成 · 悬停暂停 · 点标题展开抽屉'
              : 'Dot completes · Hover pauses · Click opens drawer'}
          </span>
          <button
            type="button"
            onClick={dismissHint}
            aria-label={isZh ? '不再提示' : 'Dismiss hint'}
            className="rounded-full p-0.5 hover:bg-[var(--fp-card-subtle)]"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </div>
      )}
    </div>
  );
};
