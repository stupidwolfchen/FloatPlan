import React, { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Settings2, X } from 'lucide-react';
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

const TONE_BORDER: Record<'amber' | 'rose' | 'emerald' | 'accent' | 'muted', string> = {
  amber: 'var(--fp-amber-border)',
  rose: 'var(--fp-rose-border)',
  emerald: 'var(--fp-emerald-border)',
  accent: 'var(--fp-accent-border)',
  muted: 'var(--fp-border)',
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
  const [expanded, setExpanded] = useState(false);

  const orderedSessions = useMemo(() => sortAiSquadSessions(sessions), [sessions]);
  const summary = useMemo(
    () => summarizeAiSquadBar(orderedSessions, enabled, attentionTasks.length, locale),
    [orderedSessions, enabled, attentionTasks.length, locale],
  );

  const isExpanded = expanded && summary.hasItems;

  const handlePrimaryAction = () => {
    if (summary.actionKind === 'inspect') {
      setExpanded((prev) => !prev);
      return;
    }
    setExpanded(false);
    onOpenAiSettings();
  };

  return (
    <div className="shrink-0">
      <div
        className="h-8 rounded-2xl px-3 flex items-center justify-between gap-2 transition-colors"
        style={{
          backgroundColor:
            summary.tone === 'muted' ? 'var(--fp-card-subtle)' : TONE_BG[summary.tone],
          border: `1px solid ${summary.tone === 'muted' ? 'var(--fp-border)' : TONE_BORDER[summary.tone]}`,
        }}
      >
        <button
          type="button"
          onClick={handlePrimaryAction}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none"
          aria-expanded={summary.actionKind === 'inspect' ? isExpanded : undefined}
        >
          {/* Micro-dot light array */}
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
                className="w-[7px] h-[7px] rounded-full shrink-0"
                style={{
                  backgroundColor: enabled ? 'var(--fp-emerald)' : 'var(--fp-text-3)',
                  opacity: enabled ? 0.55 : 0.4,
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
            className="text-[11.5px] font-medium truncate"
            style={{
              color: summary.tone === 'muted' ? 'var(--fp-text-2)' : TONE_COLOR[summary.tone],
            }}
          >
            {summary.summaryText}
          </span>
        </button>

        <button
          type="button"
          onClick={handlePrimaryAction}
          className="shrink-0 inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--fp-card)]"
          style={{
            color: summary.tone === 'muted' ? 'var(--fp-text-2)' : TONE_COLOR[summary.tone],
          }}
        >
          <span>{summary.actionKind === 'inspect' && isExpanded ? (isZh ? '收起' : 'Hide') : summary.actionLabel}</span>
          {summary.actionKind === 'inspect' ? (
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          ) : (
            <ArrowUpRight className="w-3 h-3" />
          )}
        </button>
      </div>

      {/* Collapsible inline session drawer */}
      <div
        className="fp-disclosure"
        data-open={isExpanded ? 'true' : 'false'}
        inert={!isExpanded}
        aria-hidden={!isExpanded}
      >
        <div className="fp-disclosure-inner">
          <div
            className="mt-1.5 rounded-2xl p-2 space-y-1.5 max-h-[188px] overflow-y-auto fp-scroll"
            style={{
              backgroundColor: 'var(--fp-card)',
              border: '1px solid var(--fp-border)',
            }}
          >
            {orderedSessions.map((sess) => {
              const meta = buildAiStatusMeta(sess.status, locale);
              const preview = extractAiSessionPreviewLines(sess, 1, 72)[0] ?? '';
              const title = buildAiSessionTitle(sess);
              const elapsed = formatAiElapsed(sess.elapsedSecs, locale);
              return (
                <div
                  key={sess.sessionId}
                  className="rounded-xl px-2.5 py-2 flex items-start justify-between gap-2 text-[11px] transition-colors hover:bg-[var(--fp-card-subtle)]"
                  style={{ border: '1px solid var(--fp-border)' }}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: getAiToolColor(sess.tool) }}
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
                        onClick={() => onJumpToSource(sess.boundTaskId!)}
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
                    setExpanded(false);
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

            <div
              className="pt-1 flex items-center justify-end"
              style={{ borderTop: '1px solid var(--fp-border)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenAiSettings();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-colors hover:bg-[var(--fp-card-subtle)]"
                style={{ color: 'var(--fp-accent)' }}
              >
                <Settings2 className="w-3 h-3" />
                <span>{isZh ? '管理 AI 监工与 MCP 连接 →' : 'Manage AI & MCP →'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
