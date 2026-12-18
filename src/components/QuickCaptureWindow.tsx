import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, consumeQuickCaptureLaunchContext, isTauriEnv } from '../lib/api';
import { subscribeAppearance } from '../lib/appearance';
import { getMessages, resolveLocale, type ResolvedLocale } from '../lib/i18n';
import {
  detectClipboardSnippet,
  getLogicalDateString,
  type ClipboardSnippet,
} from '../lib/nlp';
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';

export const QuickCaptureWindow: React.FC = () => {
  const [logicalToday, setLogicalToday] = useState(() => api.getDefaultLogicalToday());
  const [rolloverHour, setRolloverHour] = useState(4);
  const [locale, setLocale] = useState<ResolvedLocale>(() => resolveLocale('auto'));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [shortcutLabel, setShortcutLabel] = useState<string>(DEFAULT_SHORTCUTS.quickCapture);
  const [clipboardSnippet, setClipboardSnippet] = useState<ClipboardSnippet | null>(null);
  const [defaultScheduledDate, setDefaultScheduledDate] = useState<string | undefined>(undefined);
  const [defaultFocusImmediately, setDefaultFocusImmediately] = useState(false);
  const [launchNonce, setLaunchNonce] = useState(0);
  const [prefillRequest, setPrefillRequest] = useState<{ text: string; nonce: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);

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
    return subscribeAppearance(() => {});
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
          void api.setQuickCaptureExpanded(false);
          syncLaunchContext();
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
      return;
    }

    setClipboardSnippet(null);
    await api.setQuickCaptureExpanded(false);
    await api.hideQuickCapture();
  };

  const handleEscape = () => {
    setStatusMsg(null);
    setClipboardSnippet(null);
    void api.setQuickCaptureExpanded(false);
    void api.hideQuickCapture();
  };

  return (
    <div className="h-full w-full p-1.5 bg-transparent">
      <div
        className="h-full w-full rounded-[20px] glass-surface px-4 py-3 flex flex-col justify-between gap-1 fp-surface-enter"
        style={{ borderColor: 'var(--fp-border-strong)' }}
      >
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
          onRangeOpenChange={(open) => {
            void api.setQuickCaptureExpanded(open);
          }}
          onEscape={handleEscape}
          onCapture={handleCapture}
        />

        {statusMsg && (
          <div
            className="text-[11px] font-medium px-1"
            style={{ color: 'var(--fp-amber)' }}
            role="status"
          >
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
};
