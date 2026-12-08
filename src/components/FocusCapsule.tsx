import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Coffee,
  ExternalLink,
  ListChecks,
  Maximize2,
  PanelLeftClose,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type {
  CapsuleDockEdge,
  CapsuleSize,
  FocusState,
  PeriodicReminder,
  Settings,
  Task,
} from '../types';
import { api, isTauriEnv } from '../lib/api';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import {
  computeTaskProgress,
  isTaskOverdue,
} from '../lib/sorting';
import { useWheelEstimateStep } from '../lib/useWheelStep';
import { LiveProgressBar, LiveTimerText } from './LiveTimerText';

interface FocusCapsuleProps {
  focusedTasks: Task[];
  settings: Settings;
  locale: ResolvedLocale;
  activePeriodicReminder: PeriodicReminder | null;
  onDismissPeriodic: () => void;
  onSnoozePeriodic: () => void;
  onExpandPanel: () => void;
  onToggleFocus: (id: string) => void;
  onStopFocus: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onUpdateEstimate: (taskId: string, nextMin: number) => void;
  onSetFocusState: (id: string, state: FocusState) => void;
  onJumpToSource: (id: string) => void;
}

const CAPSULE_SIZE_MAP: Record<
  CapsuleSize,
  {
    width: number;
    pillHeightClass: string;
    pxClass: string;
    dotClass: string;
    statusClass: string;
    titleClass: string;
    metaClass: string;
  }
> = {
  compact: {
    width: 224,
    pillHeightClass: 'h-[28px]',
    pxClass: 'px-2',
    dotClass: 'w-1.5 h-1.5',
    statusClass: 'text-[9.5px]',
    titleClass: 'text-[11px]',
    metaClass: 'text-[9.5px]',
  },
  standard: {
    width: 264,
    pillHeightClass: 'h-[32px]',
    pxClass: 'px-2.5',
    dotClass: 'w-2 h-2',
    statusClass: 'text-[10.5px]',
    titleClass: 'text-[12px]',
    metaClass: 'text-[10px]',
  },
  large: {
    width: 328,
    pillHeightClass: 'h-[38px]',
    pxClass: 'px-3',
    dotClass: 'w-2.5 h-2.5',
    statusClass: 'text-[11px]',
    titleClass: 'text-[13px]',
    metaClass: 'text-[10.5px]',
  },
};

