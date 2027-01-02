export type AppearanceMode = 'system' | 'light' | 'dark';
export type PriorityDisplayStyle = 'code';

export type PresetId = 'celadon' | 'mist' | 'neon';
export type ResolvedThemeMode = 'light' | 'dark';

// Legacy aliases retained for automatic migration from pre-v0.3 preferences
export type LightThemeId =
  | 'apple-light'
  | 'silver-mist'
  | 'warm-paper'
  | 'celadon-light';

export type DarkThemeId = 'graphite' | 'apple-dark' | 'obsidian' | 'forest';

export type ThemeId = PresetId | LightThemeId | DarkThemeId;

export interface ThemePresetOption {
  id: PresetId;
  nameZh: string;
  nameEn: string;
  schemeZh: string;
  schemeEn: string;
  descZh: string;
  descEn: string;
  capsuleStyle: CapsuleShaderStyle;
  lightSwatch: { bg: string; card: string; accent: string };
  darkSwatch: { bg: string; card: string; accent: string };
}

export const THEME_PRESETS: ThemePresetOption[] = [
  {
    id: 'celadon',
    nameZh: '青瓷折射',
    nameEn: 'Celadon Refraction',
    schemeZh: '方案 A · 宋瓷青雾',
    schemeEn: 'Scheme A · Song Celadon',
    descZh: '品牌旗舰默认态，东方清透水波，全场景通吃',
    descEn: 'Flagship serene celadon mist for all-day focus',
    capsuleStyle: 'jade',
    lightSwatch: { bg: '#F4F9F9', card: '#FCFEFE', accent: '#176969' },
    darkSwatch: { bg: '#0E1516', card: '#161E1F', accent: '#66C6BD' },
  },
  {
    id: 'mist',
    nameZh: '晨雾柔玻',
    nameEn: 'Morning Mist',
    schemeZh: '方案 C · 手账素笺',
    schemeEn: 'Scheme C · Warm Paper',
    descZh: '宣纸暖白 / 浓缩咖啡暖炭，极致治愈与 ADHD 友好',
    descEn: 'Warm rice paper & espresso charcoal for gentle clarity',
    capsuleStyle: 'mercury',
    lightSwatch: { bg: '#F6F4EF', card: '#FCFBF8', accent: '#1E564E' },
    darkSwatch: { bg: '#171410', card: '#201D19', accent: '#7BC3B0' },
  },
  {
    id: 'neon',
    nameZh: '流体霓光',
    nameEn: 'Fluid Neon',
    schemeZh: '方案 B · 黑曜极客',
    schemeEn: 'Scheme B · Obsidian Geek',
    descZh: '建筑冷岩灰 + 鸢尾蓝 + 薄荷绿 AI 专属信号色',
    descEn: 'Architectural slate, iris blue & mint AI signal',
    capsuleStyle: 'aurora',
    lightSwatch: { bg: '#F7F8FA', card: '#FDFEFE', accent: '#2457AA' },
    darkSwatch: { bg: '#0F1216', card: '#181B20', accent: '#3F6CC3' },
  },
];

export function presetToCapsuleStyle(preset: PresetId): CapsuleShaderStyle {
  if (preset === 'mist') return 'mercury';
  if (preset === 'neon') return 'aurora';
  return 'jade';
}

export function migrateLegacyPreset(
  preset?: string | null,
  preferredLight?: string | null,
  preferredDark?: string | null,
  capsuleStyle?: string | null,
): PresetId {
  if (preset === 'celadon' || preset === 'mist' || preset === 'neon') {
    return preset;
  }
  const probe = preferredDark || preferredLight || '';
  if (probe === 'warm-paper' || probe === 'apple-light' || probe === 'graphite') {
    return 'mist';
  }
  if (probe === 'silver-mist' || probe === 'apple-dark' || probe === 'obsidian') {
    return 'neon';
  }
  if (probe === 'celadon-light' || probe === 'forest') {
    return 'celadon';
  }
  if (capsuleStyle === 'mercury') return 'mist';
  if (capsuleStyle === 'aurora' || capsuleStyle === 'nebula') return 'neon';
  return 'celadon';
}

export type FontPresetId = 'apple' | 'modern' | 'humanist' | 'serif' | 'mono' | 'custom';
export type PetDisplayMode = 'off' | 'capsule' | 'panel' | 'both';
export type PetVariantId = 'dewdrop' | 'cat' | 'otter';
export type PetDailyGoalMin = 60 | 120 | 180;
export const PET_DAILY_GOAL_OPTIONS: readonly PetDailyGoalMin[] = [60, 120, 180];
export type PetSize = 'sm' | 'md' | 'lg';
export type PetActivityLevel = 'quiet' | 'lively' | 'roam';
export type PetBubbleFrequency = 'off' | 'low' | 'normal';
export type PetAccessoryId = 'none' | 'leaf_hat' | 'scarf' | 'night_lamp';
export type PetMood =
  | 'idle'
  | 'focusing'
  | 'paused'
  | 'overdue'
  | 'ai_waiting'
  | 'celebrating'
  | 'reminder'
  | 'sleepy'
  | 'petted'
  | 'feeding';

