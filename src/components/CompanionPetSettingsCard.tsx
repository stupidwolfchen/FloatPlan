import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Lock, Sparkles } from 'lucide-react';
import { GlassToggle } from './settings/SettingsControls';
import {
  getUnlockedPetAccessories,
  loadAppearancePrefs,
  PET_ACCESSORIES,
  PET_VARIANTS,
  resolveActivePetVariant,
  resolvePetCustomName,
  resolvePetSizePx,
  saveAppearancePrefs,
  savePetCustomName,
  subscribeAppearance,
  type AppearancePrefs,
  type PetAccessoryId,
  type PetActivityLevel,
  type PetDisplayMode,
  type PetMood,
  type PetSize,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import { CompanionPetVisual, getPetDisplayName } from './CompanionPet';

interface CompanionPetSettingsCardProps {
  locale: ResolvedLocale;
}

const MODE_OPTIONS: Array<{
  id: PetDisplayMode;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}> = [
  {
    id: 'both',
    labelZh: '主面板 + 胶囊',
    labelEn: 'Panel + Capsule',
    descZh: '完整陪伴，胶囊与面板同步动态表情',
    descEn: 'Full companion in both panel and capsule',
  },
  {
    id: 'capsule',
    labelZh: '仅悬浮胶囊',
    labelEn: 'Capsule Only',
    descZh: '只在悬浮时间胶囊上陪伴，主面板保持极简',
    descEn: 'Show only on the floating capsule; keep main panel minimal',
  },
  {
    id: 'panel',
    labelZh: '仅主面板',
    labelEn: 'Panel Only',
    descZh: '仅主面板常驻，胶囊保持极简文字',
    descEn: 'Only in main panel; keep capsule minimal',
  },
  {
    id: 'off',
    labelZh: '关闭',
    labelEn: 'Off',
    descZh: '完全隐藏，零额外视觉元素',
    descEn: 'Completely hidden with zero extra visuals',
  },
];

const SIZE_OPTIONS: Array<{ id: PetSize; labelZh: string; labelEn: string }> = [
  { id: 'sm', labelZh: '小巧', labelEn: 'Small' },
  { id: 'md', labelZh: '标准', labelEn: 'Standard' },
  { id: 'lg', labelZh: '舒展', labelEn: 'Large' },
];

const ACTIVITY_OPTIONS: Array<{
  id: PetActivityLevel;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}> = [
  {
    id: 'quiet',
    labelZh: '安静陪伴',
    labelEn: 'Calm Dock',
    descZh: '主面板待在左上角头像位，胶囊稳站右上角不走动',
    descEn: 'Stays in panel header avatar & capsule top-right corner',
  },
  {
    id: 'lively',
    labelZh: '活泼散步',
    labelEn: 'Edge Patrol',
    descZh: '沿面板与胶囊顶边走走停停做微动作（默认，单窗一宠）',
    descEn: 'Strolls along panel & capsule top border (default)',
  },
  {
    id: 'roam',
    labelZh: '桌面漫游',
    labelEn: 'Playful Roam',
    descZh: '顶边活泼漫游，支持光标好奇与拎起拖拽换位（不挡输入框）',
    descEn: 'Lively top-edge roaming with cursor curiosity & drag-to-move',
  },
];

export const CompanionPetSettingsCard: React.FC<CompanionPetSettingsCardProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [previewMood, setPreviewMood] = useState<PetMood>('idle');
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    return subscribeAppearance((next) => setPrefs(next));
  }, []);

  const activeVariant: PetVariantId = resolveActivePetVariant(prefs);
  const rippleEnergy = Math.max(0, Math.floor(prefs.petRippleEnergy || 0));
  const unlockedSet = new Set(getUnlockedPetAccessories(rippleEnergy));
  const nextLocked = PET_ACCESSORIES.find((a) => !unlockedSet.has(a.id));
  const activeAccessory: PetAccessoryId = unlockedSet.has(prefs.petAccessory) ? prefs.petAccessory : 'none';
  const activePetCustomName = resolvePetCustomName(prefs, activeVariant);
  const previewSize = resolvePetSizePx(prefs.petSize, 'panel') + 4;

  const handleMode = (petMode: PetDisplayMode) => {
    setPrefs(saveAppearancePrefs({ petMode }));
  };

  const handleVariant = (petVariant: PetVariantId) => {
    setPrefs(saveAppearancePrefs({ petVariant, petAutoRotate: false }));
    setPreviewMood('celebrating');
    window.setTimeout(() => setPreviewMood('idle'), 900);
  };

  const handleAutoRotate = () => {
    const next = !prefs.petAutoRotate;
    setPrefs(saveAppearancePrefs({ petAutoRotate: next }));
    setPreviewMood('petted');
    window.setTimeout(() => setPreviewMood('idle'), 900);
  };

  const handleSize = (petSize: PetSize) => {
    setPrefs(saveAppearancePrefs({ petSize }));
  };

  const handleAccessory = (accId: PetAccessoryId) => {
    if (!unlockedSet.has(accId)) return;
    setPrefs(saveAppearancePrefs({ petAccessory: accId }));
    setPreviewMood('celebrating');
    window.setTimeout(() => setPreviewMood('idle'), 900);
  };

  const handlePatPreview = () => {
    setPreviewMood('petted');
    window.setTimeout(() => setPreviewMood('idle'), 1100);
  };

  return (
    <section
      className="space-y-2.5 rounded-xl p-3"
      style={{
        backgroundColor: 'var(--fp-card)',
        border: '1px solid var(--fp-border)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-medium text-[var(--fp-text)]">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--fp-accent)' }} />
            <span>{isZh ? '桌面陪伴萌宠' : 'Desktop Companion Pet'}</span>
          </div>
          <div className="text-[11px] text-[var(--fp-text-3)] mt-0.5">
            {isZh
              ? '随专注、暂停、AI 监工与完成任务自然互动，支持右键快捷切换'
              : 'Reacts gently to focus, breaks, AI handoffs, and completions'}
          </div>
        </div>
        {prefs.petMode !== 'off' && (
          <button
            type="button"
            onClick={handlePatPreview}
            title={isZh ? '点我摸摸头' : 'Click to pat'}
            className="flex items-center justify-center rounded-xl p-1.5 transition-transform active:scale-90 hover:scale-105 cursor-pointer"
            style={{
              backgroundColor: 'var(--fp-accent-soft)',
              border: '1px solid var(--fp-accent-border)',
            }}
          >
            <CompanionPetVisual
              variant={activeVariant}
              mood={previewMood}
              accessory={activeAccessory}
              size={previewSize}
            />
          </button>
        )}
      </div>

      {/* Display Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5">
        {MODE_OPTIONS.map((opt) => {
          const active = prefs.petMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleMode(opt.id)}
              title={isZh ? opt.descZh : opt.descEn}
              className="rounded-lg px-2 py-1.5 text-[11px] font-medium border transition-all text-center"
              style={
                active
                  ? {
                      backgroundColor: 'var(--fp-accent-soft)',
                      borderColor: 'var(--fp-accent-border)',
                      color: 'var(--fp-accent)',
                    }
                  : {
                      backgroundColor: 'var(--fp-card-subtle)',
                      borderColor: 'var(--fp-border)',
                      color: 'var(--fp-text-2)',
                    }
              }
            >
              {isZh ? opt.labelZh : opt.labelEn}
            </button>
          );
        })}
      </div>

      {/* Character Picker, Size, Nickname & Accessories */}
      {prefs.petMode !== 'off' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--fp-text-3)]">
              {isZh ? '选择伙伴' : 'Choose Companion'}
            </span>
            <button
              type="button"
              onClick={handleAutoRotate}
              className="rounded-full px-2 py-0.5 text-[10.5px] border transition-colors"
              style={
                prefs.petAutoRotate
                  ? {
                      backgroundColor: 'var(--fp-accent-soft)',
                      borderColor: 'var(--fp-accent-border)',
                      color: 'var(--fp-accent)',
                    }
                  : {
                      backgroundColor: 'var(--fp-card-subtle)',
                      borderColor: 'var(--fp-border)',
                      color: 'var(--fp-text-3)',
                    }
              }
              title={
                isZh
                  ? '早间澜仔 · 午后团子 · 22:00后阿獭提灯值夜班'
                  : 'Morning Dew · Afternoon Mochi · Night shift Pip (22:00+)'
              }
            >
              {prefs.petAutoRotate
                ? isZh
                  ? '✓ 按时段轮换中'
                  : '✓ Time Auto-Shift'
                : isZh
                  ? '按时段自动轮换'
                  : 'Time Auto-Shift'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {PET_VARIANTS.map((v) => {
              const active = !prefs.petAutoRotate && prefs.petVariant === v.id;
              const isCurrentShift = prefs.petAutoRotate && activeVariant === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleVariant(v.id)}
                  className="flex flex-col items-center gap-1 rounded-xl px-2 py-2 border transition-all"
                  style={
                    active || isCurrentShift
                      ? {
                          backgroundColor: 'var(--fp-accent-soft)',
                          borderColor: 'var(--fp-accent-border)',
                        }
                      : {
                          backgroundColor: 'var(--fp-card-subtle)',
                          borderColor: 'var(--fp-border)',
                        }
                  }
                >
                  <CompanionPetVisual
                    variant={v.id}
                    mood={active || isCurrentShift ? previewMood : 'idle'}
                    accessory={active || isCurrentShift ? activeAccessory : 'none'}
                    size={30}
                  />
                  <div
                    className="text-[11.5px] font-medium leading-tight"
                    style={{ color: active || isCurrentShift ? 'var(--fp-accent)' : 'var(--fp-text)' }}
                  >
                    {isZh ? v.nameZh : v.nameEn}
                  </div>
                  <div className="text-[9.5px] leading-tight" style={{ color: 'var(--fp-text-3)' }}>
                    {isZh ? v.styleZh : v.styleEn}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 3-tier Activity Level: Quiet / Edge Patrol / Desktop Roam (#72, #74) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] text-[var(--fp-text-3)]">
              <span>{isZh ? '活跃度与漫游模式' : 'Activity & Roaming'}</span>
              <span>
                {isZh
                  ? ACTIVITY_OPTIONS.find((a) => a.id === (prefs.petActivity ?? 'lively'))?.descZh
                  : ACTIVITY_OPTIONS.find((a) => a.id === (prefs.petActivity ?? 'lively'))?.descEn}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ACTIVITY_OPTIONS.map((aOpt) => {
                const active = (prefs.petActivity ?? 'lively') === aOpt.id;
                return (
                  <button
                    key={aOpt.id}
                    type="button"
                    onClick={() => setPrefs(saveAppearancePrefs({ petActivity: aOpt.id }))}
                    title={isZh ? aOpt.descZh : aOpt.descEn}
                    className="rounded-lg px-2 py-1 text-[10.5px] font-medium border transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--fp-accent-soft)',
                            borderColor: 'var(--fp-accent-border)',
                            color: 'var(--fp-accent)',
                          }
                        : {
                            backgroundColor: 'var(--fp-card-subtle)',
                            borderColor: 'var(--fp-border)',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {isZh ? aOpt.labelZh : aOpt.labelEn}
                  </button>
                );
              })}
            </div>
            {prefs.reduceMotion && (
              <div className="text-[10px] text-[var(--fp-amber)] leading-snug pt-0.5">
                {isZh
                  ? '已开启「外观 → 减少动效」，边缘巡逻与弹跳动画暂不生效'
                  : 'Reduce Motion is enabled in Appearance; edge patrol and bounce animations are paused'}
              </div>
            )}
          </div>

          {/* 3-tier Size + Full-Width Custom Nickname (#89) */}
          <div className="space-y-2 pt-0.5">
            <div className="space-y-1">
              <div className="text-[10.5px] text-[var(--fp-text-3)]">
                {isZh ? '萌宠大小' : 'Pet Size'}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {SIZE_OPTIONS.map((sOpt) => {
                  const active = (prefs.petSize ?? 'md') === sOpt.id;
                  return (
                    <button
                      key={sOpt.id}
                      type="button"
                      onClick={() => handleSize(sOpt.id)}
                      className="rounded-md py-1 text-[10.5px] border transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--fp-accent-soft)',
                              borderColor: 'var(--fp-accent-border)',
                              color: 'var(--fp-accent)',
                            }
                          : {
                              backgroundColor: 'var(--fp-card-subtle)',
                              borderColor: 'var(--fp-border)',
                              color: 'var(--fp-text-2)',
                            }
                      }
                    >
                      {isZh ? sOpt.labelZh : sOpt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Collapsible More Customization (Nickname, Accessories, DND & Bubble Frequency) */}
          <div
            className="rounded-xl overflow-hidden"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--fp-card-hover)] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--fp-text)]">
                {moreOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--fp-text-3)]" />
                )}
                <span>{isZh ? '更多自定义（昵称 / 配饰 / 勿扰）' : 'More (Nickname / Accessories / DND)'}</span>
              </span>
              <span className="text-[10px] font-mono text-[var(--fp-text-3)] shrink-0">
                {rippleEnergy}💧
              </span>
            </button>

            {moreOpen && (
              <div
                className="px-2.5 pb-2.5 pt-2 space-y-2.5"
                style={{ borderTop: '1px solid var(--fp-border)' }}
              >
                <div className="space-y-1">
                  <label
                    htmlFor="fp-pet-nickname"
                    className="block text-[10.5px] text-[var(--fp-text-3)]"
                  >
                    {isZh ? '专属昵称（可选）' : 'Nickname (optional)'}
                  </label>
                  <input
                    id="fp-pet-nickname"
                    type="text"
                    maxLength={12}
                    value={activePetCustomName}
                    onChange={(e) => setPrefs(savePetCustomName(activeVariant, e.target.value))}
                    placeholder={getPetDisplayName(activeVariant, locale)}
                    className="w-full rounded-md px-2.5 py-1.5 text-[11.5px] bg-[var(--fp-card)] border border-[var(--fp-border)] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
                  />
                </div>

                {/* Ripple Energy & Accessories */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[var(--fp-text)]">
                      {isZh ? `涟漪配饰 · ${rippleEnergy} 滴` : `Accessories · ${rippleEnergy}`}
                    </span>
                    <span className="text-[10px] text-[var(--fp-text-3)]">
                      {nextLocked
                        ? isZh
                          ? `再集 ${Math.max(0, nextLocked.requiredRipples - rippleEnergy)} 滴解锁「${nextLocked.nameZh}」`
                          : `${Math.max(0, nextLocked.requiredRipples - rippleEnergy)} more for ${nextLocked.nameEn}`
                        : isZh
                          ? '全部已解锁'
                          : 'All unlocked'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {PET_ACCESSORIES.map((acc) => {
                      const unlocked = unlockedSet.has(acc.id);
                      const equipped = activeAccessory === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => handleAccessory(acc.id)}
                          title={isZh ? acc.descZh : acc.descEn}
                          className={`rounded-lg px-1.5 py-1.5 text-[10px] border transition-all flex flex-col items-center gap-0.5 ${
                            unlocked ? 'cursor-pointer' : 'opacity-55 cursor-not-allowed'
                          }`}
                          style={
                            equipped
                              ? {
                                  backgroundColor: 'var(--fp-accent-soft)',
                                  borderColor: 'var(--fp-accent-border)',
                                  color: 'var(--fp-accent)',
                                }
                              : {
                                  backgroundColor: 'var(--fp-card)',
                                  borderColor: 'var(--fp-border)',
                                  color: 'var(--fp-text-2)',
                                }
                          }
                        >
                          <span className="inline-flex items-center gap-0.5 font-medium truncate max-w-full">
                            {!unlocked && <Lock className="w-2.5 h-2.5 shrink-0" />}
                            {isZh ? acc.nameZh : acc.nameEn}
                          </span>
                          <span className="text-[9px] opacity-70">
                            {acc.requiredRipples === 0
                              ? isZh
                                ? '默认'
                                : 'Base'
                              : `${acc.requiredRipples}💧`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* DND Linkage & Bubble Frequency */}
                <div className="flex items-center justify-between gap-2 pt-1.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[var(--fp-text)]">
                      {isZh ? '免打扰时静默萌宠' : 'Quiet Pet During DND'}
                    </div>
                    <div className="text-[10px] text-[var(--fp-text-3)]">
                      {isZh
                        ? '开启投屏免打扰或临时静音时隐藏萌宠，仅透出 AI 待确认提示'
                        : 'Hide pet during Presentation DND or Temporary Mute'}
                    </div>
                  </div>
                  <GlassToggle
                    checked={prefs.petFollowDnd !== false}
                    ariaLabel={isZh ? '免打扰时静默萌宠' : 'Quiet Pet During DND'}
                    onChange={(v) => setPrefs(saveAppearancePrefs({ petFollowDnd: v }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-medium text-[var(--fp-text)]">
                    {isZh ? '面板气泡频率' : 'Panel Bubble Frequency'}
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    {(['off', 'low', 'normal'] as const).map((freq) => {
                      const active = (prefs.petBubbleFrequency ?? 'low') === freq;
                      const label =
                        freq === 'off'
                          ? isZh ? '关' : 'Off'
                          : freq === 'low'
                            ? isZh ? '低' : 'Low'
                            : isZh ? '正常' : 'Normal';
                      return (
                        <button
                          key={freq}
                          type="button"
                          onClick={() => setPrefs(saveAppearancePrefs({ petBubbleFrequency: freq }))}
                          className="rounded-md px-2 py-0.5 text-[10px] font-medium border transition-colors cursor-pointer"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--fp-accent-soft)',
                                  borderColor: 'var(--fp-accent-border)',
                                  color: 'var(--fp-accent)',
                                }
                              : {
                                  backgroundColor: 'var(--fp-card)',
                                  borderColor: 'var(--fp-border)',
                                  color: 'var(--fp-text-2)',
                                }
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
