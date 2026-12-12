import React, { useEffect, useState } from 'react';
import { Check, Monitor, Moon, RefreshCw, Sun, Type } from 'lucide-react';
import {
  DARK_THEMES,
  detectInstalledSystemFonts,
  LIGHT_THEMES,
  loadAppearancePrefs,
  queryLocalSystemFonts,
  RECOMMENDED_FONTS,
  resolveActiveTheme,
  saveAppearancePrefs,
  subscribeAppearance,
  type AppearanceMode,
  type AppearancePrefs,
  type FontPresetOption,
  type ThemeOption,
} from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';

interface ThemeTypographySectionProps {
  locale: ResolvedLocale;
}

const COMPACT_FONT_LABELS: Record<FontPresetOption['id'], { zh: string; en: string }> = {
  apple: { zh: '系统原生', en: 'Native' },
  modern: { zh: '现代几何', en: 'Modern' },
  humanist: { zh: '温润人文', en: 'Humanist' },
  serif: { zh: '沉静衬线', en: 'Serif' },
  mono: { zh: '极客等宽', en: 'Mono' },
};

export const ThemeTypographySection: React.FC<ThemeTypographySectionProps> = ({ locale }) => {
  const isZh = locale === 'zh-CN';
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearancePrefs());
  const [resolvedIsDark, setResolvedIsDark] = useState<boolean>(
    () => resolveActiveTheme(loadAppearancePrefs()).isDark,
  );
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [scanningFonts, setScanningFonts] = useState(false);

  useEffect(() => {
    setSystemFonts(detectInstalledSystemFonts());
    return subscribeAppearance((nextPrefs, resolved) => {
      setPrefs(nextPrefs);
      setResolvedIsDark(resolved.isDark);
    });
  }, []);

  const update = (patch: Partial<AppearancePrefs>) => {
    const next = saveAppearancePrefs(patch);
    setPrefs(next);
  };

  const handleScanLocalFonts = async () => {
    setScanningFonts(true);
    try {
      const fonts = await queryLocalSystemFonts();
      if (fonts.length > 0) setSystemFonts(fonts);
    } finally {
      setScanningFonts(false);
    }
  };

  const modes: Array<{ id: AppearanceMode; label: string; icon: React.ReactNode }> = [
    { id: 'system', label: isZh ? '跟随系统' : 'System', icon: <Monitor className="w-3 h-3" /> },
    { id: 'light', label: isZh ? '浅色' : 'Light', icon: <Sun className="w-3 h-3" /> },
    { id: 'dark', label: isZh ? '深色' : 'Dark', icon: <Moon className="w-3 h-3" /> },
  ];

  const activeFontStack =
    prefs.fontPreset === 'custom' && prefs.customSystemFont
      ? `'${prefs.customSystemFont}', sans-serif`
      : (RECOMMENDED_FONTS.find((f) => f.id === prefs.fontPreset)?.stack ??
        RECOMMENDED_FONTS[0].stack);

  const renderSwatchGrid = <T extends ThemeOption>(
    items: T[],
    selectedId: string,
    onSelect: (id: T['id']) => void,
  ) => (
    <div className="grid grid-cols-4 gap-1.5">
      {items.map((item) => {
        const active = selectedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            title={`${isZh ? item.nameZh : item.nameEn} · ${isZh ? item.descZh : item.descEn}`}
            className="group rounded-xl px-1 py-1.5 text-center transition-all flex flex-col items-center gap-1.5 hover:bg-[var(--fp-card-subtle)]"
            style={{
              backgroundColor: active ? 'var(--fp-accent-soft)' : 'transparent',
              border: `1px solid ${active ? 'var(--fp-accent-border)' : 'transparent'}`,
            }}
          >
            {/* Circular dual-tone palette orb: base canvas + accent jewel */}
            <span
              className="relative w-7 h-7 rounded-full shrink-0 transition-transform group-hover:scale-105"
              style={{
                background: `linear-gradient(135deg, ${item.bg} 0%, ${item.bg} 54%, ${item.accent} 54%, ${item.accent} 100%)`,
                boxShadow: active
                  ? `0 0 0 2px var(--fp-card), 0 0 0 3.5px ${item.accent}`
                  : 'inset 0 0 0 1px rgba(128,128,128,0.28), 0 1px 2px rgba(0,0,0,0.06)',
              }}
            >
              {/* Subtle card-surface highlight dot */}
              <span
                className="absolute left-1 top-1 w-2 h-2 rounded-full"
                style={{
                  backgroundColor: item.card,
                  boxShadow: '0 0 0 0.5px rgba(128,128,128,0.22)',
                }}
              />
              {active && (
                <span
                  className="absolute -right-0.5 -bottom-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center shadow-sm"
                  style={{
                    backgroundColor: item.accent,
                    color: '#ffffff',
                    boxShadow: '0 0 0 1.5px var(--fp-card)',
                  }}
                >
                  <Check className="w-2 h-2 stroke-[3]" />
                </span>
              )}
            </span>
            <span
              className="text-[10px] font-medium truncate w-full leading-tight"
              style={{ color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
            >
              {isZh ? item.nameZh : item.nameEn}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-2">
      {/* Compact Appearance Mode + Circular Dual-Tone Theme Swatches */}
      <section className="space-y-2 rounded-2xl fp-bento-card p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-xs shrink-0" style={{ color: 'var(--fp-text)' }}>
            {isZh ? '主题配色' : 'Theme'}
          </span>
          <div
            className="inline-flex items-center gap-0.5 rounded-lg p-0.5"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              border: '1px solid var(--fp-border)',
            }}
          >
            {modes.map((m) => {
              const active = prefs.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update({ mode: m.id })}
                  className="inline-flex items-center justify-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-all"
                  style={{
                    backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                    color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Preferred Light Theme (4 circular swatches) */}
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10.5px] px-0.5">
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--fp-text-2)' }}>
              <Sun className="w-3 h-3" style={{ color: 'var(--fp-amber)' }} />
              {isZh ? '亮色主题' : 'Light Themes'}
            </span>
          </div>
          {renderSwatchGrid(
            LIGHT_THEMES,
            !resolvedIsDark ? prefs.preferredLight : '',
            (id) => update({ preferredLight: id, mode: 'light' }),
          )}
        </div>

        {/* Preferred Dark Theme (4 circular swatches) */}
        <div className="space-y-1 pt-1.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
          <div className="flex items-center justify-between text-[10.5px] px-0.5">
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--fp-text-2)' }}>
              <Moon className="w-3 h-3" style={{ color: 'var(--fp-indigo)' }} />
              {isZh ? '暗色主题' : 'Dark Themes'}
            </span>
          </div>
          {renderSwatchGrid(
            DARK_THEMES,
            resolvedIsDark ? prefs.preferredDark : '',
            (id) => update({ preferredDark: id, mode: 'dark' }),
          )}
        </div>
      </section>

      {/* Compact Global Typography Section */}
      <section className="space-y-2 rounded-2xl fp-bento-card p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5" style={{ color: 'var(--fp-accent)' }} />
            <span className="font-medium text-xs" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '全局字体' : 'Typography'}
            </span>
          </div>
          <span
            className="text-[10.5px] tabular-nums truncate max-w-[160px]"
            style={{ fontFamily: activeFontStack, color: 'var(--fp-text-3)' }}
          >
            Aa {isZh ? '专注当下 18:30' : 'Stay Focused 18:30'}
          </span>
        </div>

        {/* 5 Compact Single-Row Font Preset Pills */}
        <div className="grid grid-cols-5 gap-1">
          {RECOMMENDED_FONTS.map((font) => {
            const active = prefs.fontPreset === font.id;
            const shortLabel = COMPACT_FONT_LABELS[font.id];
            return (
              <button
                key={font.id}
                type="button"
                onClick={() => update({ fontPreset: font.id })}
                title={`${isZh ? font.nameZh : font.nameEn} — ${isZh ? font.descZh : font.descEn}`}
                className="rounded-xl px-1 py-1.5 text-center transition-all flex flex-col items-center gap-0.5"
                style={{
                  backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                  border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                }}
              >
                <span
                  className="text-[14px] font-semibold leading-tight"
                  style={{
                    fontFamily: font.stack,
                    color: active ? 'var(--fp-accent)' : 'var(--fp-text)',
                  }}
                >
                  Aa
                </span>
                <span
                  className="text-[9.5px] font-medium truncate w-full leading-tight"
                  style={{ color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
                >
                  {isZh ? shortLabel.zh : shortLabel.en}
                </span>
              </button>
            );
          })}
        </div>

        {/* Single-Row System Installed Font Selector */}
        <div
          className="pt-2 flex items-center gap-1.5"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <span className="text-[10.5px] shrink-0" style={{ color: 'var(--fp-text-2)' }}>
            {isZh ? '本机字体' : 'System'}
          </span>
          <select
            value={prefs.fontPreset === 'custom' ? prefs.customSystemFont : ''}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) {
                update({ fontPreset: 'apple', customSystemFont: '' });
              } else {
                update({ fontPreset: 'custom', customSystemFont: val });
              }
            }}
            className="flex-1 min-w-0 rounded-lg px-2 py-1 text-[10.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--fp-input-bg)',
              border: '1px solid var(--fp-border-strong)',
              color: 'var(--fp-text)',
            }}
          >
            <option value="">
              {isZh
                ? `使用上方预设（检测到 ${systemFonts.length} 款）`
                : `Use preset above (${systemFonts.length} found)`}
            </option>
            {systemFonts.map((f) => (
              <option key={f} value={f} style={{ fontFamily: `'${f}', sans-serif` }}>
                {f}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleScanLocalFonts()}
            className="inline-flex items-center justify-center rounded-lg p-1.5 shrink-0 transition-colors bg-[var(--fp-card-subtle)]"
            style={{
              color: 'var(--fp-text-2)',
              border: '1px solid var(--fp-border)',
            }}
            title={isZh ? '重新扫描本机已安装字体' : 'Rescan installed system fonts'}
          >
            <RefreshCw className={`w-3 h-3 ${scanningFonts ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Capsule Multi-Task Auto-Carousel Toggle */}
        <div
          className="pt-2 flex items-center justify-between gap-2"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <div>
            <div className="text-[11px] font-medium" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '多专注任务自动轮播' : 'Capsule Auto-Carousel'}
            </div>
            <div className="text-[9.5px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh
                ? '悬浮胶囊每 6 秒柔和切换多个专注事项（悬停暂停）'
                : 'Rotate multiple focused tasks every 6s (pauses on hover)'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.capsuleAutoCarousel}
            onClick={() => update({ capsuleAutoCarousel: !prefs.capsuleAutoCarousel })}
            className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
            style={{
              backgroundColor: prefs.capsuleAutoCarousel
                ? 'var(--fp-accent)'
                : 'var(--fp-border-strong)',
            }}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform shadow-sm ${
                prefs.capsuleAutoCarousel ? 'translate-x-[18px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>
      </section>
    </div>
  );
};