export interface PetAccessoryOption {
  id: PetAccessoryId;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  requiredRipples: number;
}

export const PET_ACCESSORIES: PetAccessoryOption[] = [
  {
    id: 'none',
    nameZh: '素颜轻装',
    nameEn: 'Natural',
    descZh: '清爽默认形态',
    descEn: 'Clean default look',
    requiredRipples: 0,
  },
  {
    id: 'leaf_hat',
    nameZh: '嫩叶小帽',
    nameEn: 'Sprout Hat',
    descZh: '累计 5 涟漪解锁',
    descEn: 'Unlocks at 5 ripples',
    requiredRipples: 5,
  },
  {
    id: 'scarf',
    nameZh: '暖云围巾',
    nameEn: 'Cozy Scarf',
    descZh: '累计 15 涟漪解锁',
    descEn: 'Unlocks at 15 ripples',
    requiredRipples: 15,
  },
  {
    id: 'night_lamp',
    nameZh: '夜行小提灯',
    nameEn: 'Night Lantern',
    descZh: '累计 30 涟漪解锁',
    descEn: 'Unlocks at 30 ripples',
    requiredRipples: 30,
  },
];

export interface PetVariantOption {
  id: PetVariantId;
  nameZh: string;
  nameEn: string;
  styleZh: string;
  styleEn: string;
}

export const PET_VARIANTS: PetVariantOption[] = [
  {
    id: 'dewdrop',
    nameZh: '青团',
    nameEn: 'Pip',
    styleZh: '青瓷小肥啾',
    styleEn: 'Celadon Tit',
  },
  {
    id: 'cat',
    nameZh: '团子',
    nameEn: 'Mochi',
    styleZh: '暖系小猫',
    styleEn: 'Cozy Cat',
  },
  {
    id: 'otter',
    nameZh: '阿獭',
    nameEn: 'Pip',
    styleZh: '复古像素',
    styleEn: 'Pixel Art',
  },
];


export type CapsuleShaderStyle = 'jade' | 'mercury' | 'aurora' | 'nebula';

export interface CapsuleShaderStyleOption {
  id: CapsuleShaderStyle;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
}

export const CAPSULE_SHADER_STYLES: CapsuleShaderStyleOption[] = [
  {
    id: 'jade',
    nameZh: '液态翡翠',
    nameEn: 'Liquid Jade',
    descZh: '深邃双层焦散 + 玻璃倒角折射',
    descEn: 'Volumetric caustics with beveled glass refraction',
  },
  {
    id: 'mercury',
    nameZh: '液态钛金',
    nameEn: 'Liquid Mercury',
    descZh: '拉丝镜面流纹 + 锐利菲涅耳金属棱光',
    descEn: 'Brushed mirror flow with sharp metallic Fresnel rim',
  },
  {
    id: 'aurora',
    nameZh: '丝绸极光',
    nameEn: 'Aurora Silk',
    descZh: '多层柔光极光幕缓慢流淌',
    descEn: 'Soft multi-band silk aurora drifting gently',
  },
  {
    id: 'nebula',
    nameZh: '深海星云',
    nameEn: 'Bioluminescent',
    descZh: '微流场浮游荧光星尘，随光标聚散',
    descEn: 'Bioluminescent micro-stardust responding to cursor',
  },
];

export interface AppearancePrefs {
  mode: AppearanceMode;
  preset: PresetId;
  preferredLight: LightThemeId;
  preferredDark: DarkThemeId;
  fontPreset: FontPresetId;
  customSystemFont: string;
  capsuleAutoCarousel: boolean;
  petMode: PetDisplayMode;
  petVariant: PetVariantId;
  petSize: PetSize;
  petActivity: PetActivityLevel;
  petBubbleFrequency?: PetBubbleFrequency;
  petFollowDnd?: boolean;
  petAutoRotate: boolean;
  petName: string;
  petNames?: Partial<Record<PetVariantId, string>>;
  petAccessory: PetAccessoryId;
  petRippleEnergy: number;
  petDailyGoalMin?: PetDailyGoalMin;
  reduceMotion: boolean;
  capsuleTimelineEnabled: boolean;
  capsuleDndBarrierEnabled: boolean;
  capsuleDndAutoFullscreen: boolean;
  capturePlacementPreview: boolean;
  captureDisambiguation: boolean;
  captureConflictLoadSuggest: boolean;
  capsuleStyle: CapsuleShaderStyle;
  capsuleTiltEnabled: boolean;
  capsuleSoundReactive: boolean;
}

export interface ThemeOption<T extends ThemeId = ThemeId> {
  id: T;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  bg: string;
  card: string;
  accent: string;
  mode: 'light' | 'dark';
}

