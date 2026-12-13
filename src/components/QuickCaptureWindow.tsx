import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getPriorityOptions, isPrioritySelected } from '../lib/appearance';
import {
  AlertTriangle,
  CalendarClock,
  CornerDownLeft,
  Flame,
  Paperclip,
  Sparkles,
  X,
} from 'lucide-react';
import type { Priority } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { subscribeAppearance } from '../lib/appearance';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import {
  detectClipboardSnippet,
  getLogicalDateString,
  parseQuickCaptureInput,
  removeTimeTokensFromInput,
  replacePriorityTokenInInput,
  type ClipboardSnippet,
  type ParsedToken,
} from '../lib/nlp';
import { DEFAULT_SHORTCUTS, formatShortcutDisplay } from '../lib/shortcuts';
import { buildIsoFromLocalDateTime, TimeRangePicker, toLocalDateStr } from './TimeRangePicker';
import { SproutBadge } from './VisualFeedback';


const PRIORITY_STYLE: Record<Priority, string> = {
  P0: 'bg-[var(--fp-rose-soft)] border-[var(--fp-rose-border)] text-[var(--fp-rose)]',
  P1: 'bg-[var(--fp-amber-soft)] border-[var(--fp-amber-border)] text-[var(--fp-amber)]',
  P2: 'bg-[var(--fp-accent-soft)] border-[var(--fp-accent-border)] text-[var(--fp-accent)]',
  P3: 'bg-[var(--fp-card-subtle)] border-[var(--fp-border-strong)] text-[var(--fp-text-2)]',
};

