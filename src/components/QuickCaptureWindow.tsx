import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Task } from '../types';
import { api, consumeQuickCaptureLaunchContext, isTauriEnv } from '../lib/api';
import { loadAppearancePrefs, subscribeAppearance, type PetMood } from '../lib/appearance';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';
import {
  detectClipboardSnippet,
  getLogicalDateString,
  type ClipboardSnippet,
} from '../lib/nlp';
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts';
import { LiquidWaveCanvas } from './LiquidCanvas';
import { hudStore } from '../stores/hudStore';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';
import { CapsuleCornerPet } from './CapsuleCornerPet';

export const QuickCaptureWindow: React.FC = () => {
  const [logicalToday, setLogicalToday] = useState(() => api.getDefaultLogicalToday());
  const [rolloverHour, setRolloverHour] = useState(4);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastCreatedTaskId, setLastCreatedTaskId] = useState<string | null>(null);
  const [existingTasks, setExistingTasks] = useState<Task[]>([]);
  const [dailyCapacityMin, setDailyCapacityMin] = useState<number>(480);
  const [shortcutLabel, setShortcutLabel] = useState<string>(DEFAULT_SHORTCUTS.quickCapture);
  const [clipboardSnippet, setClipboardSnippet] = useState<ClipboardSnippet | null>(null);
  const [defaultScheduledDate, setDefaultScheduledDate] = useState<string | undefined>(undefined);
  const [defaultFocusImmediately, setDefaultFocusImmediately] = useState(false);
  const [launchNonce, setLaunchNonce] = useState(0);
  const [prefillRequest, setPrefillRequest] = useState<{ text: string; nonce: number } | null>(null);
  const [petPrefs, setPetPrefs] = useState(() => loadAppearancePrefs());
  const [petMood, setPetMood] = useState<PetMood>('idle');
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const lastHeightRef = useRef<number>(0);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);

  const measureAndSyncHeight = () => {
    const el = cardRef.current;
    if (!el) return;
    // Outer wrapper has p-2.5 (10px top + 10px bottom = 20px) for soft shadow headroom.
    const extraHeadroom = petPrefs.petMode !== 'off' ? 52 : 20;
    const nextHeight = Math.ceil(el.getBoundingClientRect().height) + extraHeadroom;
    if (Math.abs(nextHeight - lastHeightRef.current) <= 1) return;
    lastHeightRef.current = nextHeight;
    void api.setQuickCaptureHeight(nextHeight);
  };

  const syncLaunchContext = () => {
    const ctx = consumeQuickCaptureLaunchContext();
    if (ctx) {
      setDefaultScheduledDate(ctx.defaultScheduledDate);
      setDefaultFocusImmediately(Boolean(ctx.defaultFocusImmediately));
      setLaunchNonce(ctx.nonce);
      setPrefillRequest(ctx.prefillText ? { text: ctx.prefillText, nonce: ctx.nonce } : null);
    } else {
      setDefaultScheduledDate(undefined);
      setDefaultFocusImmediately(false);
      setLaunchNonce((n) => n + 1);
      setPrefillRequest(null);
    }
  };

  useEffect(() => {
    return subscribeAppearance(() => setPetPrefs(loadAppearancePrefs()));
  }, []);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measureAndSyncHeight();
      });
    };
    scheduleMeasure();
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const inspectClipboard = () => {
    void api
      .readClipboardText()
      .then((text) => {
        setClipboardSnippet(detectClipboardSnippet(text));
      })
      .catch(() => {});
  };

  useEffect(() => {
    syncLaunchContext();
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
          setExistingTasks([...snap.todayTasks, ...snap.upcomingTasks]);
          setDailyCapacityMin(snap.settings.dailyCapacityMin || 480);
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
          setStatusMsg(null);
          setClipboardSnippet(null);
          lastHeightRef.current = 0;
          syncLaunchContext();
          loadSettings();
          inspectClipboard();
          requestAnimationFrame(() => measureAndSyncHeight());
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

  const handleCapture = async (
    payload: UnifiedCapturePayload,
    options: { keepOpen: boolean },
  ) => {
    const title = payload.title.trim();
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

    setStatusMsg(null);

    let created;
    try {
      created = await api.createTask({
        title,
        priority: payload.priority,
        estimatedMin: payload.estimatedMin,
        startAt: payload.startAt,
        dueAt: payload.dueAt,
        notes: payload.note ?? null,
        scheduledDate: payload.scheduledDate,
        recurrence: payload.recurrence ?? null,
      });
      // Only record duplicate guard after creation succeeds so failed saves can be retried immediately (#29)
      lastSubmitRef.current = { title, at: Date.now() };
      hudStore.triggerSurge(0.95, 'create');
      setPetMood('celebrating');
      window.setTimeout(() => setPetMood('idle'), 1400);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setStatusMsg(
        locale === 'zh-CN' ? `保存失败：${reason}` : `Failed to save: ${reason}`,
      );
      throw err;
    }

    if (payload.focusImmediately) {
      try {
        const snap = await api.getSnapshot(logicalToday);
        const runningOthers = snap.todayTasks.filter(
          (t) =>
            t.id !== created.id &&
            t.status === 'pending' &&
            t.isFocused &&
            t.focusStartedAt !== null,
        );
        for (const other of runningOthers) {
          await api.toggleFocus(other.id);
        }
        await api.toggleFocus(created.id);
      } catch {
        setStatusMsg(qc.focusSlotsFullNotice);
        return;
      }
    }

    if (options.keepOpen) {
      setClipboardSnippet(null);
      setLastCreatedTaskId(created.id);
      setStatusMsg(
        payload.placementSummary ??
          (locale === 'zh-CN' ? `已添加「${title}」` : `Added "${title}"`),
      );
      setExistingTasks((prev) => [...prev, created]);
      return;
    }

    setClipboardSnippet(null);
    setLastCreatedTaskId(null);
    await api.hideQuickCapture();
  };

  const handleEscape = () => {
    setStatusMsg(null);
    setClipboardSnippet(null);
    void api.hideQuickCapture();
  };

  return (
    <div className={`w-full px-2.5 pb-2.5 bg-transparent ${petPrefs.petMode !== 'off' ? "pt-10" : "pt-2.5"}`}>
      <div className="relative w-full">
        {petPrefs.petMode !== 'off' && (
          <CapsuleCornerPet
            variant={petPrefs.petVariant}
            mood={petMood}
            locale={locale}
            size={40}
            accessory={petPrefs.petAccessory}
            reduceMotion={petPrefs.reduceMotion}
          />
        )}
      <div
        ref={cardRef}
        className="relative w-full max-h-[496px] rounded-[20px] glass-surface fp-window-shell fp-bezel-surface fp-liquid-wave-host overflow-hidden fp-surface-enter"
      >
        <LiquidWaveCanvas height={36} />
        <div className="relative z-[1] w-full max-h-[496px] overflow-y-auto fp-scroll px-4 py-3 pb-5 flex flex-col gap-1.5">
        {defaultScheduledDate && defaultScheduledDate !== logicalToday && (
          <div
            className="inline-flex self-start items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
              color: 'var(--fp-text-2)',
            }}
          >
            <span>
              {locale === 'zh-CN'
                ? `默认录入至 ${defaultScheduledDate.slice(5)}（也可输入其他日期覆盖）`
                : `Defaults to ${defaultScheduledDate.slice(5)} (type any date to override)`}
            </span>
          </div>
        )}
        <TaskCaptureBar
          variant="window"
          locale={locale}
          rolloverHour={rolloverHour}
          logicalToday={logicalToday}
          defaultScheduledDate={defaultScheduledDate}
          defaultFocusImmediately={defaultFocusImmediately}
          existingTasks={existingTasks}
          dailyCapacityMin={dailyCapacityMin}
          launchNonce={launchNonce}
          prefillRequest={prefillRequest}
          autoFocus
          inputRef={inputRef}
          shortcutLabel={shortcutLabel}
          clipboardSnippet={clipboardSnippet}
          supportBatchShortcut
          draftKey="quick-capture-window"
          leadingSlot={
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
          }
          onRangeOpenChange={() => {
            requestAnimationFrame(() => measureAndSyncHeight());
          }}
          onEscape={handleEscape}
          onCapture={handleCapture}
        />

        {statusMsg && (
          <div
            className="flex items-center justify-between gap-2 text-[11px] font-medium px-1"
            style={{ color: lastCreatedTaskId ? 'var(--fp-text-2)' : 'var(--fp-amber)' }}
            role="status"
          >
            <span className="truncate">{statusMsg}</span>
            {lastCreatedTaskId && (
              <button
                type="button"
                onClick={() => {
                  const id = lastCreatedTaskId;
                  setLastCreatedTaskId(null);
                  setStatusMsg(locale === 'zh-CN' ? '已撤销' : 'Undone');
                  setExistingTasks((prev) => prev.filter((t) => t.id !== id));
                  void api.softDeleteTask(id);
                }}
                className="shrink-0 underline hover:opacity-80"
                style={{ color: 'var(--fp-accent)' }}
              >
                {locale === 'zh-CN' ? '撤销' : 'Undo'}
              </button>
            )}
          </div>
        )}
        </div>
      </div>
      </div>
    </div>
  );
};
