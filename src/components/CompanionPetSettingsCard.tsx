import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  PET_VARIANTS,
  loadAppearancePrefs,
  saveAppearancePrefs,
  subscribeAppearance,
  type PetDisplayMode,
  type PetMood,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import { CompanionPetVisual, getPetLine } from './CompanionPet';

interface CompanionPetSettingsCardProps {
  locale: ResolvedLocale;
}

const PREVIEW_MOODS: { id: PetMood; labelZh: string; labelEn: string }[] = [
  { id: 'idle', labelZh: '待机', labelEn: 'Idle' },
  { id: 'focusing', labelZh: '专注', labelEn: 'Focus' },
  { id: 'celebrating', labelZh: '完成', labelEn: 'Done' },
  { id: 'reminder', labelZh: '提醒', labelEn: 'Break' },
  { id: 'sleepy', labelZh: '犯困', labelEn: 'Sleepy' },
  { id: 'petted', labelZh: '撸一撸', labelEn: 'Pet' },
];

export const CompanionPetSettingsCard: React.FC<CompanionPetSettingsCardProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const [petMode, setPetMode] = useState<PetDisplayMode>(() => loadAppearancePrefs().petMode);
  const [petVariant, setPetVariant] = useState<PetVariantId>(() => loadAppearancePrefs().petVariant);
  const [previewMood, setPreviewMood] = useState<PetMood>('focusing');
  const [tapCount, setTapCount] = useState(0);

  useEffect(() => {
    return subscribeAppearance((prefs) => {
      setPetMode(prefs.petMode);
      setPetVariant(prefs.petVariant);
    });
  }, []);

  const handleModeChange = (next: PetDisplayMode) => {
    setPetMode(next);
    saveAppearancePrefs({ petMode: next });
  };

  const handleVariantChange = (next: PetVariantId) => {
    setPetVariant(next);
    saveAppearancePrefs({ petVariant: next });
  };

  const handlePreviewTap = () => {
    setTapCount((c) => c + 1);
    setPreviewMood('petted');
  };

  const modeOptions: { id: PetDisplayMode; label: string }[] = [
    { id: 'off', label: isZh ? '关闭' : 'Off' },
    { id: 'panel', label: isZh ? '仅主面板' : 'Panel Only' },
    { id: 'both', label: isZh ? '面板 + 胶囊' : 'Panel & Capsule' },
  ];

  const activeVariantMeta =
    PET_VARIANTS.find((v) => v.id === petVariant) ?? PET_VARIANTS[0];
  const previewLine = getPetLine(petVariant, previewMood, locale, tapCount);

  return (
    <section className="space-y-2.5 rounded-xl bg-[var(--fp-card)] border border-[var(--fp-border)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
          <span className="font-medium text-xs text-[var(--fp-text)]">
            {isZh ? '桌面萌宠伴侣' : 'Desktop Companion Pet'}
          </span>
        </div>
        <div
          className="inline-flex items-center rounded-lg p-0.5"
          style={{
            backgroundColor: 'var(--fp-card-subtle)',
            border: '1px solid var(--fp-border)',
          }}
        >
          {modeOptions.map((opt) => {
            const active = petMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleModeChange(opt.id)}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--fp-accent-soft)' : 'transparent',
                  color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3 Style Variant Selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {PET_VARIANTS.map((item) => {
          const active = petVariant === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleVariantChange(item.id)}
              className="rounded-xl p-2 text-left transition-[background-color,border-color,color,transform] flex flex-col items-center gap-1"
              style={{
                backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                opacity: petMode === 'off' ? 0.65 : 1,
              }}
            >
              <CompanionPetVisual
                variant={item.id}
                mood={active ? previewMood : 'idle'}
                size={30}
                paused={petMode === 'off'}
              />
              <div className="text-center leading-tight">
                <div
                  className="text-[11px] font-medium"
                  style={{ color: active ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                >
                  {isZh ? item.nameZh : item.nameEn}
                </div>
                <div className="text-[9.5px]" style={{ color: 'var(--fp-text-3)' }}>
                  {isZh ? item.styleZh : item.styleEn}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Live Preview Stage */}
      <div
        className="rounded-xl p-2.5 space-y-2 transition-opacity"
        style={{
          backgroundColor: 'var(--fp-card-subtle)',
          border: '1px solid var(--fp-border)',
          backgroundImage:
            'radial-gradient(circle at 18% 30%, var(--fp-accent-soft), transparent 60%), radial-gradient(circle at 86% 78%, var(--fp-emerald-soft), transparent 58%)',
          opacity: petMode === 'off' ? 0.6 : 1,
        }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handlePreviewTap}
            className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform hover:scale-105 active:scale-95"
            style={{
              backgroundColor: 'var(--fp-card)',
              border: '1px solid var(--fp-border-strong)',
            }}
            title={isZh ? '点我撸一撸预览互动' : 'Click to pet & preview'}
          >
            <CompanionPetVisual variant={petVariant} mood={previewMood} size={40} />
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-medium truncate" style={{ color: 'var(--fp-text)' }}>
                {isZh
                  ? `${activeVariantMeta.nameZh} · ${activeVariantMeta.styleZh}`
                  : `${activeVariantMeta.nameEn} · ${activeVariantMeta.styleEn}`}
              </span>
              <span className="text-[9.5px] shrink-0" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '点击萌宠可互动' : 'Click to pet'}
              </span>
            </div>
            <div
              className="rounded-lg px-2 py-1 text-[10.5px] truncate"
              style={{
                backgroundColor: 'var(--fp-card)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text-2)',
              }}
            >
              “{previewLine}”
            </div>
          </div>
        </div>

        {/* Mini Capsule Preview Strip */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] shrink-0" style={{ color: 'var(--fp-text-3)' }}>
            {isZh ? '胶囊实景' : 'Capsule'}
          </span>
          <div
            className="glass-capsule h-[28px] flex-1 max-w-[216px] rounded-full px-2.5 flex items-center justify-between gap-1.5"
            style={{ borderColor: 'var(--fp-accent-border)' }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <CompanionPetVisual variant={petVariant} mood={previewMood} size={18} />
              <span className="text-[10.5px] font-medium truncate" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '整理本周重点事项' : 'Draft weekly priorities'}
              </span>
            </div>
            <span
              className="text-[9px] font-mono rounded-full px-1.5 py-0.5 shrink-0"
              style={{
                backgroundColor: 'var(--fp-emerald-soft)',
                color: 'var(--fp-emerald)',
              }}
            >
              2/3
            </span>
          </div>
        </div>

        {/* 6 Mood Preview Buttons */}
        <div className="grid grid-cols-6 gap-1 pt-1 border-t border-[var(--fp-border)]">
          {PREVIEW_MOODS.map((m) => {
            const active = previewMood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setPreviewMood(m.id);
                  if (m.id === 'petted') setTapCount((c) => c + 1);
                }}
                className="rounded-md py-1 text-[10px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card)',
                  border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                  color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                }}
              >
                {isZh ? m.labelZh : m.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed" style={{ color: 'var(--fp-text-3)' }}>
        {isZh
          ? '零焦虑轻陪伴：随专注、完成、提醒与深夜状态自动切换动作；开启「投屏免打扰」或隐藏窗口时自动暂停。'
          : 'Calm companion: reacts to focus, completion, breaks & late night; auto-pauses when hidden or in Screen-Share DND.'}
      </p>
    </section>
  );
};
