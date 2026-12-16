import React from 'react';
import { Sparkles, X } from 'lucide-react';
import type { Priority, RecurrenceRule } from '../types';
import type { ResolvedLocale } from '../lib/i18n';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';

interface QuickCaptureModalProps {
  open: boolean;
  exiting?: boolean;
  locale: ResolvedLocale;
  rolloverHour: number;
  logicalToday: string;
  defaultScheduledDate?: string;
  shortcutLabel?: string;
  prefillRequest?: { text: string; nonce: number } | null;
  onClose: () => void;
  onCapture: (payload: {
    title: string;
    priority: Priority;
    estimatedMin: number | null;
    startAt: string | null;
    dueAt: string | null;
    scheduledDate: string;
    recurrence?: RecurrenceRule | null;
    note?: string | null;
    focusImmediately: boolean;
  }) => Promise<void>;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  open,
  exiting = false,
  locale,
  rolloverHour,
  logicalToday,
  defaultScheduledDate,
  shortcutLabel,
  prefillRequest,
  onClose,
  onCapture,
}) => {
  const isZh = locale === 'zh-CN';
  if (!open) return null;

  const handleUnifiedCapture = async (
    payload: UnifiedCapturePayload,
    options: { keepOpen: boolean },
  ) => {
    await onCapture({
      title: payload.title,
      priority: payload.priority,
      estimatedMin: payload.estimatedMin,
      startAt: payload.startAt,
      dueAt: payload.dueAt,
      scheduledDate: payload.scheduledDate,
      recurrence: payload.recurrence,
      note: payload.note ?? null,
      focusImmediately: payload.focusImmediately,
    });
    if (!options.keepOpen) {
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
        role="dialog"
        aria-modal="true"
        aria-label={isZh ? '快速录入任务' : 'Quick capture task'}
        className={`w-full max-w-[392px] rounded-2xl glass-surface p-3.5 shadow-2xl ${
          exiting ? 'fp-modal-exit' : 'fp-spring-enter'
        }`}
      >
        {defaultScheduledDate && defaultScheduledDate !== logicalToday && (
          <div
            className="mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--fp-accent-soft)',
              border: '1px solid var(--fp-accent-border)',
              color: 'var(--fp-accent)',
            }}
          >
            <span>
              {isZh
                ? `默认录入至 ${defaultScheduledDate.slice(5)}（也可输入其他日期覆盖）`
                : `Defaults to ${defaultScheduledDate.slice(5)} (type any date to override)`}
            </span>
          </div>
        )}
        <TaskCaptureBar
          variant="modal"
          locale={locale}
          rolloverHour={rolloverHour}
          logicalToday={logicalToday}
          defaultScheduledDate={defaultScheduledDate}
          autoFocus={open}
          shortcutLabel={shortcutLabel}
          prefillRequest={prefillRequest}
          supportBatchShortcut
          draftKey="quick-capture-modal"
          leadingSlot={
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-accent)' }} />
          }
          trailingSlot={
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-3)' }}
              aria-label={isZh ? '关闭快速录入' : 'Close quick capture'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          }
          onEscape={onClose}
          onCapture={handleUnifiedCapture}
        />
      </div>
    </div>
  );
};
