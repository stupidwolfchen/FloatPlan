import React, { useMemo, useRef, useState } from 'react';
import { CalendarArrowUp, Check, Coffee, Minimize2, MoonStar, Power, Sparkles, Sun, Sunset, X } from 'lucide-react';
import type { ResolvedLocale } from '../lib/i18n';
import { useDialogFocusTrap } from '../lib/useDialogFocusTrap';
import { formatFocusedDuration, SproutBadge } from './VisualFeedback';
import {
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  resolveActivePetVariant, resolvePetCustomName,
} from '../lib/appearance';
import { CompanionPetVisual, getPetFarewellLine } from './CompanionPet';
import { resolvePetGrowthStage, resolvePetScenePhase } from '../lib/petState';

interface ExitRitualModalProps {
  exiting?: boolean;
  locale: ResolvedLocale;
  completedCount: number;
  pendingCount: number;
  todayFocusedSec: number;
  hasRunningFocus: boolean;
  onStay: () => void;
  onSwitchToCapsule: () => void;
  onConfirmQuit: (options?: { deferPending?: boolean }) => Promise<void>;
}

interface FarewellCopy {
  icon: 'night' | 'evening' | 'day';
  headline: string;
  whisper: string;
  reassurance: string;
  quitLabel: string;
}

function buildFarewellCopy(
  hour: number,
  completedCount: number,
  pendingCount: number,
  todayFocusedSec: number,
  locale: ResolvedLocale,
): FarewellCopy {
  const isEn = locale === 'en';
  const icon: FarewellCopy['icon'] =
    hour >= 21 || hour < 5 ? 'night' : hour >= 17 ? 'evening' : 'day';

  const headline = isEn
    ? icon === 'night'
      ? 'Late evening — time to rest'
      : icon === 'evening'
        ? 'Great work today, ready to wrap up?'
        : 'Stepping away for a calm break?'
    : icon === 'night'
      ? '夜深了，今天就到这里吧'
      : icon === 'evening'
        ? '辛苦了，今日已可安心收工'
        : '暂别片刻，微澜待办为你守好进度';

  let whisper: string;
  if (pendingCount === 0 && completedCount > 0) {
    whisper = isEn
      ? 'Every task on today’s list is complete. You showed up with quiet steadiness.'
      : '今日事项已全部清空，你比想象中更从容笃定。';
  } else if (completedCount > 0 || todayFocusedSec >= 60) {
    whisper = isEn
      ? 'Every focused minute leaves a gentle ripple forward. Give yourself credit for today.'
      : '哪怕只是推进了一小步，水面也已泛起向前的涟漪。';
  } else {
    whisper = isEn
      ? 'Slow days count too. Leaving white space is part of a healthy rhythm.'
      : '今天允许自己慢一点，留白也是生活节奏的一部分。';
  }

  const reassurance = isEn
    ? pendingCount > 0
      ? `${pendingCount} remaining ${pendingCount === 1 ? 'task is' : 'tasks are'} safely saved for when you return.`
      : 'Everything is safely saved locally. See you next time.'
    : pendingCount > 0
      ? `剩余 ${pendingCount} 项待办已为你妥善保留，明天见。`
      : '所有记录均已安稳保存在本地，下一次专注再会。';

  const quitLabel = isEn
    ? icon === 'night'
      ? 'Good Night & Quit'
      : 'Wrap Up & Quit'
    : icon === 'night'
      ? '晚安，安心退出'
      : '安心收工';

  return { icon, headline, whisper, reassurance, quitLabel };
}

