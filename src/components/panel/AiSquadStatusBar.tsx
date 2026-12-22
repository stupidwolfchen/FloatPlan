import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Settings2, X } from 'lucide-react';
import type { Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';
import {
  buildAiSessionTitle,
  buildAiStatusMeta,
  extractAiSessionPreviewLines,
  formatAiElapsed,
  getAiToolColor,
  getAiToolLabel,
  sortAiSquadSessions,
  summarizeAiSquadBar,
  type AiSquadSession,
} from '../../lib/aiSquad';

interface AiSquadStatusBarProps {
  sessions: AiSquadSession[];
  attentionTasks: Task[];
  enabled: boolean;
  reduceMotion?: boolean;
  locale: ResolvedLocale;
  onJumpToSource: (taskId: string) => void;
  onDismissSession: (sessionId: string) => void;
  onFocusTask: (taskId: string) => void;
  onOpenAiSettings: () => void;
}

const TONE_COLOR: Record<'amber' | 'rose' | 'emerald' | 'accent' | 'muted', string> = {
  amber: 'var(--fp-amber)',
  rose: 'var(--fp-rose)',
  emerald: 'var(--fp-emerald)',
  accent: 'var(--fp-accent)',
  muted: 'var(--fp-text-3)',
};

const TONE_BG: Record<'amber' | 'rose' | 'emerald' | 'accent' | 'muted', string> = {
  amber: 'var(--fp-amber-soft)',
  rose: 'var(--fp-rose-soft)',
  emerald: 'var(--fp-emerald-soft)',
  accent: 'var(--fp-accent-soft)',
  muted: 'var(--fp-card-subtle)',
};

export const AiSquadStatusBar: React.FC<AiSquadStatusBarProps> = ({
  sessions,
  attentionTasks,
  enabled,
  reduceMotion = false,
  locale,
  onJumpToSource,
  onDismissSession,
  onFocusTask,
  onOpenAiSettings,
}) => {
  const isZh = locale === 'zh-CN';
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; right: number }>({
    top: 48,
    right: 12,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const orderedSessions = useMemo(() => sortAiSquadSessions(sessions), [sessions]);
  const summary = useMemo(
    () => summarizeAiSquadBar(orderedSessions, enabled, attentionTasks.length, locale),
    [orderedSessions, enabled, attentionTasks.length, locale],
  );

  const hasBreathingDot = summary.dots.some((dot) => dot.breathing);

  const updatePosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(300, Math.max(220, window.innerWidth - 24));
    const clampedRight = Math.max(
      12,
      Math.min(window.innerWidth - rect.right, window.innerWidth - width - 12),
    );
    setPopoverPos({
      top: Math.min(rect.bottom + 8, window.innerHeight - 120),
      right: clampedRight,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        (buttonRef.current && buttonRef.current.contains(target)) ||
        (popoverRef.current && popoverRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onResizeOrBlur = () => setOpen(false);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResizeOrBlur);
    window.addEventListener('blur', onResizeOrBlur);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResizeOrBlur);
      window.removeEventListener('blur', onResizeOrBlur);
    };
  }, [open]);

  const handleToggle = () => {
    if (!open) {
      updatePosition();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const activeColor = summary.hasItems
    ? TONE_COLOR[summary.tone]
    : open
      ? 'var(--fp-accent)'
      : 'var(--fp-text-2)';

  const activeBg = summary.hasItems
    ? TONE_BG[summary.tone]
    : open
      ? 'var(--fp-card-subtle)'
      : 'transparent';

  const statusDotColor = summary.hasItems
    ? summary.dots[0]?.color ?? TONE_COLOR[summary.tone]
    : enabled
      ? 'var(--fp-emerald)'
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        className="relative fp-btn-icon"
        style={{
          backgroundColor: activeBg,
          color: activeColor,
        }}
        title={summary.summaryText}
        aria-label={summary.summaryText}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Bot className="w-3.5 h-3.5" />
        {statusDotColor && (
          <span
            aria-hidden="true"
            className={`absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full ${
              summary.hasItems && hasBreathingDot && !reduceMotion ? 'fp-ai-dot-breathe' : ''
            }`}
            style={{
              backgroundColor: statusDotColor,
              opacity: summary.hasItems ? 1 : 0.65,
            }}
          />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={isZh ? 'AI 小队状态' : 'AI Squad status'}
            className="fixed z-[90] w-[300px] max-w-[calc(100vw-24px)] rounded-2xl fp-bezel-surface p-2.5 shadow-xl space-y-2 fp-spring-enter"
            style={{
              top: popoverPos.top,
              right: popoverPos.right,
              backgroundColor: 'var(--fp-panel-solid, rgba(var(--fp-surface-rgb), 0.98))',
              color: 'var(--fp-text)',
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                  {summary.dots.length > 0 ? (
                    summary.dots.map((dot) => (
                      <span
                        key={dot.id}
                        className={`w-[7px] h-[7px] rounded-full shrink-0 ${
                          dot.breathing && !reduceMotion ? 'fp-ai-dot-breathe' : 'opacity-85'
                        }`}
                        style={{ backgroundColor: dot.color }}
                        title={dot.label}
                      />
                    ))
                  ) : (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: enabled ? 'var(--fp-emerald)' : 'var(--fp-text-3)',
                        opacity: enabled ? 0.65 : 0.45,
                      }}
                    />
                  )}
                  {summary.overflowCount > 0 && (
                    <span
                      className="text-[10px] font-mono tabular-nums leading-none"
                      style={{ color: 'var(--fp-text-3)' }}
                    >
                      +{summary.overflowCount}
                    </span>
                  )}
                </span>
                <span
                  className="text-[12px] font-semibold truncate"
                  style={{
                    color: summary.tone === 'muted' ? 'var(--fp-text)' : TONE_COLOR[summary.tone],
                  }}
                >
                  {summary.summaryText}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-md hover:bg-[var(--fp-card-subtle)] transition-colors shrink-0"
                style={{ color: 'var(--fp-text-3)' }}
                aria-label={isZh ? '关闭' : 'Close'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Body */}
            {summary.hasItems ? (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto fp-scroll pr-0.5">
                {orderedSessions.map((sess) => {
                  const meta = buildAiStatusMeta(sess.status, locale);
                  const preview = extractAiSessionPreviewLines(sess, 1, 72)[0] ?? '';
                  const title = buildAiSessionTitle(sess);
                  const elapsed = formatAiElapsed(sess.elapsedSecs, locale);
                  return (
                    <div
                      key={sess.sessionId}
                      className="rounded-xl px-2.5 py-2 flex items-start justify-between gap-2 text-[11px] transition-all duration-200 hover:bg-[var(--fp-card-subtle)] fp-ai-squad-card"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        border: '1px solid var(--fp-border)',
                      }}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: getAiToolColor(sess.tool),
                              boxShadow: `0 0 8px ${getAiToolColor(sess.tool)}`,
                            }}
                          />
                          <span className="font-semibold shrink-0" style={{ color: 'var(--fp-text)' }}>
                            {getAiToolLabel(sess.tool)}
                          </span>
                          <span className="truncate" style={{ color: 'var(--fp-text-2)' }} title={title}>
                            {title}
                          </span>
                        </div>
                        {preview && (
                          <div className="truncate text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                            {preview}
                          </div>
                        )}
                        <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums">
                          <span
                            className="rounded px-1.5 py-[1px] font-sans font-medium"
                            style={{
                              backgroundColor: TONE_BG[meta.tone],
                              color: TONE_COLOR[meta.tone],
                            }}
                          >
                            {meta.label}
                          </span>
                          <span style={{ color: 'var(--fp-text-3)' }}>{elapsed}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 pt-0.5">
                        {sess.boundTaskId && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onJumpToSource(sess.boundTaskId!);
                            }}
                            className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: 'var(--fp-accent-soft)',
                              color: 'var(--fp-accent)',
                            }}
                          >
                            {isZh ? '回跳' : 'Jump'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDismissSession(sess.sessionId)}
                          className="p-1 rounded-md hover:bg-[var(--fp-card-subtle)] transition-colors"
                          style={{ color: 'var(--fp-text-3)' }}
                          title={isZh ? '忽略此会话' : 'Dismiss session'}
                          aria-label={isZh ? `忽略 ${title}` : `Dismiss ${title}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {attentionTasks.map((tk) => (
                  <div
                    key={`att-${tk.id}`}
                    className="rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                    style={{
                      backgroundColor: 'var(--fp-amber-soft)',
                      border: '1px solid var(--fp-amber-border)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate" style={{ color: 'var(--fp-text)' }}>
                        {tk.title}
                      </div>
                      <div className="text-[10.5px] truncate" style={{ color: 'var(--fp-amber)' }}>
                        {tk.attentionMessage || (isZh ? 'AI 协作任务等待你确认' : 'Waiting for your review')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFocusTask(tk.id);
                        setOpen(false);
                      }}
                      className="shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--fp-card)',
                        color: 'var(--fp-amber)',
                      }}
                    >
                      {isZh ? '查看' : 'Review'}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="rounded-xl px-2.5 py-2 text-[11px]"
                style={{
                  backgroundColor: 'var(--fp-card-subtle)',
                  color: 'var(--fp-text-3)',
                }}
              >
                {enabled
                  ? isZh
                    ? '当前没有活跃的 AI 协作会话'
                    : 'No active AI sessions'
                  : isZh
                    ? 'AI 小队未开启，前往设置完成连接'
                    : 'AI Squad is disabled. Configure in Settings.'}
              </div>
            )}

            {/* Footer */}
            <div
              className="pt-1.5 flex items-center justify-end"
              style={{ borderTop: '1px solid var(--fp-border)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAiSettings();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-colors hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-accent)' }}
              >
                <Settings2 className="w-3 h-3" />
                <span>{isZh ? '管理 AI 监工与 MCP 连接 →' : 'Manage AI & MCP →'}</span>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