export interface FontPresetOption {
  id: Exclude<FontPresetId, 'custom'>;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  stack: string;
  displayStack: string;
}

export const LIGHT_THEMES: ThemeOption<LightThemeId>[] = [
  {
    id: 'apple-light',
    nameZh: '暖瓷白',
    nameEn: 'Warm Porcelain',
    descZh: '柔和暖白纸感，极细发丝描边',
    descEn: 'Warm porcelain with hairline borders',
    bg: '#F3F2EE',
    card: '#FFFFFF',
    accent: '#2563EB',
    mode: 'light',
  },
  {
    id: 'silver-mist',
    nameZh: '清露银霜',
    nameEn: 'Silver Mist',
    descZh: 'Apple 极简银灰，通透清冷',
    descEn: 'Minimalist Apple silver frost',
    bg: '#F1F4F8',
    card: '#FFFFFF',
    accent: '#0071E3',
    mode: 'light',
  },
  {
    id: 'warm-paper',
    nameZh: '宣纸米白',
    nameEn: 'Warm Paper',
    descZh: '护眼羊皮米色，配墨青强调',
    descEn: 'Eye-friendly warm paper & teal',
    bg: '#F5F1E8',
    card: '#FFFDF8',
    accent: '#0F766E',
    mode: 'light',
  },
  {
    id: 'celadon-light',
    nameZh: '晨雾青瓷',
    nameEn: 'Celadon Mist',
    descZh: '淡雅雨后青灰，沉静舒缓',
    descEn: 'Serene morning celadon mist',
    bg: '#EDF3F1',
    card: '#FAFCFB',
    accent: '#0D9488',
    mode: 'light',
  },
];

export const DARK_THEMES: ThemeOption<DarkThemeId>[] = [
  {
    id: 'graphite',
    nameZh: '石墨暖灰',
    nameEn: 'Warm Graphite',
    descZh: '低对比度暖石墨，久看不累',
    descEn: 'Soft warm graphite for long focus',
    bg: '#18181B',
    card: '#242429',
    accent: '#60A5FA',
    mode: 'dark',
  },
  {
    id: 'apple-dark',
    nameZh: '深空钛',
    nameEn: 'Space Titanium',
    descZh: '深邃钛黑玻璃，纯粹高质感',
    descEn: 'Deep titanium glass contrast',
    bg: '#0C0D10',
    card: '#18191F',
    accent: '#0A84FF',
    mode: 'dark',
  },
  {
    id: 'obsidian',
    nameZh: '极夜冰川',
    nameEn: 'Glacier Night',
    descZh: '静谧深蓝夜幕，冰蓝微光',
    descEn: 'Calm deep midnight & glacier blue',
    bg: '#13161C',
    card: '#1D222C',
    accent: '#38BDF8',
    mode: 'dark',
  },
  {
    id: 'forest',
    nameZh: '松烟墨绿',
    nameEn: 'Pine Ink',
    descZh: '暗调松林墨绿，自然疗愈',
    descEn: 'Muted deep forest & soft jade',
    bg: '#111918',
    card: '#192422',
    accent: '#2DD4BF',
    mode: 'dark',
  },
];

export const RECOMMENDED_FONTS: FontPresetOption[] = [
  {
    id: 'apple',
    nameZh: '系统原生 · 双端适配',
    nameEn: 'System Native',
    descZh: 'macOS SF Pro 苹方 / Win Segoe UI 雅黑 UI',
    descEn: 'SF Pro & PingFang / Segoe UI Variable & YaHei UI',
    stack:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Hiragino Sans GB', system-ui, sans-serif",
    displayStack:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', system-ui, sans-serif",
  },
  {
    id: 'modern',
    nameZh: '现代几何 · 极简',
    nameEn: 'Modern Geometric',
    descZh: 'Inter / 鸿蒙黑体 / 思源黑体',
    descEn: 'Inter / HarmonyOS Sans / Noto Sans SC',
    stack:
      "'Inter', 'Instrument Sans', 'SF Pro Text', 'HarmonyOS Sans SC', 'MiSans', 'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    displayStack:
      "'Inter', 'Instrument Sans', 'HarmonyOS Sans SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'humanist',
    nameZh: '温润人文 · 舒缓',
    nameEn: 'Warm Humanist',
    descZh: 'Avenir / 霞鹜文楷 / 冬青黑体',
    descEn: 'Avenir Next / LXGW WenKai / Hiragino',
    stack:
      "'Avenir Next', 'Segoe UI Variable', 'LXGW WenKai', 'Hiragino Sans GB', 'HarmonyOS Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    displayStack:
      "'Avenir Next', 'LXGW WenKai', 'Hiragino Sans GB', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'serif',
    nameZh: '沉静衬线 · 书卷',
    nameEn: 'Editorial Serif',
    descZh: 'New York 宋体 / Georgia 思源宋体',
    descEn: 'New York & Songti / Georgia & Source Han Serif',
    stack:
      "'New York', 'Iowan Old Style', Georgia, 'Songti SC', 'Source Han Serif SC', 'Noto Serif SC', 'STSong', 'Microsoft YaHei UI', serif",
    displayStack:
      "'New York', Georgia, 'Songti SC', 'Source Han Serif SC', 'Noto Serif SC', 'Microsoft YaHei UI', serif",
  },
  {
    id: 'mono',
    nameZh: '极客等宽 · Mono',
    nameEn: 'Developer Mono',
    descZh: 'SF Mono / Cascadia Code / JetBrains',
    descEn: 'SF Mono / Cascadia Code / JetBrains Mono',
    stack:
      "'SF Mono', 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, ui-monospace, 'PingFang SC', 'Microsoft YaHei UI', monospace",
    displayStack:
      "'SF Mono', 'Cascadia Code', 'JetBrains Mono', Consolas, ui-monospace, 'PingFang SC', 'Microsoft YaHei UI', monospace",
  },
];

