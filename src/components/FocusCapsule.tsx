import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellOff,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  ExternalLink,
  ListChecks,
  Maximize2,
  Sliders,
  PanelLeftClose,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AiActivityEvent,
  CapsuleDockEdge,
  CapsuleSize,
  FocusState,
  InlineTaskAlert,
  PeriodicReminder,
  Settings,
  Task,
} from '../types';
import { api, isTauriEnv } from '../lib/api';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';
import {
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  resolveActivePetVariant,
  resolvePetCustomName,
  resolvePetSizePx,
  shouldShowFocusState,
  subscribeAppearance,
  subscribePetEvent,
  type CapsuleShaderStyle,
  type PetAccessoryId,
  type PetActivityLevel,
  type PetDisplayMode,
  type PetMood,
  type PetSize,
  type PetVariantId,
} from '../lib/appearance';
import { CompanionPetVisual, resolveAutoPetMood } from './CompanionPet';
import { EdgePatrolPet } from './EdgePatrolPet';
import { isRemindersMuted } from '../lib/reminders';
import { CapsuleCornerPet } from './CapsuleCornerPet';
import { LiquidCapsuleCanvas } from './LiquidCanvas';
import { ambientSound } from '../lib/ambientSound';
import { useCapsuleTilt } from '../lib/capsuleTilt';
import { hudStore } from '../stores/hudStore';
import {
  arbitrateAiSquad,
  buildAiSessionTitle,
  buildAiStatusMeta,
  extractAiSessionPreviewLines,
  formatAiElapsed,
  getAiToolColor,
  getAiToolLabel,
  listAiSquadSessions,
  sortAiSquadSessions,
  type AiSquadSession,
  type AiSquadToggles,
} from '../lib/aiSquad';
import { computeDayTimeline } from '../lib/capsuleTimeline';
import { computeCapsuleToolbarLayout, getFocusStateBadgeLabel } from '../lib/capsuleToolbarLayout';
import {
  CAPSULE_GESTURE,
  formatCapsuleRightDuration,
  resolveEdgeHandleColor,
} from '../lib/capsuleHelpers';
import { getMessages, type ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import { isTaskOverdue, sortTasks } from '../lib/sorting';
import { LiveProgressBar } from './LiveTimerText';
import {
  CompletionSparks,
  FocusStatusGlyph,
  formatFocusedDuration,
  SproutBadge,
} from './VisualFeedback';


interface CapsulePriorityPalette {
  color: string;
  soft: string;
  border: string;
}

function getCapsulePriorityPalette(priority: Task['priority']): CapsulePriorityPalette {
  switch (priority) {
    case 'P0':
      return {
        color: 'var(--fp-rose)',
        soft: 'var(--fp-rose-soft)',
        border: 'var(--fp-rose-border)',
      };
    case 'P1':
      return {
        color: 'var(--fp-amber)',
        soft: 'var(--fp-amber-soft)',
        border: 'var(--fp-amber-border)',
      };
    case 'P2':
      return {
        color: 'var(--fp-accent)',
        soft: 'var(--fp-accent-soft)',
        border: 'var(--fp-accent-border)',
      };
    case 'P3':
    default:
      return {
        color: 'var(--fp-emerald)',
        soft: 'var(--fp-emerald-soft)',
        border: 'var(--fp-emerald-border)',
      };
  }
}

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
  latestAiActivity?: AiActivityEvent | null;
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
}

const CAPSULE_FIRST_HINT_KEY = 'floatplan_capsule_first_hint_v1';

const CAPSULE_SIZE_MAP: Record<
  CapsuleSize,
  {
    width: number;
    height: number;
    pillHeightClass: string;
    pxClass: string;
    titleClass: string;
    metaClass: string;
  }
> = {
  compact: {
    width: 268,
    height: 34,
    pillHeightClass: 'h-[34px]',
    pxClass: 'px-3',
    titleClass: 'text-[11.5px]',
    metaClass: 'text-[9.5px]',
  },
  standard: {
    width: 332,
    height: 40,
    pillHeightClass: 'h-[40px]',
    pxClass: 'px-3.5',
    titleClass: 'text-[12.5px]',
    metaClass: 'text-[10.5px]',
  },
  large: {
    width: 392,
    height: 46,
    pillHeightClass: 'h-[46px]',
    pxClass: 'px-4',
    titleClass: 'text-[13.5px]',
    metaClass: 'text-[11px]',
  },
};

function pickAutoPeekCareMessage(
  focusedSec: number,
  locale: ResolvedLocale,
  now: Date = new Date(),
): string {
  const isZh = locale === 'zh-CN';
  const hour = now.getHours();
  if (hour >= 22 || hour < 5) {
    return isZh ? '夜深啦，注意护眼早点休息哦' : 'Getting late — rest your eyes soon';
  }
  if (focusedSec >= 90 * 60) {
    return isZh ? '专注好久啦，起来伸个懒腰喝口水～' : 'Great streak — stretch & hydrate!';
  }
  if (focusedSec >= 35 * 60) {
    return isZh ? '专注一阵啦，放松下肩膀慢慢来' : 'Nice flow — relax your shoulders';
  }
  const pool = isZh
    ? ['探个头看看你，我在旁边陪着呢', '喝口水润润喉，按自己的节奏来']
    : ['Just peeking in — pacing right beside you', 'Take a sip of water, steady pace'];
  return pool[Math.floor(now.getMinutes() / 5) % pool.length];
}