export const ExitRitualModal: React.FC<ExitRitualModalProps> = ({
  exiting = false,
  locale,
  completedCount,
  pendingCount,
  todayFocusedSec,
  hasRunningFocus,
  onStay,
  onSwitchToCapsule,
  onConfirmQuit,
}) => {
  const isZh = locale === 'zh-CN';
  const dialogRef = useRef<HTMLDivElement>(null);
  const [quitting, setQuitting] = useState(false);
  const [deferPending, setDeferPending] = useState(false);

  const hour = useMemo(() => new Date().getHours(), []);
  const appearancePrefs = useMemo(() => loadAppearancePrefs(), []);
  const showPetInExit = appearancePrefs.petMode !== 'off';
  const activePetVariant = useMemo(
    () => resolveActivePetVariant(appearancePrefs),
    [appearancePrefs],
  );
  const activePetAccessory = useMemo(() => {
    const unlocked = getUnlockedPetAccessories(appearancePrefs.petRippleEnergy || 0);
    return unlocked.includes(appearancePrefs.petAccessory) ? appearancePrefs.petAccessory : 'none';
  }, [appearancePrefs]);

  const copy = useMemo(
    () =>
      buildFarewellCopy(
        hour,
        completedCount,
        pendingCount,
        todayFocusedSec,
        locale,
      ),
    [hour, completedCount, pendingCount, todayFocusedSec, locale],
  );

  const petScenePhase = useMemo(() => resolvePetScenePhase(), []);
  const petGrowthStage = useMemo(() => resolvePetGrowthStage(todayFocusedSec), [todayFocusedSec]);

  const petFarewell = useMemo(
    () =>
      getPetFarewellLine(
        activePetVariant,
        {
          completedCount,
          pendingCount,
          todayFocusedSec,
          hour,
          petName: resolvePetCustomName(appearancePrefs),
        },
        locale,
      ),
    [activePetVariant, completedCount, pendingCount, todayFocusedSec, hour, appearancePrefs, locale],
  );

  const HeaderIcon =
    copy.icon === 'night' ? MoonStar : copy.icon === 'evening' ? Sunset : Coffee;

  useDialogFocusTrap(!exiting, dialogRef, onStay);

  const handleQuit = async () => {
    if (quitting) return;
    setQuitting(true);
    try {
      await onConfirmQuit({ deferPending: pendingCount > 0 && deferPending });
    } finally {
      setQuitting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        exiting ? 'fp-backdrop-exit' : 'fp-backdrop-enter'
      }`}
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.56)' }}
      onClick={onStay}
      data-no-drag="true"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={isZh ? '收工确认' : 'Wrap up confirmation'}
        className={`w-full max-w-[356px] max-h-full fp-bento-card rounded-2xl overflow-hidden shadow-2xl focus:outline-none ${
          exiting ? 'fp-modal-exit' : 'fp-surface-enter'
        }`}
        style={{
          backgroundColor: 'var(--fp-card)',
          boxShadow: 'var(--glass-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full max-h-full overflow-y-auto fp-scroll p-4 space-y-3">
        {/* Header with time-aware warm emblem */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  copy.icon === 'night'
                    ? 'var(--fp-violet-soft)'
                    : copy.icon === 'evening'
                      ? 'var(--fp-amber-soft)'
                      : 'var(--accent-wash)',
                color:
                  copy.icon === 'night'
                    ? 'var(--fp-violet)'
                    : copy.icon === 'evening'
                      ? 'var(--fp-amber)'
                      : 'var(--brand-text)',
              }}
            >
              <HeaderIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[13.5px] font-semibold leading-snug" style={{ color: 'var(--fp-text)' }}>
                {copy.headline}
              </h3>
              <p className="text-[10.5px] mt-0.5 leading-relaxed" style={{ color: 'var(--fp-text-3)' }}>
                {copy.reassurance}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStay}
            className="fp-btn-ghost p-1 shrink-0"
            aria-label={isZh ? '关闭' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Today's Ripple Summary Card */}
        <div
          className="rounded-2xl border border-[var(--fp-border)] p-2.5 space-y-2 overflow-hidden"
          style={{
            backgroundColor: 'var(--fp-card)',
            backgroundImage:
              'radial-gradient(circle at 14% 0%, var(--fp-accent-soft), transparent 58%), radial-gradient(circle at 86% 0%, var(--fp-emerald-soft), transparent 58%)',
          }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className="rounded-xl px-2.5 py-2 flex items-center justify-between"
              style={{ backgroundColor: 'var(--fp-card-subtle)' }}
            >
              <span className="inline-flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--fp-text-2)' }}>
                <SproutBadge size={13} />
                {isZh ? '今日完成' : 'Done'}
              </span>
              <span className="text-xs font-semibold font-mono tabular-nums" style={{ color: 'var(--fp-emerald)' }}>
                {completedCount} {isZh ? '项' : ''}
              </span>
            </div>
            <div
              className="rounded-xl px-2.5 py-2 flex items-center justify-between"
              style={{ backgroundColor: 'var(--fp-card-subtle)' }}
            >
              <span className="inline-flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--fp-text-2)' }}>
                <Sun className="w-3 h-3" style={{ color: 'var(--fp-accent)' }} />
                {isZh ? '今日专注' : 'Focused'}
              </span>
              <span className="text-xs font-semibold font-mono tabular-nums" style={{ color: 'var(--fp-accent)' }}>
                {formatFocusedDuration(todayFocusedSec, locale)}
              </span>
            </div>
          </div>

          <div
            className="rounded-xl px-2.5 py-2 flex items-center gap-3 text-[11px] leading-relaxed"
            style={{ backgroundColor: 'var(--fp-card-subtle)', color: 'var(--fp-text-2)' }}
          >
            {showPetInExit ? (
              <span
                className="inline-flex items-center justify-center w-16 h-16 rounded-2xl shrink-0"
                style={{
                  backgroundColor: 'var(--fp-accent-soft)',
                }}
              >
                <CompanionPetVisual
                  variant={activePetVariant}
                  mood={pendingCount === 0 && completedCount > 0 ? 'celebrating' : copy.icon === 'night' ? 'sleepy' : 'idle'}
                  scenePhase={petScenePhase}
                  growthStage={petGrowthStage}
                  accessory={activePetAccessory}
                  size={56}
                />
              </span>
            ) : (
              <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
            )}
            <span>{showPetInExit ? petFarewell : copy.whisper}</span>
          </div>

          {pendingCount > 0 && (
            <button
              type="button"
              role="checkbox"
              aria-checked={deferPending}
              onClick={() => setDeferPending((v) => !v)}
              className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11px] transition-colors text-left"
              style={
                deferPending
                  ? {
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }
                  : {
                      backgroundColor: 'var(--fp-card-subtle)',
                      color: 'var(--fp-text-2)',
                    }
              }
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <CalendarArrowUp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isZh
                    ? `退出前将未完成的 ${pendingCount} 项顺延至明日`
                    : `Defer ${pendingCount} remaining task${pendingCount > 1 ? 's' : ''} to tomorrow`}
                </span>
              </span>
              <span
                className="w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0"
                style={{
                  borderColor: deferPending ? 'var(--fp-accent)' : 'var(--fp-border-strong)',
                  backgroundColor: deferPending ? 'var(--fp-accent)' : 'transparent',
                  color: deferPending ? 'var(--fp-on-accent)' : 'transparent',
                }}
              >
                <Check className="w-2.5 h-2.5" />
              </span>
            </button>
          )}

          {hasRunningFocus && (
            <div
              className="rounded-xl px-2.5 py-2 text-[10.5px]"
              style={{
                backgroundColor: 'var(--fp-amber-soft)',
                color: 'var(--fp-amber)',
              }}
            >
              {isZh
                ? '退出前会自动暂停并记录当前进行中的专注时长'
                : 'Active focus timer will be saved automatically before quitting'}
            </div>
          )}
        </div>

        {/* Actions: Stay / Switch to Capsule / Warm Quit */}
        <div className="space-y-1.5 pt-0.5">
          <button
            type="button"
            disabled={quitting}
            onClick={() => void handleQuit()}
            className="fp-btn-primary w-full px-3 py-2 text-xs disabled:opacity-60"
          >
            <Power className="w-3.5 h-3.5" />
            <span>{quitting ? (isZh ? '正在妥善保存...' : 'Saving...') : copy.quitLabel}</span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onSwitchToCapsule}
              className="fp-btn-secondary px-2.5 py-1.5 text-[11px]"
            >
              <Minimize2 className="w-3 h-3" />
              <span>{isZh ? '先收成胶囊' : 'Keep Capsule'}</span>
            </button>
            <button
              type="button"
              onClick={onStay}
              className="fp-btn-ghost px-2.5 py-1.5 text-[11px] font-medium"
            >
              {isZh ? '再陪我一会儿' : 'Stay a While'}
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