const STORAGE_KEY = 'floatplan_appearance_prefs_v1';
const EVENT_NAME = 'floatplan-appearance-updated';

const FP_PRESET_KEY = 'fp-preset';
const FP_THEME_KEY = 'fp-theme';

export const DEFAULT_APPEARANCE_PREFS: AppearancePrefs = {
  mode: 'system',
  preset: 'celadon',
  preferredLight: 'celadon-light',
  preferredDark: 'forest',
  fontPreset: 'apple',
  customSystemFont: '',
  capsuleAutoCarousel: true,
  petMode: 'off',
  petVariant: 'dewdrop',
  petSize: 'md',
  petActivity: 'quiet',
  petBubbleFrequency: 'low',
  petFollowDnd: true,
  petAutoRotate: false,
  petName: '',
  petNames: {},
  petAccessory: 'none',
  petRippleEnergy: 0,
  petDailyGoalMin: 120,
  reduceMotion: false,
  capsuleTimelineEnabled: true,
  capsuleDndBarrierEnabled: true,
  capsuleDndAutoFullscreen: false,
  capturePlacementPreview: true,
  captureDisambiguation: true,
  captureConflictLoadSuggest: true,
  capsuleStyle: 'jade',
  capsuleTiltEnabled: true,
  capsuleSoundReactive: true,
};

export function normalizePetDailyGoalMin(value: unknown): PetDailyGoalMin {
  return value === 60 || value === 120 || value === 180 ? value : 120;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const PET_STATIC_MIGRATED_KEY = 'floatplan_pet_static_v3_migrated';

export function loadAppearancePrefs(): AppearancePrefs {
  try {
    const storedPreset = localStorage.getItem(FP_PRESET_KEY);
    const storedTheme = localStorage.getItem(FP_THEME_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const preset = migrateLegacyPreset(storedPreset);
      const mode: AppearanceMode =
        storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : DEFAULT_APPEARANCE_PREFS.mode;
      return {
        ...DEFAULT_APPEARANCE_PREFS,
        preset,
        mode,
        capsuleStyle: presetToCapsuleStyle(preset),
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
    const rawPetMode = parsed.petMode ?? DEFAULT_APPEARANCE_PREFS.petMode;
    // v0.3.0: pets are strictly static inside Drawer & editorial spots (never on Pure Capsule)
    const normalizedPetMode: PetDisplayMode =
      rawPetMode === 'off' || rawPetMode === 'capsule' ? 'off' : 'panel';
    const petActivity: PetActivityLevel = 'quiet';
    const petDailyGoalMin = normalizePetDailyGoalMin(parsed.petDailyGoalMin);
    if (localStorage.getItem(PET_STATIC_MIGRATED_KEY) !== '1') {
      localStorage.setItem(PET_STATIC_MIGRATED_KEY, '1');
      if (parsed.petMode === 'both' || parsed.petActivity !== 'quiet') {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...DEFAULT_APPEARANCE_PREFS,
            ...parsed,
            petMode: normalizedPetMode,
            petActivity,
            petDailyGoalMin,
          }),
        );
      }
    }
    const preset = migrateLegacyPreset(
      parsed.preset ?? storedPreset,
      parsed.preferredLight,
      parsed.preferredDark,
      parsed.capsuleStyle,
    );
    const mode: AppearanceMode =
      parsed.mode ?? (storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : DEFAULT_APPEARANCE_PREFS.mode);
    return {
      ...DEFAULT_APPEARANCE_PREFS,
      ...parsed,
      preset,
      mode,
      capsuleStyle: presetToCapsuleStyle(preset),
      petMode: normalizedPetMode,
      petActivity,
      petDailyGoalMin,
    };
  } catch {
    return { ...DEFAULT_APPEARANCE_PREFS };
  }
}