export const FocusCapsule: React.FC<FocusCapsuleProps> = ({
  focusedTasks,
  settings,
  locale,
  activePeriodicReminder,
  onDismissPeriodic,
  onSnoozePeriodic,
  onExpandPanel,
  onToggleFocus,
  onStopFocus,
  onToggleComplete,
  onToggleSubtask,
  onAddSubtask,
  onUpdateEstimate,
  onSetFocusState,
  onJumpToSource,
}) => {
  const c = getMessages(locale).capsule;
  const [subtasksOpen, setSubtasksOpen] = useState(false);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [toolbarPlacement, setToolbarPlacement] = useState<'top' | 'bottom'>('top');
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dockEdge, setDockEdge] = useState<CapsuleDockEdge>(settings.capsuleDockEdge ?? 'none');
  const leaveTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const timerWheelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDockEdge(settings.capsuleDockEdge ?? 'none');
  }, [settings.capsuleDockEdge]);

  useEffect(() => {
    if (!isTauriEnv()) return;
    const unlisteners: Array<() => void> = [];
    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<CapsuleDockEdge>('capsule-dock-changed', (ev) => {
        setDockEdge(ev.payload);
      }).then((fn) => unlisteners.push(fn));
      listen<boolean>('capsule-collapsed-changed', (ev) => {
        setCollapsed(Boolean(ev.payload));
      }).then((fn) => unlisteners.push(fn));
      listen<{ taskId?: string }>('focus-attention-pulse', (ev) => {
        if (ev.payload?.taskId) {
          setSelectedId(ev.payload.taskId);
        }
        setCollapsed(false);
        void api.setCapsuleCollapsed(false);
      }).then((fn) => unlisteners.push(fn));
    });
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const visibleFocused = focusedTasks.slice(0, 4);
  const sizeSpec = CAPSULE_SIZE_MAP[settings.capsuleSize] ?? CAPSULE_SIZE_MAP.standard;

  const primaryTask =
    visibleFocused.find((t) => t.id === selectedId) ??
    visibleFocused.find((t) => t.focusState === 'needs_attention') ??
    visibleFocused.find((t) => t.focusStartedAt !== null) ??
    visibleFocused[0] ??
    null;

  const showSwitcherList = visibleFocused.length > 1 && !subtasksOpen && hovered;

  useWheelEstimateStep(
    timerWheelRef,
    primaryTask?.estimatedMin ?? null,
    (nextMin) => {
      if (primaryTask) {
        onUpdateEstimate(primaryTask.id, nextMin);
      }
    },
    Boolean(primaryTask && !activePeriodicReminder),
  );

  useEffect(() => {
    if (!primaryTask && subtasksOpen) {
      setSubtasksOpen(false);
    }
  }, [primaryTask, subtasksOpen]);

  useEffect(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    const autoHideEnabled = settings.capsuleAutoHide !== false;
    if (
      !collapsed &&
      dockEdge !== 'none' &&
      autoHideEnabled &&
      !pinned &&
      !hovered &&
      !subtasksOpen &&
      !activePeriodicReminder
    ) {
      autoHideTimerRef.current = window.setTimeout(() => {
        setCollapsed(true);
        void api.setCapsuleCollapsed(true);
      }, 5000);
    }
    return () => {
      if (autoHideTimerRef.current) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
    };
  }, [
    collapsed,
    dockEdge,
    settings.capsuleAutoHide,
    pinned,
    hovered,
    subtasksOpen,
    activePeriodicReminder,
  ]);

  useEffect(() => {
    if (collapsed) return;
    if (activePeriodicReminder) {
      void api.setCapsuleLayout(0, 4, 296).then(setToolbarPlacement);
      return;
    }

    const topExtra = primaryTask && hovered ? 36 : 0;
    let bottomExtra = 0;

    if (showSwitcherList) {
      bottomExtra = Math.min(visibleFocused.length, 4) * 34 + 16;
    } else if (subtasksOpen && primaryTask) {
      const rows = Math.min(Math.max(primaryTask.subtasks.length, 1), 4);
      const allDone =
        primaryTask.subtasks.length > 0 &&
        primaryTask.subtasks.every((s) => s.completed);
      bottomExtra = rows * 28 + 42 + (allDone ? 34 : 0) + 12;
    }

    void api
      .setCapsuleLayout(topExtra, bottomExtra, sizeSpec.width)
      .then(setToolbarPlacement);
  }, [
    collapsed,
    activePeriodicReminder,
    primaryTask,
    hovered,
    showSwitcherList,
    subtasksOpen,
    sizeSpec.width,
    visibleFocused.length,
    primaryTask?.subtasks.length,
    primaryTask?.subtasks.filter((s) => s.completed).length,
  ]);

  const handleMouseEnter = () => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (collapsed) {
      setCollapsed(false);
      void api.setCapsuleCollapsed(false);
    }
    setHovered(true);
  };

  const handleMouseLeave = () => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 180);
  };

  const handleDragStart = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;
    void api.startWindowDrag().then(() => api.finishCapsuleDrag());
  };

  if (collapsed && !activePeriodicReminder) {
    const hasAttentionTask = visibleFocused.some((t) => t.focusState === 'needs_attention');
    const stripColor = !primaryTask
      ? 'bg-slate-400/70 shadow-[0_0_8px_rgba(148,163,184,0.45)]'
      : hasAttentionTask
        ? 'bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.95)]'
        : primaryTask.priority === 'P0' || isTaskOverdue(primaryTask)
          ? 'bg-red-400 shadow-[0_0_12px_rgba(248,113,113,0.85)]'
          : primaryTask.priority === 'P1'
            ? 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.8)]'
            : 'bg-sky-300 shadow-[0_0_12px_rgba(125,211,252,0.85)]';

    const isTop = dockEdge === 'top';
    const alignClass =
      dockEdge === 'right'
        ? 'items-center justify-end pr-[1px]'
        : isTop
          ? 'items-start justify-center pt-[1px]'
          : 'items-center justify-start pl-[1px]';

    return (
      <div
        onMouseEnter={handleMouseEnter}
        onClick={() => {
          setCollapsed(false);
          void api.setCapsuleCollapsed(false);
        }}
        className={`h-full w-full bg-transparent flex ${alignClass} cursor-pointer select-none`}
        title={c.hoverToExpandTitle}
      >
        <div
          className={`rounded-full fp-edge-glow ${stripColor} ${
            isTop ? 'h-[4px] w-[96px]' : 'w-[4px] h-[72px]'
          }`}
        />
      </div>
    );
  }

  if (activePeriodicReminder) {
    return (
      <div className="h-full w-full p-[1px] bg-transparent select-none">
        <div
          onPointerDown={handleDragStart}
          className="h-[36px] w-full rounded-full glass-capsule border-sky-400/50 bg-sky-400/15 px-3 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing fp-surface-enter"
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <Coffee className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="text-[11.5px] font-medium text-sky-50 truncate select-text">
              {activePeriodicReminder.title}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onDismissPeriodic}
              className="rounded-full border border-sky-400/45 bg-sky-400/25 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/35"
            >
              {c.gotIt}
            </button>
            <button
              type="button"
              onClick={onSnoozePeriodic}
              className="rounded-full border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10.5px] font-mono text-slate-200 hover:bg-white/15"
              title={c.snooze10mTitle}
            >
              +10m
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!primaryTask) {
    return (
      <div className="h-full w-full p-[1px] bg-transparent select-none">
        <div
          onPointerDown={handleDragStart}
          className={`${sizeSpec.pillHeightClass} w-full rounded-full glass-capsule ${sizeSpec.pxClass} flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing fp-surface-enter`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className={`${sizeSpec.dotClass} rounded-full bg-sky-300/70 shrink-0`} />
            <span className={`${sizeSpec.titleClass} font-medium text-slate-200 truncate`}>
              {c.noFocus}
            </span>
          </div>
          <button
            type="button"
            onClick={onExpandPanel}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-400/25"
          >
            <Maximize2 className="w-2.5 h-2.5" />
            {c.expand}
          </button>
        </div>
      </div>
    );
  }

  const isRunning = primaryTask.focusStartedAt !== null;
  const fState: FocusState = primaryTask.focusState ?? 'focusing';
  const hasSource = Boolean(
    primaryTask.sourceApp ||
      primaryTask.sourceBundleId ||
      primaryTask.sourceWindowTitle ||
      primaryTask.sourcePid,
  );
  const nextState: FocusState =
    fState === 'focusing' ? 'waiting' : fState === 'waiting' ? 'needs_attention' : 'focusing';
  const isUrgent = primaryTask.priority === 'P0' || isTaskOverdue(primaryTask);
  const hasEstimatedMin = primaryTask.estimatedMin !== null && primaryTask.estimatedMin > 0;
  const doneSubs = primaryTask.subtasks.filter((s) => s.completed).length;
  const totalSubs = primaryTask.subtasks.length;
  const allSubsDone = totalSubs > 0 && doneSubs === totalSubs;

  const handleSubmitSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = subtaskDraft.trim();
    if (!title) return;
    await onAddSubtask(primaryTask.id, title);
    setSubtaskDraft('');
  };

  const floatingToolbar = hovered ? (
    <div
      className={`h-[36px] w-full flex justify-center ${
        toolbarPlacement === 'top' ? 'items-end pb-[6px]' : 'items-start pt-[6px]'
      }`}
    >
      <div className="h-[30px] rounded-full glass-capsule glass-capsule-hovered px-2 flex items-center gap-1 shadow-lg fp-spring-enter">
        <button
          type="button"
          onClick={() => onToggleFocus(primaryTask.id)}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] text-slate-100 hover:bg-white/15"
          title={isRunning ? c.pauseFocusTitle : c.resumeFocusTitle}
        >
          {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{isRunning ? c.pause : c.resume}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleComplete(primaryTask.id)}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] text-sky-200 hover:bg-sky-400/20"
          title={c.completeTitle}
        >
          <Check className="w-3 h-3" />
          <span>{c.complete}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubtasksOpen((o) => !o);
          }}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] transition-colors ${
            subtasksOpen
              ? 'bg-sky-400/25 text-sky-100'
              : 'text-slate-200 hover:bg-white/15'
          }`}
          title={c.subtasksTitle}
        >
          <ListChecks className="w-3 h-3" />
          <span>{totalSubs > 0 ? `${doneSubs}/${totalSubs}` : c.subtasksEmptyLabel}</span>
        </button>

        {settings.showCapsuleTimer && hasEstimatedMin && (
          <button
            type="button"
            onClick={() => onUpdateEstimate(primaryTask.id, (primaryTask.estimatedMin ?? 0) + 10)}
            className="rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-slate-300 hover:bg-white/15"
            title={c.extend10mTitle}
          >
            +10m
          </button>
        )}

        <button
          type="button"
          onClick={() => onSetFocusState(primaryTask.id, nextState)}
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
            fState === 'needs_attention'
              ? 'bg-emerald-400/25 text-emerald-100'
              : fState === 'waiting'
                ? 'bg-indigo-400/20 text-indigo-100'
                : 'text-amber-200 hover:bg-white/15'
          }`}
          title={c.cycleStateTitle}
        >
          {fState === 'needs_attention'
            ? c.stateAttentionShort
            : fState === 'waiting'
              ? c.stateWaitingShort
              : c.stateFocusingShort}
        </button>

        {hasSource && (
          <button
            type="button"
            onClick={() => onJumpToSource(primaryTask.id)}
            className="inline-flex items-center gap-0.5 rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-100 hover:bg-emerald-400/35"
            title={c.jumpSourceTitle(primaryTask.sourceApp)}
          >
            <ArrowUpRight className="w-3 h-3" />
            <span className="max-w-[54px] truncate">{c.jumpSourceBtn(primaryTask.sourceApp)}</span>
          </button>
        )}

        {primaryTask.notes && /^https?:\/\/\S+$/i.test(primaryTask.notes.trim()) && (
          <button
            type="button"
            onClick={() => void api.openExternalUrl(primaryTask.notes!.trim())}
            className="p-1 rounded-full text-sky-200 hover:bg-white/15"
            title={c.openNoteUrlTitle}
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        )}

        {dockEdge !== 'none' && (
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            className={`p-1 rounded-full transition-colors ${
              pinned ? 'bg-sky-400/25 text-sky-100' : 'text-slate-300 hover:bg-white/15'
            }`}
            title={pinned ? c.unpinCapsuleTitle : c.pinCapsuleTitle}
          >
            {pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setHovered(false);
            setSubtasksOpen(false);
            setCollapsed(true);
            void api.setCapsuleCollapsed(true);
          }}
          className="p-1 rounded-full text-slate-300 hover:bg-white/15"
          title={c.collapseEdgeTitle}
        >
          <PanelLeftClose className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={onExpandPanel}
          className="p-1 rounded-full text-slate-200 hover:bg-white/15"
          title={c.expandPanelTitle}
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  ) : null;

  const pillBar = (
    <div
      onPointerDown={handleDragStart}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input')) return;
        if (subtasksOpen) {
          setSubtasksOpen(false);
        }
      }}
      className={`relative overflow-hidden ${sizeSpec.pillHeightClass} w-full rounded-full glass-capsule ${
        hovered ? 'glass-capsule-hovered' : ''
      } ${sizeSpec.pxClass} flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing transition-all duration-200 ${
        fState === 'needs_attention'
          ? 'border-emerald-400/65 bg-emerald-500/18 fp-attention-pulse'
          : fState === 'waiting'
            ? 'border-indigo-400/35 bg-indigo-500/10 opacity-80'
            : isUrgent
              ? 'border-red-400/50 bg-red-500/15'
              : ''
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <span
          className={`${sizeSpec.dotClass} rounded-full shrink-0 ${
            fState === 'needs_attention'
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] motion-safe:animate-ping'
              : fState === 'waiting'
                ? 'bg-indigo-300/80 shadow-[0_0_6px_rgba(165,180,252,0.5)]'
                : isUrgent
                  ? 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.75)] motion-safe:animate-pulse'
                  : isRunning
                    ? 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.8)] motion-safe:animate-pulse'
                    : 'bg-slate-400'
          }`}
        />
        <span
          className={`shrink-0 ${sizeSpec.statusClass} font-medium ${
            fState === 'needs_attention'
              ? 'text-emerald-200'
              : fState === 'waiting'
                ? 'text-indigo-200/85'
                : 'text-sky-200/85'
          }`}
        >
          {fState === 'needs_attention'
            ? c.needsAttention
            : fState === 'waiting'
              ? c.waitingExternal
              : isRunning
                ? c.focusing
                : c.paused}
        </span>
        <span className="text-slate-400/70 shrink-0 text-[10px]">·</span>
        <span
          className={`${sizeSpec.titleClass} font-medium text-slate-50 truncate select-text`}
          title={primaryTask.attentionMessage ?? primaryTask.title}
        >
          {fState === 'needs_attention' && primaryTask.attentionMessage
            ? primaryTask.attentionMessage
            : primaryTask.title}
        </span>
      </div>

      <div ref={timerWheelRef} className="flex items-center gap-1 shrink-0 cursor-ns-resize">
        {fState === 'needs_attention' && hasSource && (
          <button
            type="button"
            onClick={() => onJumpToSource(primaryTask.id)}
            className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/45 bg-emerald-400/20 px-1.5 py-0.2 text-[9.5px] font-medium text-emerald-100 hover:bg-emerald-400/35"
            title={c.jumpSourceTitle(primaryTask.sourceApp)}
          >
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        )}
        {settings.showCapsuleTimer && (
          <LiveTimerText
            task={primaryTask}
            mode="clock"
            className={`${sizeSpec.metaClass} text-sky-200`}
            title={hasEstimatedMin ? c.remainingTimerTitle : c.elapsedTimerTitle}
          />
        )}

        {totalSubs > 0 ? (
          <button
            type="button"
            onClick={() => {
              setSubtasksOpen((o) => !o);
            }}
            className={`rounded-full bg-white/10 px-1.5 py-0.2 ${sizeSpec.metaClass} font-mono tabular-nums text-slate-200 hover:bg-sky-400/20 hover:text-sky-100 cursor-pointer`}
            title={c.openSubtasksTitle}
          >
            {`${doneSubs}/${totalSubs}`}
          </button>
        ) : hasEstimatedMin ? (
          <span
            className={`rounded-full bg-white/10 px-1.5 py-0.2 ${sizeSpec.metaClass} text-slate-200 cursor-ns-resize`}
            title={c.timeProgressTitle}
          >
            <LiveTimerText task={primaryTask} mode="progress-pct" />
          </span>
        ) : null}
      </div>

      {/* Bottom 2px hairline progress bar */}
      <LiveProgressBar task={primaryTask} isUrgent={isUrgent} />
    </div>
  );

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="h-full w-full p-[1px] bg-transparent flex flex-col select-none"
    >
      {toolbarPlacement === 'top' && floatingToolbar}
      {pillBar}
      {toolbarPlacement === 'bottom' && floatingToolbar}

      {showSwitcherList && (
        <div className="mt-1 rounded-2xl glass-capsule glass-capsule-hovered p-1.5 flex flex-col gap-1 fp-scroll overflow-y-auto max-h-[168px] fp-spring-enter">
          {visibleFocused.map((t) => {
            const running = t.focusStartedAt !== null;
            const slotState: FocusState = t.focusState ?? 'focusing';
            const slotHasSource = Boolean(
              t.sourceApp || t.sourceBundleId || t.sourceWindowTitle || t.sourcePid,
            );
            const selected = t.id === primaryTask.id;
            const tProg = computeTaskProgress(t);
            return (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-1.5 rounded-xl px-2 py-1 text-[11px] transition-colors ${
                  slotState === 'needs_attention'
                    ? 'bg-emerald-500/15 border border-emerald-400/40'
                    : slotState === 'waiting'
                      ? 'opacity-70 hover:bg-white/10'
                      : selected
                        ? 'bg-sky-400/15 border border-sky-400/30'
                        : 'hover:bg-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                  }}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      slotState === 'needs_attention'
                        ? 'bg-emerald-400 motion-safe:animate-ping'
                        : slotState === 'waiting'
                          ? 'bg-indigo-300/80'
                          : running
                            ? 'bg-amber-300'
                            : 'bg-slate-400'
                    }`}
                  />
                  <span className="truncate text-slate-100 select-text">{t.title}</span>
                  {tProg && (
                    <span className="shrink-0 font-mono tabular-nums text-[10px] text-slate-400">
                      {tProg.label}
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  {slotHasSource && (
                    <button
                      type="button"
                      onClick={() => onJumpToSource(t.id)}
                      className="p-0.5 rounded hover:bg-emerald-400/25 text-emerald-200"
                      title={c.jumpSourceTitle(t.sourceApp)}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleFocus(t.id)}
                    className="p-0.5 rounded hover:bg-white/15 text-slate-200"
                    title={running ? c.pause : c.resume}
                  >
                    {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleComplete(t.id)}
                    className="p-0.5 rounded hover:bg-sky-400/25 text-sky-200"
                    title={c.complete}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStopFocus(t.id)}
                    className="p-0.5 rounded hover:bg-rose-500/25 text-rose-200"
                    title={c.unfocus}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subtasksOpen && !showSwitcherList && (
        <div className="mt-1 rounded-2xl glass-capsule glass-capsule-hovered p-2 flex flex-col gap-1.5 fp-spring-enter">
          <div className="flex items-center justify-between text-[10.5px] text-slate-300 px-0.5">
            <span>{c.subtaskProgressTitle(doneSubs, totalSubs)}</span>
            <button
              type="button"
              onClick={() => setSubtasksOpen(false)}
              className="p-0.5 rounded hover:bg-white/10 text-slate-400"
              title={c.collapseSubtasksTitle}
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {totalSubs > 0 ? (
            <div className="space-y-1 max-h-[120px] overflow-y-auto fp-scroll pr-0.5">
              {primaryTask.subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[11px] hover:bg-white/5 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!sub.completed) {
                        setPoppedSubId(sub.id);
                        window.setTimeout(() => {
                          setPoppedSubId((cur) => (cur === sub.id ? null : cur));
                        }, 320);
                      }
                      onToggleSubtask(sub.id);
                    }}
                    className={`w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                      sub.completed
                        ? 'bg-sky-400/30 border-sky-300/70'
                        : 'border-slate-300/40 bg-white/5 hover:border-sky-300/70'
                    } ${poppedSubId === sub.id ? 'fp-check-pop' : ''}`}
                  >
                    {sub.completed && <Check className="w-2.5 h-2.5 text-sky-100" />}
                  </button>
                  <span
                    className={`flex-1 truncate select-text cursor-text ${
                      sub.completed ? 'line-through text-slate-500' : 'text-slate-100'
                    }`}
                  >
                    {sub.title}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[10.5px] text-slate-400 px-1 py-0.5">{c.noSubtasksHint}</div>
          )}

          <form onSubmit={handleSubmitSubtask} className="flex items-center gap-1 pt-0.5 border-t border-white/10">
            <Plus className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
              placeholder={c.addSubtaskPlaceholder}
              className="flex-1 bg-transparent py-0.5 text-[11px] text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </form>

          {allSubsDone && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-400/35 bg-sky-400/15 px-2 py-1 text-[10.5px]">
              <span className="text-sky-100">{c.allSubtasksDone}</span>
              <button
                type="button"
                onClick={() => {
                  setSubtasksOpen(false);
                  onToggleComplete(primaryTask.id);
                }}
                className="rounded-lg border border-sky-300/50 bg-sky-400/25 px-2 py-0.5 font-medium text-sky-50 hover:bg-sky-400/35"
              >
                {c.completeMainTask}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
