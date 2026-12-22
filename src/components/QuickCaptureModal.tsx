import React, { useEffect, useRef, useState } from 'react';
import { ListPlus, Sparkles, X } from 'lucide-react';
import type { Priority, RecurrenceRule, Task } from '../types';
import type { ResolvedLocale } from '../lib/i18n';
import { useDialogFocusTrap } from '../lib/useDialogFocusTrap';
import { LiquidWaveCanvas } from './LiquidCanvas';
import { hudStore } from '../stores/hudStore';
import { TaskCaptureBar, type UnifiedCapturePayload } from './TaskCaptureBar';
import { CapsuleCornerPet } from './CapsuleCornerPet';
import { loadAppearancePrefs, subscribeAppearance, type PetMood } from '../lib/appearance';

interface QuickCaptureModalProps {
  open: boolean;
  exiting?: boolean;
  locale: ResolvedLocale;
  rolloverHour: number;
  logicalToday: string;
  defaultScheduledDate?: string;
  defaultFocusImmediately?: boolean;
  existingTasks?: Task[];
  dailyCapacityMin?: number;
  shortcutLabel?: string;
  prefillRequest?: { text: string; nonce: number } | null;
  onClose: () => void;
  onOpenBatchImport?: () => void;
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
    placementSummary?: string;
  }) => Promise<void>;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  open,
  exiting = false,
  locale,
  rolloverHour,
  logicalToday,
  defaultScheduledDate,
  defaultFocusImmediately = false,
  existingTasks = [],
  dailyCapacityMin = 480,
  shortcutLabel,
  prefillRequest,
  onClose,
  onOpenBatchImport,
  onCapture,
}) => {
  const isZh = locale === 'zh-CN';
  const dialogRef = useRef<HTMLDivElement>(null);
  const [petPrefs, setPetPrefs] = useState(() => loadAppearancePrefs());
  const [petMood, setPetMood] = useState<PetMood>('idle');
  useEffect(() => subscribeAppearance(() => setPetPrefs(loadAppearancePrefs())), []);
  useDialogFocusTrap(open && !exiting, dialogRef, onClose);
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
      placementSummary: payload.placementSummary,
    });
    hudStore.triggerSurge(0.95, 'create');
    setPetMood('celebrating');
    window.setTimeout(() => setPetMood('idle'), 1400);
    if (!options.keepOpen) {
      onClose();
    }
  };

  return (
    <div
      className={`absolute top-[52px] inset-x-0 bottom-0 z-40 flex items-start justify-center pt-11 px-3 fp-capture-backdrop ${
        exiting ? 'fp-backdrop-exit' : 'fp-backdrop-enter'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[440px] max-h-full">
        {petPrefs.petMode !== 'off' && (
          <CapsuleCornerPet
            variant={petPrefs.petVariant}
            mood={petMood}
            locale={locale}
            size={46}
            accessory={petPrefs.petAccessory}
            reduceMotion={petPrefs.reduceMotion}
          />
        )}
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={isZh ? '快速录入任务' : 'Quick capture task'}
        className={`relative w-full max-h-full rounded-2xl glass-surface fp-bezel-surface fp-liquid-wave-host overflow-hidden shadow-2xl focus:outline-none ${
          exiting ? 'fp-modal-exit' : 'fp-spring-enter'
        }`}
      >
        <LiquidWaveCanvas height={36} />
        <div className="relative z-[1] w-full max-h-full overflow-y-auto fp-scroll px-4 py-3.5 pb-5">
        {defaultScheduledDate && defaultScheduledDate !== logicalToday && (
          <div
            className="mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
              color: 'var(--fp-text-2)',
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
          defaultFocusImmediately={defaultFocusImmediately}
          existingTasks={existingTasks}
          dailyCapacityMin={dailyCapacityMin}
          autoFocus={open}
          shortcutLabel={shortcutLabel}
          prefillRequest={prefillRequest}
          supportBatchShortcut
          draftKey="quick-capture-modal"
          leadingSlot={
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--fp-text-3)' }} />
          }
          trailingSlot={
            <div className="flex items-center gap-0.5 shrink-0">
              {onOpenBatchImport && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBatchImport();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-medium hover:bg-[var(--fp-card-subtle)] transition-colors"
                  style={{ color: 'var(--fp-text-3)' }}
                  title={isZh ? '从纯文本 / Markdown / CSV 批量粘贴导入' : 'Batch import from text / Markdown / CSV'}
                >
                  <ListPlus className="w-3 h-3" />
                  <span>{isZh ? '批量导入' : 'Import'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
                style={{ color: 'var(--fp-text-3)' }}
                aria-label={isZh ? '关闭快速录入' : 'Close quick capture'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          }
          onEscape={onClose}
          onCapture={handleUnifiedCapture}
        />
        </div>
      </div>
      </div>
    </div>
  );
};
