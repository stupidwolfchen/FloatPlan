import React, { useEffect, useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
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
import type { PetMicroAction } from '../lib/petMotion';
import type { ResolvedLocale } from '../lib/i18n';
import { CompanionPetVisual, getPetDisplayName, getPetLine } from './CompanionPet';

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
  { id: 'sm', labelZh: '小巧 36', labelEn: 'Small 36' },
  { id: 'md', labelZh: '标准 52', labelEn: 'Std 52' },
  { id: 'lg', labelZh: '舒展 64', labelEn: 'Large 64' },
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
    descZh: '安静待在标题栏角落，不走动',
    descEn: 'Stays calmly in header without walking',
  },
  {
    id: 'lively',
    labelZh: '活泼散步',
    labelEn: 'Edge Patrol',
    descZh: '沿窗口与胶囊顶边走走停停（默认）',
    descEn: 'Strolls along panel & capsule top border (default)',
  },
  {
    id: 'roam',
    labelZh: '桌面漫游',
    labelEn: 'Screen Roam',
    descZh: '沿屏幕边缘自由漫步，可拎起互动（默认关）',
    descEn: 'Roams along screen edge with drag & curiosity (opt-in)',
  },
];

const ACTION_PREVIEW_CHIPS: Array<{ id: PetMicroAction; zh: string; en: string }> = [
  { id: 'walk', zh: '散步', en: 'Walk' },
  { id: 'sit', zh: '坐下', en: 'Sit' },
  { id: 'stretch', zh: '伸懒腰', en: 'Stretch' },
  { id: 'yawn', zh: '打哈欠', en: 'Yawn' },
  { id: 'peek', zh: '探头', en: 'Peek' },
  { id: 'wave', zh: '挥手', en: 'Wave' },
  { id: 'spin', zh: '转圈', en: 'Spin' },
  { id: 'ai_flag', zh: 'AI举旗', en: 'AI Flag' },
];

