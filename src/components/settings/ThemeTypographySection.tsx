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
  type ThemeOption,
} from '../../lib/appearance';
import type { ResolvedLocale } from '../../lib/i18n';

interface ThemeTypographySectionProps {
  locale: ResolvedLocale;
}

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

  const renderSwatchGrid = <T extends ThemeOption>(
    items: T[],
    selectedId: string,
    onSelect: (id: T['id']) => void,
  ) => (
    <div className="grid grid-cols-2 gap-1.5">
      {items.map((item) => {
        const active = selectedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className="rounded-xl p-2 text-left transition-all flex items-center gap-2"
            style={{
              backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
              border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
            }}
          >
            {/* Mini Bento Swatch */}
            <span
              className="w-8 h-8 rounded-lg shrink-0 relative overflow-hidden flex items-center justify-center shadow-sm"
              style={{
                backgroundColor: item.bg,
                border: '1px solid rgba(128,128,128,0.22)',
              }}
            >
              <span
                className="w-5 h-3.5 rounded-[4px] flex items-center justify-center"
                style={{ backgroundColor: item.card }}
              >
                <span
                  className="w-2.5 h-1 rounded-full"
                  style={{ backgroundColor: item.accent }}
                />
              </span>
              {active && (
                <span
                  className="absolute right-0.5 bottom-0.5 w-3 h-3 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: item.accent, color: '#fff' }}
                >
                  <Check className="w-2 h-2" />
                </span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div
                className="text-[11px] font-medium truncate"
                style={{ color: 'var(--fp-text)' }}
              >
                {isZh ? item.nameZh : item.nameEn}
              </div>
              <div
                className="text-[9.5px] truncate"
                style={{ color: 'var(--fp-text-3)' }}
              >
                {isZh ? item.descZh : item.descEn}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Appearance Mode + Preferred Light / Dark Themes */}
      <section className="space-y-3 rounded-2xl fp-bento-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-medium text-xs" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '外观模式与配色' : 'Appearance & Theme'}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh
                ? '点选亮/暗主题将自动切换对应模式，也可随时切回「跟随系统」'
                : 'Picking a light or dark theme switches mode automatically; System follows OS'}
            </div>
          </div>
        </div>

        <div
          className="grid grid-cols-3 gap-1 rounded-xl p-1"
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
                className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-all"
                style={{
                  backgroundColor: active ? 'var(--fp-card)' : 'transparent',
                  color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)',
                  boxShadow: active ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Preferred Light Theme (4 options) */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--fp-text-2)' }}>
              <Sun className="w-3 h-3" style={{ color: 'var(--fp-amber)' }} />
              {isZh ? '偏好亮色风格' : 'Preferred Light Theme'}
            </span>
          </div>
          {renderSwatchGrid(
            LIGHT_THEMES,
            !resolvedIsDark ? prefs.preferredLight : '',
            (id) => update({ preferredLight: id, mode: 'light' }),
          )}
        </div>

        {/* Preferred Dark Theme (4 options) */}
        <div className="space-y-1.5 pt-1" style={{ borderTop: '1px solid var(--fp-border)' }}>
          <div className="flex items-center justify-between text-[10.5px] pt-1">
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--fp-text-2)' }}>
              <Moon className="w-3 h-3" style={{ color: 'var(--fp-indigo)' }} />
              {isZh ? '偏好暗色风格' : 'Preferred Dark Theme'}
            </span>
          </div>
          {renderSwatchGrid(
            DARK_THEMES,
            resolvedIsDark ? prefs.preferredDark : '',
            (id) => update({ preferredDark: id, mode: 'dark' }),
          )}
        </div>
      </section>

      {/* Global Typography Section */}
      <section className="space-y-2.5 rounded-2xl fp-bento-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5" style={{ color: 'var(--fp-accent)' }} />
            <span className="font-medium text-xs" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '全局字体' : 'Typography'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleScanLocalFonts()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] transition-colors bg-[var(--fp-card-subtle)]"
            style={{ color: 'var(--fp-text-2)' }}
            title={isZh ? '扫描系统已安装字体' : 'Scan installed system fonts'}
          >
            <RefreshCw className={`w-2.5 h-2.5 ${scanningFonts ? 'animate-spin' : ''}`} />
            {isZh ? '扫描本机字体' : 'Scan Fonts'}
          </button>
        </div>

        {/* 5 Cross-Platform Recommended Font Cards with Live Preview */}
        <div className="grid grid-cols-2 gap-1.5">
          {RECOMMENDED_FONTS.map((font, idx) => {
            const active = prefs.fontPreset === font.id;
            return (
              <button
                key={font.id}
                type="button"
                onClick={() => update({ fontPreset: font.id })}
                className={`rounded-xl p-2 text-left transition-all space-y-0.5 ${
                  idx === 0 ? 'col-span-2' : ''
                }`}
                style={{
                  backgroundColor: active ? 'var(--fp-accent-soft)' : 'var(--fp-card-subtle)',
                  border: `1px solid ${active ? 'var(--fp-accent-border)' : 'var(--fp-border)'}`,
                }}
              >
                <div
                  className="text-[13px] font-semibold tabular-nums truncate"
                  style={{ fontFamily: font.stack, color: 'var(--fp-text)' }}
                >
                  Aa 专注当下 18:30
                </div>
                <div
                  className="text-[10.5px] font-medium truncate"
                  style={{ color: active ? 'var(--fp-accent)' : 'var(--fp-text-2)' }}
                >
                  {isZh ? font.nameZh : font.nameEn}
                </div>
                <div className="text-[9.5px] truncate" style={{ color: 'var(--fp-text-3)' }}>
                  {isZh ? font.descZh : font.descEn}
                </div>
              </button>
            );
          })}
        </div>

        {/* System Installed Font Selector */}
        <div
          className="pt-2 space-y-1.5"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <div className="flex items-center justify-between text-[10.5px]">
            <span style={{ color: 'var(--fp-text-2)' }}>
              {isZh ? '系统已安装字体' : 'System Installed Font'}
            </span>
            <span className="font-mono text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {systemFonts.length} {isZh ? '款可用' : 'available'}
            </span>
          </div>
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
            className="w-full rounded-xl px-2.5 py-1.5 text-[11px] focus:outline-none"
            style={{
              backgroundColor: 'var(--fp-input-bg)',
              border: '1px solid var(--fp-border-strong)',
              color: 'var(--fp-text)',
            }}
          >
            <option value="">
              {isZh ? '— 使用上方推荐字体预设 —' : '— Use Recommended Preset Above —'}
            </option>
            {systemFonts.map((f) => (
              <option key={f} value={f} style={{ fontFamily: `'${f}', sans-serif` }}>
                {f}
              </option>
            ))}
          </select>
        </div>

        {/* Capsule Multi-Task Auto-Carousel Toggle */}
        <div
          className="pt-2 flex items-center justify-between gap-2"
          style={{ borderTop: '1px solid var(--fp-border)' }}
        >
          <div>
            <div className="text-[11.5px]" style={{ color: 'var(--fp-text)' }}>
              {isZh ? '多专注任务自动轮播' : 'Capsule Auto-Carousel'}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--fp-text-3)' }}>
              {isZh
                ? '悬浮胶囊每 6 秒柔和切换多个专注事项（悬停暂停）'
                : 'Gently rotate multiple focused tasks every 6s (pauses on hover)'}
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
