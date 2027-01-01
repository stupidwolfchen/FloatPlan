import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  CornerDownLeft,
  Flame,
  Hash,
  Paperclip,
  Plus,
  Repeat,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import type { Priority, RecurrenceRule, Task } from '../types';
import { getPriorityOptions, isPrioritySelected, loadAppearancePrefs, subscribeAppearance } from '../lib/appearance';
import {
  analyzeScheduleConflictAndLoad,
  buildPlacementSummary,
} from '../lib/captureAssist';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import {
  type ClipboardSnippet,
  type ParsedToken,
  parseQuickCaptureInput,
  removeTimeTokensFromInput,
  replacePriorityTokenInInput,
} from '../lib/nlp';
import {
  formatRecurrenceWithWeekday,
  RECURRENCE_OPTIONS,
  shiftTaskTimestampsToDate,
} from '../lib/recurrence';
import { formatShortcutDisplay, isMacPlatform } from '../lib/shortcuts';
import { formatMinutesCompact } from '../lib/sorting';
import { buildIsoFromLocalDateTime, TimeRangePicker } from './TimeRangePicker';
import { SproutBadge } from './VisualFeedback';
import { PRIORITY_BADGE_CLASSES } from './panel/PriorityBadge';

export interface UnifiedCapturePayload {
  title: string;
  priority: Priority;
  estimatedMin: number | null;
  startAt: string | null;
  dueAt: string | null;
  scheduledDate: string;
  recurrence: RecurrenceRule | null;
  focusImmediately: boolean;
  note?: string | null;
  tags?: string[];
  placementSummary?: string;
}

export interface TaskCaptureBarProps {
  locale: ResolvedLocale;
  rolloverHour: number;
  logicalToday: string;
  defaultScheduledDate?: string;
  defaultFocusImmediately?: boolean;
  existingTasks?: Task[];
  dailyCapacityMin?: number;
  collapsibleControls?: boolean;
  expandDirection?: 'down' | 'up';
  variant?: 'inline' | 'modal' | 'window' | 'compact';
  autoFocus?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  placeholder?: string;
  shortcutLabel?: string;
  leadingSlot?: React.ReactNode;
  trailingSlot?: React.ReactNode;
  clipboardSnippet?: ClipboardSnippet | null;
  submitLabel?: string;
  supportBatchShortcut?: boolean;
  draftKey?: string;
  resetSignal?: number;
  launchNonce?: number;
  focusRequestNonce?: number;
  prefillRequest?: { text: string; nonce: number } | null;
  onRangeOpenChange?: (open: boolean) => void;
  onEscape?: () => void;
  onCapture: (
    payload: UnifiedCapturePayload,
    options: { keepOpen: boolean },
  ) => Promise<void>;
}

interface PreservedDraftState {
  raw: string;
  overridePriority: Priority | null;
  overrideRecurrence: RecurrenceRule | null;
  manualStartDate: string;
  manualStartTime: string;
  manualDueDate: string;
  manualDueTime: string;
  attachedNote: string | null;
  ignoredTokens: string[];
  useTomorrowDue: boolean;
  focusImmediately: boolean;
}

const preservedDraftStore = new Map<string, PreservedDraftState>();

const PRIORITY_BADGE: Record<Priority, string> = PRIORITY_BADGE_CLASSES;

function addDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export const TaskCaptureBar: React.FC<TaskCaptureBarProps> = ({
  locale,
  rolloverHour,
  logicalToday,
  defaultScheduledDate,
  defaultFocusImmediately = false,
  existingTasks = [],
  dailyCapacityMin = 480,
  collapsibleControls = false,
  expandDirection = 'down',
  variant = 'inline',
  autoFocus = false,
  inputRef: externalInputRef,
  placeholder,
  shortcutLabel,
  leadingSlot,
  trailingSlot,
  clipboardSnippet = null,
  submitLabel,
  supportBatchShortcut = false,
  draftKey,
  resetSignal = 0,
  launchNonce = 0,
  focusRequestNonce = 0,
  prefillRequest = null,
  onRangeOpenChange,
  onEscape,
  onCapture,
}) => {
  const isZh = locale === 'zh-CN';
  const containerRef = useRef<HTMLFormElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef ?? internalInputRef;

  const restoredDraft = draftKey ? preservedDraftStore.get(draftKey) : undefined;
  const [raw, setRaw] = useState(() => restoredDraft?.raw ?? '');
  const [focused, setFocused] = useState(false);
  const [escArmedToClear, setEscArmedToClear] = useState(() => Boolean(restoredDraft?.raw.trim()));
  const [overridePriority, setOverridePriority] = useState<Priority | null>(() => restoredDraft?.overridePriority ?? null);
  const [overrideRecurrence, setOverrideRecurrence] = useState<RecurrenceRule | null>(() => restoredDraft?.overrideRecurrence ?? null);
  const [manualStartDate, setManualStartDate] = useState(() => restoredDraft?.manualStartDate ?? '');
  const [manualStartTime, setManualStartTime] = useState(() => restoredDraft?.manualStartTime ?? '');
  const [manualDueDate, setManualDueDate] = useState(() => restoredDraft?.manualDueDate ?? '');
  const [manualDueTime, setManualDueTime] = useState(() => restoredDraft?.manualDueTime ?? '');
  const [rangeOpen, setRangeOpen] = useState(false);
  const [ignoredTokens, setIgnoredTokens] = useState<Set<string>>(
    () => new Set(restoredDraft?.ignoredTokens ?? []),
  );
  const [selectedAmbiguousDate, setSelectedAmbiguousDate] = useState<string | null>(null);
  const [selectedAmbiguousTime, setSelectedAmbiguousTime] = useState<string | null>(null);
  const [capturePlacementPreview, setCapturePlacementPreview] = useState<boolean>(
    () => loadAppearancePrefs().capturePlacementPreview !== false,
  );
  const [captureDisambiguation, setCaptureDisambiguation] = useState<boolean>(
    () => loadAppearancePrefs().captureDisambiguation !== false,
  );
  const [captureConflictLoadSuggest, setCaptureConflictLoadSuggest] = useState<boolean>(
    () => loadAppearancePrefs().captureConflictLoadSuggest !== false,
  );
  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setCapturePlacementPreview(prefs.capturePlacementPreview !== false);
      setCaptureDisambiguation(prefs.captureDisambiguation !== false);
      setCaptureConflictLoadSuggest(prefs.captureConflictLoadSuggest !== false);
    });
  }, []);
  const [useTomorrowDue, setUseTomorrowDue] = useState(() => restoredDraft?.useTomorrowDue ?? false);
  const [focusImmediately, setFocusImmediately] = useState(() => restoredDraft?.focusImmediately ?? defaultFocusImmediately);
  const [attachedNote, setAttachedNote] = useState<string | null>(() => restoredDraft?.attachedNote ?? null);
  const [batchCount, setBatchCount] = useState(0);
  const [blooming, setBlooming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();

  const isInboxTarget = defaultScheduledDate === '';
  const targetDefaultDate = isInboxTarget ? logicalToday : (defaultScheduledDate || logicalToday);

  const setRangeOpenSynced = (next: boolean) => {
    setRangeOpen(next);
    onRangeOpenChange?.(next);
  };

  const resetDraft = (keepBatchCount = false) => {
    setRaw('');
    setEscArmedToClear(false);
    setOverridePriority(null);
    setOverrideRecurrence(null);
    setManualStartDate('');
    setManualStartTime('');
    setManualDueDate('');
    setManualDueTime('');
    setIgnoredTokens(new Set());
    setSelectedAmbiguousDate(null);
    setSelectedAmbiguousTime(null);
    setUseTomorrowDue(false);
    setAttachedNote(null);
    setRangeOpenSynced(false);
    if (!keepBatchCount && collapsibleControls) {
      setFocused(false);
    }
    if (draftKey) {
      preservedDraftStore.delete(draftKey);
    }
    if (!keepBatchCount) {
      setBatchCount(0);
      setFocusImmediately(defaultFocusImmediately);
    }
  };

  useEffect(() => {
    if (!draftKey) return;
    if (
      raw.trim() ||
      overridePriority ||
      overrideRecurrence ||
      manualStartDate ||
      manualStartTime ||
      manualDueDate ||
      manualDueTime ||
      attachedNote ||
      ignoredTokens.size > 0
    ) {
      preservedDraftStore.set(draftKey, {
        raw,
        overridePriority,
        overrideRecurrence,
        manualStartDate,
        manualStartTime,
        manualDueDate,
        manualDueTime,
        attachedNote,
        ignoredTokens: Array.from(ignoredTokens),
        useTomorrowDue,
        focusImmediately,
      });
    } else {
      preservedDraftStore.delete(draftKey);
    }
  }, [
    draftKey,
    raw,
    overridePriority,
    overrideRecurrence,
    manualStartDate,
    manualStartTime,
    manualDueDate,
    manualDueTime,
    attachedNote,
    ignoredTokens,
    useTomorrowDue,
    focusImmediately,
  ]);

  useEffect(() => {
    if (launchNonce > 0) {
      setFocusImmediately(defaultFocusImmediately);
    }
  }, [launchNonce, defaultFocusImmediately]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetDraft(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  useEffect(() => {
    if (!prefillRequest) return;
    setRaw(prefillRequest.text);
    setOverridePriority(null);
    setOverrideRecurrence(null);
    setManualStartTime('');
    setManualDueTime('');
    setIgnoredTokens(new Set());
    setSelectedAmbiguousDate(null);
    setSelectedAmbiguousTime(null);
    setFocused(true);
    window.setTimeout(() => inputRef.current?.focus(), 10);
  }, [prefillRequest, inputRef]);

  useEffect(() => {
    if (autoFocus) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [autoFocus, inputRef]);

  useEffect(() => {
    if (focusRequestNonce > 0) {
      const id = window.setTimeout(() => {
        setFocused(true);
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    }
  }, [focusRequestNonce, inputRef]);

  const parsed = useMemo(
    () => parseQuickCaptureInput(raw, new Date(), rolloverHour, locale, ignoredTokens),
    [raw, rolloverHour, locale, ignoredTokens],
  );

  const effectivePriority = overridePriority ?? parsed.priority;
  const effectiveRecurrence = overrideRecurrence ?? parsed.recurrence;
  const hasInlinePriorityToken = parsed.tokens.some((tok) => tok.kind === 'priority');
  const hasInlineDateToken = parsed.tokens.some((tok) => tok.kind === 'date');
  const hasInlineTimeToken = parsed.tokens.some((tok) => tok.kind === 'timeRange');
  const hasManualRange = Boolean(
    manualStartDate || manualStartTime || manualDueDate || manualDueTime,
  );

  const is1800Active =
    manualDueTime === '18:00' ||
    (!manualDueTime &&
      parsed.tokens.some((tok) => tok.kind === 'timeRange' && tok.label.includes('18:00')));

  const manualRangeBadge = useMemo(() => {
    if (!hasManualRange) return null;
    const sDate = manualStartDate && manualStartDate !== targetDefaultDate ? manualStartDate.slice(5) : '';
    const dDate = manualDueDate && manualDueDate !== (manualStartDate || targetDefaultDate) ? manualDueDate.slice(5) : '';
    const sPart = [sDate, manualStartTime].filter(Boolean).join(' ');
    const dPart = [dDate, manualDueTime].filter(Boolean).join(' ');
    if (sPart && dPart) return `${sPart} → ${dPart}`;
    if (sPart) return `${sPart}${isZh ? ' 开始' : ' start'}`;
    if (dPart) return `${dPart}${isZh ? ' 截止' : ' due'}`;
    return null;
  }, [hasManualRange, manualStartDate, manualStartTime, manualDueDate, manualDueTime, targetDefaultDate, isZh]);

  const visibleTokens = useMemo(() => parsed.tokens, [parsed.tokens]);

  const hasCustomDraftState = Boolean(
    raw.trim() ||
      overridePriority ||
      overrideRecurrence ||
      hasManualRange ||
      rangeOpen ||
      attachedNote ||
      focusImmediately !== defaultFocusImmediately,
  );

  const controlsOpen = !collapsibleControls || focused || hasCustomDraftState;

  const handleSelectPriority = (value: Priority) => {
    const synced = replacePriorityTokenInInput(raw, value);
    if (synced.replaced) {
      setRaw(synced.text);
      setOverridePriority(null);
    } else {
      setOverridePriority(value);
    }
    inputRef.current?.focus();
  };

  const handleToggle1800 = () => {
    if (is1800Active) {
      setManualDueTime('');
      if (hasInlineTimeToken) {
        setRaw(removeTimeTokensFromInput(raw));
      }
    } else {
      if (hasInlineTimeToken) {
        const stripped = removeTimeTokensFromInput(raw);
        setRaw(stripped ? `${stripped} 18:00` : '18:00');
      } else {
        setRaw((prev) => (prev.trim() ? `${prev.trim()} 18:00` : '18:00'));
      }
      setManualStartTime('');
      setManualDueTime('');
      setUseTomorrowDue(false);
    }
    inputRef.current?.focus();
  };

  const handleCycleRecurrence = () => {
    const idx = effectiveRecurrence ? RECURRENCE_OPTIONS.indexOf(effectiveRecurrence) : -1;
    const isCustom = Boolean(effectiveRecurrence) && idx === -1;
    const nextRule = isCustom
      ? null
      : idx === RECURRENCE_OPTIONS.length - 1
        ? null
        : RECURRENCE_OPTIONS[idx + 1];
    setOverrideRecurrence(nextRule);
    if (
      nextRule &&
      !manualStartTime &&
      !manualDueTime &&
      !parsed.startAt &&
      !parsed.dueAt
    ) {
      setManualStartTime('09:30');
      if (!manualStartDate) {
        setManualStartDate(hasInlineDateToken ? parsed.scheduledDate : targetDefaultDate);
      }
    }
    inputRef.current?.focus();
  };

  const effectiveScheduledDate = useMemo(() => {
    if (hasManualRange) return manualStartDate || manualDueDate || targetDefaultDate;
    if (useTomorrowDue && parsed.suggestedPostponedDate) return parsed.suggestedPostponedDate;
    if (selectedAmbiguousDate) return selectedAmbiguousDate;
    return hasInlineDateToken ? parsed.scheduledDate : targetDefaultDate;
  }, [
    hasManualRange,
    manualStartDate,
    manualDueDate,
    targetDefaultDate,
    useTomorrowDue,
    parsed.suggestedPostponedDate,
    selectedAmbiguousDate,
    hasInlineDateToken,
    parsed.scheduledDate,
  ]);

  const effectiveStartHHmm = useMemo(() => {
    if (hasManualRange) return manualStartTime || null;
    if (selectedAmbiguousTime) return selectedAmbiguousTime;
    if (parsed.startTimeLabel) return parsed.startTimeLabel;
    return null;
  }, [hasManualRange, manualStartTime, selectedAmbiguousTime, parsed.startTimeLabel]);

  const effectiveDueHHmm = useMemo(() => {
    if (hasManualRange) return manualDueTime || null;
    if (selectedAmbiguousTime) return null;
    if (parsed.dueAt) {
      const dt = new Date(parsed.dueAt);
      if (!Number.isNaN(dt.getTime())) {
        return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      }
    }
    return null;
  }, [hasManualRange, manualDueTime, selectedAmbiguousTime, parsed.dueAt]);

  const effectiveTimeDisplay = useMemo(() => {
    if (hasManualRange) {
      if (manualStartTime && manualDueTime) return `${manualStartTime}-${manualDueTime}`;
      return manualStartTime || manualDueTime || null;
    }
    if (selectedAmbiguousTime) return selectedAmbiguousTime;
    if (parsed.timeLabel) return parsed.timeLabel;
    return null;
  }, [hasManualRange, manualStartTime, manualDueTime, selectedAmbiguousTime, parsed.timeLabel]);

  const placementSummary = useMemo(
    () =>
      buildPlacementSummary(
        parsed,
        {
          title: parsed.title || raw.trim(),
          scheduledDate: effectiveScheduledDate,
          priority: effectivePriority,
          estimatedMin: parsed.estimatedMin,
          recurrence: effectiveRecurrence,
          timeDisplay: effectiveTimeDisplay,
          hasExplicitDate: hasInlineDateToken || Boolean(manualStartDate || manualDueDate || selectedAmbiguousDate || useTomorrowDue),
          hasExplicitTime: Boolean(hasManualRange || selectedAmbiguousTime || parsed.startAt || parsed.dueAt),
          hasExplicitPriority: Boolean(overridePriority || hasInlinePriorityToken),
        },
        logicalToday,
        locale,
      ),
    [
      parsed,
      raw,
      effectiveScheduledDate,
      effectivePriority,
      effectiveRecurrence,
      effectiveTimeDisplay,
      hasInlineDateToken,
      manualStartDate,
      manualDueDate,
      selectedAmbiguousDate,
      useTomorrowDue,
      hasManualRange,
      selectedAmbiguousTime,
      overridePriority,
      hasInlinePriorityToken,
      logicalToday,
      locale,
    ],
  );

  const scheduleAnalysis = useMemo(() => {
    if (!captureConflictLoadSuggest || !raw.trim() || !existingTasks.length) return null;
    return analyzeScheduleConflictAndLoad({
      targetDate: effectiveScheduledDate,
      startTime: effectiveStartHHmm,
      dueTime: effectiveDueHHmm,
      estimatedMin: parsed.estimatedMin,
      ambiguousTimeRaw: selectedAmbiguousTime ? null : parsed.ambiguousTimeRaw,
      existingTasks,
      dailyCapacityMin,
      logicalToday,
      locale,
    });
  }, [
    captureConflictLoadSuggest,
    raw,
    existingTasks,
    effectiveScheduledDate,
    effectiveStartHHmm,
    effectiveDueHHmm,
    parsed.estimatedMin,
    parsed.ambiguousTimeRaw,
    selectedAmbiguousTime,
    dailyCapacityMin,
    logicalToday,
    locale,
  ]);

  const submitCapture = async (forceFocus: boolean, keepOpen: boolean) => {
    const title = parsed.title.trim();
    if (!title || submitting) return;
    setSubmitting(true);
    setCaptureError(null);
    try {
      const hasExplicitDateOrTime =
        hasInlineDateToken || hasManualRange || useTomorrowDue || Boolean(selectedAmbiguousDate);
      let scheduledDate = isInboxTarget && !hasExplicitDateOrTime
        ? ''
        : hasInlineDateToken
          ? parsed.scheduledDate
          : targetDefaultDate;
      let startAt: string | null = parsed.startAt;
      let dueAt: string | null = parsed.dueAt;

      if (!hasInlineDateToken && scheduledDate && targetDefaultDate !== parsed.scheduledDate && (startAt || dueAt)) {
        const shifted = shiftTaskTimestampsToDate(
          startAt,
          dueAt,
          parsed.scheduledDate,
          targetDefaultDate,
        );
        startAt = shifted.startAt;
        dueAt = shifted.dueAt;
      }

      if (hasManualRange) {
        const effectiveStartDate = manualStartDate || scheduledDate || targetDefaultDate;
        const effectiveDueDate = manualDueDate || effectiveStartDate;
        startAt = manualStartTime
          ? buildIsoFromLocalDateTime(effectiveStartDate, manualStartTime)
          : null;
        dueAt = manualDueTime
          ? buildIsoFromLocalDateTime(effectiveDueDate, manualDueTime)
          : null;
        scheduledDate = manualStartDate || manualDueDate || effectiveStartDate;
      } else if (useTomorrowDue && parsed.suggestedTomorrowDueAt) {
        scheduledDate = parsed.suggestedPostponedDate ?? addDaysYmd(logicalToday, 1);
        startAt = parsed.suggestedTomorrowStartAt ?? null;
        dueAt = parsed.suggestedTomorrowDueAt;
      } else if (selectedAmbiguousDate && selectedAmbiguousDate !== scheduledDate) {
        const shifted = shiftTaskTimestampsToDate(
          startAt,
          dueAt,
          scheduledDate || targetDefaultDate,
          selectedAmbiguousDate,
        );
        scheduledDate = selectedAmbiguousDate;
        startAt = shifted.startAt;
        dueAt = shifted.dueAt;
      }

      if (!hasManualRange && selectedAmbiguousTime) {
        const baseDate = scheduledDate || targetDefaultDate;
        scheduledDate = baseDate;
        startAt = buildIsoFromLocalDateTime(baseDate, selectedAmbiguousTime);
        dueAt = null;
      }

      const normalizedTags = Array.from(
        new Set(
          parsed.tags
            .map((t) => t.replace(/^#+/, '').trim())
            .filter(Boolean),
        ),
      );

      await onCapture(
        {
          title,
          priority: effectivePriority,
          estimatedMin: parsed.estimatedMin,
          startAt,
          dueAt,
          scheduledDate,
          recurrence: effectiveRecurrence,
          focusImmediately: forceFocus || focusImmediately,
          note: attachedNote,
          tags: normalizedTags,
          placementSummary,
        },
        { keepOpen },
      );

      setCaptureError(null);
      if (keepOpen) {
        resetDraft(true);
        setBatchCount((n) => n + 1);
        setBlooming(true);
        window.setTimeout(() => setBlooming(false), 600);
        inputRef.current?.focus();
      } else {
        resetDraft(false);
        if (variant === 'inline') {
          inputRef.current?.focus();
        }
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setCaptureError(
        isZh
          ? `保存失败：${reason || '请稍后重试'}`
          : `Failed to save: ${reason || 'Please try again'}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isImeEvent()) return;
    void submitCapture(false, false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isImeEvent(e)) return;
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submitCapture(true, false);
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && supportBatchShortcut) {
      e.preventDefault();
      void submitCapture(false, true);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (rangeOpen) {
        setRangeOpenSynced(false);
        return;
      }
      if (onEscape) {
        if (hasCustomDraftState && !escArmedToClear) {
          // First Esc: collapse/close while preserving draft
          setEscArmedToClear(true);
          onEscape();
        } else {
          // Second Esc (on restored draft) or empty draft: clear and close
          resetDraft(false);
          onEscape();
        }
      } else {
        if (hasCustomDraftState && escArmedToClear) {
          resetDraft(false);
          setFocused(false);
          inputRef.current?.blur();
        } else {
          if (hasCustomDraftState) setEscArmedToClear(true);
          setFocused(false);
          inputRef.current?.blur();
        }
      }
    }
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLFormElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && containerRef.current?.contains(nextTarget)) {
      return;
    }
    setFocused(false);
  };

  const isOverlay = variant === 'modal' || variant === 'window';
  const isCompact = variant === 'compact';

  const defaultPlaceholder = isOverlay
    ? isZh
      ? '记下一件要做的事…（支持 P0-P3 / 18:00）'
      : 'Capture a task… (P0-P3, 18:00)'
    : isZh
      ? '记下一件要做的事…（支持 P0-P3 / 18:00 / 30m）'
      : 'Add a task… (try P0-P3 / 18:00 / 30m)';

  const modKey = isMacPlatform() ? '⌘' : 'Ctrl+';
  const canSubmit = Boolean(parsed.title.trim()) && !submitting;

  const borderColor = 'var(--border-hairline)';

  const controlsBody = (
    <div className={collapsibleControls ? 'pt-1.5 space-y-1.5' : 'space-y-1.5'}>
      {/* Optional Clipboard / Note Attachment Row */}
      {(attachedNote || clipboardSnippet) && (
        <div className="flex items-center gap-1 flex-wrap text-[11px]">
          {attachedNote ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fp-violet-border)] bg-[var(--fp-violet-soft)] px-2 py-0.5 text-[var(--fp-violet)] max-w-[240px]">
              <Paperclip className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">
                {attachedNote.split(/\r?\n/)[0]?.slice(0, 28) ?? ''}
              </span>
              <button
                type="button"
                onClick={() => setAttachedNote(null)}
                className="ml-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] p-0.5 shrink-0"
                aria-label={isZh ? '移除附注' : 'Remove note'}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ) : (
            clipboardSnippet && (
              <button
                type="button"
                onClick={() => setAttachedNote(clipboardSnippet.content)}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 max-w-full truncate bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-text-2)' }}
              >
                <Paperclip className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">
                  {isZh
                    ? `附剪贴板：${clipboardSnippet.preview}`
                    : `Attach clipboard: ${clipboardSnippet.preview}`}
                </span>
              </button>
            )
          )}
        </div>
      )}

      {/* TimeRangePicker Drawer */}
      {rangeOpen && (
        <div className="fp-surface-enter">
          <TimeRangePicker
            compact
            locale={locale}
            logicalToday={logicalToday}
            startDate={manualStartDate || (hasInlineDateToken ? parsed.scheduledDate : targetDefaultDate)}
            startTime={manualStartTime}
            dueDate={manualDueDate}
            dueTime={manualDueTime}
            estimatedMin={parsed.estimatedMin}
            onChangeRange={(next) => {
              setManualStartDate(next.startDate);
              setManualStartTime(next.startTime);
              setManualDueDate(next.dueDate);
              setManualDueTime(next.dueTime);
            }}
          />
        </div>
      )}

      {/* Unified Quick-Tag Controls Row */}
      <div
        className={`flex items-center justify-between gap-1.5 flex-wrap ${
          isOverlay ? 'pt-0.5' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            className="inline-flex items-center gap-0.5 rounded-lg p-0.5"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
            role="radiogroup"
            aria-label={isZh ? '任务优先级' : 'Task priority'}
          >
            {getPriorityOptions('code', locale).map((opt, optIdx, allOpts) => {
              const active = isPrioritySelected(effectivePriority, opt.value, 'code');
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      const next = allOpts[(optIdx + 1) % allOpts.length];
                      handleSelectPriority(next.value);
                      const btns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
                      btns?.[(optIdx + 1) % allOpts.length]?.focus();
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      const prev = allOpts[(optIdx - 1 + allOpts.length) % allOpts.length];
                      handleSelectPriority(prev.value);
                      const btns = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
                      btns?.[(optIdx - 1 + allOpts.length) % allOpts.length]?.focus();
                    }
                  }}
                  onClick={() => handleSelectPriority(opt.value)}
                  className={`rounded-md border px-1.5 py-0.5 text-[11px] font-mono transition-[background-color,border-color,color] ${
                    active
                      ? PRIORITY_BADGE[opt.value]
                      : 'border-transparent text-[var(--fp-text-3)] hover:text-[var(--fp-text-2)]'
                  }`}
                  title={opt.label}
                >
                  {opt.short}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleToggle1800}
            className="rounded-lg border px-2 py-0.5 font-mono text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
            style={
              is1800Active
                ? {
                    backgroundColor: 'var(--accent-wash)',
                    borderColor: 'transparent',
                    color: 'var(--brand-text)',
                    fontWeight: 500,
                  }
                : {
                    backgroundColor: isOverlay ? 'transparent' : 'var(--fp-card-subtle)',
                    borderColor: 'transparent',
                    color: 'var(--fp-text-3)',
                  }
            }
            title={isZh ? '快捷设为今日 18:00（下班前）' : 'Quick preset: 18:00 (end of day)'}
          >
            {isZh ? '下班前' : '6 PM'}
          </button>

          <button
            type="button"
            onClick={handleCycleRecurrence}
            className="inline-flex items-center gap-1 rounded-[10px] border px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
            style={
              effectiveRecurrence
                ? {
                    backgroundColor: 'var(--fp-amber-soft)',
                    borderColor: 'transparent',
                    color: 'var(--fp-amber)',
                    fontWeight: 500,
                  }
                : {
                    backgroundColor: isOverlay ? 'transparent' : 'var(--fp-card-subtle)',
                    borderColor: 'transparent',
                    color: 'var(--fp-text-3)',
                  }
            }
            title={isZh ? '点击切换重复周期（每日 / 工作日 / 每周）' : 'Cycle repeat (Daily / Weekdays / Weekly)'}
          >
            <Repeat className="w-2.5 h-2.5" />
            <span>
              {effectiveRecurrence
                ? formatRecurrenceWithWeekday(
                    effectiveRecurrence,
                    manualStartDate || (hasInlineDateToken ? parsed.scheduledDate : targetDefaultDate),
                    locale,
                  )
                : isZh
                  ? '重复'
                  : 'Repeat'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRangeOpenSynced(!rangeOpen)}
            className="inline-flex items-center gap-1 rounded-[10px] border px-2 py-0.5 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
            style={
              rangeOpen || hasManualRange || parsed.timeLabel
                ? {
                    backgroundColor: 'var(--accent-wash)',
                    borderColor: 'transparent',
                    color: 'var(--brand-text)',
                    fontWeight: 500,
                  }
                : {
                    backgroundColor: isOverlay ? 'transparent' : 'var(--fp-card-subtle)',
                    borderColor: 'transparent',
                    color: 'var(--fp-text-3)',
                  }
            }
            title={isZh ? '设置开始/截止日期与时间' : 'Set start/due date & time'}
          >
            <CalendarClock className="w-2.5 h-2.5" />
            <span>
              {manualRangeBadge
                ? manualRangeBadge
                : parsed.timeLabel
                  ? useTomorrowDue
                    ? `${parsed.suggestedPostponedLabel ?? (isZh ? '明天' : 'Tomorrow')} ${parsed.timeLabel}`
                    : parsed.timeLabel
                  : isZh
                    ? '起止'
                    : 'Time'}
            </span>
          </button>

          {!isOverlay && (
            <button
              type="button"
              onClick={() => {
                setFocusImmediately((v) => !v);
                inputRef.current?.focus();
              }}
              className="inline-flex items-center gap-0.5 rounded-[10px] border px-1.5 py-0.5 text-[11px] font-medium transition-colors"
              style={
                focusImmediately
                  ? {
                      backgroundColor: 'var(--fp-emerald-soft)',
                      borderColor: 'transparent',
                      color: 'var(--fp-emerald)',
                    }
                  : {
                      backgroundColor: 'var(--fp-card-subtle)',
                      borderColor: 'transparent',
                      color: 'var(--fp-text-3)',
                    }
              }
              title={
                isZh
                  ? `录入后立即开始专注（快捷键 ${modKey}Enter）`
                  : `Focus immediately on save (${modKey}Enter)`
              }
            >
              <Flame className="w-2.5 h-2.5" />
              <span>{isZh ? '专注' : 'Focus'}</span>
            </button>
          )}

          {!hasManualRange &&
            parsed.isPastDueTime &&
            parsed.suggestedTomorrowDueAt && (
              useTomorrowDue ? (
                <span
                  className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-emerald-soft)',
                    borderColor: 'var(--fp-emerald-border)',
                    color: 'var(--fp-emerald-text, var(--fp-emerald))',
                  }}
                >
                  <span>
                    {isZh
                      ? `已顺延至 ${parsed.suggestedPostponedLabel ?? '明天'} ${parsed.timeLabel}`
                      : `Postponed to ${parsed.suggestedPostponedLabel ?? 'Tomorrow'} ${parsed.timeLabel}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUseTomorrowDue(false)}
                    className="underline opacity-80 hover:opacity-100 ml-0.5"
                  >
                    {isZh ? '改回今日' : 'Keep today'}
                  </button>
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--fp-rose-soft)',
                    borderColor: 'var(--fp-rose-border)',
                    color: 'var(--fp-rose)',
                  }}
                >
                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                  <span>
                    {isZh
                      ? `${parsed.timeLabel} 已过（将记为今日逾期）`
                      : `${parsed.timeLabel} passed (will be overdue)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUseTomorrowDue(true)}
                    className="rounded px-1 py-0.5 font-medium transition-opacity hover:opacity-90 ml-0.5"
                    style={{
                      backgroundColor: 'var(--fp-card)',
                      color: 'var(--fp-accent)',
                    }}
                  >
                    {isZh
                      ? `顺延至${parsed.suggestedPostponedLabel ?? '明天'}`
                      : `Move to ${parsed.suggestedPostponedLabel ?? 'Tomorrow'}`}
                  </button>
                </span>
              )
            )}
        </div>

        {/* Inline / Compact Action Hint */}
        {!isOverlay && !isCompact && (
          <span className="text-[9.5px] font-mono shrink-0" style={{ color: 'var(--fp-text-3)' }}>
            {focusImmediately
              ? isZh
                ? '↵ 立即专注'
                : '↵ Focus'
              : isZh
                ? `↵ 添加 · ${modKey}↵ 专注`
                : `↵ Add · ${modKey}↵ Focus`}
          </span>
        )}
      </div>

      {/* Dedicated Overlay Footer Bar: Focus Switch + Shortcut Hints (Left) & Primary CTA (Right) */}
      {isOverlay && (
        <div
          className="pt-2 mt-0.5 flex items-center justify-between gap-2"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setFocusImmediately((v) => !v);
                inputRef.current?.focus();
              }}
              className="inline-flex items-center gap-1 rounded-[10px] border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--fp-card-subtle)]"
              style={
                focusImmediately
                  ? {
                      backgroundColor: 'var(--fp-emerald-soft)',
                      borderColor: 'transparent',
                      color: 'var(--fp-emerald)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      borderColor: 'transparent',
                      color: 'var(--fp-text-2)',
                    }
              }
              title={
                isZh
                  ? `录入后立即开始专注（快捷键 ${modKey}Enter）`
                  : `Focus immediately on save (${modKey}Enter)`
              }
            >
              <Flame className="w-3 h-3" />
              <span>{isZh ? '立即专注' : 'Focus now'}</span>
            </button>

            {shortcutLabel && (
              <kbd
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  color: 'var(--fp-text-3)',
                }}
                title={
                  isZh
                    ? '全局快速录入快捷键（可在设置中修改）'
                    : 'Global quick capture shortcut (editable in Settings)'
                }
              >
                {formatShortcutDisplay(shortcutLabel)}
              </kbd>
            )}

            {supportBatchShortcut && (
              <span
                className="hidden sm:inline font-mono text-[10.5px] opacity-80 truncate"
                style={{ color: 'var(--fp-text-3)' }}
              >
                ⇧↵ {isZh ? '连录' : 'Next'}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-[12px] font-semibold transition-[background-color,color,opacity,transform,box-shadow] active:scale-[0.97]"
            style={
              canSubmit
                ? {
                    backgroundColor: focusImmediately ? 'var(--fp-emerald)' : 'var(--fp-ink-btn)',
                    color: focusImmediately ? 'var(--fp-on-emerald)' : 'var(--fp-ink-btn-text)',
                    border: '1px solid transparent',
                    boxShadow: '0 2px 8px -2px rgba(15, 23, 42, 0.22)',
                  }
                : {
                    backgroundColor: 'var(--fp-card-subtle)',
                    border: '1px solid var(--fp-border)',
                    color: 'var(--fp-text-3)',
                    opacity: 0.65,
                  }
            }
          >
            <CornerDownLeft className="w-3 h-3" />
            <span>
              {focusImmediately
                ? isZh
                  ? '录入并专注'
                  : 'Save & Focus'
                : isZh
                  ? '添加'
                  : 'Add'}
            </span>
          </button>
        </div>
      )}
    </div>
  );

  const isExpandUp = expandDirection === 'up' && !isOverlay;
  const showPlacementPreview =
    (isOverlay || isExpandUp) && capturePlacementPreview && raw.trim().length > 0 && controlsOpen && !submitting;

  const primaryInputRow = (
    <div className="flex items-center gap-1.5">
        <div
          className={`flex-1 min-w-0 flex items-center transition-[border-color,box-shadow,background-color] ${
            isOverlay
              ? 'gap-2 py-1'
              : isCompact
                ? 'fp-input-shell gap-1.5 rounded-xl px-2.5 py-1'
                : 'fp-input-shell gap-1.5 rounded-xl px-3 py-1.5'
          }`}
          style={
            isOverlay
              ? undefined
              : {
                  backgroundColor: 'var(--fp-input-bg)',
                  border: `1px solid ${borderColor}`,
                }
          }
        >
          {leadingSlot}
          <input
            ref={inputRef}
            type="text"
            value={raw}
            onChange={(e) => {
              const nextVal = e.target.value;
              const nextParsed = parseQuickCaptureInput(
                nextVal,
                new Date(),
                rolloverHour,
                locale,
                ignoredTokens,
              );
              const nextHasPriority = nextParsed.tokens.some((tok) => tok.kind === 'priority');
              const nextHasTime = nextParsed.tokens.some((tok) => tok.kind === 'timeRange');
              setRaw(nextVal);
              if (!nextVal.trim() || nextHasPriority || hasInlinePriorityToken) {
                setOverridePriority(null);
              }
              if (nextHasTime) {
                setManualStartTime('');
                setManualDueTime('');
              }
              setUseTomorrowDue(false);
              setSelectedAmbiguousDate(null);
              setSelectedAmbiguousTime(null);
            }}
            onKeyDown={handleKeyDown}
            onBlur={(e) => {
              e.currentTarget.scrollLeft = 0;
            }}
            title={raw || undefined}
            {...imeInputProps}
            aria-label={isZh ? '输入任务标题与时间' : 'Enter task title and schedule'}
            placeholder={placeholder ?? defaultPlaceholder}
            className={`flex-1 min-w-0 bg-transparent outline-none ${
              variant === 'window'
                ? 'text-[16px] font-medium'
                : variant === 'modal'
                  ? 'text-[15px] font-medium'
                  : isCompact
                    ? 'text-[11.5px] py-0.5'
                    : 'text-xs py-0.5'
            }`}
            style={{ color: 'var(--fp-text)' }}
          />
          {parsed.estimatedMin && (
            <span
              className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] fp-surface-enter"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                color: 'var(--fp-accent)',
              }}
            >
              {formatMinutesCompact(parsed.estimatedMin)}
            </span>
          )}
          {batchCount > 0 && (
            <span
              className="shrink-0 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-mono font-semibold"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                color: 'var(--fp-emerald)',
              }}
            >
              <SproutBadge size={13} />+{batchCount}
            </span>
          )}
          {!isOverlay && shortcutLabel && (
            <kbd
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-mono"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-3)',
              }}
              title={
                isZh
                  ? '全局快速录入快捷键（可在设置中修改）'
                  : 'Global quick capture shortcut (editable in Settings)'
              }
            >
              {formatShortcutDisplay(shortcutLabel)}
            </kbd>
          )}
          {trailingSlot}
        </div>

        {!isOverlay && (
          <button
            type="submit"
            disabled={!parsed.title.trim() || submitting}
            className={
              submitLabel
                ? 'fp-btn-primary shrink-0 px-3.5 py-2 text-[12px] disabled:opacity-[0.72]'
                : 'shrink-0 rounded-[10px] p-2 disabled:opacity-45 transition-[opacity,background-color,transform] active:scale-[0.97]'
            }
            style={
              submitLabel
                ? focusImmediately
                  ? { backgroundColor: 'var(--fp-emerald)', color: 'var(--fp-on-emerald)' }
                  : undefined
                : {
                    backgroundColor: focusImmediately ? 'var(--fp-emerald-soft)' : 'var(--accent-wash)',
                    border: '1px solid transparent',
                    color: focusImmediately ? 'var(--fp-emerald)' : 'var(--brand-text)',
                  }
            }
            title={
              submitLabel ||
              (focusImmediately
                ? isZh
                  ? '录入并立即专注'
                  : 'Add & Focus'
                : isZh
                  ? '添加任务'
                  : 'Add task')
            }
          >
            {submitLabel ? submitLabel : <Plus className="w-4 h-4" />}
          </button>
        )}
      </div>
  );

  const semanticAndPreviewNodes = (
    <>
      {/* Instant Live NLP Semantic Pills (always visible the moment tokens are typed) */}
      {visibleTokens.length > 0 && (
        <div
          className="pt-1.5 flex items-center gap-1 flex-wrap text-[10.5px] fp-surface-enter fp-nlp-pills-row"
          aria-live="polite"
          aria-label={isZh ? '实时识别的语义标签' : 'Live parsed semantic tags'}
        >
          <span
            className="inline-flex items-center gap-0.5 pr-0.5 text-[10px] select-none"
            style={{ color: 'var(--fp-text-3)' }}
          >
            <Sparkles className="w-2.5 h-2.5 text-[var(--fp-accent)]" />
            <span>{isZh ? '已识别' : 'Parsed'}</span>
          </span>
          {visibleTokens.map((tok: ParsedToken) => {
            const chipTone =
              tok.kind === 'priority'
                ? PRIORITY_BADGE[effectivePriority]
                : tok.kind === 'date'
                  ? 'border-transparent bg-[var(--fp-emerald-soft)] text-[var(--fp-emerald)]'
                  : tok.kind === 'recurrence'
                    ? 'border-transparent bg-[var(--fp-amber-soft)] text-[var(--fp-amber)]'
                    : tok.kind === 'tag'
                      ? 'border-transparent bg-[var(--fp-violet-soft)] text-[var(--fp-violet)]'
                      : 'border-transparent bg-[var(--accent-wash)] text-[var(--brand-text)]';
            const TokenIcon =
              tok.kind === 'priority'
                ? Flame
                : tok.kind === 'date'
                  ? CalendarClock
                  : tok.kind === 'recurrence'
                    ? Repeat
                    : tok.kind === 'tag'
                      ? Hash
                      : tok.kind === 'duration'
                        ? Timer
                        : Clock;
            return (
              <span
                key={tok.id}
                className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono transition-[background-color,color,opacity] fp-surface-enter ${chipTone}`}
                title={isZh ? '点击 × 取消识别，保留原文' : 'Click × to keep raw text'}
              >
                <TokenIcon className="w-2.5 h-2.5 shrink-0 opacity-85" />
                <span className="opacity-70">
                  {tok.kind === 'tag' ? tok.raw.replace(/^#+/, '') : tok.raw}
                </span>
                {tok.raw.toLowerCase() !== tok.label.toLowerCase() && (
                  <>
                    <span className="opacity-50">→</span>
                    <span className="font-semibold">
                      {tok.kind === 'tag' ? tok.label.replace(/^#+/, '') : tok.label}
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setIgnoredTokens((prev) => {
                      const next = new Set(prev);
                      next.add(tok.id);
                      return next;
                    })
                  }
                  className="ml-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] p-0.5"
                  aria-label={isZh ? `取消识别 ${tok.raw}` : `Ignore ${tok.raw}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* #58 Live One-Sentence Placement Preview Card (overlay modals/windows & docked upward bar) */}
      {showPlacementPreview && (
        <div
          className="rounded-xl border px-2.5 py-2 space-y-1.5 text-[11px] fp-surface-enter"
          style={{
            backgroundColor: 'var(--fp-card-subtle)',
            borderColor: scheduleAnalysis?.conflict
              ? 'var(--fp-amber-border, rgba(217,119,6,0.38))'
              : 'var(--fp-border)',
          }}
          aria-live="polite"
        >
          <div className="flex items-start gap-1.5 leading-snug" style={{ color: 'var(--fp-text)' }}>
            <Sparkles className="w-3 h-3 shrink-0 mt-0.5 text-[var(--fp-accent)]" />
            <span className="break-words">{placementSummary}</span>
          </div>

          {captureConflictLoadSuggest && scheduleAnalysis?.conflict && (
            <div
              className="flex items-center justify-between gap-2 flex-wrap pt-1 text-[10.5px]"
              style={{
                borderTop: '1px solid var(--fp-border)',
                color: 'var(--fp-amber, #b45309)',
              }}
            >
              <span>{scheduleAnalysis.conflict.message}</span>
              <button
                type="button"
                onClick={() => {
                  setManualStartDate(effectiveScheduledDate);
                  setManualStartTime(scheduleAnalysis.conflict!.suggestedSlotStart);
                  setManualDueDate(effectiveScheduledDate);
                  setManualDueTime(scheduleAnalysis.conflict!.suggestedSlotEnd);
                  setSelectedAmbiguousTime(null);
                  inputRef.current?.focus();
                }}
                className="rounded-md px-2 py-0.5 font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  border: '1px solid var(--fp-amber-border, rgba(217,119,6,0.38))',
                  color: 'var(--fp-accent)',
                }}
              >
                {scheduleAnalysis.conflict.buttonLabel}
              </button>
            </div>
          )}

          {captureConflictLoadSuggest && scheduleAnalysis?.freeSlotSuggestion && (
            <div className="pt-0.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setManualStartDate(effectiveScheduledDate);
                  setManualStartTime(scheduleAnalysis.freeSlotSuggestion!.startTime);
                  setManualDueDate(effectiveScheduledDate);
                  setManualDueTime(scheduleAnalysis.freeSlotSuggestion!.endTime);
                  inputRef.current?.focus();
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-mono transition-colors hover:bg-[var(--fp-accent-soft)]"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border-strong)',
                  color: 'var(--fp-text-2)',
                }}
              >
                <Clock className="w-2.5 h-2.5 text-[var(--fp-accent)]" />
                <span>{scheduleAnalysis.freeSlotSuggestion.label}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ambiguous Date Disambiguation Chips (#52, #58) */}
      {captureDisambiguation && parsed.ambiguousDateOptions && parsed.ambiguousDateOptions.length >= 2 && !hasManualRange && (
        <div
          className="pt-1 flex items-center gap-1.5 flex-wrap text-[10.5px] fp-surface-enter"
          role="group"
          aria-label={isZh ? '日期消歧选择' : 'Disambiguate date'}
        >
          <span style={{ color: 'var(--fp-text-3)' }}>
            {isZh ? '指哪一天？' : 'Which day?'}
          </span>
          {parsed.ambiguousDateOptions.map((opt) => {
            const active = (selectedAmbiguousDate ?? parsed.scheduledDate) === opt.date;
            return (
              <button
                key={opt.date}
                type="button"
                onClick={() => setSelectedAmbiguousDate(opt.date)}
                className="rounded-full border px-2 py-0.5 font-mono transition-colors"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--fp-emerald-soft)',
                        borderColor: 'var(--fp-emerald-border)',
                        color: 'var(--fp-emerald-text, var(--fp-emerald))',
                        fontWeight: 600,
                      }
                    : {
                        backgroundColor: 'var(--fp-card-subtle)',
                        borderColor: 'var(--fp-border)',
                        color: 'var(--fp-text-2)',
                      }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Ambiguous Time-of-Day Disambiguation Chips (#58) */}
      {captureDisambiguation &&
        parsed.ambiguousTimeOptions &&
        parsed.ambiguousTimeOptions.length >= 2 &&
        !hasManualRange && (
          <div
            className="pt-1 flex items-center gap-1.5 flex-wrap text-[10.5px] fp-surface-enter"
            role="group"
            aria-label={isZh ? '时段消歧选择' : 'Disambiguate time of day'}
          >
            <span style={{ color: 'var(--fp-text-3)' }}>
              {isZh
                ? `「${parsed.ambiguousTimeRaw}」几点？`
                : `What time (${parsed.ambiguousTimeRaw})?`}
            </span>
            {parsed.ambiguousTimeOptions.map((opt) => {
              const active = selectedAmbiguousTime === opt.time;
              return (
                <button
                  key={opt.time}
                  type="button"
                  onClick={() =>
                    setSelectedAmbiguousTime((prev) => (prev === opt.time ? null : opt.time))
                  }
                  className="rounded-full border px-2 py-0.5 font-mono transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--fp-accent-soft)',
                          borderColor: 'var(--fp-accent-border)',
                          color: 'var(--fp-accent)',
                          fontWeight: 600,
                        }
                      : {
                          backgroundColor: 'var(--fp-card-subtle)',
                          borderColor: 'var(--fp-border)',
                          color: 'var(--fp-text-2)',
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

      {/* Unrecognized Time Expression Hints (#52) */}
      {parsed.unrecognizedHints.length > 0 && (
        <div className="pt-1 flex items-center gap-1 flex-wrap text-[10.5px] fp-surface-enter">
          {parsed.unrecognizedHints.map((hint) => (
            <span
              key={hint}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                borderColor: 'var(--fp-border)',
                color: 'var(--fp-text-3)',
              }}
              title={isZh ? '暂未自动解析此时间表达，可点下方「起止」手动设定日期' : 'Not auto-parsed; use Time picker below to set date'}
            >
              {isZh ? `未识别：${hint}` : `Unparsed: ${hint}`}
            </span>
          ))}
        </div>
      )}

      {/* Long Title Multi-Line Preview (#53) */}
      {raw.trim().length > 42 && (
        <div
          className="pt-1 px-1 flex items-start justify-between gap-2 text-[10.5px] leading-relaxed"
          style={{ color: 'var(--fp-text-3)' }}
        >
          <span className="break-words min-w-0 flex-1">
            {isZh ? '标题预览：' : 'Title: '}
            <span style={{ color: 'var(--fp-text-2)' }}>{parsed.title || raw.trim()}</span>
          </span>
          <span className="shrink-0 font-mono tabular-nums opacity-75">
            {(parsed.title || raw.trim()).length}
          </span>
        </div>
      )}

      {captureError && (
        <div
          role="alert"
          className="mt-1.5 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--fp-rose-soft)',
            border: '1px solid var(--fp-rose-border)',
            color: 'var(--fp-rose)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 break-words">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{captureError}</span>
          </span>
          <button
            type="button"
            onClick={() => void submitCapture(false, false)}
            disabled={submitting}
            className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: 'var(--fp-card)', color: 'var(--fp-rose)' }}
          >
            {isZh ? '重试' : 'Retry'}
          </button>
        </div>
      )}

      {/* Attribute Controls: Smooth Progressive Disclosure or Always Visible */}
      {collapsibleControls ? (
        <div
          className="fp-disclosure"
          data-open={controlsOpen ? 'true' : 'false'}
          inert={!controlsOpen}
          aria-hidden={!controlsOpen}
        >
          <div
            className="fp-disclosure-inner"
            data-allow-overflow={rangeOpen ? 'true' : 'false'}
          >
            {controlsBody}
          </div>
        </div>
      ) : (
        controlsBody
      )}
    </>
  );

  return (
    <form
      ref={containerRef}
      onSubmit={handleFormSubmit}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={handleBlurCapture}
      className={`shrink-0 ${isOverlay ? 'space-y-2' : 'space-y-0'} ${blooming ? 'fp-card-bloom' : ''}`}
    >
      {isExpandUp ? (
        <>
          {controlsOpen && (
            <div className="pb-2 space-y-1 max-h-[240px] overflow-y-auto fp-scroll">
              {semanticAndPreviewNodes}
            </div>
          )}
          {primaryInputRow}
        </>
      ) : (
        <>
          {primaryInputRow}
          {semanticAndPreviewNodes}
        </>
      )}
    </form>
  );
};
