import React, { useEffect, useState } from 'react';
import {
  loadAppearancePrefs,
  PET_DAILY_GOAL_OPTIONS,
  resolvePetCustomName,
  saveAppearancePrefs,
  subscribeAppearance,
  type AppearancePrefs,
  type PetDailyGoalMin,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import { useImeGuard } from '../lib/ime';
import {
  getPetGrowthMeta,
  getPetSceneMeta,
  resolvePetScenePhase,
  type PetGrowthStage,
  type PetScenePhase,
} from '../lib/petState';
import { CompanionPetVisual } from './CompanionPet';

interface CompanionPetSettingsCardProps {
  locale: ResolvedLocale;
}

const PREVIEW_PHASES: ReadonlyArray<{ id: PetScenePhase; labelZh: string; labelEn: string }> = [
  { id: 'morning', labelZh: '晨', labelEn: 'AM' },
  { id: 'day', labelZh: '昼', labelEn: 'Day' },
  { id: 'afternoon', labelZh: '午', labelEn: 'Tea' },
  { id: 'evening', labelZh: '暮', labelEn: 'Dusk' },
  { id: 'night', labelZh: '夜', labelEn: 'Night' },
];

const PREVIEW_STAGES: ReadonlyArray<{ id: PetGrowthStage; label: string }> = [
  { id: 'seed', label: '0m' },
  { id: 'sprout', label: '25m' },
  { id: 'bloom', label: '60m' },
  { id: 'starlight', label: '120m' },
];

export const CompanionPetSettingsCard: React.FC<CompanionPetSettingsCardProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const { imeInputProps, isImeEvent } = useImeGuard();
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [nameDraft, setNameDraft] = useState('');
  const [previewPhase, setPreviewPhase] = useState<PetScenePhase>(() => resolvePetScenePhase());
  const [previewStage, setPreviewStage] = useState<PetGrowthStage>('sprout');

  useEffect(() => {
    return subscribeAppearance((next) => setPrefs(next));
  }, []);

  const enabled = prefs.petMode !== 'off';
  const dailyGoalMin: PetDailyGoalMin = prefs.petDailyGoalMin ?? 120;
  const customName = resolvePetCustomName(prefs);

  useEffect(() => {
    setNameDraft(customName);
  }, [customName]);

  const previewMood =
    previewPhase === 'night'
      ? 'sleepy'
      : previewStage === 'starlight'
        ? 'celebrating'
        : previewStage === 'seed'
          ? 'idle'
          : 'focusing';

  const previewSceneMeta = getPetSceneMeta(previewPhase, locale);
  const previewGrowthMeta = getPetGrowthMeta(previewStage, locale);

  const handleToggleEnabled = (nextEnabled: boolean) => {
    setPrefs(
      saveAppearancePrefs({
        petMode: nextEnabled ? 'panel' : 'off',
        petActivity: 'quiet',
      }),
    );
  };

  const handleSelectDailyGoal = (goal: PetDailyGoalMin) => {
    setPrefs(
      saveAppearancePrefs({
        petDailyGoalMin: goal,
      }),
    );
  };

  const commitName = (raw: string) => {
    const trimmed = raw.trim();
    setPrefs(
      saveAppearancePrefs({
        petVariant: 'dewdrop',
        petAutoRotate: false,
        petName: trimmed,
        petNames: {
          ...(prefs.petNames ?? {}),
          dewdrop: trimmed,
        },
      }),
    );
  };

  return (
    <section className="fp-bento-card rounded-2xl p-2.5 space-y-2.5">
      <div className="px-0.5">
        <div className="text-[12.5px] font-medium" style={{ color: 'var(--fp-text)' }}>
          {isZh ? '绘本陪伴 · 青团' : 'Storybook Companion · Pip'}
        </div>
        <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--fp-text-3)' }}>
          {isZh
            ? '水彩小肥啾随晨昏与今日专注静静变化；仅出现在抽屉顶栏与留白位，纯净胶囊保持无干扰'
            : 'Watercolor long-tailed tit shifting gently with day phase and focus; shown only in the Drawer header and quiet empty states'}
        </div>
      </div>

      {/* Interactive Storybook Preview Stage (local preview state only) */}
      <div
        className="rounded-xl p-2 space-y-1.5"
        style={{ backgroundColor: 'var(--fp-card-subtle)' }}
      >
        <div
          className="relative h-[84px] w-full rounded-lg flex items-center justify-center overflow-hidden"
          style={{
            backgroundColor: 'var(--accent-wash)',
            boxShadow: 'inset 0 0 0 1px var(--border-hairline)',
          }}
        >
          <span
            className="absolute top-1.5 left-2 text-[10px] font-medium pointer-events-none"
            style={{ color: 'var(--fp-text-2)' }}
          >
            {`${previewSceneMeta.label} · ${previewGrowthMeta.label}`}
          </span>
          <CompanionPetVisual
            variant="dewdrop"
            mood={previewMood}
            scenePhase={previewPhase}
            growthStage={previewStage}
            detailMode="full"
            size={72}
            quiet
          />
        </div>

        {/* 5 Time-of-day preview pills */}
        <div
          className="grid grid-cols-5 gap-1"
          role="group"
          aria-label={isZh ? '预览晨昏光影' : 'Preview time phase'}
        >
          {PREVIEW_PHASES.map((phase) => {
            const active = previewPhase === phase.id;
            return (
              <button
                key={phase.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPreviewPhase(phase.id)}
                className="rounded-md py-1 text-[10.5px] font-medium transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--fp-card)',
                        color: 'var(--fp-accent)',
                        boxShadow: 'inset 0 0 0 1px var(--border-focus)',
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: 'var(--fp-text-2)',
                      }
                }
              >
                {isZh ? phase.labelZh : phase.labelEn}
              </button>
            );
          })}
        </div>

        {/* 4 Growth-stage preview pills */}
        <div
          className="grid grid-cols-4 gap-1"
          role="group"
          aria-label={isZh ? '预览成长阶段' : 'Preview growth stage'}
        >
          {PREVIEW_STAGES.map((stage) => {
            const active = previewStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPreviewStage(stage.id)}
                className="rounded-md py-1 text-[10.5px] font-mono tabular-nums font-medium transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--fp-card)',
                        color: 'var(--fp-accent)',
                        boxShadow: 'inset 0 0 0 1px var(--border-focus)',
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: 'var(--fp-text-2)',
                      }
                }
              >
                {stage.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Setting 1: Minimal vs Storybook Pet */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-card-subtle)] p-0.5">
        <button
          type="button"
          onClick={() => handleToggleEnabled(false)}
          className={`rounded-lg px-2.5 py-1.5 text-[11.5px] transition-colors cursor-pointer ${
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
          className={`rounded-lg px-2.5 py-1.5 text-[11.5px] transition-colors cursor-pointer ${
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
          {isZh ? '绘本陪伴' : 'Storybook Pet'}
        </button>
      </div>

      {enabled && (
        <div className="space-y-2 pt-0.5">
          {/* Setting 2: Daily micro-ring reference duration */}
          <div
            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
            style={{ backgroundColor: 'var(--fp-card-subtle)' }}
          >
            <span className="text-[11.5px] font-medium shrink-0" style={{ color: 'var(--fp-text-2)' }}>
              {isZh ? '每日微环参考时长' : 'Daily Ring Target'}
            </span>
            <div
              className="grid grid-cols-3 gap-0.5 rounded-lg border border-[var(--fp-border)] p-0.5"
              style={{ backgroundColor: 'var(--fp-card)' }}
              role="group"
              aria-label={isZh ? '每日微环参考时长' : 'Daily ring target'}
            >
              {PET_DAILY_GOAL_OPTIONS.map((goal) => {
                const active = dailyGoalMin === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectDailyGoal(goal)}
                    className="rounded-md px-2 py-0.5 text-[11px] font-mono tabular-nums font-medium transition-colors cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--fp-accent-soft)',
                            color: 'var(--brand-text)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {`${goal}m`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Setting 3: Companion Nickname */}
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
              placeholder={isZh ? '青团' : 'Pip'}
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