export const QuickCaptureWindow: React.FC = () => {
  const [raw, setRaw] = useState('');
  const [overridePriority, setOverridePriority] = useState<Priority | null>(null);
  const [useTomorrowDue, setUseTomorrowDue] = useState(false);
  const [focusAfterCreate, setFocusAfterCreate] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [logicalToday, setLogicalToday] = useState(() => api.getDefaultLogicalToday());
  const [rolloverHour, setRolloverHour] = useState(4);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));
  const [manualStartDate, setManualStartDate] = useState('');
  const [manualStartTime, setManualStartTime] = useState('');
  const [manualDueDate, setManualDueDate] = useState('');
  const [manualDueTime, setManualDueTime] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [batchCount, setBatchCount] = useState(0);
  const [blooming, setBlooming] = useState(false);
  const [shortcutLabel, setShortcutLabel] = useState<string>(DEFAULT_SHORTCUTS.quickCapture);
  const [ignoredTokens, setIgnoredTokens] = useState<Set<string>>(() => new Set());
  const [clipboardSnippet, setClipboardSnippet] = useState<ClipboardSnippet | null>(null);
  const [attachedNote, setAttachedNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();

  const isZh = locale === 'zh-CN';

  useEffect(() => {
    return subscribeAppearance(() => {});
  }, []);

  const resetAllDrafts = (keepBatch = false) => {
    setRaw('');
    setOverridePriority(null);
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
    if (!keepBatch) {
      setBatchCount(0);
      setFocusAfterCreate(false);
    }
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
    const dayTag = sDate !== logicalToday ? `${sDate.slice(5)} ` : '';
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

  const submitTask = async (shouldFocus: boolean, keepOpen: boolean) => {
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
        ? toLocalDateStr(new Date(parsed.suggestedTomorrowDueAt))
        : parsed.scheduledDate;

    const created = await api.createTask({
      title,
      priority: effectivePriority,
      estimatedMin: parsed.estimatedMin,
      startAt: effectiveStartAt,
      dueAt: effectiveDueAt,
      notes: attachedNote,
      scheduledDate,
    });

    if (shouldFocus) {
      try {
        // Pause any other currently active focus task first (single-active-focus rule)
        const snap = await api.getSnapshot(logicalToday);
        const runningOthers = snap.todayTasks.filter(
          (t) => t.id !== created.id && t.status === 'pending' && t.isFocused && t.focusStartedAt !== null,
        );
        for (const other of runningOthers) {
          await api.toggleFocus(other.id);
        }
        await api.toggleFocus(created.id);
      } catch {
        resetAllDrafts(keepOpen);
        setStatusMsg(qc.focusSlotsFullNotice);
        return;
      }
    }

    if (keepOpen) {
      setBatchCount((n) => n + 1);
      setBlooming(true);
      window.setTimeout(() => setBlooming(false), 620);
      resetAllDrafts(true);
      inputRef.current?.focus();
      return;
    }

    resetAllDrafts();
    await api.setQuickCaptureExpanded(false);
    await api.hideQuickCapture();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isImeEvent()) return;
    await submitTask(focusAfterCreate, false);
  };

  const ignoreToken = (tokenId: string) => {
    setIgnoredTokens((prev) => {
      const next = new Set(prev);
      next.add(tokenId);
      return next;
    });
  };

  const appendQuickSyntax = (token: string) => {
    setRaw((prev) => (prev.trim() ? `${prev.trim()} ${token} ` : `${token} `));
    inputRef.current?.focus();
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isImeEvent(e)) return;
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
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      await submitTask(focusAfterCreate, true);
      return;
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      await submitTask(true, false);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      resetAllDrafts();
      await api.setQuickCaptureExpanded(false);
      await api.hideQuickCapture();
    }
  };

  return (
    <div className="h-full w-full p-1.5 bg-transparent">
      <form
        onSubmit={handleSubmit}
        className={`h-full w-full rounded-[22px] glass-surface px-4 py-3 flex flex-col justify-between gap-2 fp-surface-enter ${
          blooming ? 'fp-card-bloom' : ''
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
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
              const prevHasPri = parsed.tokens.some((tok) => tok.kind === 'priority');
              const nextHasPri = nextParsed.tokens.some((tok) => tok.kind === 'priority');
              const nextHasTime = nextParsed.tokens.some((tok) => tok.kind === 'timeRange');
              setRaw(nextVal);
              if (!nextVal.trim() || nextHasPri || prevHasPri) {
                setOverridePriority(null);
              }
              if (nextHasTime) {
                setManualStartTime('');
                setManualDueTime('');
              }
              setUseTomorrowDue(false);
              setStatusMsg(null);
            }}
            onKeyDown={handleKeyDown}
            {...imeInputProps}
            placeholder={isZh ? '记下一件要做的事…（支持 P0-P3 / 18:00 / 30m）' : 'Capture a task… (try P0-P3 / 18:00 / 30m)'}
            className="w-full bg-transparent text-[15px] font-medium focus:outline-none"
            style={{ color: 'var(--fp-text)' }}
          />
          {batchCount > 0 && (
            <span
              className="shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-mono font-semibold"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                color: 'var(--fp-emerald)',
              }}
            >
              <SproutBadge size={14} />+{batchCount}
            </span>
          )}
          <kbd
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
              color: 'var(--fp-text-3)',
            }}
          >
            {formatShortcutDisplay(shortcutLabel)}
          </kbd>
        </div>

        {(parsed.tokens.length > 0 || attachedNote || clipboardSnippet) && (
          <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
            {parsed.tokens
              .filter((tok) => tok.kind !== 'duration')
              .map((tok: ParsedToken) => {
                const chipTone =
                  tok.kind === 'priority'
                    ? PRIORITY_STYLE[effectivePriority]
                    : tok.kind === 'date'
                      ? 'border-[var(--fp-emerald-border)] bg-[var(--fp-emerald-soft)] text-[var(--fp-emerald)]'
                      : 'border-[var(--fp-accent-border)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]';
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
                      className="ml-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] p-0.5"
                      title={qc.cancelTokenTitle}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}

            {attachedNote ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fp-violet-border)] bg-[var(--fp-violet-soft)] px-2 py-0.5 text-[var(--fp-violet)] max-w-[260px]">
                <Paperclip className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">
                  {qc.attachedNoteLabel(attachedNote.split(/\r?\n/)[0]?.slice(0, 32) ?? '')}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedNote(null)}
                  className="ml-0.5 rounded-full hover:bg-[var(--fp-card-subtle)] p-0.5 shrink-0"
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
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 max-w-full truncate bg-[var(--fp-card-subtle)]"
                  style={{ color: 'var(--fp-text-2)' }}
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
              estimatedMin={null}
              onChangeRange={(next) => {
                setManualStartDate(next.startDate);
                setManualStartTime(next.startTime);
                setManualDueDate(next.dueDate);
                setManualDueTime(next.dueTime);
              }}
            />
          </div>
        )}

        {/* Always-Visible Quick Tags & Actions Row (Never Hidden When Typing) */}
        <div
          className="flex items-center justify-between gap-2 pt-2"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <div className="flex items-center gap-1 flex-wrap">
            {getPriorityOptions('code', locale).map((opt) => {
              const active = isPrioritySelected(effectivePriority, opt.value, 'code');
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const synced = replacePriorityTokenInInput(raw, opt.value);
                    if (synced.replaced) {
                      setRaw(synced.text);
                      setOverridePriority(null);
                    } else {
                      setOverridePriority(opt.value);
                    }
                    inputRef.current?.focus();
                  }}
                  className={`rounded-md border px-1.5 py-0.5 text-[10.5px] font-mono transition-colors ${
                    active
                      ? PRIORITY_STYLE[opt.value]
                      : 'border-transparent bg-[var(--fp-card-subtle)] text-[var(--fp-text-3)]'
                  }`}
                  title={opt.label}
                >
                  {opt.short}
                </button>
              );
            })}

            {(() => {
              const has1800 =
                manualDueTime === '18:00' ||
                (!manualDueTime &&
                  parsed.tokens.some(
                    (tok) => tok.kind === 'timeRange' && tok.label.includes('18:00'),
                  ));
              return (
                <button
                  type="button"
                  onClick={() => {
                    const hasInlineTime = parsed.tokens.some((tok) => tok.kind === 'timeRange');
                    if (has1800) {
                      setManualDueTime('');
                      if (hasInlineTime) setRaw(removeTimeTokensFromInput(raw));
                    } else {
                      if (hasInlineTime) {
                        const stripped = removeTimeTokensFromInput(raw);
                        setRaw(stripped ? `${stripped} 18:00` : '18:00');
                      } else {
                        appendQuickSyntax('18:00');
                      }
                      setManualStartTime('');
                      setManualDueTime('');
                    }
                    inputRef.current?.focus();
                  }}
                  className="rounded-md border px-1.5 py-0.5 text-[10.5px] font-mono transition-colors"
                  style={
                    has1800
                      ? {
                          backgroundColor: 'var(--fp-accent-soft)',
                          borderColor: 'var(--fp-accent-border)',
                          color: 'var(--fp-accent)',
                          fontWeight: 500,
                        }
                      : {
                          backgroundColor: 'var(--fp-card-subtle)',
                          borderColor: 'transparent',
                          color: 'var(--fp-text-2)',
                        }
                  }
                >
                  18:00
                </button>
              );
            })()}

            <button
              type="button"
              onClick={handleToggleRange}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] transition-colors"
              style={{
                backgroundColor:
                  rangeOpen || hasManualRange || parsed.timeLabel
                    ? 'var(--fp-accent-soft)'
                    : 'var(--fp-card-subtle)',
                color:
                  rangeOpen || hasManualRange || parsed.timeLabel
                    ? 'var(--fp-accent)'
                    : 'var(--fp-text-2)',
              }}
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

            <button
              type="button"
              onClick={() => setFocusAfterCreate((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors"
              style={{
                backgroundColor: focusAfterCreate ? 'var(--fp-emerald-soft)' : 'var(--fp-card-subtle)',
                border: `1px solid ${focusAfterCreate ? 'var(--fp-emerald-border)' : 'transparent'}`,
                color: focusAfterCreate ? 'var(--fp-emerald)' : 'var(--fp-text-2)',
              }}
              title={isZh ? '录入后立即进入专注（自动暂停其他任务）' : 'Start focusing immediately'}
            >
              <Flame className="w-3 h-3" />
              <span>{isZh ? '立即专注' : 'Focus'}</span>
            </button>

            {!hasManualRange &&
              parsed.isPastDueTime &&
              !useTomorrowDue &&
              parsed.suggestedTomorrowDueAt && (
                <button
                  type="button"
                  onClick={() => setUseTomorrowDue(true)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px]"
                  style={{
                    backgroundColor: 'var(--fp-rose-soft)',
                    color: 'var(--fp-rose)',
                  }}
                >
                  <AlertTriangle className="w-3 h-3" />
                  {qc.pastTimeTomorrow(parsed.timeLabel ?? '')}
                </button>
              )}

            {statusMsg && (
              <span className="text-[10.5px]" style={{ color: 'var(--fp-rose)' }}>
                {statusMsg}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline text-[10px] font-mono" style={{ color: 'var(--fp-text-3)' }}>
              ⇧↵ {isZh ? '连录' : 'Next'}
            </span>
            <button
              type="submit"
              disabled={!parsed.title.trim()}
              title={qc.saveAndFocusHint}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-55 transition-opacity"
              style={{
                backgroundColor: 'var(--fp-accent-soft)',
                border: '1px solid var(--fp-accent-border)',
                color: 'var(--fp-accent)',
              }}
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              {qc.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
