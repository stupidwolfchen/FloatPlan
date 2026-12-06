import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, CornerDownLeft, Sparkles, Tag } from 'lucide-react';
import type { Priority } from '../types';
import { api, isTauriEnv } from '../lib/api';
import { parseQuickCaptureInput } from '../lib/nlp';
import { DEFAULT_SHORTCUTS, formatShortcutDisplay } from '../lib/shortcuts';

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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [shortcutLabel, setShortcutLabel] = useState<string>(DEFAULT_SHORTCUTS.quickCapture);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const loadShortcut = () => {
      void api
        .getSnapshot(api.getDefaultLogicalToday())
        .then((snap) => setShortcutLabel(snap.settings.shortcutQuickCapture))
        .catch(() => {});
    };
    loadShortcut();

    const unlisteners: Array<() => void> = [];
    if (isTauriEnv()) {
      import('@tauri-apps/api/event').then(({ listen }) => {
        listen('quick-capture-opened', () => {
          setRaw('');
          setOverridePriority(null);
          setOverrideEst(null);
          setUseTomorrowDue(false);
          setStatusMsg(null);
          loadShortcut();
          setTimeout(() => inputRef.current?.focus(), 20);
        }).then((fn) => unlisteners.push(fn));
        listen('settings-updated', loadShortcut).then((fn) => unlisteners.push(fn));
      });
    }
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const parsed = useMemo(() => parseQuickCaptureInput(raw), [raw]);
  const effectivePriority = overridePriority ?? parsed.priority;
  const effectiveEst = overrideEst ?? parsed.estimatedMin;
  const effectiveDueAt =
    useTomorrowDue && parsed.suggestedTomorrowDueAt
      ? parsed.suggestedTomorrowDueAt
      : parsed.dueAt;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const title = parsed.title.trim();
    if (!title) return;

    const nowMs = Date.now();
    if (
      lastSubmitRef.current &&
      lastSubmitRef.current.title === title &&
      nowMs - lastSubmitRef.current.at < 3000
    ) {
      setStatusMsg('3 秒内请勿重复提交相同任务');
      return;
    }

    lastSubmitRef.current = { title, at: nowMs };
    const scheduledDate =
      useTomorrowDue && parsed.suggestedTomorrowDueAt
        ? parsed.suggestedTomorrowDueAt.slice(0, 10)
        : parsed.scheduledDate;

    await api.createTask({
      title,
      priority: effectivePriority,
      estimatedMin: effectiveEst,
      dueAt: effectiveDueAt,
      scheduledDate,
    });

    setRaw('');
    setOverridePriority(null);
    setOverrideEst(null);
    setUseTomorrowDue(false);
    setStatusMsg(null);
    await api.hideQuickCapture();
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setRaw('');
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
        className="h-full w-full rounded-[20px] glass-surface px-4 py-3 flex flex-col justify-between fp-surface-enter"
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
            placeholder="输入今日任务，如：修复登录态 BUG 45m !p0 17:30"
            className="w-full bg-transparent text-[15px] font-medium text-slate-50 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="shrink-0 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
            {formatShortcutDisplay(shortcutLabel)}
          </kbd>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={cyclePriority}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${PRIORITY_STYLE[effectivePriority]}`}
              title="点击切换优先级"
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
                  onClick={() => setOverrideEst(active ? null : min)}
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

            {parsed.timeLabel && (
              <span className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-slate-200">
                {useTomorrowDue ? `明天 ${parsed.timeLabel}` : parsed.timeLabel}
              </span>
            )}

            {parsed.isPastDueTime && !useTomorrowDue && parsed.suggestedTomorrowDueAt && (
              <button
                type="button"
                onClick={() => setUseTomorrowDue(true)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-400/45 bg-rose-500/20 px-1.5 py-0.5 text-[11px] text-rose-200 hover:bg-rose-500/30"
              >
                <AlertTriangle className="w-3 h-3" />
                时间已过，改为明天 {parsed.timeLabel}
              </button>
            )}

            {statusMsg && <span className="text-[11px] text-rose-300">{statusMsg}</span>}
          </div>

          <button
            type="submit"
            disabled={!parsed.title.trim()}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-400/20 px-2.5 py-1 text-xs font-medium text-sky-100 hover:bg-sky-400/30 disabled:opacity-40"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            保存
          </button>
        </div>
      </form>
    </div>
  );
};
