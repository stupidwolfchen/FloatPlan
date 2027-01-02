import React, { useEffect, useState } from 'react';
import { GlassToggle } from './settings/SettingsControls';
import {
  loadAppearancePrefs,
  PET_VARIANTS,
  resolveActivePetVariant,
  resolvePetCustomName,
  saveAppearancePrefs,
  savePetCustomName,
  subscribeAppearance,
  type AppearancePrefs,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import { CompanionPetVisual } from './CompanionPet';

interface CompanionPetSettingsCardProps {
  locale: ResolvedLocale;
}

export const CompanionPetSettingsCard: React.FC<CompanionPetSettingsCardProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const { imeInputProps, isImeEvent } = useImeGuard();
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    return subscribeAppearance((next) => setPrefs(next));
  }, []);

  const enabled = prefs.petMode !== 'off';
  const activeVariant: PetVariantId = resolveActivePetVariant(prefs);
  const customName = resolvePetCustomName(prefs, activeVariant);

  useEffect(() => {
    setNameDraft(customName);
  }, [activeVariant, customName]);

  const handleToggleEnabled = (nextEnabled: boolean) => {
    setPrefs(
      saveAppearancePrefs({
        petMode: nextEnabled ? 'panel' : 'off',
        petActivity: 'quiet',
      }),
    );
  };

  const handleSelectVariant = (petVariant: PetVariantId) => {
    setPrefs(saveAppearancePrefs({ petVariant, petAutoRotate: false, petActivity: 'quiet' }));
  };

  const handleAutoRotate = (next: boolean) => {
    setPrefs(saveAppearancePrefs({ petAutoRotate: next, petActivity: 'quiet' }));
  };

  const commitName = (raw: string) => {
    setPrefs(savePetCustomName(activeVariant, raw.trim()));
  };

  return (
    <section className="fp-bento-card rounded-2xl p-2.5 space-y-2.5">
      <div className="px-0.5">
        <div className="text-[12.5px] font-medium" style={{ color: 'var(--fp-text)' }}>
          {isZh ? '静态陪伴伙伴' : 'Static Companion'}
        </div>
        <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--fp-text-3)' }}>
          {isZh
            ? '零动效扁平静图，随主题自动融色；仅出现在抽屉顶栏与留白位，耳签与纯净胶囊保持无干扰'
            : 'Zero-motion flat artwork matched to your theme; shown only inside the Drawer header and quiet empty states'}
        </div>
      </div>

      {/* 2-option Calm Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5">
        <button
          type="button"
          onClick={() => handleToggleEnabled(false)}
          className={`rounded-lg px-2.5 py-1.5 text-[11.5px] transition-colors ${
            !enabled ? 'font-semibold shadow-sm' : 'font-medium hover:text-[var(--fp-text)]'
          }`}
          style={
            !enabled
              ? {
                  backgroundColor: 'var(--fp-card)',
                  color: 'var(--fp-accent)',
                }
              : {
                  backgroundColor: 'transparent',
                  color: 'var(--fp-text-2)',
                }
          }
        >
          {isZh ? '极简纯粹' : 'Minimal'}
        </button>
        <button
          type="button"
          onClick={() => handleToggleEnabled(true)}
          className={`rounded-lg px-2.5 py-1.5 text-[11.5px] transition-colors ${
            enabled ? 'font-semibold shadow-sm' : 'font-medium hover:text-[var(--fp-text)]'
          }`}
          style={
            enabled
              ? {
                  backgroundColor: 'var(--fp-card)',
                  color: 'var(--fp-accent)',
                }
              : {
                  backgroundColor: 'transparent',
                  color: 'var(--fp-text-2)',
                }
          }
        >
          {isZh ? '静态陪伴' : 'Static Companion'}
        </button>
      </div>

      {enabled && (
        <div className="space-y-2 pt-0.5">
          {/* 3 Static Partner Cards */}
          <div className="grid grid-cols-3 gap-1.5">
            {PET_VARIANTS.map((v) => {
              const active = !prefs.petAutoRotate && activeVariant === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSelectVariant(v.id)}
                  className="flex flex-col items-center gap-1 rounded-xl p-2 transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--fp-accent-soft)',
                          boxShadow: 'inset 0 0 0 1px var(--border-focus)',
                          color: 'var(--brand-text)',
                        }
                      : {
                          backgroundColor: 'var(--fp-card-subtle)',
                          color: 'var(--fp-text-2)',
                        }
                  }
                >
                  <CompanionPetVisual variant={v.id} mood="idle" size={48} quiet />
                  <span className="text-[11px] font-medium">{isZh ? v.nameZh : v.nameEn}</span>
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
            }}
          >
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '按时段自动轮换' : 'Time-based Auto-Shift'}
              </div>
              <div className="text-[10.5px]" style={{ color: 'var(--fp-text-3)' }}>
                {isZh ? '晨间澜仔 · 午后团子 · 夜间阿獭' : 'Morning Dew · Afternoon Mochi · Night Pip'}
              </div>
            </div>
            <GlassToggle
              checked={Boolean(prefs.petAutoRotate)}
              onChange={handleAutoRotate}
              ariaLabel={isZh ? '按时段自动轮换' : 'Time-based auto-shift'}
            />
          </div>

          <label
            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11.5px]"
            style={{ backgroundColor: 'var(--fp-card-subtle)' }}
          >
            <span className="shrink-0 font-medium" style={{ color: 'var(--fp-text-2)' }}>
              {isZh ? '伙伴昵称' : 'Nickname'}
            </span>
            <input
              type="text"
              value={nameDraft}
              maxLength={12}
              placeholder={isZh ? '留空使用默认名' : 'Default name'}
              {...imeInputProps}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => commitName(nameDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (isImeEvent(e)) return;
                  e.currentTarget.blur();
                }
              }}
              className="w-36 rounded-lg px-2 py-1 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
              style={{
                backgroundColor: 'var(--fp-card)',
                border: '1px solid var(--fp-border)',
                color: 'var(--fp-text)',
              }}
            />
          </label>
        </div>
      )}
    </section>
  );
};
