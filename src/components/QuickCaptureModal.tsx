import React, { useEffect, useState } from 'react';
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
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    if (open) {
      setResetSignal((n) => n + 1);
    }
  }, [open]);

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
        <TaskCaptureBar
          variant="modal"
          locale={locale}
          rolloverHour={rolloverHour}
          logicalToday={logicalToday}
          autoFocus={open}
          shortcutLabel={shortcutLabel}
          supportBatchShortcut
          resetSignal={resetSignal}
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