export const FocusCapsule: React.FC<FocusCapsuleProps> = ({
  focusedTasks,
  todayPendingTasks = [],
  todayAllTasks,
  todayCompletedCount = 0,
  todayFocusedSec,
  presentationDnd = false,
  dndExitSummary = null,
  onDismissDndSummary,
  onTogglePresentationDnd,
  settings,
  locale,
  activePeriodicReminder,
  activeTaskAlert,
  latestAiActivity = null,
  onDismissPeriodic,
  onSnoozePeriodic,
  onDismissTaskAlert,
  onFocusAlertTask,
  onDeferAlertTask,
  onExpandPanel,
  onOpenCapsuleSettings,
  onToggleFocus,
  onStopFocus,
  onToggleComplete,
  onUndoComplete,
  onToggleSubtask,
  onAddSubtask,
  onSetFocusState,
  onJumpToSource,
  rolloverHour = 4,
  logicalToday,
  onQuickCreateAndFocus,
}) => {
  const c = getMessages(locale).capsule;
  const isZh = locale === 'zh-CN';
  const [subtasksOpen, setSubtasksOpen] = useState(false);
  const [subtasksClosing, setSubtasksClosing] = useState(false);
  const subtasksCloseTimerRef = useRef<number | null>(null);

  const openSubtasks = () => {
    if (subtasksCloseTimerRef.current) {
      window.clearTimeout(subtasksCloseTimerRef.current);
      subtasksCloseTimerRef.current = null;
    }
    setQuickSwitchOpen(false);
    setContextMenuOpen(false);
    setAiHudCardOpen(false);
    setSubtasksClosing(false);
    setSubtasksOpen(true);
  };

  const closeSubtasks = (immediate = false) => {
    if (subtasksCloseTimerRef.current) {
      window.clearTimeout(subtasksCloseTimerRef.current);
      subtasksCloseTimerRef.current = null;
    }
    if (immediate || !subtasksOpen) {
      setSubtasksClosing(false);
      setSubtasksOpen(false);
      return;
    }
    setSubtasksClosing(true);
    subtasksCloseTimerRef.current = window.setTimeout(() => {
      setSubtasksOpen(false);
      setSubtasksClosing(false);
      subtasksCloseTimerRef.current = null;
    }, 115);
  };

  const toggleSubtasks = () => {
    if (subtasksOpen && !subtasksClosing) {
      closeSubtasks(false);
    } else {
      openSubtasks();
    }
  };
  const [quickSwitchOpen, setQuickSwitchOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [nowMinuteTick, setNowMinuteTick] = useState<number>(() => Date.now());
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [pillOrToolbarHovered, setPillOrToolbarHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const lastInputModalityRef = useRef<'pointer' | 'keyboard'>('pointer');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [toolbarPlacement, setToolbarPlacement] = useState<'top' | 'bottom'>('top');
  const [measuredBottomExtra, setMeasuredBottomExtra] = useState(0);
  const [toolbarCloseBuffered, setToolbarCloseBuffered] = useState(false);
  const bottomTrayRef = useRef<HTMLDivElement>(null);
  const pillSurfaceRef = useRef<HTMLDivElement>(null);
  const pillContentRef = useRef<HTMLDivElement>(null);
  const [carouselDir, setCarouselDir] = useState<1 | -1>(1);
  const toolbarBufferTimerRef = useRef<number | null>(null);
  const dndBarPointerDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const [poppedSubId, setPoppedSubId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [passivePeeking, setPassivePeeking] = useState(false);
  const [dockingOut, setDockingOut] = useState(false);
  const [undockingAnim, setUndockingAnim] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dockEdge, setDockEdge] = useState<CapsuleDockEdge>(settings.capsuleDockEdge ?? 'none');
  const [autoCarousel, setAutoCarousel] = useState<boolean>(
    () => loadAppearancePrefs().capsuleAutoCarousel,
  );
  const [capsuleTimelineEnabled, setCapsuleTimelineEnabled] = useState<boolean>(
    () => loadAppearancePrefs().capsuleTimelineEnabled !== false,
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
  const [capsuleDndBarrierEnabled, setCapsuleDndBarrierEnabled] = useState<boolean>(
    () => loadAppearancePrefs().capsuleDndBarrierEnabled !== false,
  );
  const [petMode, setPetMode] = useState<PetDisplayMode>(
    () => loadAppearancePrefs().petMode,
  );
  const [petVariant, setPetVariant] = useState<PetVariantId>(
    () => resolveActivePetVariant(loadAppearancePrefs()),
  );
  const [petSize, setPetSize] = useState<PetSize>(
    () => loadAppearancePrefs().petSize ?? 'md',
  );
  const [petName, setPetName] = useState<string>(() => {
    const p0 = loadAppearancePrefs();
    return resolvePetCustomName(p0, resolveActivePetVariant(p0));
  });
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    () => Boolean(loadAppearancePrefs().reduceMotion),
  );
  const [petActivity, setPetActivity] = useState<PetActivityLevel>(
    () => loadAppearancePrefs().petActivity ?? 'lively',
  );
  const [petFollowDnd, setPetFollowDnd] = useState<boolean>(
    () => loadAppearancePrefs().petFollowDnd !== false,
  );
  const [petAccessory, setPetAccessory] = useState<PetAccessoryId>(() => {
    const p0 = loadAppearancePrefs();
    const unlocked = getUnlockedPetAccessories(p0.petRippleEnergy || 0);
    return unlocked.includes(p0.petAccessory) ? p0.petAccessory : 'none';
  });
  const [aiPulseActive, setAiPulseActive] = useState(false);
  const [celebrating, setCelebrating] = useState<{ taskId: string; title: string } | null>(null);
  const [spaceSyncTick, setSpaceSyncTick] = useState(0);
  const [idleDrawerMode, setIdleDrawerMode] = useState<'none' | 'pick' | 'capture'>('none');
  const [idleCaptureSubmitting, setIdleCaptureSubmitting] = useState(false);
  const [peekCareMessage, setPeekCareMessage] = useState('');

  const [showFirstHint, setShowFirstHint] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CAPSULE_FIRST_HINT_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const dismissFirstHint = useCallback(() => {
    setShowFirstHint(false);
    try {
      window.localStorage.setItem(CAPSULE_FIRST_HINT_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Calm 30s minute-level refresh for right-side duration badge (#44)
  useEffect(() => {
    const id = window.setInterval(() => setNowMinuteTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Allow SettingsDrawer to replay the 3-part first-time gesture hint (#43)
  useEffect(() => {
    const onReplay = () => {
      try {
        window.localStorage.removeItem(CAPSULE_FIRST_HINT_KEY);
      } catch {
        // ignore storage errors
      }
      setShowFirstHint(true);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CAPSULE_FIRST_HINT_KEY && e.newValue !== '1') {
        setShowFirstHint(true);
      }
    };
    window.addEventListener('floatplan:replay-capsule-hint', onReplay);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('floatplan:replay-capsule-hint', onReplay);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const celebrateTimerRef = useRef<number | null>(null);
  const undockAnimTimerRef = useRef<number | null>(null);
  const postUndockHoverTimerRef = useRef<number | null>(null);
  const dockOutTimerRef = useRef<number | null>(null);
  const spaceSyncTimerRef = useRef<number | null>(null);
  const edgePeekHideTimerRef = useRef<number | null>(null);
  const peekSnoozedUntilRef = useRef<number>(0);
  const titleClickTimerRef = useRef<number | null>(null);
  const capsuleRootRef = useRef<HTMLDivElement | null>(null);
  const idleCaptureDrawerRef = useRef<HTMLDivElement | null>(null);
  const idleCaptureInputRef = useRef<HTMLInputElement>(null);
  const subtaskListRef = useRef<HTMLDivElement | null>(null);
  const subtaskInputRef = useRef<HTMLInputElement | null>(null);
  const pointerInsideRef = useRef(false);
  const lastPointerMoveAtRef = useRef<number>(0);
  const undockingInFlightRef = useRef(false);
  const draggingRef = useRef(false);
  const dragResetTimerRef = useRef<number | null>(null);
  const expandingToPanelRef = useRef(false);
  const expandResetTimerRef = useRef<number | null>(null);
  const subtaskSubmittingRef = useRef(false);
  const { imeInputProps, isImeEvent } = useImeGuard();

  const clearTitleClickTimer = () => {
    if (titleClickTimerRef.current) {
      window.clearTimeout(titleClickTimerRef.current);
      titleClickTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!showFirstHint || collapsed || activePeriodicReminder || activeTaskAlert) return;
    const timer = window.setTimeout(() => {
      dismissFirstHint();
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [showFirstHint, collapsed, activePeriodicReminder, activeTaskAlert, dismissFirstHint]);

  const handleExpandToPanel = () => {
    if (expandingToPanelRef.current) return;
    expandingToPanelRef.current = true;
    if (expandResetTimerRef.current) {
      window.clearTimeout(expandResetTimerRef.current);
    }
    expandResetTimerRef.current = window.setTimeout(() => {
      expandResetTimerRef.current = null;
      expandingToPanelRef.current = false;
    }, 1500);
    clearTitleClickTimer();
    dismissFirstHint();
    if (enterTimerRef.current) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (spaceSyncTimerRef.current) {
      window.clearTimeout(spaceSyncTimerRef.current);
      spaceSyncTimerRef.current = null;
    }
    if (dockOutTimerRef.current) {
      window.clearTimeout(dockOutTimerRef.current);
      dockOutTimerRef.current = null;
    }
    if (edgePeekHideTimerRef.current) {
      window.clearTimeout(edgePeekHideTimerRef.current);
      edgePeekHideTimerRef.current = null;
    }
    onExpandPanel();
  };
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const passivePeekingRef = useRef(passivePeeking);
  passivePeekingRef.current = passivePeeking;
  const hasActiveAlertRef = useRef(false);
  hasActiveAlertRef.current = Boolean(activePeriodicReminder || activeTaskAlert);
  const pointerDragRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const lastSeenAiIdRef = useRef<string | null>(latestAiActivity?.id ?? null);
  const [aiSquadPrefs, setAiSquadPrefs] = useState<AiSquadToggles>(() => {
    const p = loadAppearancePrefs();
    return {
      aiSquadEnabled: p.aiSquadEnabled,
      aiSquadCapsuleHud: p.aiSquadCapsuleHud,
      aiSquadGroupByRepo: p.aiSquadGroupByRepo,
      aiSquadPetSync: p.aiSquadPetSync,
      aiSquadQuietFilter: p.aiSquadQuietFilter,
      aiSquadForegroundSuppress: p.aiSquadForegroundSuppress,
      aiSquadLongTaskCelebrate: p.aiSquadLongTaskCelebrate,
    };
  });
  const [aiSquadSessions, setAiSquadSessions] = useState<AiSquadSession[]>([]);
  const [aiHudCardOpen, setAiHudCardOpen] = useState(false);
  const [aiDetailExpanded, setAiDetailExpanded] = useState(false);
  const [aiPillHovered, setAiPillHovered] = useState(false);
  const [hoveredAiSessionId, setHoveredAiSessionId] = useState<string | null>(null);
  const [selectedAiSessionId, setSelectedAiSessionId] = useState<string | null>(null);
  const [aiHudDismissedKey, setAiHudDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setAutoCarousel(prefs.capsuleAutoCarousel);
      setCapsuleTimelineEnabled(prefs.capsuleTimelineEnabled !== false);
      setCapsuleStyle(prefs.capsuleStyle ?? 'jade');
      setCapsuleTiltEnabled(prefs.capsuleTiltEnabled !== false);
      setCapsuleSoundReactive(prefs.capsuleSoundReactive !== false);
      setCapsuleDndBarrierEnabled(prefs.capsuleDndBarrierEnabled !== false);
      setPetMode(prefs.petMode);
      setPetVariant(resolveActivePetVariant(prefs));
      setPetSize(prefs.petSize ?? 'md');
      setPetName(resolvePetCustomName(prefs, resolveActivePetVariant(prefs)));
      setReduceMotion(Boolean(prefs.reduceMotion));
      setPetActivity(prefs.petActivity ?? 'lively');
      setPetFollowDnd(prefs.petFollowDnd !== false);
      const unlocked = getUnlockedPetAccessories(prefs.petRippleEnergy || 0);
      setPetAccessory(unlocked.includes(prefs.petAccessory) ? prefs.petAccessory : 'none');
      setAiSquadPrefs({
        aiSquadEnabled: prefs.aiSquadEnabled,
        aiSquadCapsuleHud: prefs.aiSquadCapsuleHud,
        aiSquadGroupByRepo: prefs.aiSquadGroupByRepo,
        aiSquadPetSync: prefs.aiSquadPetSync,
        aiSquadQuietFilter: prefs.aiSquadQuietFilter,
        aiSquadForegroundSuppress: prefs.aiSquadForegroundSuppress,
        aiSquadLongTaskCelebrate: prefs.aiSquadLongTaskCelebrate,
      });
    });
  }, []);

  useEffect(() => {
    if (!aiSquadPrefs.aiSquadEnabled || !isTauriEnv()) {
      setAiSquadSessions([]);
      return;
    }
    let cancelled = false;
    const pull = () => {
      void listAiSquadSessions(aiSquadPrefs.aiSquadQuietFilter)
        .then((snap) => {
          if (!cancelled) setAiSquadSessions(snap.sessions);
        })
        .catch(() => {});
    };
    pull();
    const timer = window.setInterval(pull, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [aiSquadPrefs.aiSquadEnabled, aiSquadPrefs.aiSquadQuietFilter]);

  const aiSquadArb = arbitrateAiSquad(aiSquadSessions, aiSquadPrefs);
  const aiVisualMode = React.useMemo(
    () => ({
      running: aiSquadArb.activeCount > 0 ? 1 : 0,
      alert: aiSquadArb.pendingApprovalCount > 0 || aiSquadArb.failedCount > 0 ? 1 : 0,
    }),
    [aiSquadArb.activeCount, aiSquadArb.pendingApprovalCount, aiSquadArb.failedCount],
  );
  const sampleAmbientVisual = React.useCallback(() => ambientSound.sampleVisualSignal(), []);
  const visibleAiSessions = React.useMemo(() => {
    if (!aiSquadPrefs.aiSquadEnabled || !aiSquadPrefs.aiSquadCapsuleHud) return [];
    const filtered = aiSquadPrefs.aiSquadQuietFilter
      ? aiSquadSessions.filter((s) => s.promoted)
      : aiSquadSessions;
    return sortAiSquadSessions(filtered);
  }, [aiSquadSessions, aiSquadPrefs.aiSquadEnabled, aiSquadPrefs.aiSquadCapsuleHud, aiSquadPrefs.aiSquadQuietFilter]);
  const activeInspectAiSession =
    (hoveredAiSessionId ? visibleAiSessions.find((s) => s.sessionId === hoveredAiSessionId) : null) ??
    (selectedAiSessionId ? visibleAiSessions.find((s) => s.sessionId === selectedAiSessionId) : null) ??
    aiSquadArb.primary;
  const primaryAiSession = activeInspectAiSession;
  const primaryAiKey = primaryAiSession
    ? `${primaryAiSession.sessionId}:${primaryAiSession.status}:${primaryAiSession.updatedAt}`
    : null;

  const dayTimeline = React.useMemo(
    () =>
      computeDayTimeline(
        todayAllTasks ?? [...focusedTasks, ...todayPendingTasks],
        new Date(nowMinuteTick),
        logicalToday ?? api.getDefaultLogicalToday(),
      ),
    [todayAllTasks, focusedTasks, todayPendingTasks, nowMinuteTick, logicalToday],
  );

  // Gentle non-intrusive shimmer ONLY when a genuinely new AI event arrives while in capsule mode
  useEffect(() => {
    if (!latestAiActivity) return;
    if (latestAiActivity.id === lastSeenAiIdRef.current) return;
    lastSeenAiIdRef.current = latestAiActivity.id;
    const isFresh =
      latestAiActivity.timestamp >= mountedAtRef.current - 500 ||
      Date.now() - latestAiActivity.timestamp < 3000;
    if (!isFresh) return;
    setAiPulseActive(true);
    hudStore.triggerCapsuleRipple(0.92, 0.5, 0.75, 'ai');
    const tid = window.setTimeout(() => setAiPulseActive(false), 2200);
    return () => window.clearTimeout(tid);
  }, [latestAiActivity?.id, latestAiActivity?.timestamp]);

  useEffect(() => {
    setDockEdge(settings.capsuleDockEdge ?? 'none');
  }, [settings.capsuleDockEdge]);

  // Close any open popovers/menus when toggling DND barrier so no stale overlay lingers (#97)
  useEffect(() => {
    setQuickSwitchOpen(false);
    setContextMenuOpen(false);
    setAiHudCardOpen(false);
    setIdleDrawerMode('none');
    closeSubtasks(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentationDnd]);

  useEffect(() => {
    if (!isTauriEnv()) return;
    const unlisteners: Array<() => void> = [];
    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<CapsuleDockEdge>('capsule-dock-changed', (ev) => {
        setDockEdge(ev.payload);
      }).then((fn) => unlisteners.push(fn));
      listen<boolean>('capsule-collapsed-changed', (ev) => {
        const nextCollapsed = Boolean(ev.payload);
        if (!nextCollapsed && undockingInFlightRef.current) {
          return;
        }
        setCollapsed(nextCollapsed);
        if (!nextCollapsed) {
          if (undockAnimTimerRef.current) {
            window.clearTimeout(undockAnimTimerRef.current);
          }
          setUndockingAnim(true);
          undockAnimTimerRef.current = window.setTimeout(() => {
            undockAnimTimerRef.current = null;
            setUndockingAnim(false);
          }, 190);
        }
      }).then((fn) => unlisteners.push(fn));
      listen<{ taskId?: string }>('focus-attention-pulse', (ev) => {
        if (ev.payload?.taskId) {
          setSelectedId(ev.payload.taskId);
        }
        setPassivePeeking(false);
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
  const isCompact = settings.capsuleSize === 'compact';
  const isLarge = settings.capsuleSize === 'large';
  const toolbarIconBtnClass = isCompact
    ? 'inline-flex items-center justify-center p-0.5 rounded-full shrink-0'
    : 'inline-flex items-center justify-center p-1 rounded-full shrink-0';

  const primaryTask =
    visibleFocused.find((t) => t.id === selectedId) ??
    visibleFocused.find((t) => t.focusState === 'needs_attention') ??
    visibleFocused.find((t) => t.focusStartedAt !== null) ??
    visibleFocused[0] ??
    null;

  const activeIndex = primaryTask
    ? Math.max(
        0,
        visibleFocused.findIndex((t) => t.id === primaryTask.id),
      )
    : 0;

  // Match MainPanel/FocusedStrip: peeking or cycling tasks only changes preview selection, never toggles timer.
  const selectTaskForPreview = (task: Task) => {
    setSelectedId(task.id);
  };

  // Explicit start/switch action used only when user clicks a dedicated Start/Play trigger.
  const startFocusOnTask = (task: Task) => {
    setSelectedId(task.id);
    if (task.focusStartedAt === null) {
      onToggleFocus(task.id);
    }
  };

  const cycleCarousel = (step: 1 | -1) => {
    if (visibleFocused.length <= 1) return;
    setCarouselDir(step);
    const nextIdx = (activeIndex + step + visibleFocused.length) % visibleFocused.length;
    selectTaskForPreview(visibleFocused[nextIdx]);
  };

  // Close open capsule menu/popover/drawer on Escape before host fullscreen exits (#89)
  useEffect(() => {
    const hasOpenOverlay =
      contextMenuOpen ||
      idleDrawerMode !== 'none' ||
      subtasksOpen ||
      quickSwitchOpen ||
      aiHudCardOpen;
    if (!hasOpenOverlay) return;
    const onCaptureEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (contextMenuOpen) setContextMenuOpen(false);
      if (idleDrawerMode !== 'none') setIdleDrawerMode('none');
      if (subtasksOpen) closeSubtasks(false);
      if (quickSwitchOpen) setQuickSwitchOpen(false);
      if (aiHudCardOpen) setAiHudCardOpen(false);
    };
    window.addEventListener('keydown', onCaptureEscape, true);
    return () => window.removeEventListener('keydown', onCaptureEscape, true);
  }, [contextMenuOpen, idleDrawerMode, subtasksOpen, quickSwitchOpen, aiHudCardOpen]);

  // Multi-task 6-second auto-carousel (pauses on hover, keyboard focus, reduced-motion, subtasksOpen, collapsed, celebrating)
  useEffect(() => {
    if (
      !autoCarousel ||
      prefersReducedMotion ||
      visibleFocused.length <= 1 ||
      hovered ||
      keyboardFocused ||
      collapsed ||
      subtasksOpen ||
      quickSwitchOpen ||
      contextMenuOpen ||
      Boolean(celebrating) ||
      Boolean(activePeriodicReminder) ||
      Boolean(activeTaskAlert)
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setSelectedId((curId) => {
        const idx = visibleFocused.findIndex((t) => t.id === curId);
        const nextIdx = idx === -1 ? 1 % visibleFocused.length : (idx + 1) % visibleFocused.length;
        return visibleFocused[nextIdx].id;
      });
    }, 6000);
    return () => window.clearInterval(id);
  }, [
    autoCarousel,
    prefersReducedMotion,
    visibleFocused,
    hovered,
    keyboardFocused,
    collapsed,
    subtasksOpen,
    quickSwitchOpen,
    contextMenuOpen,
    idleDrawerMode,
    aiHudCardOpen,
    celebrating,
    activePeriodicReminder,
    activeTaskAlert,
  ]);

  const quickSwitchCandidates = [
    ...visibleFocused.filter((t) => t.id !== primaryTask?.id),
    ...todayPendingTasks.filter(
      (t) => t.id !== primaryTask?.id && !visibleFocused.some((f) => f.id === t.id),
    ),
  ].slice(0, 6);

  const showSwitcherList = visibleFocused.length > 1 && !subtasksOpen && !quickSwitchOpen && hovered && !celebrating;
  const showAiPeekCard = Boolean(
    aiSquadPrefs.aiSquadEnabled &&
      aiSquadPrefs.aiSquadCapsuleHud &&
      primaryAiSession &&
      !celebrating &&
      !activeTaskAlert &&
      !activePeriodicReminder &&
      !quickSwitchOpen &&
      !showSwitcherList &&
      !subtasksOpen &&
      idleDrawerMode === 'none' &&
      (aiHudCardOpen ||
        aiPillHovered ||
        ((aiSquadArb.pendingApprovalCount > 0 || aiSquadArb.failedCount > 0) &&
          aiHudDismissedKey !== primaryAiKey)),
  );

  useEffect(() => {
    if (!primaryTask && subtasksOpen) {
      closeSubtasks(true);
    }
    if (primaryTask && idleDrawerMode !== 'none') {
      setIdleDrawerMode('none');
    }
  }, [primaryTask, subtasksOpen, idleDrawerMode]);

  useEffect(() => {
    if (idleDrawerMode === 'capture') {
      const id = window.setTimeout(() => {
        idleCaptureInputRef.current?.focus();
      }, 40);
      const handleOutsideMouseDown = (e: MouseEvent) => {
        if (isImeEvent()) return;
        const target = e.target as Node;
        if (idleCaptureDrawerRef.current && !idleCaptureDrawerRef.current.contains(target)) {
          setIdleDrawerMode('none');
        }
      };
      const handleWindowBlur = () => {
        if (isImeEvent()) return;
        setIdleDrawerMode('none');
      };
      window.addEventListener('mousedown', handleOutsideMouseDown);
      window.addEventListener('blur', handleWindowBlur);
      return () => {
        window.clearTimeout(id);
        window.removeEventListener('mousedown', handleOutsideMouseDown);
        window.removeEventListener('blur', handleWindowBlur);
      };
    }
  }, [idleDrawerMode, isImeEvent]);

  const startUndockAnimation = () => {
    if (undockAnimTimerRef.current) {
      window.clearTimeout(undockAnimTimerRef.current);
    }
    setUndockingAnim(true);
    undockAnimTimerRef.current = window.setTimeout(() => {
      undockAnimTimerRef.current = null;
      setUndockingAnim(false);
    }, 190);
  };

  const triggerDockCollapse = () => {
    if (postUndockHoverTimerRef.current) {
      window.clearTimeout(postUndockHoverTimerRef.current);
      postUndockHoverTimerRef.current = null;
    }
    if (dockOutTimerRef.current) {
      window.clearTimeout(dockOutTimerRef.current);
    }
    setPassivePeeking(false);
    setHovered(false);
    closeSubtasks(true);
    setQuickSwitchOpen(false);
    setIdleDrawerMode('none');
    setDockingOut(true);
    dockOutTimerRef.current = window.setTimeout(() => {
      dockOutTimerRef.current = null;
      setDockingOut(false);
      setCollapsed(true);
      void api.setCapsuleCollapsed(true);
    }, 130);
  };

  const triggerUndockExpand = async (expandHoverAfter = false, passivePeek = false) => {
    if (undockingInFlightRef.current) return;
    undockingInFlightRef.current = true;
    if (passivePeek) {
      setHovered(false);
      setPeekCareMessage(pickAutoPeekCareMessage(todayFocusedSec, locale, new Date()));
    }
    try {
      await api.setCapsuleCollapsed(false, passivePeek);
    } catch {
      // Fall back to UI expand even if window IPC reports an error
    } finally {
      window.requestAnimationFrame(() => {
        undockingInFlightRef.current = false;
        setPassivePeeking(passivePeek);
        setCollapsed(false);
        startUndockAnimation();
        if (expandHoverAfter && !passivePeek) {
          if (postUndockHoverTimerRef.current) {
            window.clearTimeout(postUndockHoverTimerRef.current);
          }
          postUndockHoverTimerRef.current = window.setTimeout(() => {
            postUndockHoverTimerRef.current = null;
            if (pointerInsideRef.current && !collapsedRef.current && !passivePeekingRef.current) {
              setHovered(true);
            }
          }, 100);
        }
      });
    }
  };


  // Periodic Edge Peek: when docked & collapsed with active tasks, briefly peek out every N minutes and auto-retract
  useEffect(() => {
    const edgePeekEnabled = settings.capsuleEdgePeek !== false;
    const autoHideEnabled = settings.capsuleAutoHide !== false;
    const intervalMin = Math.max(5, Math.min(60, settings.capsuleEdgePeekIntervalMin ?? 15));

    if (!edgePeekEnabled || !autoHideEnabled || dockEdge === 'none' || !collapsed || visibleFocused.length === 0) {
      return;
    }

    const timerId = window.setInterval(() => {
      if (
        !collapsedRef.current ||
        pointerInsideRef.current ||
        undockingInFlightRef.current ||
        Date.now() < peekSnoozedUntilRef.current
      ) {
        return;
      }
      void triggerUndockExpand(false, true);
      if (edgePeekHideTimerRef.current) {
        window.clearTimeout(edgePeekHideTimerRef.current);
      }
      edgePeekHideTimerRef.current = window.setTimeout(() => {
        edgePeekHideTimerRef.current = null;
        if (passivePeekingRef.current && !collapsedRef.current && !hasActiveAlertRef.current) {
          triggerDockCollapse();
        }
      }, 5500);
    }, intervalMin * 60_000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [
    settings.capsuleEdgePeek,
    settings.capsuleAutoHide,
    settings.capsuleEdgePeekIntervalMin,
    dockEdge,
    collapsed,
    visibleFocused.length,
  ]);

  useEffect(() => {
    if (!activePeriodicReminder && !activeTaskAlert) return;
    if (edgePeekHideTimerRef.current) {
      window.clearTimeout(edgePeekHideTimerRef.current);
      edgePeekHideTimerRef.current = null;
    }
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (passivePeekingRef.current || collapsedRef.current) {
      setPassivePeeking(false);
      void api
        .setCapsuleCollapsed(false, false)
        .catch(() => {})
        .finally(() => {
          setCollapsed(false);
        });
    }
  }, [activePeriodicReminder, activeTaskAlert]);

  useEffect(() => {
    return () => {
      if (edgePeekHideTimerRef.current) {
        window.clearTimeout(edgePeekHideTimerRef.current);
      }
      if (expandResetTimerRef.current) {
        window.clearTimeout(expandResetTimerRef.current);
      }
    };
  }, []);

  // Re-sync native window frame after macOS Space switches so WKWebView never stays clipped
  useEffect(() => {
    if (!isTauriEnv()) return;
    const scheduleSpaceSync = () => {
      if (spaceSyncTimerRef.current) {
        window.clearTimeout(spaceSyncTimerRef.current);
      }
      spaceSyncTimerRef.current = window.setTimeout(() => {
        spaceSyncTimerRef.current = null;
        if (expandingToPanelRef.current) return;
        if (collapsedRef.current) {
          void api.setCapsuleCollapsed(true);
        } else {
          setSpaceSyncTick((n) => n + 1);
        }
      }, 140);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleSpaceSync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleSpaceSync);
    window.addEventListener('pageshow', scheduleSpaceSync);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleSpaceSync);
      window.removeEventListener('pageshow', scheduleSpaceSync);
      if (spaceSyncTimerRef.current) {
        window.clearTimeout(spaceSyncTimerRef.current);
        spaceSyncTimerRef.current = null;
      }
    };
  }, []);

  // Auto-hide after 5s when docked to screen edge
  useEffect(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    const autoHideEnabled = settings.capsuleAutoHide !== false;
    if (
      !collapsed &&
      !passivePeeking &&
      dockEdge !== 'none' &&
      autoHideEnabled &&
      !pinned &&
      !hovered &&
      !subtasksOpen &&
      !quickSwitchOpen &&
      !contextMenuOpen &&
      idleDrawerMode === 'none' &&
      !aiHudCardOpen &&
      !celebrating &&
      !activePeriodicReminder &&
      !activeTaskAlert
    ) {
      autoHideTimerRef.current = window.setTimeout(() => {
        triggerDockCollapse();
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
    passivePeeking,
    dockEdge,
    settings.capsuleAutoHide,
    pinned,
    hovered,
    subtasksOpen,
    quickSwitchOpen,
    contextMenuOpen,
    idleDrawerMode,
    celebrating,
    activePeriodicReminder,
    activeTaskAlert,
  ]);

  const capsulePetSizePx = resolvePetSizePx(petSize, 'capsule');
  const cornerPetActive = petMode === 'both' || petMode === 'capsule';
  const cornerPetDndHidden = Boolean(
    petFollowDnd && (presentationDnd || isRemindersMuted(settings)),
  );
  const capsulePatrolActive =
    cornerPetActive &&
    !cornerPetDndHidden &&
    !prefersReducedMotion &&
    !reduceMotion &&
    (petActivity === 'lively' || petActivity === 'roam');
  // Reserve full headroom for the standing pet (+10px clearance for !/zZ/♥/+1 badges) so nothing clips (#66)
  const edgePetMarginTop = !cornerPetActive ? 0 : capsulePetSizePx + 10;

  // Ear-peek mode: stay tucked behind the capsule top edge most of the time, popping out on click or key events
  const [petAwake, setPetAwake] = useState(false);
  const [petInteracting, setPetInteracting] = useState(false);
  const petTuckTimerRef = useRef<number | null>(null);

  const wakeCapsulePet = useCallback((durationMs = 6000) => {
    setPetAwake(true);
    if (petTuckTimerRef.current) {
      window.clearTimeout(petTuckTimerRef.current);
      petTuckTimerRef.current = null;
    }
    if (durationMs > 0) {
      petTuckTimerRef.current = window.setTimeout(() => {
        petTuckTimerRef.current = null;
        setPetAwake(false);
      }, durationMs);
    }
  }, []);

  useEffect(() => {
    return subscribePetEvent((ev) => {
      if (
        ev.kind === 'task_done' ||
        ev.kind === 'subtask_done' ||
        ev.kind === 'all_done' ||
        ev.kind === 'accessory_unlocked'
      ) {
        wakeCapsulePet(6000);
      }
    });
  }, [wakeCapsulePet]);

  const hasAnyNeedsAttention = focusedTasks.some((t) => t.focusState === 'needs_attention');
  const petForcedAwake = Boolean(
    celebrating ||
      activePeriodicReminder ||
      activeTaskAlert ||
      passivePeeking ||
      hasAnyNeedsAttention ||
      aiSquadArb.pendingApprovalCount > 0 ||
      aiSquadArb.failedCount > 0,
  );

  useEffect(() => {
    if (petTuckTimerRef.current) {
      window.clearTimeout(petTuckTimerRef.current);
      petTuckTimerRef.current = null;
    }
    if (petAwake && !petInteracting && !petForcedAwake) {
      petTuckTimerRef.current = window.setTimeout(() => {
        petTuckTimerRef.current = null;
        setPetAwake(false);
      }, 6000);
    }
    return () => {
      if (petTuckTimerRef.current) {
        window.clearTimeout(petTuckTimerRef.current);
        petTuckTimerRef.current = null;
      }
    };
  }, [petAwake, petInteracting, petForcedAwake]);

  const renderCapsulePet = (
    petMood: PetMood,
    opts: { hasAiWaiting: boolean; hideOnToolbar: boolean; forceAwake?: boolean },
  ) => {
    if (!cornerPetActive) return null;
    const is3dPet = petVariant === 'dewdrop' || petVariant === 'cat' || petVariant === 'otter';
    const isPeeking = is3dPet ? false : !(petAwake || petForcedAwake || opts.forceAwake);
    if (capsulePatrolActive && !is3dPet) {
      return (
        <div
          aria-hidden={opts.hideOnToolbar || undefined}
          inert={opts.hideOnToolbar || undefined}
          className={`transition-[opacity,transform] duration-150 ${
            opts.hideOnToolbar ? 'opacity-0 pointer-events-none translate-y-2' : 'opacity-100'
          }`}
        >
          <EdgePatrolPet
            variant={petVariant}
            mood={petMood}
            locale={locale}
            size={capsulePetSizePx}
            accessory={petAccessory}
            petName={petName}
            focusedSec={todayFocusedSec}
            activity={petActivity}
            surface="capsule"
            timelinePct={capsuleTimelineEnabled ? dayTimeline.petTimelinePct : null}
            quiet={false}
            hidden={opts.hideOnToolbar}
            peeking={isPeeking}
            onInteractChange={setPetInteracting}
          />
        </div>
      );
    }
    const cornerTucked = opts.hideOnToolbar || isPeeking;
    const cornerPeekDropPx = capsulePetSizePx + 6;
    return (
      <div
        aria-hidden={cornerTucked || undefined}
        inert={cornerTucked || undefined}
        className={`pointer-events-none absolute inset-0 overflow-visible ${
          is3dPet ? 'z-20' : ''
        } ${cornerTucked ? 'opacity-0' : 'opacity-100'}`}
        style={{
          clipPath: isPeeking ? 'inset(-120px -24px 100% -24px)' : 'inset(-120px -24px -24px -24px)',
          transition:
            prefersReducedMotion || reduceMotion
              ? 'none'
              : 'clip-path 320ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 220ms ease',
        }}
      >
        <div
          className={`absolute inset-0 overflow-visible ${cornerTucked ? 'pointer-events-none' : ''}`}
          style={{
            transform: isPeeking ? `translateY(${cornerPeekDropPx}px)` : 'translateY(0px)',
            transition:
              prefersReducedMotion || reduceMotion
                ? 'none'
                : 'transform 320ms cubic-bezier(0.22, 1.28, 0.36, 1)',
          }}
          onPointerEnter={() => {
            if (!cornerTucked) setPetInteracting(true);
          }}
          onPointerLeave={() => setPetInteracting(false)}
        >
          <CapsuleCornerPet
            variant={petVariant}
            mood={petMood}
            locale={locale}
            size={capsulePetSizePx}
            accessory={petAccessory}
            dockEdge={dockEdge}
            dndHidden={cornerPetDndHidden}
            hiddenByToolbar={cornerTucked}
            hasAiWaiting={opts.hasAiWaiting}
            reduceMotion={prefersReducedMotion || reduceMotion}
            onAiCueClick={() => setAiPillHovered(true)}
          />
        </div>
      </div>
    );
  };
  const rawShowHoverToolbar =
    (pillOrToolbarHovered || keyboardFocused) &&
    !celebrating &&
    !activeTaskAlert &&
    idleDrawerMode !== 'capture' &&
    !subtasksOpen;

  useEffect(() => {
    if (toolbarBufferTimerRef.current) {
      window.clearTimeout(toolbarBufferTimerRef.current);
      toolbarBufferTimerRef.current = null;
    }
    if (rawShowHoverToolbar) {
      setToolbarCloseBuffered(true);
      return;
    }
    if (edgePetMarginTop === 0 && !collapsed && !presentationDnd && !draggingRef.current) {
      toolbarBufferTimerRef.current = window.setTimeout(() => {
        toolbarBufferTimerRef.current = null;
        setToolbarCloseBuffered(false);
      }, 280);
    } else {
      setToolbarCloseBuffered(false);
    }
    return () => {
      if (toolbarBufferTimerRef.current) {
        window.clearTimeout(toolbarBufferTimerRef.current);
        toolbarBufferTimerRef.current = null;
      }
    };
  }, [rawShowHoverToolbar, edgePetMarginTop, collapsed, presentationDnd]);

  const showHoverToolbar =
    rawShowHoverToolbar || (edgePetMarginTop === 0 && toolbarCloseBuffered && !collapsed && !presentationDnd);
  // Pet and hover toolbar share ONE top headroom slot so the toolbar sits tightly 6px above the pill.
  const topSlotHeight = Math.max(edgePetMarginTop, showHoverToolbar ? 38 : 0);

  const hasBottomPopover = Boolean(
    contextMenuOpen ||
      showAiPeekCard ||
      dndExitSummary ||
      showFirstHint ||
      (!primaryTask && idleDrawerMode !== 'none') ||
      (primaryTask && (quickSwitchOpen || showSwitcherList || subtasksOpen || passivePeeking)),
  );

  useCapsuleTilt(pillSurfaceRef, pillContentRef, {
    enabled:
      capsuleTiltEnabled &&
      !hasBottomPopover &&
      !collapsed &&
      !prefersReducedMotion &&
      !reduceMotion,
    draggingRef,
  });

  // Measure real bottom drawer/popover height to eliminate OS window hard-clipping
  useEffect(() => {
    const el = bottomTrayRef.current;
    if (!el || !hasBottomPopover) {
      setMeasuredBottomExtra(0);
      return;
    }
    let rafId = 0;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      const next = h > 0 ? Math.min(420, h + 8) : 0;
      setMeasuredBottomExtra((prev) => (Math.abs(prev - next) <= 2 ? prev : next));
    };
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };
    schedule();
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    hasBottomPopover,
    primaryTask?.id,
    primaryTask?.subtasks.length,
    quickSwitchOpen,
    showSwitcherList,
    subtasksOpen,
    contextMenuOpen,
    idleDrawerMode,
    showAiPeekCard,
    dndExitSummary,
    showFirstHint,
    passivePeeking,
    collapsed,
    presentationDnd,
  ]);

  useEffect(() => {
    if (collapsed || presentationDnd) {
      setPillOrToolbarHovered(false);
    }
  }, [collapsed, presentationDnd]);

  useEffect(() => {
    if (presentationDnd && capsuleDndBarrierEnabled) {
      void api.setCapsuleLayout(0, 0, sizeSpec.width, 14).then(setToolbarPlacement);
      return;
    }
    if (collapsed || dockingOut || expandingToPanelRef.current || draggingRef.current) return;
    if (passivePeeking) {
      const passiveBottom = Math.max(showAiPeekCard ? 108 : 66, measuredBottomExtra);
      void api
        .setCapsuleLayout(edgePetMarginTop, passiveBottom, sizeSpec.width)
        .then(setToolbarPlacement);
      return;
    }
    if (activePeriodicReminder || activeTaskAlert) {
      const alertBottomExtra = Math.max(0, 40 - sizeSpec.height);
      void api.setCapsuleLayout(0, alertBottomExtra, sizeSpec.width).then(setToolbarPlacement);
      return;
    }

    const topExtra = topSlotHeight;
    let bottomExtra = 0;

    if (contextMenuOpen) {
      bottomExtra = primaryTask ? 216 : 178;
    } else if (!primaryTask) {
      if (idleDrawerMode === 'pick') {
        const rows = Math.min(Math.max(todayPendingTasks.length, 1), 5);
        bottomExtra = rows * 32 + 76;
      } else if (idleDrawerMode === 'capture') {
        bottomExtra = 108;
      }
    } else if (quickSwitchOpen) {
      const subRows = Math.min(primaryTask.subtasks.length, 4);
      const subSectionH = subRows > 0 ? Math.min(130, subRows * 26 + 34) : 0;
      const taskRows = Math.max(1, Math.min(quickSwitchCandidates.length, 5));
      bottomExtra = Math.min(340, subSectionH + taskRows * 32 + 68);
    } else if (showSwitcherList) {
      bottomExtra = Math.min(260, Math.min(visibleFocused.length, 4) * 46 + 24);
    } else if (subtasksOpen) {
      const rows = Math.min(Math.max(primaryTask.subtasks.length, 1), 5);
      const allDone =
        primaryTask.subtasks.length > 0 && primaryTask.subtasks.every((s) => s.completed);
      bottomExtra = Math.min(280, rows * 30 + 80 + (allDone ? 34 : 0));
    }

    if (bottomExtra === 0 && showAiPeekCard) {
      bottomExtra = 108;
    } else if (bottomExtra === 0 && dndExitSummary) {
      bottomExtra = 54;
    } else if (bottomExtra === 0 && showFirstHint && !celebrating && !activeTaskAlert) {
      bottomExtra = 34;
    } else if (bottomExtra === 0) {
      bottomExtra = 6;
    }

    if (hasBottomPopover && measuredBottomExtra > 0) {
      bottomExtra = Math.min(420, Math.max(bottomExtra, measuredBottomExtra));
    }

    void api
      .setCapsuleLayout(topExtra, bottomExtra, sizeSpec.width)
      .then(setToolbarPlacement);
  }, [
    presentationDnd,
    capsuleDndBarrierEnabled,
    capsuleTimelineEnabled,
    edgePetMarginTop,
    pillOrToolbarHovered,
    showHoverToolbar,
    topSlotHeight,
    hasBottomPopover,
    measuredBottomExtra,
    petMode,
    petSize,
    petActivity,
    prefersReducedMotion,
    reduceMotion,
    dndExitSummary,
    collapsed,
    passivePeeking,
    dockingOut,
    activePeriodicReminder,
    activeTaskAlert,
    primaryTask,
    hovered,
    celebrating,
    showSwitcherList,
    subtasksOpen,
    quickSwitchOpen,
    contextMenuOpen,
    quickSwitchCandidates.length,
    idleDrawerMode,
    showAiPeekCard,
    todayPendingTasks.length,
    sizeSpec.width,
    sizeSpec.height,
    visibleFocused.length,
    primaryTask?.subtasks.length,
    primaryTask?.subtasks.filter((s) => s.completed).length,
    spaceSyncTick,
    showFirstHint,
  ]);

  const clearEnterTimer = () => {
    if (enterTimerRef.current) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
  };

  const forceDismissHover = useCallback(() => {
    pointerInsideRef.current = false;
    clearEnterTimer();
    if (postUndockHoverTimerRef.current) {
      window.clearTimeout(postUndockHoverTimerRef.current);
      postUndockHoverTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setHovered(false);
    setPillOrToolbarHovered(false);
    setKeyboardFocused(false);
  }, []);

  useEffect(() => {
    const onPointerDownCapture = () => {
      lastInputModalityRef.current = 'pointer';
      setKeyboardFocused(false);
    };
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.key === 'Tab' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'Enter' ||
        e.key === ' '
      ) {
        lastInputModalityRef.current = 'keyboard';
      }
    };
    window.addEventListener('pointerdown', onPointerDownCapture, true);
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
      window.removeEventListener('keydown', onKeyDownCapture, true);
    };
  }, []);

  const handleCapsuleFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (lastInputModalityRef.current === 'keyboard') {
      setKeyboardFocused(true);
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && typeof target.matches === 'function' && target.matches(':focus-visible')) {
      setKeyboardFocused(true);
    } else {
      setKeyboardFocused(false);
    }
  }, []);

  const handleMouseEnter = () => {
    if (passivePeekingRef.current) return;
    pointerInsideRef.current = true;
    lastPointerMoveAtRef.current = Date.now();
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (hovered && !collapsed) return;
    clearEnterTimer();
    const delayMs = collapsed ? 180 : CAPSULE_GESTURE.CAPSULE_HOVER_DELAY_MS;
    enterTimerRef.current = window.setTimeout(() => {
      enterTimerRef.current = null;
      if (!pointerInsideRef.current) return;
      if (collapsedRef.current) {
        void triggerUndockExpand(true);
      } else {
        lastPointerMoveAtRef.current = Date.now();
        setHovered(true);
      }
    }, delayMs);
  };

  const handleMouseLeave = () => {
    if (passivePeekingRef.current) return;
    pointerInsideRef.current = false;
    clearEnterTimer();
    if (postUndockHoverTimerRef.current) {
      window.clearTimeout(postUndockHoverTimerRef.current);
      postUndockHoverTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      if (!pointerInsideRef.current) {
        setHovered(false);
        setPillOrToolbarHovered(false);
        if (lastInputModalityRef.current !== 'keyboard') {
          setKeyboardFocused(false);
          const active = document.activeElement as HTMLElement | null;
          if (active && capsuleRootRef.current?.contains(active) && active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA') {
            active.blur();
          }
        }
      }
    }, 220);
  };

  // Fallback dismissal for non-activating floating windows where WKWebView/OS may drop DOM mouseleave
  useEffect(() => {
    const onWindowBlur = () => {
      forceDismissHover();
    };
    const onDocumentMouseLeave = () => {
      pointerInsideRef.current = false;
      clearEnterTimer();
      if (postUndockHoverTimerRef.current) {
        window.clearTimeout(postUndockHoverTimerRef.current);
        postUndockHoverTimerRef.current = null;
      }
      if (leaveTimerRef.current) {
        window.clearTimeout(leaveTimerRef.current);
      }
      leaveTimerRef.current = window.setTimeout(() => {
        leaveTimerRef.current = null;
        if (!pointerInsideRef.current) {
          setHovered(false);
          setPillOrToolbarHovered(false);
          if (lastInputModalityRef.current !== 'keyboard') {
            setKeyboardFocused(false);
            const active = document.activeElement as HTMLElement | null;
            if (active && capsuleRootRef.current?.contains(active) && active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA') {
              active.blur();
            }
          }
        }
      }, 180);
    };
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('mouseleave', onDocumentMouseLeave);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('mouseleave', onDocumentMouseLeave);
    };
  }, [forceDismissHover]);

  // Watchdog while hover toolbar is open: if no pointer activity and :hover is no longer matched, auto-dismiss
  useEffect(() => {
    if (!hovered && !pillOrToolbarHovered) return;
    lastPointerMoveAtRef.current = Date.now();
    const onPointerMove = () => {
      lastPointerMoveAtRef.current = Date.now();
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    const watchdogId = window.setInterval(() => {
      const idleMs = Date.now() - lastPointerMoveAtRef.current;
      if (idleMs < 1400) return;
      const rootEl = capsuleRootRef.current;
      const stillHovered = rootEl ? rootEl.matches(':hover') : false;
      if (!stillHovered || idleMs >= 2600) {
        forceDismissHover();
      }
    }, 600);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.clearInterval(watchdogId);
    };
  }, [hovered, pillOrToolbarHovered, forceDismissHover]);

  const handlePillPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;
    pointerDragRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handlePillPointerMove = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      hudStore.setCapsulePointer(
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
        true,
      );
    }
    const st = pointerDragRef.current;
    if (!st || st.dragged) return;
    if ((e.buttons & 1) === 0) {
      pointerDragRef.current = null;
      return;
    }
    if (Math.hypot(e.clientX - st.x, e.clientY - st.y) >= 4) {
      st.dragged = true;
      draggingRef.current = true;
      if (dragResetTimerRef.current) {
        window.clearTimeout(dragResetTimerRef.current);
      }
      forceDismissHover();
      void api.startWindowDrag().finally(() => {
        dragResetTimerRef.current = window.setTimeout(() => {
          dragResetTimerRef.current = null;
          draggingRef.current = false;
        }, 360);
      });
    }
  };

  const handlePillPointerLeave = () => {
    hudStore.setCapsulePointer(0.5, 0.5, false);
  };

  const handlePillPointerUp = () => {
    pointerDragRef.current = null;
  };

  const handlePillTitleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pointerDragRef.current?.dragged || expandingToPanelRef.current) return;
    clearTitleClickTimer();
    dismissFirstHint();
    closeSubtasks(true);
    setContextMenuOpen(false);
    setQuickSwitchOpen((o) => !o);
  };

  const handlePillTitleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearTitleClickTimer();
    setQuickSwitchOpen(false);
    handleExpandToPanel();
  };

  const handleDragStart = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;
    draggingRef.current = true;
    if (dragResetTimerRef.current) {
      window.clearTimeout(dragResetTimerRef.current);
    }
    forceDismissHover();
    void api.startWindowDrag().finally(() => {
      dragResetTimerRef.current = window.setTimeout(() => {
        dragResetTimerRef.current = null;
        draggingRef.current = false;
      }, 360);
    });
  };

  const handleCapsuleComplete = (task: Task) => {
    if (celebrateTimerRef.current) {
      window.clearTimeout(celebrateTimerRef.current);
    }
    closeSubtasks(true);
    hudStore.triggerCompletionDash(900);
    hudStore.triggerCapsuleRipple(0.5, 0.5, 1.25, 'complete');
    hudStore.triggerSurge(1.15, 'complete');
    setCelebrating({ taskId: task.id, title: task.title });
    onToggleComplete(task.id);
    celebrateTimerRef.current = window.setTimeout(() => {
      setCelebrating(null);
    }, 8000);
  };

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current) window.clearTimeout(celebrateTimerRef.current);
      if (enterTimerRef.current) window.clearTimeout(enterTimerRef.current);
      if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
      if (autoHideTimerRef.current) window.clearTimeout(autoHideTimerRef.current);
      if (undockAnimTimerRef.current) window.clearTimeout(undockAnimTimerRef.current);
      if (postUndockHoverTimerRef.current) window.clearTimeout(postUndockHoverTimerRef.current);
      if (dockOutTimerRef.current) window.clearTimeout(dockOutTimerRef.current);
      if (spaceSyncTimerRef.current) window.clearTimeout(spaceSyncTimerRef.current);
      if (edgePeekHideTimerRef.current) window.clearTimeout(edgePeekHideTimerRef.current);
      if (dragResetTimerRef.current) window.clearTimeout(dragResetTimerRef.current);
      if (titleClickTimerRef.current) window.clearTimeout(titleClickTimerRef.current);
    };
  }, []);

  // ==================== MAGNETIC EDGE-DOCKED HANDLE ====================
  if (collapsed && !activePeriodicReminder && !activeTaskAlert) {
    const isTop = dockEdge === 'top';
    const isRight = dockEdge === 'right';
    const alignClass = isRight
      ? 'items-center justify-end pr-[1px]'
      : isTop
        ? 'items-start justify-center pt-[1px]'
        : 'items-center justify-start pl-[1px]';

    const edgeDots = (visibleFocused.length > 0 ? visibleFocused : [null]).slice(0, 3);
    const primaryBladeColor = resolveEdgeHandleColor(
      edgeDots[0],
      edgeDots[0] ? isTaskOverdue(edgeDots[0]) : false,
    );
    return (
      <div
        className={`pointer-events-none h-full w-full bg-transparent flex ${alignClass} select-none`}
      >
        <div
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={() => void triggerUndockExpand(false)}
          data-dock-edge={dockEdge}
          title={c.hoverToExpandTitle}
          className={`group pointer-events-auto relative flex items-center justify-center cursor-pointer ${aiPulseActive ? 'fp-capsule-ai-pulse' : ''} ${
            isTop ? 'h-[11px] hover:h-[18px] w-[104px]' : 'w-[10px] hover:w-[20px] h-[88px]'
          } transition-[width,height] duration-180 ease-out`}
        >
          <svg
            aria-hidden="true"
            viewBox={isTop ? '0 0 104 20' : '0 0 22 88'}
            className="fp-edge-bulge-blade pointer-events-none absolute inset-0 w-full h-full overflow-visible"
            data-edge={dockEdge}
            preserveAspectRatio="none"
          >
            <path
              d={
                isTop
                  ? 'M 4 0 L 100 0 Q 92 14 52 15 Q 12 14 4 0 Z'
                  : isRight
                    ? 'M 22 4 L 22 84 Q 8 76 7 44 Q 8 12 22 4 Z'
                    : 'M 0 4 L 0 84 Q 14 76 15 44 Q 14 12 0 4 Z'
              }
              fill="var(--fp-capsule-bg, rgba(16, 32, 30, 0.86))"
              stroke={primaryBladeColor}
              strokeOpacity="0.55"
              strokeWidth="1.2"
            />
          </svg>
          <div
            className={`relative z-10 flex ${isTop ? 'flex-row' : 'flex-col'} items-center gap-[3px] ${
              isTop ? 'pb-[2px]' : isRight ? 'pl-[3px]' : 'pr-[3px]'
            }`}
          >
            {edgeDots.map((t, i) => {
              const color = resolveEdgeHandleColor(t, t ? isTaskOverdue(t) : false);
              return (
                <span
                  key={t?.id ?? `idle-${i}`}
                  className={`rounded-full ${prefersReducedMotion ? '' : 'fp-edge-glow'} ${
                    isTop ? 'h-[3px] w-[14px]' : 'w-[3px] h-[14px]'
                  }`}
                  style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}` }}
                />
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ==================== DND BARRIER SLIM 9PX LIGHT BAR (#46) ====================
  if (presentationDnd && capsuleDndBarrierEnabled) {
    const alertDots = visibleAiSessions.filter(
      (s) => s.status === 'needs_approval' || s.status === 'failed',
    );
    const hasNeedsApproval = alertDots.some((d) => d.status === 'needs_approval');
    const hasAlert = alertDots.length > 0;
    return (
      <div className="h-full w-full flex items-center justify-center bg-transparent select-none px-1">
        <div
          role="button"
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if ((e.target as HTMLElement).closest('button')) return;
            dndBarPointerDownRef.current = { x: e.clientX, y: e.clientY, dragged: false };
            handleDragStart(e);
          }}
          onPointerMove={(e) => {
            const st = dndBarPointerDownRef.current;
            if (!st) return;
            if (Math.hypot(e.clientX - st.x, e.clientY - st.y) >= 4) {
              st.dragged = true;
            }
          }}
          onClick={() => {
            const wasDragged = Boolean(dndBarPointerDownRef.current?.dragged);
            dndBarPointerDownRef.current = null;
            if (wasDragged) return;
            onTogglePresentationDnd?.();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTogglePresentationDnd?.();
            }
          }}
          className="h-[18px] w-full rounded-full glass-capsule fp-dnd-barrier-bar flex items-center justify-between gap-2 px-2.5 cursor-pointer transition-opacity opacity-95 hover:opacity-100"
          style={{
            borderColor: hasNeedsApproval
              ? 'var(--fp-amber-border, rgba(217,119,6,0.68))'
              : hasAlert
                ? 'var(--fp-rose-border, rgba(225,29,72,0.6))'
                : 'var(--fp-border-strong)',
            backgroundColor: hasNeedsApproval
              ? 'rgba(245, 158, 11, 0.22)'
              : hasAlert
                ? 'rgba(244, 63, 94, 0.2)'
                : undefined,
          }}
          title={
            isZh
              ? '勿扰结界中：点击退出勿扰结界，拖拽可调整位置'
              : 'DND barrier active: click to exit, drag to reposition'
          }
          aria-label={isZh ? '勿扰结界灯条，点击退出' : 'DND barrier light bar, click to exit'}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: hasNeedsApproval
                  ? '#d97706'
                  : hasAlert
                    ? '#e11d48'
                    : 'var(--fp-accent)',
              }}
              aria-hidden="true"
            />
            <span
              className="text-[9.5px] font-medium truncate leading-none"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {isZh ? '勿扰中' : 'DND'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {alertDots.slice(0, 4).map((sess) => {
              const isWait = sess.status === 'needs_approval';
              const label = `${getAiToolLabel(sess.tool)} · ${buildAiStatusMeta(sess.status, locale).label}`;
              return (
                <button
                  key={sess.sessionId}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (sess.boundTaskId) {
                      onJumpToSource(sess.boundTaskId);
                    } else {
                      setSelectedAiSessionId(sess.sessionId);
                      setAiHudCardOpen(true);
                      onTogglePresentationDnd?.();
                    }
                  }}
                  className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                    isWait && !prefersReducedMotion && !reduceMotion ? 'fp-ai-dot-breathe' : ''
                  }`}
                  style={{
                    backgroundColor: isWait ? '#f59e0b' : '#f43f5e',
                  }}
                  title={label}
                  aria-label={label}
                />
              );
            })}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePresentationDnd?.();
              }}
              className="inline-flex items-center rounded-full px-1.5 py-[1px] text-[9px] font-semibold leading-none transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
              aria-label={isZh ? '退出勿扰结界' : 'Exit DND barrier'}
            >
              {isZh ? '退出' : 'Exit'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== DYNAMIC ISLAND TASK ALERT PILL ====================
  if (activeTaskAlert) {
    return (
      <div className="h-full w-full p-[1px] bg-transparent select-none">
        <div
          onPointerDown={handleDragStart}
          className="h-[38px] w-full rounded-full glass-capsule px-3 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing fp-surface-enter"
          style={{
            borderColor: 'var(--fp-rose-border)',
            boxShadow: '0 0 18px rgba(244, 63, 94, 0.22), var(--glass-shadow)',
          }}
          title={`${activeTaskAlert.subtitle} · ${activeTaskAlert.title}`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <AlertTriangle
              className="w-3.5 h-3.5 shrink-0 motion-safe:animate-pulse"
              style={{ color: 'var(--fp-rose)' }}
            />
            <span
              className="text-[11.5px] font-medium truncate select-text"
              style={{ color: 'var(--fp-text)' }}
            >
              {activeTaskAlert.title}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {activeTaskAlert.taskId && (
              <button
                type="button"
                onClick={() => onFocusAlertTask(activeTaskAlert.taskId!)}
                className="rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--fp-rose-soft)',
                  color: 'var(--fp-rose)',
                }}
              >
                {isZh ? '专注' : 'Focus'}
              </button>
            )}
            {activeTaskAlert.taskId && (
              <button
                type="button"
                onClick={() => onDeferAlertTask(activeTaskAlert.taskId!)}
                className="rounded-full px-1.5 py-0.5 text-[10px] font-mono bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-2)' }}
                title={isZh ? '顺延 1 小时' : 'Defer 1 hour'}
              >
                +1h
              </button>
            )}
            <button
              type="button"
              onClick={onDismissTaskAlert}
              className="rounded-full px-1.5 py-0.5 text-[10.5px] bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {c.gotIt}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== PERIODIC REMINDER PILL ====================
  if (activePeriodicReminder) {
    return (
      <div className="h-full w-full p-[1px] bg-transparent select-none">
        <div
          onPointerDown={handleDragStart}
          className="h-[36px] w-full rounded-full glass-capsule px-3 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing fp-surface-enter"
          style={{ borderColor: 'var(--fp-accent-border)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {(petMode === 'both' || petMode === 'capsule') && !presentationDnd ? (
              <CompanionPetVisual
                variant={petVariant}
                mood="reminder"
                accessory={petAccessory}
                size={resolvePetSizePx(petSize, 'capsule')}
                quiet={prefersReducedMotion || reduceMotion}
              />
            ) : (
              <Coffee className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
            )}
            <span
              className="text-[11.5px] font-medium truncate select-text"
              style={{ color: 'var(--fp-text)' }}
            >
              {activePeriodicReminder.title}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onDismissPeriodic}
              className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
            >
              {c.gotIt}
            </button>
            <button
              type="button"
              onClick={onSnoozePeriodic}
              className="rounded-full px-1.5 py-0.5 text-[10.5px] font-mono bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
              title={c.snooze10mTitle}
            >
              +10m
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== CAPSULE COMPLETION CELEBRATION PILL ====================
  if (celebrating) {
    return (
      <div
        tabIndex={0}
        role="status"
        aria-live="polite"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setCelebrating(null);
            setContextMenuOpen(false);
            (e.currentTarget as HTMLElement).blur();
          } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && onUndoComplete) {
            e.preventDefault();
            const id = celebrating.taskId;
            setCelebrating(null);
            onUndoComplete(id);
          }
        }}
        className="h-full w-full p-[1px] bg-transparent flex flex-col justify-center select-none fp-capsule-focusable"
      >
        <div
          className="relative shrink-0 w-full overflow-visible"
          style={{
            marginTop: cornerPetActive ? `${edgePetMarginTop}px` : undefined,
          }}
        >
          {renderCapsulePet('celebrating', { hasAiWaiting: false, hideOnToolbar: false, forceAwake: true })}
        <div
          className={`relative z-10 overflow-hidden shrink-0 ${sizeSpec.pillHeightClass} w-full rounded-[13px] glass-capsule fp-capsule-liquid ${sizeSpec.pxClass} flex items-center justify-between gap-2 fp-celebrate-pill`}
          style={{
            borderColor: 'var(--fp-emerald-border)',
            boxShadow: '0 0 20px rgba(52, 211, 153, 0.28), var(--glass-shadow)',
          }}
        >
          <LiquidCapsuleCanvas
            priority="P1"
            progress={1}
            reduceMotion={prefersReducedMotion || reduceMotion}
            bloom={1.35}
          />
          <div className="relative z-[2] flex items-center gap-2 min-w-0 flex-1">
            <span className="relative flex items-center justify-center shrink-0">
              <SproutBadge size={20} />
              <CompletionSparks active />
            </span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-mono font-semibold"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                color: 'var(--fp-emerald)',
              }}
            >
              +1
            </span>
            <span
              className={`${sizeSpec.titleClass} font-medium truncate`}
              style={{ color: 'var(--fp-text)' }}
            >
              {celebrating.title}
            </span>
          </div>
          {onUndoComplete && (
            <button
              type="button"
              onClick={() => {
                const id = celebrating.taskId;
                setCelebrating(null);
                onUndoComplete(id);
              }}
              className="relative z-[2] shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors hover:text-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                borderColor: 'var(--fp-border-strong)',
                color: 'var(--fp-text)',
              }}
              title={isZh ? '撤销完成 (Ctrl+Z)' : 'Undo completion (Ctrl+Z)'}
              aria-label={isZh ? '撤销完成' : 'Undo completion'}
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>{isZh ? '撤销' : 'Undo'}</span>
            </button>
          )}
          <div
            className="absolute bottom-0 left-0 right-0 h-[2px] fp-toast-rail"
            style={
              {
                backgroundColor: 'var(--fp-emerald)',
                '--toast-duration': '8000ms',
              } as React.CSSProperties
            }
          />
        </div>
        </div>
      </div>
    );
  }

  const renderAiHudBadge = () => {
    if (
      !aiSquadPrefs.aiSquadEnabled ||
      !aiSquadPrefs.aiSquadCapsuleHud ||
      visibleAiSessions.length === 0
    ) {
      return null;
    }
    const displaySessions = visibleAiSessions.slice(0, 4);
    const overflowCount = Math.max(0, visibleAiSessions.length - displaySessions.length);
    return (
      <div
        className="relative z-[2] shrink-0 inline-flex items-center gap-1.5 pl-1.5 ml-0.5"
        style={{ borderLeft: '1px solid var(--fp-border-strong)' }}
        onMouseLeave={() => {
          setAiPillHovered(false);
          setHoveredAiSessionId(null);
        }}
        role="group"
        title={
          isZh
            ? 'AI 状态灯阵：蓝/工具色=运行中 · 琥珀呼吸=待确认 · 绿=已完成 · 红=异常'
            : 'AI light array: Tool color=Running · Amber=Approval · Green=Done · Red=Failed'
        }
        aria-label={isZh ? 'AI 小队状态灯阵' : 'AI Squad light array'}
      >
        {displaySessions.map((sess) => {
          const isWait = sess.status === 'needs_approval';
          const isFailed = sess.status === 'failed';
          const isDone = sess.status === 'completed';
          const isIdle = sess.status === 'idle';
          const dotColor = isWait
            ? '#d97706'
            : isFailed
              ? '#e11d48'
              : isDone
                ? '#10b981'
                : isIdle
                  ? 'var(--fp-text-3)'
                  : getAiToolColor(sess.tool);
          const statusMeta = buildAiStatusMeta(sess.status, locale);
          const titleText = `${getAiToolLabel(sess.tool)} · ${statusMeta.label} · ${buildAiSessionTitle(sess)}`;
          return (
            <button
              key={sess.sessionId}
              type="button"
              onMouseEnter={() => {
                setHoveredAiSessionId(sess.sessionId);
                setAiPillHovered(true);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (sess.boundTaskId) {
                  onJumpToSource(sess.boundTaskId);
                } else {
                  setSelectedAiSessionId(sess.sessionId);
                  setAiHudCardOpen((v) =>
                    selectedAiSessionId === sess.sessionId ? !v : true,
                  );
                }
                const key = `${sess.sessionId}:${sess.status}:${sess.updatedAt}`;
                if (aiHudDismissedKey === key) {
                  setAiHudDismissedKey(null);
                }
              }}
              className={`w-[8px] h-[8px] rounded-full shrink-0 cursor-pointer transition-transform hover:scale-125 focus:outline-none ${
                isWait && !prefersReducedMotion && !reduceMotion
                  ? 'fp-ai-dot-breathe'
                  : 'opacity-[0.78] hover:opacity-100'
              }`}
              style={{ backgroundColor: dotColor }}
              title={titleText}
              aria-label={titleText}
            />
          );
        })}
        {overflowCount > 0 && (
          <span
            className="text-[9px] font-mono tabular-nums leading-none opacity-65"
            style={{ color: 'var(--fp-text-3)' }}
          >
            +{overflowCount}
          </span>
        )}
      </div>
    );
  };

  const aiSupervisorPeekCard =
    showAiPeekCard && primaryAiSession
      ? (() => {
          const toolColor = getAiToolColor(primaryAiSession.tool);
          const toolLabel = getAiToolLabel(primaryAiSession.tool);
          const sessionTitle = buildAiSessionTitle(primaryAiSession);
          const statusMeta = buildAiStatusMeta(primaryAiSession.status, locale);
          const elapsedText = formatAiElapsed(primaryAiSession.elapsedSecs, locale);
          const previewLines = extractAiSessionPreviewLines(primaryAiSession, 2, 88);
          const sourceLabel =
            primaryAiSession.source?.sourceApp?.trim() || primaryAiSession.repo || '';
          const statusStyle =
            statusMeta.tone === 'amber'
              ? {
                  backgroundColor: 'var(--fp-amber-soft, rgba(217,119,6,0.13))',
                  color: 'var(--fp-amber, #b45309)',
                }
              : statusMeta.tone === 'rose'
                ? {
                    backgroundColor: 'var(--fp-rose-soft, rgba(225,29,72,0.12))',
                    color: 'var(--fp-rose, #be123c)',
                  }
                : statusMeta.tone === 'emerald'
                  ? {
                      backgroundColor: 'var(--fp-emerald-soft)',
                      color: 'var(--fp-emerald)',
                    }
                  : statusMeta.tone === 'accent'
                    ? {
                        backgroundColor: 'var(--fp-accent-soft)',
                        color: 'var(--fp-accent)',
                      }
                    : {
                        backgroundColor: 'var(--fp-card-subtle)',
                        color: 'var(--fp-text-3)',
                      };

          const cardBorderColor =
            statusMeta.tone === 'amber'
              ? 'var(--fp-amber-border, rgba(217,119,6,0.36))'
              : statusMeta.tone === 'rose'
                ? 'var(--fp-rose-border, rgba(225,29,72,0.32))'
                : 'var(--fp-border-strong)';

          const handleJumpOrExpand = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (primaryAiSession.boundTaskId) {
              onJumpToSource(primaryAiSession.boundTaskId);
            } else {
              handleExpandToPanel();
            }
          };

          return (
            <div
              onMouseEnter={() => setAiPillHovered(true)}
              onMouseLeave={() => setAiPillHovered(false)}
              className="mt-1 relative overflow-hidden rounded-2xl glass-capsule glass-capsule-hovered px-2.5 py-2 flex flex-col gap-1 fp-spring-enter"
              style={{ borderColor: cardBorderColor }}
            >
              {/* Header: tool + session title + status + elapsed + close */}
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: toolColor }}
                  />
                  <span
                    className="text-[10px] font-semibold shrink-0"
                    style={{ color: 'var(--fp-text)' }}
                  >
                    {toolLabel}
                  </span>
                  <span
                    className="text-[10px] truncate"
                    style={{ color: 'var(--fp-text-2)' }}
                    title={sessionTitle}
                  >
                    {sessionTitle}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none"
                    style={statusStyle}
                  >
                    {statusMeta.label}
                  </span>
                  <span
                    className="text-[9.5px] font-mono tabular-nums"
                    style={{ color: 'var(--fp-text-3)' }}
                    title={isZh ? '本轮耗时' : 'Elapsed'}
                  >
                    {elapsedText}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAiHudCardOpen(false);
                      setAiDetailExpanded(false);
                      setAiPillHovered(false);
                      if (primaryAiKey) setAiHudDismissedKey(primaryAiKey);
                    }}
                    className="p-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] transition-colors"
                    style={{ color: 'var(--fp-text-3)' }}
                    aria-label={isZh ? '收起 AI 轻探卡' : 'Dismiss AI peek card'}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>

              {/* 2-line reply / approval summary */}
              {previewLines.length > 0 && (
                <div
                  className="text-[10.5px] leading-[1.38] line-clamp-2 break-words"
                  style={{ color: 'var(--fp-text)' }}
                  title={previewLines.join('\n')}
                >
                  {previewLines.map((line, idx) => (
                    <div key={idx} className="truncate">
                      {line}
                    </div>
                  ))}
                </div>
              )}

              {/* Footer: source context + stage-3 detail toggle + one-click jump/approve */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span
                  className="text-[9.5px] truncate"
                  style={{ color: 'var(--fp-text-3)' }}
                >
                  {sourceLabel}
                  {aiSquadArb.activeCount > 1
                    ? isZh
                      ? ` · 共 ${aiSquadArb.activeCount} 个会话`
                      : ` · ${aiSquadArb.activeCount} active`
                    : ''}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="ai-hud-detail-toggle"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAiDetailExpanded((v) => !v);
                    }}
                    className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[9.5px] font-medium border transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--fp-text-2)',
                    }}
                  >
                    {aiDetailExpanded
                      ? isZh
                        ? '收起详情'
                        : 'Hide'
                      : isZh
                        ? '查看详情'
                        : 'SQL / Info'}
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpOrExpand}
                    className="shrink-0 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[9.5px] font-medium transition-colors"
                    style={{
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    <span>
                      {primaryAiSession.boundTaskId
                        ? isZh
                          ? '批准并回跳'
                          : 'Jump'
                        : isZh
                          ? '打开面板'
                          : 'Open'}
                    </span>
                    <ArrowUpRight className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>

              {/* Stage 3 (ai_sql_detail): forced dark monospace inspection drawer */}
              {aiDetailExpanded && (
                <div
                  data-testid="ai-hud-sql-detail"
                  className="theme-terminal mt-1 rounded-xl border border-white/10 p-2 flex flex-col gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="font-mono text-[9.5px] leading-[1.45] whitespace-pre-wrap break-words text-[#b7ebe5] max-h-24 overflow-y-auto fp-scroll">
                    {previewLines.length > 0
                      ? previewLines.join('\n')
                      : isZh
                        ? '当前会话暂无额外命令详情。'
                        : 'No additional command details for this session.'}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[9px] font-mono tabular-nums text-[var(--text-muted)]">
                    <span className="truncate">
                      {isZh
                        ? `会话 ${primaryAiSession.sessionId.slice(0, 8)} · 本地备份 .bak`
                        : `Session ${primaryAiSession.sessionId.slice(0, 8)} · Local .bak`}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAiDetailExpanded(false);
                        setAiHudCardOpen(false);
                        setAiPillHovered(false);
                        if (primaryAiKey) setAiHudDismissedKey(primaryAiKey);
                      }}
                      className="shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {isZh ? '收起' : 'Close'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()
      : null;

  // ==================== IDLE / NO FOCUSED TASKS (3-STATE GUIDANCE) ====================
  if (!primaryTask) {
    const sortedPending = sortTasks(todayPendingTasks, settings.sortMode);
    const hasPending = sortedPending.length > 0;
    const allDoneToday = !hasPending && todayCompletedCount > 0;
    const topPending = sortedPending[0] ?? null;

    const handleIdleUnifiedCapture = async (payload: UnifiedCapturePayload) => {
      if (idleCaptureSubmitting) return;
      setIdleCaptureSubmitting(true);
      try {
        if (onQuickCreateAndFocus) {
          await onQuickCreateAndFocus(payload);
        }
        setIdleDrawerMode('none');
      } finally {
        setIdleCaptureSubmitting(false);
      }
    };

    const idleHoverToolbarInner = showHoverToolbar && idleDrawerMode === 'none' ? (
        <div
          onMouseEnter={() => setPillOrToolbarHovered(true)}
          className={`relative z-40 h-[30px] max-w-full overflow-hidden flex-nowrap rounded-[11px] glass-capsule glass-capsule-hovered fp-bezel-surface flex items-center shadow-lg fp-spring-enter ${
            isCompact ? 'px-1.5 gap-0.5' : 'px-2 gap-1'
          }`}
          style={{
            backgroundColor: 'var(--fp-panel-solid, rgba(var(--fp-surface-rgb), 0.96))',
            borderColor: 'var(--fp-border-strong)',
            color: 'var(--fp-text)',
          }}
        >
          <span
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-medium shrink-0 whitespace-nowrap leading-none"
            style={{
              backgroundColor: allDoneToday ? 'var(--fp-emerald-soft)' : 'var(--fp-accent-soft)',
              color: allDoneToday ? 'var(--fp-emerald-text, var(--fp-emerald))' : 'var(--fp-accent)',
            }}
            title={
              isZh
                ? `今日专注 ${formatFocusedDuration(todayFocusedSec, locale)}`
                : `Focused ${formatFocusedDuration(todayFocusedSec, locale)}`
            }
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: allDoneToday ? 'var(--fp-emerald)' : 'var(--fp-accent)' }}
            />
            {isLarge && <span>{isZh ? '今日' : 'Today'}</span>}
            <span>{formatFocusedDuration(todayFocusedSec, locale)}</span>
          </span>

          {hasPending && topPending && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismissFirstHint();
                setIdleDrawerMode('none');
                onToggleFocus(topPending.id);
              }}
              className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium shrink-0 whitespace-nowrap leading-none transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                border: '1px solid var(--fp-accent-border)',
                color: 'var(--fp-accent)',
              }}
              title={isZh ? `开始专注：${topPending.title}` : `Start focus: ${topPending.title}`}
              aria-label={isZh ? '开始专注' : 'Start focus'}
            >
              <Play className="w-2.5 h-2.5 ml-[0.5px]" />
              {!isCompact && <span>{isZh ? '开始' : 'Start'}</span>}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isTauriEnv()) {
                void api.openQuickCapture({ defaultFocusImmediately: true });
                return;
              }
              setIdleDrawerMode((m) => (m === 'capture' ? 'none' : 'capture'));
            }}
            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium shrink-0 whitespace-nowrap leading-none hover:bg-[var(--fp-card-subtle)] transition-colors"
            style={{
              color: 'var(--fp-text)',
            }}
            title={isZh ? '新建任务' : 'New task'}
          >
            <Plus className="w-3 h-3" />
            <span>{isZh ? '新建' : 'New'}</span>
          </button>

          <span
            className="h-3.5 w-[1px] shrink-0 mx-[1px]"
            style={{ backgroundColor: 'var(--fp-border-strong)' }}
            aria-hidden="true"
          />

          {dockEdge !== 'none' && (
            <button
              type="button"
              onClick={() => setPinned((p) => !p)}
              className={`${toolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
              style={{ color: pinned ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
              title={pinned ? c.unpinCapsuleTitle : c.pinCapsuleTitle}
              aria-label={pinned ? c.unpinCapsuleTitle : c.pinCapsuleTitle}
            >
              {pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
            </button>
          )}

          <button
            type="button"
            onClick={triggerDockCollapse}
            className={`${toolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
            style={{ color: 'var(--fp-text-2)' }}
            title={c.collapseEdgeTitle}
            aria-label={c.collapseEdgeTitle}
          >
            <PanelLeftClose className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={handleExpandToPanel}
            className={`${toolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
            style={{ color: 'var(--fp-text)' }}
            title={c.expandPanelTitle}
            aria-label={c.expandPanelTitle}
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
    ) : null;

    const handleIdleBodyClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (pointerDragRef.current?.dragged || expandingToPanelRef.current) return;
      clearTitleClickTimer();
      dismissFirstHint();
      setContextMenuOpen(false);
      if (hasPending) {
        setIdleDrawerMode((m) => (m === 'pick' ? 'none' : 'pick'));
      } else {
        setIdleDrawerMode((m) => (m === 'capture' ? 'none' : 'capture'));
      }
    };

    const idlePill = (
      <div
        className="relative shrink-0 w-full overflow-visible"
        style={{ maxWidth: `${sizeSpec.width}px` }}
      >
        {renderCapsulePet(
          allDoneToday
            ? 'celebrating'
            : (aiSquadArb.moodOverride ??
              resolveAutoPetMood({
                isFocusing: false,
                hasAiWaiting: aiSquadArb.pendingApprovalCount > 0 || aiSquadArb.failedCount > 0,
                allDoneToday: false,
              })),
          {
            hasAiWaiting: aiSquadArb.pendingApprovalCount > 0 || aiSquadArb.failedCount > 0,
            hideOnToolbar: showHoverToolbar,
            forceAwake: allDoneToday || aiSquadArb.pendingApprovalCount > 0 || aiSquadArb.failedCount > 0,
          },
        )}
      <div
        data-dock-edge={dockEdge}
        onMouseEnter={() => setPillOrToolbarHovered(true)}
        onPointerDown={handlePillPointerDown}
        onPointerMove={handlePillPointerMove}
        onPointerLeave={handlePillPointerLeave}
        onPointerUp={handlePillPointerUp}
        onPointerCancel={handlePillPointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIdleDrawerMode('none');
          setContextMenuOpen((o) => !o);
        }}
        className={`relative z-10 overflow-hidden shrink-0 ${sizeSpec.pillHeightClass} w-full rounded-[13px] glass-capsule fp-capsule-liquid ${
          hovered || keyboardFocused ? 'glass-capsule-hovered' : ''
        } ${sizeSpec.pxClass} flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing ${
          dockingOut ? 'fp-dock-out' : undockingAnim ? 'fp-undock-spring' : 'fp-surface-enter'
        } ${aiPulseActive ? 'fp-capsule-ai-pulse' : ''}`}
      >
        <LiquidCapsuleCanvas
          priority={topPending?.priority ?? 'idle'}
          progress={hasPending ? 0.38 : 0.76}
          reduceMotion={prefersReducedMotion || reduceMotion}
          bloom={0.92}
          styleId={capsuleStyle}
          hovered={hovered || keyboardFocused}
        />
        <div
          onClick={handleIdleBodyClick}
          onDoubleClick={(e) => {
            e.stopPropagation();
            clearTitleClickTimer();
            clearEnterTimer();
            setIdleDrawerMode('none');
            handleExpandToPanel();
          }}
          className={`relative z-[2] flex items-center gap-2 min-w-0 flex-1 group/idletitle ${
            hasPending ? 'cursor-pointer' : 'cursor-grab'
          }`}
          title={
            hasPending
              ? topPending?.title ?? ''
              : allDoneToday
                ? isZh
                  ? `已完成 ${todayCompletedCount} 项 · 双击展开主面板`
                  : `${todayCompletedCount} done · Double-click to expand`
                : isZh
                  ? '双击展开主面板'
                  : 'Double-click to expand panel'
          }
        >
          {hasPending ? (
            <>
              <span
                className="w-[6px] h-[6px] rounded-full shrink-0 opacity-75"
                style={{ backgroundColor: 'var(--fp-accent)' }}
                aria-hidden="true"
              />
              <span
                className={`${sizeSpec.titleClass} font-medium truncate transition-colors group-hover/idletitle:text-[var(--fp-accent)]`}
                style={{ color: 'var(--fp-text)' }}
              >
                <span className="opacity-75 mr-1">{isZh ? '待开始 ·' : 'Next ·'}</span>
                {topPending?.title}
              </span>
            </>
          ) : allDoneToday ? (
            <>
              <SproutBadge size={17} />
              <span
                className={`${sizeSpec.titleClass} font-semibold truncate`}
                style={{ color: 'var(--fp-emerald-text, var(--fp-emerald))' }}
              >
                {isZh
                  ? `今日已点亮 ${todayCompletedCount} 颗嫩芽 · 歇一会儿`
                  : `${todayCompletedCount} ${todayCompletedCount === 1 ? 'sprout' : 'sprouts'} lit today · Take a breather`}
              </span>
            </>
          ) : (
            <>
              <SproutBadge size={16} />
              <span
                className={`${sizeSpec.titleClass} font-medium truncate`}
                style={{ color: 'var(--fp-text-2)' }}
              >
                {isZh ? '记下今日第一件小事' : 'Capture your first task today'}
              </span>
            </>
          )}
        </div>

        {renderAiHudBadge()}

        {/* Subtle pending count indicator only; Start & New actions live in the floating hover toolbar */}
        {hasPending && sortedPending.length > 1 && (
          <span
            className="relative z-[2] shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-mono font-medium tabular-nums leading-none"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
              color: 'var(--fp-text-2)',
            }}
            title={
              isZh
                ? `今日共 ${sortedPending.length} 项待开始，单击可切换`
                : `${sortedPending.length} pending tasks today — click to switch`
            }
          >
            {sortedPending.length}
          </span>
        )}
      </div>
      </div>
    );

    return (
      <div
        ref={capsuleRootRef}
        tabIndex={0}
        role="region"
        aria-label={isZh ? '专注时间胶囊' : 'Focus Capsule'}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleCapsuleFocus}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setKeyboardFocused(false);
          }
        }}
        onKeyDown={(e) => {
          const tag = (e.target as HTMLElement)?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA') return;
          if (e.key === 'Escape') {
            if (idleDrawerMode !== 'none' || contextMenuOpen || aiHudCardOpen) {
              e.preventDefault();
              e.stopPropagation();
            }
            setIdleDrawerMode('none');
            setContextMenuOpen(false);
            setAiHudCardOpen(false);
            setKeyboardFocused(false);
            (e.currentTarget as HTMLElement).blur();
            return;
          }
          if (e.key === ' ' && hasPending && topPending && e.target === e.currentTarget) {
            e.preventDefault();
            dismissFirstHint();
            setIdleDrawerMode('none');
            onToggleFocus(topPending.id);
          } else if (e.key === 'Enter' && e.target === e.currentTarget) {
            e.preventDefault();
            handleExpandToPanel();
          }
        }}
        className="h-full w-full p-[1px] bg-transparent flex flex-col select-none fp-capsule-focusable"
      >
        {topSlotHeight > 0 && toolbarPlacement === 'top' && (
          <div
            className="w-full shrink-0 flex items-end justify-center pb-[6px]"
            style={{ height: `${topSlotHeight}px` }}
          >
            {idleDrawerMode !== 'capture' && idleHoverToolbarInner}
          </div>
        )}
        {idlePill}
        {toolbarPlacement === 'bottom' && idleDrawerMode !== 'capture' && idleHoverToolbarInner && (
          <div className="w-full shrink-0 flex items-start justify-center pt-[6px]">
            {idleHoverToolbarInner}
          </div>
        )}

        <div ref={bottomTrayRef} className="w-full shrink-0 flex flex-col">
      {aiSupervisorPeekCard}

      {dndExitSummary && !showAiPeekCard && (
        <div
          className="mt-1 rounded-2xl glass-capsule px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] fp-spring-enter"
          style={{ borderColor: 'var(--fp-amber-border, rgba(217,119,6,0.34))' }}
          role="status"
        >
          <span className="truncate font-medium" style={{ color: 'var(--fp-text)' }} title={dndExitSummary}>
            {dndExitSummary}
          </span>
          {onDismissDndSummary && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismissDndSummary();
              }}
              className="p-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] shrink-0"
              style={{ color: 'var(--fp-text-3)' }}
              aria-label={isZh ? '关闭勿扰汇总' : 'Dismiss DND summary'}
            >
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      )}

        {contextMenuOpen && (
          <div
            role="menu"
            aria-label={isZh ? '胶囊快捷菜单' : 'Capsule menu'}
            className="mt-1 rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-1.5 flex flex-col gap-0.5 text-[11px] fp-spring-enter"
            style={{
              backgroundColor: 'var(--fp-panel-solid, rgba(var(--fp-surface-rgb), 0.97))',
              borderColor: 'var(--fp-border-strong)',
              color: 'var(--fp-text)',
            }}
          >
            {hasPending && topPending && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenuOpen(false);
                  onToggleFocus(topPending.id);
                }}
                className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-accent)' }}
              >
                <Play className="w-3 h-3 shrink-0" />
                <span className="truncate">{isZh ? '开始专注当前待办' : 'Start Focus'}</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenuOpen(false);
                triggerDockCollapse();
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text)' }}
            >
              <PanelLeftClose className="w-3 h-3 shrink-0" />
              <span>{isZh ? '贴边隐藏' : 'Dock to Edge'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                peekSnoozedUntilRef.current = Date.now() + 3600_000;
                setContextMenuOpen(false);
                triggerDockCollapse();
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-2)' }}
            >
              <Coffee className="w-3 h-3 shrink-0" />
              <span>{isZh ? '静默轻探 1 小时' : 'Snooze Peek 1h'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenuOpen(false);
                if (onOpenCapsuleSettings) {
                  onOpenCapsuleSettings();
                } else {
                  handleExpandToPanel();
                }
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-accent)' }}
            >
              <Sliders className="w-3 h-3 shrink-0" />
              <span>{isZh ? '胶囊设置' : 'Capsule Settings'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenuOpen(false);
                handleExpandToPanel();
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text)' }}
            >
              <Maximize2 className="w-3 h-3 shrink-0" />
              <span>{isZh ? '展开主面板' : 'Expand Panel'}</span>
            </button>
          </div>
        )}

        {showFirstHint && !contextMenuOpen && !showAiPeekCard && idleDrawerMode === 'none' && !celebrating && !activeTaskAlert && (
          <div
            className="mt-1 rounded-full glass-capsule px-2.5 py-1 flex items-center justify-between gap-1.5 text-[10px] fp-spring-enter"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <span className="truncate">
              {isZh ? '单击快切 · 右键菜单 · 悬停更多' : 'Click: switch · Right-click: menu · Hover: more'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismissFirstHint();
              }}
              className="shrink-0 p-0.5 rounded-full hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-3)' }}
              aria-label={isZh ? '关闭提示' : 'Dismiss tip'}
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        )}

        {idleDrawerMode === 'pick' && (
          <div
            className="mt-1 min-h-0 flex-1 overflow-hidden rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-2 flex flex-col gap-1.5 fp-spring-enter"
            style={{
              backgroundColor: 'var(--fp-panel-solid, rgba(var(--fp-surface-rgb), 0.97))',
              borderColor: 'var(--fp-border-strong)',
              color: 'var(--fp-text)',
            }}
          >
            <div
              className="flex items-center justify-between text-[10px] px-1 shrink-0"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <span>{isZh ? '选择今日待办立即专注' : 'Pick a task to focus'}</span>
              <button
                type="button"
                onClick={() => setIdleDrawerMode('none')}
                className="p-0.5 rounded hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-3)' }}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-0.5 min-h-0 flex-1 overflow-y-auto fp-scroll">
              {sortedPending.slice(0, 5).map((cand) => {
                const pal = getCapsulePriorityPalette(cand.priority);
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      setIdleDrawerMode('none');
                      onToggleFocus(cand.id);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1 text-[11px] text-left hover:bg-[var(--fp-accent-soft)] transition-colors"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: pal.color }}
                      />
                      <span
                        className="truncate font-medium"
                        style={{ color: 'var(--fp-text)' }}
                        title={cand.title}
                      >
                        {cand.title}
                      </span>
                    </div>
                    <span
                      className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-medium"
                      style={{ color: 'var(--fp-accent)' }}
                    >
                      <Play className="w-2.5 h-2.5" />
                      {isZh ? '开始' : 'Start'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  if (isTauriEnv()) {
                    setIdleDrawerMode('none');
                    void api.openQuickCapture({ defaultFocusImmediately: true });
                    return;
                  }
                  setIdleDrawerMode('capture');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-medium transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
                style={{ color: 'var(--fp-accent)' }}
              >
                <Plus className="w-2.5 h-2.5" />
                <span>{isZh ? '新建任务' : 'New Task'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIdleDrawerMode('none');
                  handleExpandToPanel();
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)]"
                style={{ color: 'var(--fp-text-2)' }}
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>{isZh ? '主面板' : 'Panel'}</span>
              </button>
            </div>
          </div>
        )}

        {idleDrawerMode === 'capture' && (
          <div
            ref={idleCaptureDrawerRef}
            className="mt-1.5 shrink-0 rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-2.5 flex flex-col gap-1.5 fp-spring-enter"
          >
            <div
              className="flex items-center justify-between text-[10px] px-0.5"
              style={{ color: 'var(--fp-text-3)' }}
            >
              <span>{isZh ? '输入后回车即创建并专注' : 'Press Enter to create & focus'}</span>
              <button
                type="button"
                onClick={() => setIdleDrawerMode('none')}
                className="p-0.5 rounded hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-3)' }}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <TaskCaptureBar
              variant="compact"
              collapsibleControls
              defaultFocusImmediately
              locale={locale}
              rolloverHour={rolloverHour}
              logicalToday={logicalToday || api.getDefaultLogicalToday()}
              autoFocus
              inputRef={idleCaptureInputRef}
              submitLabel={isZh ? '开跑' : 'Go'}
              onEscape={() => setIdleDrawerMode('none')}
              onCapture={handleIdleUnifiedCapture}
            />
          </div>
        )}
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
  const doneSubs = primaryTask.subtasks.filter((s) => s.completed).length;
  const totalSubs = primaryTask.subtasks.length;
  const allSubsDone = totalSubs > 0 && doneSubs === totalSubs;

  const handleSubmitSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isImeEvent() || subtaskSubmittingRef.current) return;
    const title = subtaskDraft.trim();
    if (!title) return;
    subtaskSubmittingRef.current = true;
    try {
      await onAddSubtask(primaryTask.id, title);
      setSubtaskDraft('');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const listEl = subtaskListRef.current;
          if (listEl) {
            listEl.scrollTo({ top: listEl.scrollHeight, behavior: 'smooth' });
          }
          subtaskInputRef.current?.focus();
        });
      });
    } finally {
      subtaskSubmittingRef.current = false;
    }
  };

  // ==================== HOVER TOOLBAR (SHOWS TODAY'S ACCUMULATED FOCUSED DURATION) ====================
  const toolbarDurationText = formatFocusedDuration(todayFocusedSec, locale);
  const hasNoteUrl = Boolean(primaryTask.notes && /^https?:\/\/\S+$/i.test(primaryTask.notes.trim()));
  const toolbarLayout = computeCapsuleToolbarLayout({
    capsuleSize: settings.capsuleSize,
    capsuleWidth: sizeSpec.width,
    locale,
    durationText: toolbarDurationText,
    hasCarousel: visibleFocused.length > 1,
    hasSubtasks: totalSubs > 0,
    subtaskLabel: `${doneSubs}/${totalSubs}`,
    hasFocusState: shouldShowFocusState(primaryTask),
    focusState: fState,
    focusStateShortLabel: c.stateFocusingShort,
    hasSource,
    hasNoteUrl,
    isDocked: dockEdge !== 'none',
    hasDndButton: Boolean(onTogglePresentationDnd),
    hasAiPulse: Boolean(latestAiActivity && aiPulseActive),
  });
  const activeToolbarIconBtnClass = toolbarLayout.tightIcons
    ? 'inline-flex items-center justify-center p-0.5 rounded-full shrink-0'
    : 'inline-flex items-center justify-center p-1 rounded-full shrink-0';

  const floatingToolbarInner = showHoverToolbar ? (
      <div
        onMouseEnter={() => setPillOrToolbarHovered(true)}
        className={`relative z-40 h-[30px] max-w-full overflow-hidden flex-nowrap rounded-[11px] glass-capsule glass-capsule-hovered fp-bezel-surface flex items-center shadow-lg fp-spring-enter ${
          toolbarLayout.denseContainer ? 'px-1.5 gap-0.5' : 'px-2 gap-1'
        }`}
      >
        {toolbarLayout.showAiBadge && latestAiActivity && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium shrink-0 whitespace-nowrap leading-none"
            style={{
              backgroundColor: 'var(--fp-accent-soft)',
              color: 'var(--fp-accent)',
            }}
            title={`${latestAiActivity.detail || latestAiActivity.title}`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            <span>AI</span>
          </span>
        )}
        {/* Today's Accumulated Focused Duration Pill (Only Revealed on Hover) */}
        <span
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 ${
            isCompact ? 'text-[9.5px]' : 'text-[10px]'
          } font-mono tabular-nums font-medium shrink-0 whitespace-nowrap leading-none`}
          style={{
            backgroundColor: 'var(--fp-accent-soft)',
            color: 'var(--fp-accent)',
          }}
          title={
            isZh
              ? `今日专注 ${toolbarDurationText}`
              : `Focused ${toolbarDurationText}`
          }
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--fp-accent)' }}
          />
          {toolbarLayout.showDurationPrefix && <span>{isZh ? '今日' : 'Today'}</span>}
          <span>{toolbarDurationText}</span>
        </span>

        {visibleFocused.length > 1 && (
          <div className="inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => cycleCarousel(-1)}
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-2)' }}
              title={isZh ? '上一个专注任务' : 'Previous task'}
              aria-label={isZh ? '上一个专注任务' : 'Previous task'}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => cycleCarousel(1)}
              className="fp-hit-target inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-2)' }}
              title={isZh ? '下一个专注任务' : 'Next task'}
              aria-label={isZh ? '下一个专注任务' : 'Next task'}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => onToggleFocus(primaryTask.id)}
          className={`${activeToolbarIconBtnClass} fp-hit-target transition-colors hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]`}
          style={
            isRunning
              ? {
                  backgroundColor: 'var(--fp-accent-soft)',
                  color: 'var(--fp-accent)',
                }
              : { color: 'var(--fp-text-2)' }
          }
          title={isRunning ? c.pauseFocusTitle : c.resumeFocusTitle}
          aria-label={isRunning ? c.pauseFocusTitle : c.resumeFocusTitle}
        >
          {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        </button>

        <button
          type="button"
          onClick={() => handleCapsuleComplete(primaryTask)}
          className={`${activeToolbarIconBtnClass} fp-hit-target transition-colors active:scale-90`}
          style={{
            backgroundColor: 'var(--fp-emerald-soft)',
            border: '1px solid var(--fp-emerald-border)',
            color: 'var(--fp-emerald-text, var(--fp-emerald))',
          }}
          title={c.completeTitle}
          aria-label={c.completeTitle}
        >
          <Check className="w-3 h-3" strokeWidth={2.5} />
        </button>

        {toolbarLayout.showSubtasksButton && (
          <button
            type="button"
            onClick={toggleSubtasks}
            className={
              toolbarLayout.showSubtaskCount
                ? 'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] shrink-0 whitespace-nowrap leading-none transition-colors'
                : `${activeToolbarIconBtnClass} transition-colors`
            }
            style={{
              backgroundColor: subtasksOpen ? 'var(--fp-accent-soft)' : 'transparent',
              color: subtasksOpen ? 'var(--fp-accent)' : 'var(--fp-text-2)',
            }}
            title={
              toolbarLayout.showSubtaskCount
                ? c.subtasksTitle
                : `${c.subtasksTitle} (${doneSubs}/${totalSubs})`
            }
          >
            <ListChecks className="w-3 h-3" />
            {toolbarLayout.showSubtaskCount && (
              <span className="font-mono tabular-nums">
                {doneSubs}/{totalSubs}
              </span>
            )}
          </button>
        )}

        {toolbarLayout.showFocusStateBadge && (
          <button
            type="button"
            onClick={() => onSetFocusState(primaryTask.id, nextState)}
            className={`rounded-full ${
              isCompact || toolbarLayout.denseContainer
                ? 'px-1 py-0.5 text-[9.5px]'
                : 'px-1.5 py-0.5 text-[9.5px]'
            } font-medium shrink-0 whitespace-nowrap leading-none transition-colors`}
            style={{
              backgroundColor:
                fState === 'needs_attention'
                  ? 'var(--fp-emerald-soft)'
                  : fState === 'waiting'
                    ? 'var(--fp-card-subtle)'
                    : 'transparent',
              color:
                fState === 'needs_attention'
                  ? 'var(--fp-emerald)'
                  : fState === 'waiting'
                    ? 'var(--fp-indigo)'
                    : 'var(--fp-amber)',
            }}
            title={isZh ? '切换状态' : 'Switch state'}
          >
            {getFocusStateBadgeLabel(
              fState,
              locale,
              c.stateFocusingShort,
              toolbarLayout.compactFocusStateLabel,
            )}
          </button>
        )}

        {toolbarLayout.showSourceButton && (
          <button
            type="button"
            onClick={() => onJumpToSource(primaryTask.id)}
            className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-emerald-soft)]`}
            style={{ color: 'var(--fp-emerald)' }}
            title={c.jumpSourceTitle(primaryTask.sourceApp)}
          >
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}

        {toolbarLayout.showNoteUrlButton && primaryTask.notes && (
          <button
            type="button"
            onClick={() => void api.openExternalUrl(primaryTask.notes!.trim())}
            className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
            style={{ color: 'var(--fp-accent)' }}
            title={c.openNoteUrlTitle}
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        )}

        <span
          className="h-3.5 w-[1px] shrink-0 mx-[1px]"
          style={{ backgroundColor: 'var(--fp-border-strong)' }}
          aria-hidden="true"
        />

        {dockEdge !== 'none' && (
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
            style={{ color: pinned ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
            title={pinned ? c.unpinCapsuleTitle : c.pinCapsuleTitle}
            aria-label={pinned ? c.unpinCapsuleTitle : c.pinCapsuleTitle}
          >
            {pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
        )}

        {onTogglePresentationDnd && (
          <button
            type="button"
            onClick={() => onTogglePresentationDnd()}
            className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
            style={{ color: presentationDnd ? 'var(--fp-amber)' : 'var(--fp-text-2)' }}
            title={isZh ? '进入勿扰结界（9px 细灯条）' : 'Enter DND barrier (9px light bar)'}
            aria-label={isZh ? '进入勿扰结界' : 'Enter DND barrier'}
          >
            <BellOff className="w-3 h-3" />
          </button>
        )}

        <button
          type="button"
          onClick={triggerDockCollapse}
          className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
          style={{ color: 'var(--fp-text-2)' }}
          title={c.collapseEdgeTitle}
          aria-label={c.collapseEdgeTitle}
        >
          <PanelLeftClose className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={handleExpandToPanel}
          className={`${activeToolbarIconBtnClass} hover:bg-[var(--fp-card-subtle)]`}
          style={{ color: 'var(--fp-text)' }}
          title={c.expandPanelTitle}
          aria-label={c.expandPanelTitle}
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
  ) : null;

  const capsuleAccentColor =
    fState === 'needs_attention' ? 'var(--fp-amber)' : 'var(--fp-accent)';
  const capsuleAuroraClass =
    passivePeeking || fState === 'needs_attention'
      ? 'fp-capsule-aurora fp-capsule-aurora-amber'
      : isRunning
        ? 'fp-capsule-aurora fp-capsule-aurora-accent'
        : '';

  // ==================== RESTING PURE-VISUAL CAPSULE PILL ====================
  const pillBar = (
    <div
      className="relative shrink-0 w-full overflow-visible"
      style={{ maxWidth: `${sizeSpec.width}px` }}
    >
      {renderCapsulePet(
        passivePeeking
          ? 'reminder'
          : (aiSquadArb.moodOverride ??
            resolveAutoPetMood({
              isFocusing: isRunning,
              isPaused: !isRunning,
              hasOverdue: Boolean(
                (primaryTask.estimatedMin && primaryTask.actualSec > primaryTask.estimatedMin * 60) ||
                  (primaryTask.dueAt && Date.parse(primaryTask.dueAt) < Date.now()),
              ),
              hasAiWaiting:
                fState === 'needs_attention' ||
                aiSquadArb.pendingApprovalCount > 0 ||
                aiSquadArb.failedCount > 0,
            })),
        {
          hasAiWaiting:
            fState === 'needs_attention' ||
            aiSquadArb.pendingApprovalCount > 0 ||
            aiSquadArb.failedCount > 0,
          hideOnToolbar: showHoverToolbar,
        },
      )}
    <div
      ref={pillSurfaceRef}
      data-dock-edge={dockEdge}
      onMouseEnter={() => setPillOrToolbarHovered(true)}
      onPointerDown={handlePillPointerDown}
      onPointerMove={handlePillPointerMove}
        onPointerLeave={handlePillPointerLeave}
      onPointerUp={handlePillPointerUp}
      onPointerCancel={handlePillPointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        closeSubtasks(true);
        setQuickSwitchOpen(false);
        setContextMenuOpen((o) => !o);
      }}
      onWheel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (visibleFocused.length > 1) {
          cycleCarousel(e.deltaY > 0 ? 1 : -1);
        }
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('input')) return;
        if (subtasksOpen) {
          closeSubtasks(false);
        }
      }}
      data-focus-paused={!isRunning ? 'true' : 'false'}
      className={`relative z-10 shrink-0 overflow-hidden ${sizeSpec.pillHeightClass} w-full rounded-[13px] glass-capsule fp-capsule-liquid ${capsuleAuroraClass} ${
        hovered || keyboardFocused ? 'glass-capsule-hovered' : ''
      } ${sizeSpec.pxClass} ${
        capsuleTimelineEnabled
          ? settings.capsuleSize === 'compact'
            ? 'pb-[7px]'
            : 'pb-[9px]'
          : ''
      } flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing ${
        prefersReducedMotion
          ? ''
          : `${dockingOut ? 'fp-dock-out' : undockingAnim ? 'fp-undock-spring' : ''} ${
              passivePeeking ? 'fp-peek-care-glow' : ''
            } ${fState === 'needs_attention' ? 'fp-attention-pulse' : ''} ${
              aiPulseActive ? 'fp-capsule-ai-pulse' : ''
            }`
      }`}
      style={{
        borderColor: passivePeeking ? 'var(--fp-amber-border)' : undefined,
      }}
    >
      <LiquidCapsuleCanvas
        priority={primaryTask.priority}
        progress={
          capsuleTimelineEnabled
            ? Math.max(0.04, Math.min(0.98, dayTimeline.nowPct / 100))
            : primaryTask.estimatedMin && primaryTask.estimatedMin > 0
              ? Math.max(0.12, Math.min(0.96, primaryTask.actualSec / (primaryTask.estimatedMin * 60)))
              : isRunning
                ? 0.52
                : 0.28
        }
        reduceMotion={prefersReducedMotion || reduceMotion}
        bloom={isRunning ? 1.15 : 0.72}
        styleId={capsuleStyle}
        hovered={hovered || keyboardFocused}
        todayFocusedSec={todayFocusedSec}
        aiVisualMode={aiVisualMode}
        soundReactive={capsuleSoundReactive}
        sampleSoundSignal={sampleAmbientVisual}
      />
      <div
        ref={pillContentRef}
        key={primaryTask.id}
        style={{ position: 'relative', zIndex: 2 }}
        onClick={handlePillTitleClick}
        onDoubleClick={handlePillTitleDoubleClick}
        className={`relative z-[2] flex items-center gap-2 min-w-0 flex-1 cursor-pointer group/captitle ${
          prefersReducedMotion || reduceMotion
            ? ''
            : carouselDir > 0
              ? 'fp-carousel-blur-up'
              : 'fp-carousel-blur-down'
        }`}
        title={primaryTask.attentionMessage ?? primaryTask.title}
      >
        <span
          className={`w-[6px] h-[6px] rounded-full shrink-0 ${
            isRunning && !prefersReducedMotion && !reduceMotion ? 'animate-pulse' : ''
          }`}
          style={{
            backgroundColor:
              fState === 'needs_attention'
                ? 'var(--fp-rose)'
                : isRunning
                  ? 'var(--fp-emerald)'
                  : 'var(--fp-amber)',
            boxShadow: isRunning
              ? '0 0 6px var(--fp-emerald-soft, rgba(16, 185, 129, 0.45))'
              : undefined,
          }}
          aria-hidden="true"
        />
        <span
          className={`${sizeSpec.titleClass} font-medium truncate transition-colors group-hover/captitle:text-[var(--fp-accent)]`}
          style={{ color: isRunning ? 'var(--fp-text)' : 'var(--fp-text-2)' }}
        >
          {fState === 'needs_attention' && primaryTask.attentionMessage
            ? primaryTask.attentionMessage
            : primaryTask.title}
          {totalSubs > 0 && (
            <span
              className="ml-1 font-mono text-[10px] opacity-70"
              style={{ color: 'var(--fp-text-2)' }}
            >
              {`(${doneSubs}/${totalSubs})`}
            </span>
          )}
        </span>
        {!isRunning && (
          <span
            className="shrink-0 inline-flex items-center rounded-full px-1.5 py-[2px] text-[9.5px] font-medium leading-none"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border-strong)',
              color: 'var(--fp-text-2)',
            }}
            title={isZh ? '计时已暂停 · 按空格或点击工具栏继续' : 'Paused · Press Space or click Play to resume'}
            aria-label={isZh ? '已暂停' : 'Paused'}
          >
            {isZh ? '暂停' : 'Paused'}
          </span>
        )}
      </div>

      {/* Right Side: Clickable Carousel Dots (multi-focus) or Subtask Progress Pill */}
      <div className="relative z-[2] flex items-center gap-1.5 shrink-0">
        {fState === 'needs_attention' && hasSource && (
          <button
            type="button"
            onClick={() => onJumpToSource(primaryTask.id)}
            className="inline-flex items-center rounded-full px-1 py-0.5"
            style={{
              backgroundColor: 'var(--fp-emerald-soft)',
              color: 'var(--fp-emerald)',
            }}
            title={c.jumpSourceTitle(primaryTask.sourceApp)}
          >
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        )}

        {visibleFocused.length > 1 ? (
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={
              isZh
                ? `专注任务轮播 (${activeIndex + 1}/${visibleFocused.length})`
                : `Focused tasks (${activeIndex + 1}/${visibleFocused.length})`
            }
            title={
              isZh
                ? `切换任务 (${activeIndex + 1}/${visibleFocused.length})`
                : `Switch task (${activeIndex + 1}/${visibleFocused.length})`
            }
          >
            {visibleFocused.map((t) => {
              const active = t.id === primaryTask.id;
              const dotColor =
                t.focusState === 'needs_attention'
                  ? 'var(--fp-emerald)'
                  : t.focusState === 'waiting'
                    ? 'var(--fp-indigo)'
                    : t.focusStartedAt !== null
                      ? getCapsulePriorityPalette(t.priority).color
                      : 'var(--fp-text-3)';
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTaskForPreview(t)}
                  className="h-1.5 rounded-full transition-[width,background-color] duration-250"
                  style={{
                    width: active ? '12px' : '5px',
                    backgroundColor: dotColor,
                    opacity: active ? 1 : 0.45,
                  }}
                  aria-label={t.title}
                  aria-current={active ? 'true' : undefined}
                />
              );
            })}
          </div>
        ) : null}
        <span
          data-testid="capsule-right-duration"
          className={`relative z-[2] shrink-0 rounded-full px-2 py-[3px] ${sizeSpec.metaClass} font-mono tabular-nums leading-none ${
            isRunning ? 'fp-capsule-timer-chip-active' : 'fp-capsule-timer-chip'
          }`}
          style={{
            backgroundColor: isRunning ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
            color: isRunning ? 'var(--fp-accent)' : 'var(--fp-text-2)',
          }}
          title={
            primaryTask.estimatedMin
              ? isZh
                ? `预计 ${primaryTask.estimatedMin} 分钟`
                : `Estimated ${primaryTask.estimatedMin}m`
              : isZh
                ? '当前任务专注时长'
                : 'Task focused duration'
          }
        >
          {formatCapsuleRightDuration(primaryTask, locale, nowMinuteTick)}
        </span>
        {renderAiHudBadge()}
      </div>

      {/* Bottom prominent Day Timeline Rail (#46) or calm 1-minute task progress bar */}
      {capsuleTimelineEnabled ? (
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            if (subtasksOpen) closeSubtasks(true);
            setContextMenuOpen(false);
            setQuickSwitchOpen((v) => !v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              setQuickSwitchOpen((v) => !v);
            }
          }}
          className="absolute inset-x-0 bottom-[1px] h-[11px] px-3 flex items-center gap-1.5 cursor-pointer group/timeline z-20"
          title={
            isZh
              ? `今日时间轴 · 当前 ${dayTimeline.nowLabel} (${Math.round(dayTimeline.nowPct)}%) · 点击展开迷你日程`
              : `Today timeline · Now ${dayTimeline.nowLabel} (${Math.round(dayTimeline.nowPct)}%) · Click for schedule`
          }
          aria-label={isZh ? '展开今日迷你日程' : 'Toggle today mini schedule'}
        >
          <div
            className="relative flex-1 h-[3px] rounded-full overflow-visible transition-[height,background-color] group-hover/timeline:h-[4.5px]"
            style={{
              backgroundColor:
                prefersReducedMotion || reduceMotion
                  ? 'var(--fp-capsule-tl-track)'
                  : 'transparent',
            }}
          >
            {(prefersReducedMotion || reduceMotion) && (
              <div
                className="absolute left-0 top-0 bottom-0 rounded-full"
                style={{
                  width: `${dayTimeline.nowPct}%`,
                  backgroundImage: 'var(--fp-capsule-tl-fill)',
                  opacity: 0.95,
                  boxShadow: 'var(--fp-capsule-tl-glow)',
                }}
              />
            )}
            {[25, 50, 75].map((pct) => (
              <span
                key={`grid-${pct}`}
                className="pointer-events-none absolute top-0 bottom-0 w-[1px] opacity-45"
                style={{ left: `${pct}%`, backgroundColor: 'var(--fp-text-2)' }}
                aria-hidden="true"
              />
            ))}
            {dayTimeline.ticks.map((tick) => (
              <span
                key={tick.taskId}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition-transform group-hover/timeline:scale-125 ${
                  tick.isFocused ? 'w-[2.5px] h-[7px] opacity-100' : 'w-[2px] h-[5.5px] opacity-90'
                }`}
                style={{
                  left: `${tick.pct}%`,
                  boxShadow: '0 0 4px rgba(0,0,0,0.22)',
                  backgroundColor:
                    tick.status === 'completed'
                      ? 'color-mix(in srgb, var(--fp-accent) 45%, var(--fp-text-3))'
                      : tick.isFocused
                        ? 'var(--fp-accent)'
                        : 'color-mix(in srgb, var(--fp-accent) 78%, var(--fp-text-2))',
                }}
                title={`${tick.timeLabel} · ${tick.title}`}
              />
            ))}
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[7px] rounded-full border-[1.5px]"
              style={{
                left: `calc(max(3.5px, min(100% - 3.5px, ${dayTimeline.nowPct}%)))`,
                backgroundColor: '#ffffff',
                borderColor: 'var(--fp-accent)',
                boxShadow: 'var(--fp-capsule-orb-shadow)',
              }}
              title={isZh ? `当前时间 ${dayTimeline.nowLabel}` : `Now ${dayTimeline.nowLabel}`}
            />
          </div>
        </div>
      ) : (prefersReducedMotion || reduceMotion) ? (
        <LiveProgressBar
          task={primaryTask}
          isUrgent={isUrgent}
          accentColor={capsuleAccentColor}
          suppressAmbientShimmer={petMode === 'both' || petMode === 'capsule'}
        />
      ) : null}
    </div>
    </div>
  );

  return (
    <div
      ref={capsuleRootRef}
      tabIndex={0}
      role="region"
      aria-label={
        isZh
          ? `专注时间胶囊：${primaryTask.title}${isRunning ? '' : '（已暂停）'}`
          : `Focus Capsule: ${primaryTask.title}${isRunning ? '' : ' (Paused)'}`
      }
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleCapsuleFocus}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setKeyboardFocused(false);
        }
      }}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.key === 'Escape') {
          if (subtasksOpen || quickSwitchOpen || contextMenuOpen || aiHudCardOpen) {
            e.preventDefault();
            e.stopPropagation();
          }
          if (subtasksOpen) closeSubtasks(false);
          setQuickSwitchOpen(false);
          setContextMenuOpen(false);
          setAiHudCardOpen(false);
          setKeyboardFocused(false);
          (e.currentTarget as HTMLElement).blur();
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          if (visibleFocused.length > 1) {
            e.preventDefault();
            cycleCarousel(-1);
          }
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          if (visibleFocused.length > 1) {
            e.preventDefault();
            cycleCarousel(1);
          }
          return;
        }
        if (e.key === ' ' && e.target === e.currentTarget) {
          e.preventDefault();
          onToggleFocus(primaryTask.id);
          return;
        }
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault();
          handleExpandToPanel();
        }
      }}
      className="h-full w-full p-[1px] bg-transparent flex flex-col select-none fp-capsule-focusable"
    >
      {topSlotHeight > 0 && toolbarPlacement === 'top' && (
        <div
          className="w-full shrink-0 flex items-end justify-center pb-[6px]"
          style={{ height: `${topSlotHeight}px` }}
        >
          {!subtasksOpen && floatingToolbarInner}
        </div>
      )}
      <div
        className="fp-capsule-island-shell"
        data-expanded={
          quickSwitchOpen || showSwitcherList || subtasksOpen || showAiPeekCard
            ? 'true'
            : 'false'
        }
      >
      {pillBar}
      {toolbarPlacement === 'bottom' && !subtasksOpen && floatingToolbarInner && (
        <div className="w-full shrink-0 flex items-start justify-center pt-[6px]">
          {floatingToolbarInner}
        </div>
      )}

      <div ref={bottomTrayRef} data-island-tray="true" className="w-full shrink-0 flex flex-col">
      {aiSupervisorPeekCard}

      {dndExitSummary && !showAiPeekCard && (
        <div
          className="mt-1 rounded-2xl glass-capsule px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] fp-spring-enter"
          style={{ borderColor: 'var(--fp-amber-border, rgba(217,119,6,0.34))' }}
          role="status"
        >
          <span className="truncate font-medium" style={{ color: 'var(--fp-text)' }} title={dndExitSummary}>
            {dndExitSummary}
          </span>
          {onDismissDndSummary && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismissDndSummary();
              }}
              className="p-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] shrink-0"
              style={{ color: 'var(--fp-text-3)' }}
              aria-label={isZh ? '关闭勿扰汇总' : 'Dismiss DND summary'}
            >
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      )}

      {passivePeeking && !showAiPeekCard && !celebrating && !activeTaskAlert && !activePeriodicReminder && (
        <div
          onMouseEnter={() => {
            if (edgePeekHideTimerRef.current) {
              window.clearTimeout(edgePeekHideTimerRef.current);
              edgePeekHideTimerRef.current = null;
            }
          }}
          onMouseLeave={() => {
            if (passivePeekingRef.current && !collapsedRef.current && !hasActiveAlertRef.current) {
              triggerDockCollapse();
            }
          }}
          className="mt-1 relative overflow-hidden rounded-2xl glass-capsule px-2.5 py-1.5 flex flex-col gap-1.5 text-[10.5px] fp-spring-enter"
          style={{
            borderColor: 'rgba(245, 158, 11, 0.36)',
            backgroundImage: 'linear-gradient(96deg, rgba(245, 158, 11, 0.10) 0%, transparent 72%)',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.16)',
                color: 'var(--fp-amber, #b45309)',
              }}
            >
              {isZh ? '探个头' : 'Peek'}
            </span>
            <span className="truncate font-medium" style={{ color: 'var(--fp-text)' }}>
              {peekCareMessage || pickAutoPeekCareMessage(todayFocusedSec, locale)}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (edgePeekHideTimerRef.current) {
                  window.clearTimeout(edgePeekHideTimerRef.current);
                  edgePeekHideTimerRef.current = null;
                }
                peekSnoozedUntilRef.current = Date.now() + 10 * 60_000;
                setPassivePeeking(false);
                triggerDockCollapse();
              }}
              className="rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors hover:text-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                borderColor: 'var(--fp-border-strong)',
                color: 'var(--fp-text-2)',
              }}
            >
              {isZh ? '稍后 10 分钟' : 'Snooze 10m'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (edgePeekHideTimerRef.current) {
                  window.clearTimeout(edgePeekHideTimerRef.current);
                  edgePeekHideTimerRef.current = null;
                }
                setPassivePeeking(false);
                triggerDockCollapse();
              }}
              className="rounded-full px-2 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                color: 'var(--fp-amber, #b45309)',
              }}
            >
              {isZh ? '知道了' : 'Got it'}
            </button>
          </div>
          <span
            className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] rounded-full fp-peek-countdown-55"
            style={{ backgroundColor: 'var(--fp-amber, #f59e0b)' }}
          />
        </div>
      )}

      {contextMenuOpen && (
        <div
          role="menu"
          aria-label={isZh ? '胶囊快捷菜单' : 'Capsule menu'}
          className="mt-1 rounded-2xl glass-capsule glass-capsule-hovered p-1.5 flex flex-col gap-0.5 text-[11px] fp-spring-enter"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              handleCapsuleComplete(primaryTask);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-emerald-text, var(--fp-emerald))' }}
          >
            <Check className="w-3 h-3 shrink-0" />
            <span>{isZh ? '完成当前任务' : 'Complete Task'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              onToggleFocus(primaryTask.id);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text)' }}
          >
            {isRunning ? <Pause className="w-3 h-3 shrink-0" /> : <Play className="w-3 h-3 shrink-0" />}
            <span>{isRunning ? (isZh ? '暂停专注' : 'Pause Focus') : isZh ? '继续专注' : 'Resume Focus'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              openSubtasks();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text)' }}
          >
            <ListChecks className="w-3 h-3 shrink-0" />
            <span>{isZh ? '管理子步骤' : 'Subtasks'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              triggerDockCollapse();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <PanelLeftClose className="w-3 h-3 shrink-0" />
            <span>{isZh ? '贴边隐藏' : 'Dock to Edge'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              peekSnoozedUntilRef.current = Date.now() + 3600_000;
              setContextMenuOpen(false);
              triggerDockCollapse();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <Coffee className="w-3 h-3 shrink-0" />
            <span>{isZh ? '静默轻探 1 小时' : 'Snooze Peek 1h'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              if (onOpenCapsuleSettings) {
                onOpenCapsuleSettings();
              } else {
                handleExpandToPanel();
              }
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-accent)' }}
          >
            <Sliders className="w-3 h-3 shrink-0" />
            <span>{isZh ? '胶囊设置' : 'Capsule Settings'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenuOpen(false);
              handleExpandToPanel();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text)' }}
          >
            <Maximize2 className="w-3 h-3 shrink-0" />
            <span>{isZh ? '展开主面板' : 'Expand Panel'}</span>
          </button>
        </div>
      )}

      {showFirstHint && !contextMenuOpen && !showAiPeekCard && !quickSwitchOpen && !showSwitcherList && !subtasksOpen && !celebrating && !activeTaskAlert && (
        <div
          className="mt-1 rounded-full glass-capsule px-2.5 py-1 flex items-center justify-between gap-1.5 text-[10px] fp-spring-enter"
          style={{ color: 'var(--fp-text-2)' }}
        >
          <span className="truncate">
            {isZh ? '单击快切 · 右键菜单 · 悬停更多' : 'Click: switch · Right-click: menu · Hover: more'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissFirstHint();
            }}
            className="shrink-0 p-0.5 rounded-full hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-3)' }}
            aria-label={isZh ? '关闭提示' : 'Dismiss tip'}
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      )}

      {quickSwitchOpen && (() => {
        const allSourceTasks = todayAllTasks ?? [...focusedTasks, ...todayPendingTasks];
        const useTimeline = capsuleTimelineEnabled && dayTimeline.miniSchedule.length > 0;
        const timedItems = useTimeline
          ? dayTimeline.miniSchedule.filter((i) => i.timeLabel !== null)
          : [];
        const flexItems = useTimeline
          ? dayTimeline.miniSchedule.filter((i) => i.timeLabel === null)
          : [];
        const hasAnyRows = useTimeline
          ? timedItems.length > 0 || flexItems.length > 0
          : quickSwitchCandidates.length > 0;

        const renderTimelineRow = (
          item: (typeof dayTimeline.miniSchedule)[number],
          isFlex: boolean,
        ) => {
          const isDone = item.status === 'completed';
          const isCurrent = item.taskId === primaryTask.id;
          return (
            <button
              key={`ms-${item.taskId}`}
              type="button"
              disabled={isDone}
              onClick={() => {
                const target = allSourceTasks.find((t) => t.id === item.taskId);
                if (target && !isDone) {
                  startFocusOnTask(target);
                  setQuickSwitchOpen(false);
                }
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1 text-[11px] text-left transition-colors ${
                isCurrent
                  ? 'bg-[var(--fp-accent-soft)]'
                  : isDone
                    ? 'opacity-45 cursor-default'
                    : 'hover:bg-[var(--fp-card-subtle)] cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isFlex ? (
                  <span
                    className="shrink-0 w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: isCurrent
                        ? 'var(--fp-accent)'
                        : item.isFocused
                          ? 'var(--fp-emerald)'
                          : isDone
                            ? 'var(--fp-emerald)'
                            : 'var(--fp-text-3)',
                    }}
                  />
                ) : (
                  <span
                    className="shrink-0 font-mono text-[10px] tabular-nums w-[34px]"
                    style={{ color: isCurrent ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                  >
                    {item.timeLabel}
                  </span>
                )}
                <span
                  className={`truncate ${
                    isDone ? 'line-through' : isCurrent ? 'font-semibold' : 'font-medium'
                  }`}
                  style={{ color: 'var(--fp-text)' }}
                  title={item.title}
                >
                  {item.title}
                </span>
              </div>
              {isCurrent && (
                <span
                  className="shrink-0 text-[9.5px] font-mono px-1 rounded"
                  style={{ color: 'var(--fp-accent)' }}
                >
                  {isZh ? '专注中' : 'Active'}
                </span>
              )}
            </button>
          );
        };

        return (
          <div className="mt-1 min-h-0 flex-1 max-h-[336px] overflow-hidden rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-2 flex flex-col gap-1.5 fp-spring-enter">
            {/* Unified compact header */}
            <div
              className="flex items-center justify-between gap-2 text-[11px] px-1 shrink-0 pb-1"
              style={{ color: 'var(--fp-text-3)', borderBottom: '1px solid var(--fp-border)' }}
            >
              <span className="font-medium">
                {isZh ? '今日日程 · 点击快切' : 'Today · Quick Switch'}
              </span>
              <button
                type="button"
                onClick={() => setQuickSwitchOpen(false)}
                className="p-0.5 rounded hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-3)' }}
                aria-label={isZh ? '关闭快切浮层' : 'Close quick switch'}
              >
                <X className="w-3 h-3" />
              </button>
            </div>

            {/* Unified task list (timed + flexible, or fallback candidates) */}
            {hasAnyRows ? (
              <div className="min-h-0 flex-1 overflow-y-auto fp-scroll space-y-1.5 pr-0.5">
                {useTimeline ? (
                  <>
                    {timedItems.length > 0 && (
                      <div className="space-y-0.5">
                        <div
                          className="flex items-center justify-between text-[10px] px-1 shrink-0"
                          style={{ color: 'var(--fp-text-3)' }}
                        >
                          <span>
                            {isZh
                              ? `定时日程 (${dayTimeline.startLabel}–${dayTimeline.endLabel})`
                              : `Scheduled (${dayTimeline.startLabel}–${dayTimeline.endLabel})`}
                          </span>
                          <span className="font-mono tabular-nums">
                            {timedItems.filter((i) => i.status === 'completed').length}/{timedItems.length}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          {timedItems.map((item) => renderTimelineRow(item, false))}
                        </div>
                      </div>
                    )}
                    {flexItems.length > 0 && (
                      <div
                        className="space-y-0.5"
                        style={
                          timedItems.length > 0
                            ? { borderTop: '1px dashed var(--fp-border)', paddingTop: '5px' }
                            : undefined
                        }
                      >
                        <div
                          className="flex items-center justify-between text-[10px] px-1 shrink-0"
                          style={{ color: 'var(--fp-text-3)' }}
                        >
                          <span>{isZh ? '随时 · 待安排' : 'Anytime · Flexible'}</span>
                          <span className="font-mono tabular-nums">
                            {flexItems.filter((i) => i.status === 'completed').length}/{flexItems.length}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          {flexItems.map((item) => renderTimelineRow(item, true))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-0.5">
                    {quickSwitchCandidates.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          startFocusOnTask(cand);
                          setQuickSwitchOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1 text-[11px] text-left hover:bg-[var(--fp-accent-soft)] transition-colors"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-[3px] h-3.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: cand.isFocused
                                ? 'var(--fp-emerald)'
                                : cand.priority === 'P0'
                                  ? 'var(--fp-rose)'
                                  : cand.priority === 'P1'
                                    ? 'var(--fp-amber)'
                                    : cand.priority === 'P2'
                                      ? 'var(--fp-accent)'
                                      : 'var(--fp-border-strong)',
                            }}
                          />
                          <span
                            className="truncate font-medium"
                            style={{ color: 'var(--fp-text)' }}
                            title={cand.title}
                          >
                            {cand.title}
                          </span>
                        </div>
                        <span
                          className="shrink-0 text-[10px] font-mono"
                          style={{ color: cand.isFocused ? 'var(--fp-accent)' : 'var(--fp-text-3)' }}
                        >
                          {cand.isFocused ? (isZh ? '切换' : 'Switch') : isZh ? '开始' : 'Start'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="px-1 py-2 text-[10.5px] text-center" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '今日暂无其他待办任务' : 'No other pending tasks today'}
              </div>
            )}

            {/* Subtasks of active task */}
            {primaryTask.subtasks.length > 0 && (
              <div className="shrink-0 space-y-1 pt-1.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
                <div
                  className="flex items-center justify-between text-[10.5px] px-1 shrink-0"
                  style={{ color: 'var(--fp-text-3)' }}
                >
                  <span>
                    {isZh ? `当前步骤 (${doneSubs}/${totalSubs})` : `Steps (${doneSubs}/${totalSubs})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickSwitchOpen(false);
                      openSubtasks();
                    }}
                    className="hover:underline"
                    style={{ color: 'var(--fp-accent)' }}
                  >
                    {isZh ? '管理步骤' : 'Manage'}
                  </button>
                </div>
                <div className="max-h-[96px] overflow-y-auto fp-scroll space-y-0.5 pr-0.5">
                  {primaryTask.subtasks.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onToggleSubtask(sub.id)}
                      className="w-full flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-[11px] text-left hover:bg-[var(--fp-card-subtle)] transition-colors"
                    >
                      <span
                        className="w-3 h-3 rounded-full border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: sub.completed ? 'var(--fp-emerald-soft)' : 'transparent',
                          borderColor: sub.completed ? 'var(--fp-emerald)' : 'var(--fp-border-strong)',
                        }}
                      >
                        {sub.completed && (
                          <Check className="w-2 h-2" style={{ color: 'var(--fp-emerald)' }} />
                        )}
                      </span>
                      <span
                        className={`truncate ${sub.completed ? 'line-through opacity-50' : ''}`}
                        style={{ color: 'var(--fp-text)' }}
                        title={sub.title}
                      >
                        {sub.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Single bottom Expand Main Panel button */}
            <button
              type="button"
              onClick={() => {
                setQuickSwitchOpen(false);
                handleExpandToPanel();
              }}
              className="mt-0.5 shrink-0 w-full inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-accent-soft)]"
              style={{ color: 'var(--fp-accent)' }}
            >
              <Maximize2 className="w-3 h-3" />
              <span>{isZh ? '展开主面板' : 'Open Main Panel'}</span>
            </button>
          </div>
        );
      })()}

      {showSwitcherList && (
        <div className="mt-1 min-h-0 flex-1 max-h-[252px] rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-1.5 flex flex-col gap-1.5 fp-scroll overflow-y-auto fp-spring-enter">
          {[...visibleFocused]
            .sort((a, b) => (b.focusStartedAt !== null ? 1 : 0) - (a.focusStartedAt !== null ? 1 : 0))
            .map((t) => {
              const running = t.focusStartedAt !== null;
              const slotState: FocusState = t.focusState ?? 'focusing';
              const slotHasSource = Boolean(
                t.sourceApp || t.sourceBundleId || t.sourceWindowTitle || t.sourcePid,
              );
              const selected = t.id === primaryTask.id;
              return (
                <div
                  key={t.id}
                  className={`group/crow flex items-center justify-between gap-1.5 text-[11px] transition-[background-color,border-color,color,transform] ${
                    running
                      ? 'fp-focus-hero rounded-[12px] pl-3 pr-2 py-1.5'
                      : 'fp-focus-compact rounded-[10px] px-2 py-1.5'
                  }`}
                  style={
                    slotState === 'needs_attention'
                      ? {
                          backgroundColor: 'var(--fp-emerald-soft)',
                          border: '1px solid var(--fp-emerald-border)',
                        }
                      : selected && !running
                        ? {
                            borderColor: 'var(--fp-accent-border)',
                          }
                        : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() => selectTaskForPreview(t)}
                    className="flex items-start gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    title={
                      isZh
                        ? `${t.title}
单击切换预览｜点右侧 ▶/⏸ 控制计时`
                        : `${t.title}
Click to preview · Use ▶/⏸ to start/pause timer`
                    }
                  >
                    {!running && (
                      <span className="mt-[2px] shrink-0">
                        <FocusStatusGlyph focusState={slotState} isRunning={running} size="sm" />
                      </span>
                    )}
                    <span
                      className={`${
                        selected ? 'line-clamp-2 whitespace-normal break-words leading-snug' : 'truncate'
                      } ${running ? 'font-semibold' : 'font-medium'} select-text`}
                      style={{ color: running ? 'var(--fp-text)' : 'var(--fp-text-2)' }}
                    >
                      {t.title}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {slotHasSource && (
                      <button
                        type="button"
                        onClick={() => onJumpToSource(t.id)}
                        className="fp-hit-target p-1 rounded-lg hover:bg-[var(--fp-emerald-soft)]"
                        style={{ color: 'var(--fp-emerald)' }}
                        title={c.jumpSourceTitle(t.sourceApp)}
                        aria-label={c.jumpSourceTitle(t.sourceApp)}
                      >
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCapsuleComplete(t)}
                      className={`fp-hit-target p-1 rounded-lg transition-[background-color,border-color,color,opacity,transform] active:scale-90 ${
                        running
                          ? 'opacity-100 hover:brightness-95'
                          : 'opacity-0 group-hover/crow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-emerald-soft)]'
                      }`}
                      style={
                        running
                          ? {
                              backgroundColor: 'var(--fp-emerald-soft)',
                              border: '1px solid var(--fp-emerald-border)',
                              color: 'var(--fp-emerald)',
                            }
                          : { color: 'var(--fp-emerald)' }
                      }
                      title={c.complete}
                      aria-label={c.complete}
                    >
                      <Check className="w-3 h-3" strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(t.id);
                        onToggleFocus(t.id);
                      }}
                      className="fp-hit-target p-1 rounded-lg transition-colors hover:bg-[var(--fp-accent-soft)] hover:text-[var(--fp-accent)]"
                      style={
                        running
                          ? {
                              backgroundColor: 'var(--fp-accent-soft)',
                              color: 'var(--fp-accent)',
                            }
                          : { color: 'var(--fp-text-2)' }
                      }
                      title={running ? c.pause : c.resume}
                      aria-label={running ? c.pause : c.resume}
                    >
                      {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStopFocus(t.id)}
                      className="fp-hit-target p-1 rounded-lg opacity-0 group-hover/crow:opacity-100 focus:opacity-100 hover:bg-[var(--fp-card-subtle)] transition-opacity"
                      style={{ color: 'var(--fp-text-3)' }}
                      title={isZh ? '退回下方待排队' : 'Return to Next queue'}
                      aria-label={isZh ? '退回下方待排队' : 'Return to Next queue'}
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {subtasksOpen && !showSwitcherList && (
        <div
          className={`mt-1 min-h-0 flex-1 max-h-[276px] overflow-hidden rounded-2xl glass-capsule glass-capsule-hovered fp-bezel-surface p-2 flex flex-col gap-1.5 ${
            subtasksClosing ? 'fp-capsule-popover-exit' : 'fp-capsule-popover-enter'
          }`}
        >
          <div
            className="flex items-center justify-between text-[10.5px] px-0.5 shrink-0"
            style={{ color: 'var(--fp-text-2)' }}
          >
            <span>{c.subtaskProgressTitle(doneSubs, totalSubs)}</span>
            <button
              type="button"
              onClick={() => closeSubtasks(false)}
              className="p-0.5 rounded hover:bg-[var(--fp-card-subtle)]"
              style={{ color: 'var(--fp-text-3)' }}
              title={c.collapseSubtasksTitle}
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {totalSubs > 0 ? (
            <div
              ref={subtaskListRef}
              className="space-y-0.5 min-h-0 flex-1 overflow-y-auto fp-scroll pr-0.5"
            >
              {primaryTask.subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center gap-2 rounded-lg px-1.5 py-[3px] text-[11px] hover:bg-[var(--fp-card-subtle)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!sub.completed) {
                        setPoppedSubId(sub.id);
                        window.setTimeout(() => {
                          setPoppedSubId((cur) => (cur === sub.id ? null : cur));
                        }, 360);
                      }
                      onToggleSubtask(sub.id);
                    }}
                    className={`w-3.5 h-3.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,transform] active:scale-90 ${
                      poppedSubId === sub.id ? 'fp-check-pop' : ''
                    }`}
                    style={
                      sub.completed
                        ? {
                            background: 'linear-gradient(135deg, var(--fp-emerald), #34D399)',
                            borderColor: 'var(--fp-emerald)',
                          }
                        : {
                            backgroundColor: 'var(--fp-card)',
                            borderColor: 'var(--fp-border-strong)',
                          }
                    }
                  >
                    {sub.completed && (
                      <Check className="w-2.5 h-2.5 text-white" strokeWidth={2.6} />
                    )}
                  </button>
                  <span
                    className={`flex-1 break-words leading-snug select-text cursor-text ${
                      sub.completed ? 'line-through opacity-50' : ''
                    }`}
                    style={{ color: 'var(--fp-text)' }}
                    title={sub.title}
                  >
                    {sub.title}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[10.5px] px-1 py-0.5" style={{ color: 'var(--fp-text-3)' }}>
              {c.noSubtasksHint}
            </div>
          )}

          <form
            onSubmit={handleSubmitSubtask}
            className="flex items-center gap-1 pt-1 shrink-0"
            style={{ borderTop: '1px solid var(--fp-border)' }}
          >
            <Plus className="w-3 h-3 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
            <input
              ref={subtaskInputRef}
              type="text"
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isImeEvent(e)) {
                  e.preventDefault();
                }
              }}
              {...imeInputProps}
              placeholder={c.addSubtaskPlaceholder}
              className="flex-1 bg-transparent py-0.5 text-[11px] focus:outline-none"
              style={{ color: 'var(--fp-text)' }}
            />
          </form>

          {allSubsDone && (
            <div
              className="flex items-center justify-between gap-2 rounded-xl px-2 py-1 text-[10.5px] shrink-0"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                border: '1px solid var(--fp-emerald-border)',
              }}
            >
              <span style={{ color: 'var(--fp-emerald)' }}>{c.allSubtasksDone}</span>
              <button
                type="button"
                onClick={() => handleCapsuleComplete(primaryTask)}
                className="rounded-lg px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  color: 'var(--fp-emerald)',
                }}
              >
                {c.completeMainTask}
              </button>
            </div>
          )}
        </div>
      )}
      </div>
      </div>
    </div>
  );
};
