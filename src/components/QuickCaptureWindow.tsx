import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  CornerDownLeft,
  Paperclip,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { Priority } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';
import {
  detectClipboardSnippet,
  getLogicalDateString,
  parseQuickCaptureInput,
  type ClipboardSnippet,
  type ParsedToken,
} from '../lib/nlp';
import { DEFAULT_SHORTCUTS, formatShortcutDisplay } from '../lib/shortcuts';
import {
  addMinutesToDateTime,
  buildIsoFromLocalDateTime,
  TimeRangePicker,
} from './TimeRangePicker';

const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];

const PRIORITY_STYLE: Record<Priority, string> = {
  P0: 'bg-red-500/25 border-red-400/50 text-red-200',
  P1: 'bg-rose-500/20 border-rose-400/45 text-rose-200',
  P2: 'bg-sky-400/20 border-sky-400/45 text-sky-100',
  P3: 'bg-slate-400/15 border-slate-300/30 text-slate-300',
};

export const QuickCaptureWindow: React.FC = () => {
  const [raw, setRaw] = useState('');
  const [overridePriority, setOverridePriority] = useState<Priority | null>(null);
  const [overrideEst, setOverrideEst] = useState<number | null>(null);
  const [useTomorrowDue, setUseTomorrowDue] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [logicalToday, setLogicalToday] = useState(() => api.getDefaultLogicalToday());
  const [rolloverHour, setRolloverHour] = useState(4);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));
  const [manualStartDate, setManualStartDate] = useState('');
  const [manualStartTime, setManualStartTime] = useState('');
  const [manualDueDate, setManualDueDate] = useState('');
  const [manualDueTime, setManualDueTime] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [shortcutLabel, setShortcutLabel] = useState<string>(DEFAULT_SHORTCUTS.quickCapture);
  const [ignoredTokens, setIgnoredTokens] = useState<Set<string>>(() => new Set());
  const [clipboardSnippet, setClipboardSnippet] = useState<ClipboardSnippet | null>(null);
  const [attachedNote, setAttachedNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);

  const resetAllDrafts = () => {
    setRaw('');
    setOverridePriority(null);
    setOverrideEst(null);
    setUseTomorrowDue(false);
    setRangeOpen(false);
    setManualStartDate('');
    setManualStartTime('');
    setManualDueDate('');
    setManualDueTime('');
    setStatusMsg(null);
    setIgnoredTokens(new Set());
    setClipboardSnippet(null);
    setAttachedNote(null);
  };

  const inspectClipboard = () => {
    void api
      .readClipboardText()
      .then((text) => {
        setClipboardSnippet(detectClipboardSnippet(text));
      })
      .catch(() => {});
  };

  useEffect(() => {
    inputRef.current?.focus();
    inspectClipboard();
    const loadSettings = () => {
      void api
        .getSnapshot(api.getDefaultLogicalToday())
        .then((snap) => {
          setShortcutLabel(snap.settings.shortcutQuickCapture);
          setRolloverHour(snap.settings.rolloverHour);
          setLocale(resolveLocale(snap.settings.language));
          setLogicalToday(getLogicalDateString(new Date(), snap.settings.rolloverHour));
          document.documentElement.style.setProperty(
            '--panel-opacity',
            String(snap.settings.opacity),
          );
        })
        .catch(() => {});
    };
    loadSettings();

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen('quick-capture-opened', () => {
          resetAllDrafts();
          void api.setQuickCaptureExpanded(false);
          loadSettings();
          inspectClipboard();
          setTimeout(() => inputRef.current?.focus(), 20);
        }).then((fn) => unlisteners.push(fn));
        listen('settings-updated', loadSettings).then((fn) => unlisteners.push(fn));
      });
    }
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const qc = getMessages(locale).quickCapture;

  const parsed = useMemo(
    () => parseQuickCaptureInput(raw, new Date(), rolloverHour, locale, ignoredTokens),
    [raw, rolloverHour, locale, ignoredTokens],
  );

  const effectivePriority = overridePriority ?? parsed.priority;
  const effectiveEst = overrideEst ?? parsed.estimatedMin;

  const manualStartAt =
    manualStartTime.trim() !== ''
      ? buildIsoFromLocalDateTime(manualStartDate || logicalToday, manualStartTime)
      : null;
  const manualDueAt =
    manualDueTime.trim() !== ''
      ? buildIsoFromLocalDateTime(
          manualDueDate || manualStartDate || logicalToday,
          manualDueTime,
        )
      : null;
  const hasManualRange = Boolean(manualStartAt || manualDueAt);

  const effectiveStartAt = hasManualRange
    ? manualStartAt
    : useTomorrowDue && parsed.suggestedTomorrowStartAt
      ? parsed.suggestedTomorrowStartAt
      : parsed.startAt;
  const effectiveDueAt = hasManualRange
    ? manualDueAt
    : useTomorrowDue && parsed.suggestedTomorrowDueAt
      ? parsed.suggestedTomorrowDueAt
      : parsed.dueAt;

  const manualRangeBadge = useMemo(() => {
    if (!manualStartTime && !manualDueTime) return null;
    const sDate = manualStartDate || logicalToday;
    const dDate = manualDueDate || sDate;
    const dayTag =
      sDate !== logicalToday ? `${sDate.slice(5)} ` : '';
    if (manualStartTime && manualDueTime) {
      const endPrefix = dDate !== sDate ? `${dDate.slice(5)} ` : '';
      return `${dayTag}${manualStartTime}-${endPrefix}${manualDueTime}`;
    }
    if (manualStartTime) return qc.startSuffix(`${dayTag}${manualStartTime}`);
    return qc.dueSuffix(`${dDate !== logicalToday ? `${dDate.slice(5)} ` : ''}${manualDueTime}`);
  }, [manualStartDate, manualStartTime, manualDueDate, manualDueTime, logicalToday, qc]);

  const handleToggleRange = () => {
    const next = !rangeOpen;
    setRangeOpen(next);
    void api.setQuickCaptureExpanded(next);
  };

  const handleTogglePresetEst = (min: number) => {
    const next = effectiveEst === min ? null : min;
    setOverrideEst(next);
    if (next && manualStartTime) {
      const computed = addMinutesToDateTime(
        manualStartDate || logicalToday,
        manualStartTime,
        next,
      );
      if (computed) {
        if (!manualStartDate) setManualStartDate(logicalToday);
        setManualDueDate(computed.date);
        setManualDueTime(computed.time);
      }
    }
  };

  const submitTask = async (focusAfterCreate: boolean) => {
    const title = parsed.title.trim();
    if (!title) return;

    const nowMs = Date.now();
    if (
      lastSubmitRef.current &&
      lastSubmitRef.current.title === title &&
      nowMs - lastSubmitRef.current.at < 3000
    ) {
      setStatusMsg(qc.duplicateGuard);
      return;
    }

    lastSubmitRef.current = { title, at: nowMs };
    const scheduledDate = hasManualRange
      ? manualStartDate || manualDueDate || logicalToday
      : useTomorrowDue && parsed.suggestedTomorrowDueAt
        ? parsed.suggestedTomorrowDueAt.slice(0, 10)
        : parsed.scheduledDate;

    const created = await api.createTask({
      title,
      priority: effectivePriority,
      estimatedMin: effectiveEst,
      startAt: effectiveStartAt,
      dueAt: effectiveDueAt,
      notes: attachedNote,
      scheduledDate,
    });

    if (focusAfterCreate) {
      try {
        await api.toggleFocus(created.id);
      } catch {
        resetAllDrafts();
        setStatusMsg(qc.focusSlotsFullNotice);
        return;
      }
    }

    resetAllDrafts();
    await api.setQuickCaptureExpanded(false);
    await api.hideQuickCapture();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await submitTask(false);
  };

  const ignoreToken = (tokenId: string) => {
    setIgnoredTokens((prev) => {
      const next = new Set(prev);
      next.add(tokenId);
      return next;
    });
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && clipboardSnippet && !attachedNote) {
      e.preventDefault();
      setAttachedNote(clipboardSnippet.content);
      return;
    }
    if (
      e.key === 'Backspace' &&
      parsed.tokens.length > 0 &&
      e.currentTarget.selectionStart === raw.length &&
      e.currentTarget.selectionEnd === raw.length
    ) {
      const lastToken = parsed.tokens[parsed.tokens.length - 1];
      const trimmedEnd = raw.trimEnd();
      if (trimmedEnd.endsWith(lastToken.raw)) {
        e.preventDefault();
        ignoreToken(lastToken.id);
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      await submitTask(true);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      resetAllDrafts();
      await api.setQuickCaptureExpanded(false);
      await api.hideQuickCapture();
    }
  };

  const cyclePriority = () => {
    const idx = PRIORITIES.indexOf(effectivePriority);
    setOverridePriority(PRIORITIES[(idx + 1) % PRIORITIES.length]);
  };

  return (
    <div className="h-full w-full p-1.5 bg-transparent">
      <form
        onSubmit={handleSubmit}
        className="h-full w-full rounded-[20px] glass-surface px-4 py-3 flex flex-col justify-between gap-2 fp-surface-enter"
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setUseTomorrowDue(false);
              setStatusMsg(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder={qc.placeholder}
            className="w-full bg-transparent text-[15px] font-medium text-slate-50 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="shrink-0 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
            {formatShortcutDisplay(shortcutLabel)}
          </kbd>
        </div>

        {(parsed.tokens.length > 0 || attachedNote || clipboardSnippet) && (
          <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
            {parsed.tokens.map((tok: ParsedToken) => {
              const chipTone =
                tok.kind === 'priority'
                  ? PRIORITY_STYLE[effectivePriority]
                  : tok.kind === 'duration'
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-100'
                    : tok.kind === 'date'
                      ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-100'
                      : 'border-sky-400/40 bg-sky-400/15 text-sky-100';
              return (
                <span
                  key={tok.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono ${chipTone}`}
                  title={qc.cancelTokenTitle}
                >
                  <span className="opacity-70">{tok.raw}</span>
                  <span>→</span>
                  <span className="font-semibold">{tok.label}</span>
                  <button
                    type="button"
                    onClick={() => ignoreToken(tok.id)}
                    className="ml-0.5 rounded-full hover:bg-white/20 p-0.5"
                    title={qc.cancelTokenTitle}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              );
            })}

            {attachedNote ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-400/15 px-2 py-0.5 text-violet-100 max-w-[260px]">
                <Paperclip className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">
                  {qc.attachedNoteLabel(
                    attachedNote.split(/\r?\n/)[0]?.slice(0, 32) ?? '',
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedNote(null)}
                  className="ml-0.5 rounded-full hover:bg-white/20 p-0.5 shrink-0"
                  title={qc.clearAttachedNoteTitle}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ) : (
              clipboardSnippet && (
                <button
                  type="button"
                  onClick={() => setAttachedNote(clipboardSnippet.content)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-slate-400 hover:text-slate-200 hover:bg-white/10 max-w-full truncate"
                >
                  <Paperclip className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">
                    {clipboardSnippet.kind === 'url'
                      ? qc.clipboardUrlHint(clipboardSnippet.preview)
                      : qc.clipboardErrHint(clipboardSnippet.preview)}
                  </span>
                </button>
              )
            )}
          </div>
        )}

        {rangeOpen && (
          <div className="fp-surface-enter">
            <TimeRangePicker
              compact
              locale={locale}
              logicalToday={logicalToday}
              startDate={manualStartDate}
              startTime={manualStartTime}
              dueDate={manualDueDate}
              dueTime={manualDueTime}
              estimatedMin={effectiveEst}
              onChangeRange={(next) => {
                setManualStartDate(next.startDate);
                setManualStartTime(next.startTime);
                setManualDueDate(next.dueDate);
                setManualDueTime(next.dueTime);
                if (next.estimatedMin !== undefined) {
                  setOverrideEst(next.estimatedMin);
                }
              }}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={cyclePriority}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${PRIORITY_STYLE[effectivePriority]}`}
              title={qc.cyclePriorityTitle}
            >
              <Tag className="w-3 h-3" />
              {effectivePriority}
            </button>

            {[30, 60, 120].map((min) => {
              const active = effectiveEst === min;
              const label = min === 30 ? '0.5h' : `${min / 60}h`;
              return (
                <button
                  key={min}
                  type="button"
                  onClick={() => handleTogglePresetEst(min)}
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-mono tabular-nums transition-colors ${
                    active
                      ? 'bg-sky-400/20 border-sky-400/45 text-sky-100'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {label}
                </button>
              );
            })}

            {effectiveEst !== null && ![30, 60, 120].includes(effectiveEst) && (
              <span className="rounded-md border border-sky-400/40 bg-sky-400/15 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-sky-100">
                {Number((effectiveEst / 60).toFixed(2))}h
              </span>
            )}

            <button
              type="button"
              onClick={handleToggleRange}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors ${
                rangeOpen || hasManualRange || parsed.timeLabel
                  ? 'bg-sky-400/20 border-sky-400/45 text-sky-100'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
              }`}
              title={qc.toggleRangeTitle}
            >
              <CalendarClock className="w-3 h-3" />
              <span>
                {manualRangeBadge
                  ? manualRangeBadge
                  : parsed.timeLabel
                    ? useTomorrowDue
                      ? qc.tomorrowPrefix(parsed.timeLabel)
                      : parsed.timeLabel
                    : qc.timeRangeBtn}
              </span>
            </button>

            {!hasManualRange &&
              parsed.isPastDueTime &&
              !useTomorrowDue &&
              parsed.suggestedTomorrowDueAt && (
                <button
                  type="button"
                  onClick={() => setUseTomorrowDue(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-400/45 bg-rose-500/20 px-1.5 py-0.5 text-[11px] text-rose-200 hover:bg-rose-500/30"
                >
                  <AlertTriangle className="w-3 h-3" />
                  {qc.pastTimeTomorrow(parsed.timeLabel ?? '')}
                </button>
              )}

            {statusMsg && <span className="text-[11px] text-rose-300">{statusMsg}</span>}
          </div>

          <button
            type="submit"
            disabled={!parsed.title.trim()}
            title={qc.saveAndFocusHint}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-400/20 px-2.5 py-1 text-xs font-medium text-sky-100 hover:bg-sky-400/30 disabled:opacity-40"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            {qc.save}
          </button>
        </div>
      </form>
    </div>
  );
};