export function saveAppearancePrefs(patch: Partial<AppearancePrefs>): AppearancePrefs {
  const current = loadAppearancePrefs();
  const mergedNames: Partial<Record<PetVariantId, string>> = {
    ...(current.petNames ?? {}),
    ...(patch.petNames ?? {}),
  };
  const nextVariant = patch.petVariant ?? current.petVariant;
  // Migrate legacy single petName onto the previous variant once if petNames was empty
  if (
    Object.keys(mergedNames).length === 0 &&
    current.petName &&
    patch.petName === undefined &&
    patch.petVariant !== undefined &&
    patch.petVariant !== current.petVariant
  ) {
    mergedNames[current.petVariant] = current.petName;
  }
  if (patch.petName !== undefined && patch.petNames === undefined) {
    mergedNames[nextVariant] = patch.petName;
  }
  const resolvedActiveName =
    patch.petName !== undefined
      ? patch.petName
      : Object.prototype.hasOwnProperty.call(mergedNames, nextVariant)
        ? (mergedNames[nextVariant] ?? '')
        : patch.petVariant !== undefined && patch.petVariant !== current.petVariant
          ? ''
          : (current.petName ?? '');

  const nextPreset: PresetId = patch.preset
    ? migrateLegacyPreset(patch.preset)
    : patch.capsuleStyle
      ? migrateLegacyPreset(undefined, undefined, undefined, patch.capsuleStyle)
      : migrateLegacyPreset(current.preset, current.preferredLight, current.preferredDark, current.capsuleStyle);

  const nextDailyGoalMin = normalizePetDailyGoalMin(
    patch.petDailyGoalMin !== undefined ? patch.petDailyGoalMin : current.petDailyGoalMin,
  );

  const next: AppearancePrefs = {
    ...current,
    ...patch,
    preset: nextPreset,
    capsuleStyle: presetToCapsuleStyle(nextPreset),
    petNames: mergedNames,
    petName: resolvedActiveName,
    petDailyGoalMin: nextDailyGoalMin,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(FP_PRESET_KEY, next.preset);
    if (next.mode === 'light' || next.mode === 'dark') {
      localStorage.setItem(FP_THEME_KEY, next.mode);
    } else {
      localStorage.removeItem(FP_THEME_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
  applyAppearanceToDom(next);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppearancePrefs>(EVENT_NAME, { detail: next }));
  }
  return next;
}


export function resetAppearancePrefs(): AppearancePrefs {
  const next: AppearancePrefs = { ...DEFAULT_APPEARANCE_PREFS };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(FP_PRESET_KEY, next.preset);
    localStorage.removeItem(FP_THEME_KEY);
  } catch {
    // Ignore storage quota errors
  }
  applyAppearanceToDom(next);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppearancePrefs>(EVENT_NAME, { detail: next }));
  }
  return next;
}

export function resolveActiveTheme(
  prefs: AppearancePrefs,
  systemIsDark: boolean = getSystemPrefersDark(),
): { themeId: PresetId; preset: PresetId; resolvedTheme: ResolvedThemeMode; isDark: boolean } {
  const isDark = prefs.mode === 'dark' || (prefs.mode === 'system' && systemIsDark);
  const preset = migrateLegacyPreset(
    prefs.preset,
    prefs.preferredLight,
    prefs.preferredDark,
    prefs.capsuleStyle,
  );
  return {
    themeId: preset,
    preset,
    resolvedTheme: isDark ? 'dark' : 'light',
    isDark,
  };
}

export function resolveFontStacks(prefs: AppearancePrefs): {
  sans: string;
  display: string;
} {
  if (prefs.fontPreset === 'custom' && prefs.customSystemFont.trim()) {
    const quoted = `'${prefs.customSystemFont.trim().replace(/'/g, '')}'`;
    const fallback = RECOMMENDED_FONTS[0].stack;
    return {
      sans: `${quoted}, ${fallback}`,
      display: `${quoted}, ${RECOMMENDED_FONTS[0].displayStack}`,
    };
  }
  const found =
    RECOMMENDED_FONTS.find((f) => f.id === prefs.fontPreset) ?? RECOMMENDED_FONTS[0];
  return {
    sans: found.stack,
    display: found.displayStack,
  };
}

export function applyAppearanceToDom(prefs: AppearancePrefs): {
  themeId: PresetId;
  preset: PresetId;
  resolvedTheme: ResolvedThemeMode;
  isDark: boolean;
} {
  const resolved = resolveActiveTheme(prefs);
  if (typeof document === 'undefined') return resolved;
  const root = document.documentElement;
  root.setAttribute('data-preset', resolved.preset);
  root.setAttribute('data-theme', resolved.resolvedTheme);
  root.setAttribute('data-theme-mode', resolved.resolvedTheme);
  root.setAttribute('data-font', prefs.fontPreset);
  root.setAttribute('data-reduce-motion', prefs.reduceMotion ? 'true' : 'false');
  root.dataset.capsuleStyle = presetToCapsuleStyle(resolved.preset);
  root.style.colorScheme = resolved.resolvedTheme;

  const stacks = resolveFontStacks(prefs);
  root.style.setProperty('--fp-font-sans', stacks.sans);
  root.style.setProperty('--fp-font-display', stacks.display);
  return resolved;
}

