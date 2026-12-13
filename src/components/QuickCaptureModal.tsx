import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getPriorityOptions, isPrioritySelected } from '../lib/appearance';
import { CornerDownLeft, Flame, Repeat, Sparkles, X } from 'lucide-react';
import type { Priority, RecurrenceRule } from '../types';
import { formatRecurrenceLabel, RECURRENCE_OPTIONS, shiftTaskTimestampsToDate } from '../lib/recurrence';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import { parseQuickCaptureInput, replacePriorityTokenInInput } from '../lib/nlp';
import { formatShortcutDisplay, isMacPlatform } from '../lib/shortcuts';
import { SproutBadge } from './VisualFeedback';

interface QuickCaptureModalProps {
  open: boolean;
  exiting?: boolean;
  locale: ResolvedLocale;
  rolloverHour: number;
  logicalToday: string;
  shortcutLabel?: string;
  onClose: () => void;
  onCapture: (payload: {
    title: string;
    priority: Priority;
    estimatedMin: number | null;
    startAt: string | null;
    dueAt: string | null;
    scheduledDate: string;
    recurrence?: RecurrenceRule | null;
    focusImmediately: boolean;
  }) => Promise<void>;
}


const PRIORITY_STYLE: Record<Priority, string> = {
  P0: 'bg-[var(--fp-rose-soft)] border-[var(--fp-rose-border)] text-[var(--fp-rose)]',
  P1: 'bg-[var(--fp-amber-soft)] border-[var(--fp-amber-border)] text-[var(--fp-amber)]',
  P2: 'bg-[var(--fp-accent-soft)] border-[var(--fp-accent-border)] text-[var(--fp-accent)]',
  P3: 'bg-[var(--fp-card-subtle)] border-[var(--fp-border-strong)] text-[var(--fp-text-2)]',
};

function addDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  open,
  exiting = false,
  locale,
  rolloverHour,
  logicalToday,
  shortcutLabel,
  onClose,
  onCapture,
}) => {
  const isZh = locale === 'zh-CN';
  const [raw, setRaw] = useState('');
  const [priority, setPriority] = useState<Priority | null>(null);
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null);
  const [dayChoice, setDayChoice] = useState<'today' | 'tomorrow'>('today');
  const [focusNow, setFocusNow] = useState(false);
  const [batchCount, setBatchCount] = useState(0);
  const [blooming, setBlooming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { imeInputProps, isImeEvent } = useImeGuard();

  useEffect(() => {
    if (open) {
      setBatchCount(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const parsed = useMemo(
    () => parseQuickCaptureInput(raw, new Date(), rolloverHour, locale),
    [raw, rolloverHour, locale],
  );

  if (!open) return null;

  const effectivePriority = priority ?? parsed.priority;
  const effectiveRecurrence = recurrence ?? parsed.recurrence;
  const cycleRecurrence = () => {
    const idx = effectiveRecurrence ? RECURRENCE_OPTIONS.indexOf(effectiveRecurrence) : -1;
    setRecurrence(idx === RECURRENCE_OPTIONS.length - 1 ? null : RECURRENCE_OPTIONS[idx + 1]);
  };

  const submit = async (keepOpen: boolean) => {
    const title = parsed.title.trim();
    if (!title) return;
    const tomorrowDate = addDaysYmd(logicalToday, 1);
    const shouldShiftToTomorrow = dayChoice === 'tomorrow' && parsed.scheduledDate === logicalToday;
    const scheduledDate = shouldShiftToTomorrow ? tomorrowDate : parsed.scheduledDate;
    const shiftedTimes = shouldShiftToTomorrow
      ? shiftTaskTimestampsToDate(parsed.startAt, parsed.dueAt, parsed.scheduledDate, scheduledDate)
      : { startAt: parsed.startAt, dueAt: parsed.dueAt };

    await onCapture({
      title,
      priority: effectivePriority,
      estimatedMin: parsed.estimatedMin,
      startAt: shiftedTimes.startAt,
      dueAt: shiftedTimes.dueAt,
      scheduledDate,
      recurrence: effectiveRecurrence,
      focusImmediately: focusNow,
    });

    setRaw('');
    setPriority(null);
    setRecurrence(null);

    if (keepOpen) {
      setBatchCount((n) => n + 1);
      setBlooming(true);
      window.setTimeout(() => setBlooming(false), 600);
      inputRef.current?.focus();
    } else {
      setFocusNow(false);
      setDayChoice('today');
      onClose();
    }
  };

  return (
    <div
      className={`absolute inset-0 z-40 flex items-start justify-center pt-12 px-3 backdrop-blur-sm ${
        exiting ? 'fp-backdrop-exit' : 'fp-backdrop-enter'
      }`}
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.28)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-[360px] rounded-2xl glass-surface p-3.5 space-y-2.5 shadow-2xl ${
          exiting ? 'fp-modal-exit' : 'fp-spring-enter'
        } ${blooming ? 'fp-card-bloom' : ''}`}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={raw}
            onChange={(e) => {
              const nextVal = e.target.value;
              const nextParsed = parseQuickCaptureInput(nextVal, new Date(), rolloverHour, locale);
              const prevHasPri = parsed.tokens.some((tok) => tok.kind === 'priority');
              const nextHasPri = nextParsed.tokens.some((tok) => tok.kind === 'priority');
              setRaw(nextVal);
              if (!nextVal.trim() || nextHasPri || prevHasPri) {
                setPriority(null);
              }
            }}
            onKeyDown={(e) => {
              if (isImeEvent(e)) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                void submit(true);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                void submit(false);
              }
            }}
            {...imeInputProps}
            placeholder={isZh ? '快速录入…（支持 P0-P3 / 18:00 / 30m）' : 'Quick capture… (try P0-P3 / 18:00 / 30m)'}
            className="flex-1 bg-transparent text-[13.5px] font-medium focus:outline-none"
            style={{ color: 'var(--fp-text)' }}
          />
          {batchCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-mono font-semibold"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                color: 'var(--fp-emerald)',
              }}
            >
              <SproutBadge size={13} />+{batchCount}
            </span>
          )}
          {shortcutLabel && (
            <kbd
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-mono"
              style={{
                backgroundColor: 'var(--fp-card-subtle)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-3)',
              }}
              title={isZh ? '全局快速录入快捷键（可在设置中修改）' : 'Global quick capture shortcut (editable in Settings)'}
            >
              {formatShortcutDisplay(shortcutLabel)}
            </kbd>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-3)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Live Parsed Chips */}
        {parsed.tokens.filter((tk) => tk.kind !== 'duration').length > 0 && (
          <div className="flex items-center gap-1 flex-wrap text-[10px] font-mono">
            {parsed.tokens
              .filter((tk) => tk.kind !== 'duration')
              .map((tok) => (
                <span
                  key={tok.id}
                  className="rounded-full px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--fp-accent-soft)',
                    color: 'var(--fp-accent)',
                  }}
                >
                  {tok.raw} → {tok.label}
                </span>
              ))}
          </div>
        )}

        {/* Always-Visible Controls Below Input */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
          <div className="flex items-center gap-1 flex-wrap">
            {getPriorityOptions('code', locale).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  const synced = replacePriorityTokenInInput(raw, opt.value);
                  if (synced.replaced) {
                    setRaw(synced.text);
                    setPriority(null);
                  } else {
                    setPriority(opt.value);
                  }
                  inputRef.current?.focus();
                }}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-mono transition-colors ${
                  isPrioritySelected(effectivePriority, opt.value, 'code')
                    ? PRIORITY_STYLE[opt.value]
                    : 'border-transparent bg-[var(--fp-card-subtle)] text-[var(--fp-text-3)]'
                }`}
                title={opt.label}
              >
                {opt.short}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setDayChoice((d) => (d === 'today' ? 'tomorrow' : 'today'))}
              className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor:
                  dayChoice === 'tomorrow' ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                color: dayChoice === 'tomorrow' ? 'var(--fp-accent)' : 'var(--fp-text-2)',
              }}
            >
              {dayChoice === 'today'
                ? isZh
                  ? '今天'
                  : 'Today'
                : isZh
                  ? '明天'
                  : 'Tomorrow'}
            </button>

            <button
              type="button"
              onClick={cycleRecurrence}
              className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors"
              style={
                effectiveRecurrence
                  ? {
                      backgroundColor: 'var(--fp-amber-soft)',
                      borderColor: 'var(--fp-amber-border)',
                      color: 'var(--fp-amber)',
                      fontWeight: 500,
                    }
                  : {
                      backgroundColor: 'var(--fp-card-subtle)',
                      borderColor: 'var(--fp-border)',
                      color: 'var(--fp-text-2)',
                    }
              }
              title={isZh ? '点击切换重复周期（每日 / 工作日 / 每周）' : 'Cycle repeat schedule'}
            >
              <Repeat className="w-3 h-3" />
              <span>{effectiveRecurrence ? formatRecurrenceLabel(effectiveRecurrence, locale) : isZh ? '重复' : 'Repeat'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFocusNow((v) => !v)}
              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
              style={{
                backgroundColor: focusNow ? 'var(--fp-emerald-soft)' : 'var(--fp-card-subtle)',
                border: `1px solid ${focusNow ? 'var(--fp-emerald-border)' : 'transparent'}`,
                color: focusNow ? 'var(--fp-emerald)' : 'var(--fp-text-2)',
              }}
            >
              <Flame className="w-2.5 h-2.5" />
              {isZh ? '立即专注' : 'Focus'}
            </button>
          </div>

          <button
            type="button"
            disabled={!parsed.title.trim()}
            onClick={() => void submit(false)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium disabled:opacity-55"
            style={{
              backgroundColor: 'var(--fp-accent-soft)',
              border: '1px solid var(--fp-accent-border)',
              color: 'var(--fp-accent)',
            }}
          >
            <CornerDownLeft className="w-3 h-3" />
            {isZh ? '录入' : 'Add'}
          </button>
        </div>

        <div
          className="flex items-center justify-between text-[10px] font-mono"
          style={{ color: 'var(--fp-text-3)' }}
        >
          <span>↵ {isZh ? '保存关闭' : 'Save'}</span>
          <span>{isMacPlatform() ? '⇧↵' : 'Shift+↵'} {isZh ? '连续录入' : 'Add another'}</span>
          <span>Esc {isZh ? '关闭' : 'Close'}</span>
        </div>
      </div>
    </div>
  );
};