export const CompanionPetSettingsCard: React.FC<CompanionPetSettingsCardProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [previewMood, setPreviewMood] = useState<PetMood>('idle');
  const [previewAction, setPreviewAction] = useState<PetMicroAction | undefined>(undefined);
  const [patSeed, setPatSeed] = useState(0);

  useEffect(() => {
    return subscribeAppearance((next) => setPrefs(next));
  }, []);

  const activeVariant: PetVariantId = resolveActivePetVariant(prefs);
  const rippleEnergy = Math.max(0, Math.floor(prefs.petRippleEnergy || 0));
  const unlockedSet = new Set(getUnlockedPetAccessories(rippleEnergy));
  const nextLocked = PET_ACCESSORIES.find((a) => !unlockedSet.has(a.id));
  const activeAccessory: PetAccessoryId = unlockedSet.has(prefs.petAccessory) ? prefs.petAccessory : 'none';
  const activePetCustomName = resolvePetCustomName(prefs, activeVariant);
  const displayName = getPetDisplayName(activeVariant, locale, activePetCustomName);
  const previewSize = resolvePetSizePx(prefs.petSize, 'panel') + 4;

  const handleMode = (petMode: PetDisplayMode) => {
    setPrefs(saveAppearancePrefs({ petMode }));
  };

  const handleVariant = (petVariant: PetVariantId) => {
    setPrefs(saveAppearancePrefs({ petVariant, petAutoRotate: false }));
    setPreviewMood('celebrating');
    setPatSeed((s) => s + 1);
    window.setTimeout(() => setPreviewMood('idle'), 1100);
  };

  const handleAutoRotate = () => {
    const next = !prefs.petAutoRotate;
    setPrefs(saveAppearancePrefs({ petAutoRotate: next }));
    setPreviewMood('petted');
    setPatSeed((s) => s + 1);
    window.setTimeout(() => setPreviewMood('idle'), 1100);
  };

  const handleSize = (petSize: PetSize) => {
    setPrefs(saveAppearancePrefs({ petSize }));
  };

  const handleAccessory = (accId: PetAccessoryId) => {
    if (!unlockedSet.has(accId)) return;
    setPrefs(saveAppearancePrefs({ petAccessory: accId }));
    setPreviewMood('celebrating');
    setPatSeed((s) => s + 1);
    window.setTimeout(() => setPreviewMood('idle'), 1000);
  };

  const handlePatPreview = () => {
    setPreviewMood('petted');
    setPatSeed((s) => s + 1);
    window.setTimeout(() => setPreviewMood('idle'), 1300);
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
              action={previewAction}
              size={previewSize}
            />
          </button>
        )}
      </div>

      {/* Display Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5">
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
                className="w-full rounded-md px-2.5 py-1.5 text-[11.5px] bg-[var(--fp-card-subtle)] border border-[var(--fp-border)] text-[var(--fp-text)] placeholder:text-[var(--fp-text-3)] focus:outline-none focus:border-[var(--fp-accent)]"
              />
            </div>
          </div>

          {/* Ripple Energy & Anti-Anxiety Accessory Collector (#64) */}
          <div
            className="rounded-xl p-2.5 space-y-2"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[var(--fp-text)]">
                {isZh ? `涟漪能量 · ${rippleEnergy} 滴` : `Ripple Energy · ${rippleEnergy}`}
              </span>
              <span className="text-[10px] text-[var(--fp-text-3)]">
                {nextLocked
                  ? isZh
                    ? `再集 ${Math.max(0, nextLocked.requiredRipples - rippleEnergy)} 滴解锁「${nextLocked.nameZh}」`
                    : `${Math.max(0, nextLocked.requiredRipples - rippleEnergy)} more for ${nextLocked.nameEn}`
                  : isZh
                    ? '全部配饰已解锁 · 永不衰减'
                    : 'All accessories unlocked · Zero decay'}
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

          {/* Live Mood Whisper Preview */}
          <div
            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px]"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px dashed var(--fp-border)',
              color: 'var(--fp-text-2)',
            }}
          >
            <span className="truncate">
              <strong style={{ color: 'var(--fp-accent)' }}>{displayName}</strong>：
              {getPetLine(activeVariant, previewMood, locale, patSeed, { petName: activePetCustomName })}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {(['focusing', 'ai_waiting', 'overdue', 'celebrating'] as PetMood[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPreviewMood(m);
                    setPatSeed((s) => s + 1);
                  }}
                  className="rounded px-1.5 py-0.5 text-[9.5px] transition-colors"
                  style={
                    previewMood === m
                      ? { backgroundColor: 'var(--fp-accent-soft)', color: 'var(--fp-accent)' }
                      : { color: 'var(--fp-text-3)' }
                  }
                >
                  {m === 'focusing'
                    ? isZh
                      ? '专注'
                      : 'Focus'
                    : m === 'ai_waiting'
                      ? 'AI'
                      : m === 'overdue'
                        ? isZh
                          ? '超预估'
                          : 'Over'
                        : isZh
                          ? '庆祝'
                          : 'Yay'}
                </button>
              ))}
            </div>
          </div>

          {/* Same-screen live micro-action & celebration preview stage (#73, #81) */}
          <div
            className="rounded-xl p-2.5 space-y-2"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="relative flex items-end justify-center w-[76px] h-[74px] rounded-xl shrink-0 overflow-visible"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  border: '1px solid var(--fp-border)',
                }}
              >
                <div
                  className="absolute bottom-2 left-2 right-2 h-[2px] rounded-full opacity-55"
                  style={{ backgroundColor: 'var(--fp-accent)' }}
                />
                <div className="relative z-10 pb-[6px]">
                  <CompanionPetVisual
                    variant={activeVariant}
                    mood={previewMood}
                    accessory={activeAccessory}
                    action={previewMood === 'celebrating' ? undefined : previewAction}
                    size={Math.min(64, Math.max(52, previewSize))}
                  />
                </div>
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-medium text-[var(--fp-text)]">
                    {isZh ? '同屏小动作与庆祝预览' : 'Live Action & Celebration Stage'}
                  </span>
                  <span className="text-[9.5px] text-[var(--fp-text-3)]">
                    {isZh ? `${resolvePetSizePx(prefs.petSize, 'panel')}px` : `${resolvePetSizePx(prefs.petSize, 'panel')}px`}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-1">
                  {ACTION_PREVIEW_CHIPS.map((chip) => {
                    const active = previewAction === chip.id && previewMood !== 'celebrating';
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setPreviewAction(active ? undefined : chip.id);
                          setPreviewMood(chip.id === 'ai_flag' ? 'ai_waiting' : 'idle');
                        }}
                        className="rounded-md px-1.5 py-0.5 text-[9.5px] border transition-colors cursor-pointer"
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
                        {isZh ? chip.zh : chip.en}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAction(undefined);
                      setPreviewMood((m) => (m === 'celebrating' ? 'idle' : 'celebrating'));
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[9.5px] border transition-colors cursor-pointer"
                    style={
                      previewMood === 'celebrating'
                        ? {
                            backgroundColor: 'var(--fp-emerald-soft)',
                            borderColor: 'var(--fp-emerald-border)',
                            color: 'var(--fp-emerald)',
                          }
                        : {
                            backgroundColor: 'var(--fp-card)',
                            borderColor: 'var(--fp-border)',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {isZh ? '🎉 庆祝' : '🎉 Celebrate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAction('nap');
                      setPreviewMood('paused');
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[9.5px] border transition-colors cursor-pointer"
                    style={
                      previewMood === 'paused'
                        ? {
                            backgroundColor: 'var(--fp-amber-soft)',
                            borderColor: 'var(--fp-amber-border)',
                            color: 'var(--fp-amber)',
                          }
                        : {
                            backgroundColor: 'var(--fp-card)',
                            borderColor: 'var(--fp-border)',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {isZh ? '💤 打盹' : '💤 Nap'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* DND Linkage & Bubble Frequency (#66) */}
          <div
            className="rounded-lg p-2 space-y-2"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[var(--fp-text)]">
                  {isZh ? '萌宠勿扰联动（免打扰时段 / 投屏）' : 'Follow Quiet Hours & Presentation DND'}
                </div>
                <div className="text-[10px] text-[var(--fp-text-3)]">
                  {isZh
                    ? '勿扰时胶囊萌宠躲进胶囊边缘静默，仅透出 AI 待确认提示'
                    : 'Tucks into the capsule rim during DND, only surfacing AI approval cues'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.petFollowDnd !== false}
                onChange={(e) => setPrefs(saveAppearancePrefs({ petFollowDnd: e.target.checked }))}
                className="accent-[var(--fp-accent)] shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[var(--fp-text)]">
                  {isZh ? '面板气泡频率（胶囊始终零文案）' : 'Panel Bubble Frequency (Capsule Always Silent)'}
                </div>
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
        </div>
      )}
    </section>
  );
};