export function subscribeAppearance(
  onChange: (prefs: AppearancePrefs, resolved: { themeId: ThemeId; isDark: boolean }) => void,
): () => void {
  const emit = () => {
    const prefs = loadAppearancePrefs();
    const resolved = applyAppearanceToDom(prefs);
    onChange(prefs, resolved);
  };

  emit();

  const mq =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === FP_PRESET_KEY || e.key === FP_THEME_KEY) emit();
  };

  window.addEventListener(EVENT_NAME, emit);
  window.addEventListener('storage', handleStorage);
  mq?.addEventListener('change', emit);

  return () => {
    window.removeEventListener(EVENT_NAME, emit);
    window.removeEventListener('storage', handleStorage);
    mq?.removeEventListener('change', emit);
  };
}

const CANDIDATE_SYSTEM_FONTS = [
  // macOS Native
  'PingFang SC',
  'Hiragino Sans GB',
  'SF Pro Text',
  'SF Pro Display',
  'SF Mono',
  'New York',
  'Songti SC',
  'Kaiti SC',
  'Heiti SC',
  'Avenir Next',
  'Helvetica Neue',
  'Menlo',
  // Windows Native
  'Segoe UI Variable',
  'Segoe UI',
  'Microsoft YaHei UI',
  'Microsoft YaHei',
  'Cascadia Code',
  'Cascadia Mono',
  'Consolas',
  'DengXian',
  'FangSong',
  // Cross-Platform Popular CJK & Dev Fonts
  'HarmonyOS Sans SC',
  'MiSans',
  'Noto Sans SC',
  'Noto Serif SC',
  'Source Han Sans SC',
  'Source Han Serif SC',
  'Sarasa Gothic SC',
  'LXGW WenKai',
  'Inter',
  'JetBrains Mono',
  'Fira Code',
  'Georgia',
];

export function detectInstalledSystemFonts(): string[] {
  if (typeof document === 'undefined') return [];
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    const testStr = 'mmmmmmmmmmlli专注123';
    const baseFonts = ['monospace', 'sans-serif', 'serif'] as const;
    const baseWidths: Record<string, number> = {};
    for (const base of baseFonts) {
      ctx.font = `36px ${base}`;
      baseWidths[base] = ctx.measureText(testStr).width;
    }

    const installed: string[] = [];
    for (const font of CANDIDATE_SYSTEM_FONTS) {
      let matched = false;
      for (const base of baseFonts) {
        ctx.font = `36px '${font}', ${base}`;
        if (Math.abs(ctx.measureText(testStr).width - baseWidths[base]) > 0.4) {
          matched = true;
          break;
        }
      }
      if (matched) installed.push(font);
    }
    return installed;
  } catch {
    return [];
  }
}

export async function queryLocalSystemFonts(): Promise<string[]> {
  try {
    const win = window as unknown as {
      queryLocalFonts?: () => Promise<Array<{ family?: string }>>;
    };
    if (typeof win.queryLocalFonts === 'function') {
      const list = await win.queryLocalFonts();
      const set = new Set<string>();
      for (const item of list) {
        if (item.family) set.add(item.family);
      }
      if (set.size > 0) {
        return Array.from(set).sort((a, b) => a.localeCompare(b));
      }
    }
  } catch {
    // Permission denied or unsupported — fallback to canvas probe
  }
  return detectInstalledSystemFonts();
}

export function shouldShowFocusState(
  task: {
    focusState?: string;
    attentionMessage?: string | null;
    sourceApp?: string | null;
    sourceBundleId?: string | null;
    sourceWindowTitle?: string | null;
    sourcePid?: number | null;
    sourceCwd?: string | null;
  },
  showAll = false,
): boolean {
  if (showAll) return true;
  if (task.focusState && task.focusState !== 'focusing') return true;
  if (task.attentionMessage) return true;
  const externalSourceApp =
    task.sourceApp && task.sourceApp !== 'onboarding' ? task.sourceApp : null;
  return Boolean(
    externalSourceApp ||
      task.sourceBundleId ||
      task.sourceWindowTitle ||
      task.sourcePid ||
      task.sourceCwd,
  );
}

export interface PriorityOptionMeta {
  value: 'P0' | 'P1' | 'P2' | 'P3';
  label: string;
  short: string;
}

export function getPriorityOptions(
  _style: PriorityDisplayStyle = 'code',
  locale: 'zh-CN' | 'en' = 'zh-CN',
): PriorityOptionMeta[] {
  const isZh = locale === 'zh-CN';
  return [
    { value: 'P0', label: isZh ? 'P0 重要紧急' : 'P0 Do First', short: 'P0' },
    { value: 'P1', label: isZh ? 'P1 重要不紧急' : 'P1 Schedule', short: 'P1' },
    { value: 'P2', label: isZh ? 'P2 紧急不重要' : 'P2 Delegate', short: 'P2' },
    { value: 'P3', label: isZh ? 'P3 不重要不紧急' : 'P3 Later', short: 'P3' },
  ];
}

