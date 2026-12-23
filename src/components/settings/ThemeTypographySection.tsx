import React, { useEffect, useState } from 'react';
import { Check, Monitor, Moon, RefreshCw, Sun, Type } from 'lucide-react';
import {
  detectInstalledSystemFonts,
  loadAppearancePrefs,
  queryLocalSystemFonts,
  RECOMMENDED_FONTS,
  resolveActiveTheme,
  saveAppearancePrefs,
  subscribeAppearance,
  THEME_PRESETS,
  type AppearanceMode,
  type AppearancePrefs,
  type FontPresetOption,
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

  const activePresetObj =
    THEME_PRESETS.find((t) => t.id === prefs.preset) ?? THEME_PRESETS[0];
  const activeFontObj = RECOMMENDED_FONTS.find((f) => f.id === prefs.fontPreset);

  const activeFontStack =
    prefs.fontPreset === 'custom' && prefs.customSystemFont
      ? `'${prefs.customSystemFont}', sans-serif`
      : (RECOMMENDED_FONTS.find((f) => f.id === prefs.fontPreset)?.stack ??
        RECOMMENDED_FONTS[0].stack);

  return (
    <div className="space-y-2.5">
      {/* Appearance Mode + Circular Dual-Tone Theme Swatches */}
      <section className="space-y-2 rounded-xl fp-bento-card p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-xs" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '主题配色' : 'Theme'}
            </div>
            <div className="text-[11px] leading-snug truncate" style={{ color: 'var(--fp-text-3)' }}>
              {isZh
                ? `${activePresetObj.schemeZh} · ${activePresetObj.descZh}`
                : `${activePresetObj.schemeEn} · ${activePresetObj.descEn}`}
            </div>
          </div>
          <div
            className="inline-flex items-center gap-0.5 rounded-lg p-0.5 shrink-0 flex-nowrap"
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
                  className="inline-flex items-center justify-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-[background-color,border-color,color]"
                  style={{
                    backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                    color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <span className="shrink-0">{m.icon}</span>
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          {THEME_PRESETS.map((item) => {
            const active = prefs.preset === item.id;
            const sw = resolvedIsDark ? item.darkSwatch : item.lightSwatch;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => update({ preset: item.id })}
                title={`${isZh ? item.schemeZh : item.schemeEn} · ${isZh ? item.descZh : item.descEn}`}
                className="group rounded-xl px-2 py-2 text-center transition-[background-color,border-color,color] flex flex-col items-center gap-1.5 hover:bg-[var(--fp-card-subtle)]"
                style={{
                  backgroundColor: active ? 'var(--fp-accent-soft)' : 'transparent',
                  border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                }}
              >
                <span
                  className="relative w-8 h-8 rounded-full shrink-0 transition-transform group-hover:scale-105"
                  style={{
                    background: `linear-gradient(135deg, ${sw.bg} 0%, ${sw.bg} 54%, ${sw.accent} 54%, ${sw.accent} 100%)`,
                    boxShadow: active
                      ? `0 0 0 2px var(--fp-card), 0 0 0 3.5px ${sw.accent}`
                      : 'inset 0 0 0 1px rgba(128,128,128,0.28), 0 1px 2px rgba(0,0,0,0.06)',
                  }}
                >
                  <span
                    className="absolute left-1 top-1 w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: sw.card,
                      boxShadow: '0 0 0 0.5px rgba(128,128,128,0.22)',
                    }}
                  />
                  {active && (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center shadow-sm"
                      style={{
                        backgroundColor: sw.accent,
                        color: 'var(--text-on-brand)',
                        boxShadow: '0 0 0 1.5px var(--fp-card)',
                      }}
                    >
                      <Check className="w-2 h-2 stroke-[3]" />
                    </span>
                  )}
                </span>
                <div className="w-full min-w-0">
                  <div
                    className="text-[11px] font-semibold truncate leading-tight"
                    style={{ color: active ? 'var(--brand-text)' : 'var(--fp-text)' }}
                  >
                    {isZh ? item.nameZh : item.nameEn}
                  </div>
                  <div
                    className="text-[9.5px] truncate leading-tight mt-0.5"
                    style={{ color: 'var(--fp-text-3)' }}
                  >
                    {isZh ? item.schemeZh.replace(/^方案 [A-C] · /, '') : item.schemeEn.replace(/^Scheme [A-C] · /, '')}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Global Typography */}
      <section className="space-y-2 rounded-xl fp-bento-card p-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5" style={{ color: 'var(--fp-accent)' }} />
              <span className="font-medium text-xs" style={{ color: 'var(--fp-text)' }}>
                {isZh ? '全局字体' : 'Typography'}
              </span>
            </div>
            <div className="text-[11px] leading-snug" style={{ color: 'var(--fp-text-3)' }}>
              {prefs.fontPreset === 'custom' && prefs.customSystemFont
                ? isZh
                  ? `当前使用本机字体：${prefs.customSystemFont}`
                  : `Using system font: ${prefs.customSystemFont}`
                : activeFontObj
                  ? isZh
                    ? activeFontObj.descZh
                    : activeFontObj.descEn
                  : ''}
            </div>
          </div>
          <span
            className="text-[10.5px] tabular-nums truncate max-w-[160px]"
            style={{ fontFamily: activeFontStack, color: 'var(--fp-text-3)' }}
          >
            Aa {isZh ? '专注当下 18:30' : 'Stay Focused 18:30'}
          </span>
        </div>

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
                className="rounded-xl px-1 py-1.5 text-center transition-[background-color,border-color,color] flex flex-col items-center gap-0.5"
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
                ? `使用上方预设（${systemFonts.length} 款）`
                : `Use preset above (${systemFonts.length})`}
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
            title={isZh ? '重新扫描本机字体' : 'Rescan system fonts'}
          >
            <RefreshCw className={`w-3 h-3 ${scanningFonts ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>
    </div>
  );
};
