import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, isTauriEnv } from '../lib/api';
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
  const [resetSignal, setResetSignal] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSubmitRef = useRef<{ title: string; at: number } | null>(null);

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
          setResetSignal((n) => n + 1);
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

    lastSubmitRef.current = { title, at: nowMs };
    setStatusMsg(null);

    const created = await api.createTask({
      title,
      priority: payload.priority,
      estimatedMin: payload.estimatedMin,
      startAt: payload.startAt,
      dueAt: payload.dueAt,
      notes: payload.note ?? null,
      scheduledDate: payload.scheduledDate,
      recurrence: payload.recurrence ?? null,
    });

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
      <div className="h-full w-full rounded-[22px] glass-surface px-4 py-3 flex flex-col justify-between gap-1.5 fp-surface-enter">
        <TaskCaptureBar
          variant="window"
          locale={locale}
          rolloverHour={rolloverHour}
          logicalToday={logicalToday}
          autoFocus
          inputRef={inputRef}
          shortcutLabel={shortcutLabel}
          clipboardSnippet={clipboardSnippet}
          supportBatchShortcut
          resetSignal={resetSignal}
          leadingSlot={
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
          }
          onRangeOpenChange={(open) => {
            void api.setQuickCaptureExpanded(open);
          }}
          onEscape={handleEscape}
          onCapture={handleCapture}
        />

        {statusMsg && (
          <div
            className="text-[10.5px] font-medium px-1"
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