export function formatPriorityBadge(
  priority: 'P0' | 'P1' | 'P2' | 'P3',
  _style: PriorityDisplayStyle = 'code',
  _locale: 'zh-CN' | 'en' = 'zh-CN',
): string {
  return priority;
}

export function isPrioritySelected(
  current: 'P0' | 'P1' | 'P2' | 'P3',
  option: 'P0' | 'P1' | 'P2' | 'P3',
  _style: PriorityDisplayStyle = 'code',
): boolean {
  return current === option;
}

// ==================== COMPANION PET HELPERS & EVENT BUS ====================

const PET_EVENT_NAME = 'floatplan-pet-event';

export interface PetReactionEvent {
  kind: 'task_done' | 'subtask_done' | 'all_done' | 'accessory_unlocked' | 'shift_change' | 'paused';
  taskTitle?: string;
  rippleGain?: number;
  accessoryId?: PetAccessoryId;
  nextVariant?: PetVariantId;
}

/**
 * Resolve custom nickname for a specific pet variant (isolated when `variant`
 * is specified, #86) or across legacy `petName`/`petNames` fields when omitted
 * so users migrating to the single flagship companion keep their nickname.
 */
export function resolvePetCustomName(
  prefs: Pick<AppearancePrefs, 'petName' | 'petNames' | 'petVariant'>,
  variant?: PetVariantId,
): string {
  const target = variant ?? prefs.petVariant;
  const map = prefs.petNames;
  if (map && Object.prototype.hasOwnProperty.call(map, target)) {
    return map[target] ?? '';
  }
  if ((!map || Object.keys(map).length === 0) && target === prefs.petVariant) {
    return prefs.petName ?? '';
  }
  if (variant === undefined) {
    if (prefs.petName) return prefs.petName;
    if (map) {
      for (const key of ['dewdrop', 'cat', 'otter'] as const) {
        const legacy = map[key];
        if (typeof legacy === 'string' && legacy) {
          return legacy;
        }
      }
    }
  }
  return '';
}

/** Save a custom nickname scoped to a specific pet variant (#86). */
export function savePetCustomName(variant: PetVariantId, name: string): AppearancePrefs {
  const current = loadAppearancePrefs();
  const nextNames: Partial<Record<PetVariantId, string>> = {
    ...(current.petNames ?? {}),
    [variant]: name,
  };
  return saveAppearancePrefs({
    petNames: nextNames,
    petName: variant === resolveActivePetVariant(current) ? name : current.petName,
  });
}

/** Resolve active pet variant — supports time-of-day auto-rotation (#61, #65). */
export function resolveActivePetVariant(
  prefs: Pick<AppearancePrefs, 'petVariant' | 'petAutoRotate'>,
  now: Date = new Date(),
): PetVariantId {
  if (!prefs.petAutoRotate) return prefs.petVariant;
  const hour = now.getHours();
  if (hour >= 22 || hour < 6) return 'otter';
  if (hour >= 14 && hour < 22) return 'cat';
  return 'dewdrop';
}

/** Map 3-tier petSize setting to clearly distinct full-body pixel heights (#61, #76). */
export function resolvePetSizePx(size: PetSize | undefined, surface: 'panel' | 'capsule'): number {
  if (surface === 'capsule') {
    if (size === 'sm') return 32;
    if (size === 'lg') return 48;
    return 40;
  }
  if (size === 'sm') return 36;
  if (size === 'lg') return 54;
  return 44;
}

/** Return unlocked accessories based on monotonic Ripple Energy (#64). */
export function getUnlockedPetAccessories(rippleEnergy: number): PetAccessoryId[] {
  const safe = Math.max(0, Math.floor(Number.isFinite(rippleEnergy) ? rippleEnergy : 0));
  return PET_ACCESSORIES.filter((a) => safe >= a.requiredRipples).map((a) => a.id);
}

/** Monotonically add Ripple Energy (never decays, zero streak punishment, #64). */
export function earnPetRippleEnergy(delta: number): {
  total: number;
  newlyUnlocked: PetAccessoryId[];
} {
  const safeDelta = Math.max(0, Math.floor(delta));
  const current = loadAppearancePrefs();
  const prevEnergy = Math.max(0, Math.floor(current.petRippleEnergy || 0));
  const nextEnergy = prevEnergy + safeDelta;
  const prevUnlocked = new Set(getUnlockedPetAccessories(prevEnergy));
  const nextUnlocked = getUnlockedPetAccessories(nextEnergy);
  const newlyUnlocked = nextUnlocked.filter((id) => !prevUnlocked.has(id));

  if (safeDelta > 0) {
    saveAppearancePrefs({ petRippleEnergy: nextEnergy });
  }
  return { total: nextEnergy, newlyUnlocked };
}

/** Broadcast a live pet reaction event across MainPanel & FocusCapsule. */
export function dispatchPetEvent(event: PetReactionEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PetReactionEvent>(PET_EVENT_NAME, { detail: event }));
}

export function subscribePetEvent(handler: (event: PetReactionEvent) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<PetReactionEvent>;
    if (custom.detail) handler(custom.detail);
  };
  window.addEventListener(PET_EVENT_NAME, listener);
  return () => window.removeEventListener(PET_EVENT_NAME, listener);
}

/**
 * Safely validates and applies appearance/theme/typography/pet preferences
 * restored from a unified v2 JSON backup.
 */
export function applyImportedAppearancePrefs(raw: unknown): AppearancePrefs | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const patch: Partial<AppearancePrefs> = {};

  if (src.mode === 'system' || src.mode === 'light' || src.mode === 'dark') patch.mode = src.mode;
  if (src.preset === 'celadon' || src.preset === 'mist' || src.preset === 'neon') patch.preset = src.preset;
  if (typeof src.preferredLight === 'string') patch.preferredLight = src.preferredLight as LightThemeId;
  if (typeof src.preferredDark === 'string') patch.preferredDark = src.preferredDark as DarkThemeId;
  if (typeof src.fontPreset === 'string') patch.fontPreset = src.fontPreset as FontPresetId;
  if (typeof src.customSystemFont === 'string') patch.customSystemFont = src.customSystemFont;
  if (typeof src.capsuleAutoCarousel === 'boolean') patch.capsuleAutoCarousel = src.capsuleAutoCarousel;
  if (src.petMode === 'off' || src.petMode === 'panel' || src.petMode === 'capsule' || src.petMode === 'both') {
    patch.petMode = src.petMode === 'off' || src.petMode === 'capsule' ? 'off' : 'panel';
  }
  if (src.petVariant === 'dewdrop' || src.petVariant === 'cat' || src.petVariant === 'otter') {
    patch.petVariant = src.petVariant;
  }
  if (src.petSize === 'sm' || src.petSize === 'md' || src.petSize === 'lg') patch.petSize = src.petSize;
  if (typeof src.petAutoRotate === 'boolean') patch.petAutoRotate = src.petAutoRotate;
  if (typeof src.petName === 'string') patch.petName = src.petName;
  if (src.petNames && typeof src.petNames === 'object' && !Array.isArray(src.petNames)) {
    const cleanNames: Partial<Record<PetVariantId, string>> = {};
    for (const k of ['dewdrop', 'cat', 'otter'] as const) {
      const v = (src.petNames as Record<string, unknown>)[k];
      if (typeof v === 'string') cleanNames[k] = v;
    }
    patch.petNames = cleanNames;
  }
  if (typeof src.petAccessory === 'string') patch.petAccessory = src.petAccessory as PetAccessoryId;
  if (typeof src.petRippleEnergy === 'number' && Number.isFinite(src.petRippleEnergy)) {
    patch.petRippleEnergy = Math.max(0, Math.floor(src.petRippleEnergy));
  }
  if (src.petDailyGoalMin === 60 || src.petDailyGoalMin === 120 || src.petDailyGoalMin === 180) {
    patch.petDailyGoalMin = src.petDailyGoalMin;
  }
  if (typeof src.reduceMotion === 'boolean') patch.reduceMotion = src.reduceMotion;
  if (typeof src.capsuleTimelineEnabled === 'boolean') patch.capsuleTimelineEnabled = src.capsuleTimelineEnabled;
  if (typeof src.capsuleDndBarrierEnabled === 'boolean') patch.capsuleDndBarrierEnabled = src.capsuleDndBarrierEnabled;
  if (typeof src.capsuleDndAutoFullscreen === 'boolean') patch.capsuleDndAutoFullscreen = src.capsuleDndAutoFullscreen;
  if (typeof src.capturePlacementPreview === 'boolean') patch.capturePlacementPreview = src.capturePlacementPreview;
  if (typeof src.captureDisambiguation === 'boolean') patch.captureDisambiguation = src.captureDisambiguation;
  if (typeof src.captureConflictLoadSuggest === 'boolean') patch.captureConflictLoadSuggest = src.captureConflictLoadSuggest;
  if (src.capsuleStyle === 'jade' || src.capsuleStyle === 'mercury' || src.capsuleStyle === 'aurora') {
    patch.capsuleStyle = src.capsuleStyle;
  }
  if (typeof src.capsuleTiltEnabled === 'boolean') patch.capsuleTiltEnabled = src.capsuleTiltEnabled;
  if (typeof src.capsuleSoundReactive === 'boolean') patch.capsuleSoundReactive = src.capsuleSoundReactive;
  patch.petActivity = 'quiet';

  if (Object.keys(patch).length === 0) return null;
  return saveAppearancePrefs(patch);
}
