import type { Task } from '../types';
import type { ResolvedLocale } from './i18n';
import { formatFocusedDuration } from '../components/VisualFeedback';

export type ShareCardThemeId = 'morning-dew' | 'misty-forest' | 'warm-paper';
export type ShareCaptionStyle = 'moments' | 'xiaohongshu' | 'minimal';

export interface ShareDayBucket {
  dateStr: string;
  shortLabel: string;
  weekdayLabel: string;
  completedCount: number;
  focusedSec: number;
  intensity: number; // 0..1
}

export interface ShareHighlightItem {
  title: string;
  dateLabel: string;
  focusedSec: number;
  priority: Task['priority'];
}

export interface TrajectoryShareData {
  rangeDays: 7 | 30;
  logicalToday: string;
  locale: ResolvedLocale;
  totalFocusedSec: number;
  totalCompleted: number;
  totalSubtasksDone: number;
  highPriorityDone: number;
  activeDays: number;
  streakDays: number;
  peakWindowLabel: string | null;
  peakWindowRange: string | null;
  echoInsight: string;
  buckets: ShareDayBucket[];
  highlights: ShareHighlightItem[];
}

export interface ShareCardOptions {
  theme: ShareCardThemeId;
  hideTaskTitles: boolean;
}

export interface ShareMoodStamp {
  badge: string;
  headline: string;
  poeticNote: string;
}

export interface ShareThemeSpec {
  id: ShareCardThemeId;
  nameZh: string;
  nameEn: string;
  swatch: string;
  swatchAccent: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  glowA: string;
  glowB: string;
  cardBg: string;
  cardBorder: string;
  cardSubtleBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  emerald: string;
  emeraldSoft: string;
  amber: string;
  orbEmpty: string;
  footerBg: string;
  footerBorder: string;
  isDark: boolean;
}

export const SHARE_CARD_THEMES: ShareThemeSpec[] = [
  {
    id: 'morning-dew',
    nameZh: '晨露水彩',
    nameEn: 'Morning Dew',
    swatch: '#EEF7F8',
    swatchAccent: '#1D7A8A',
    bgTop: '#F3FAFB',
    bgMid: '#ECF6F5',
    bgBottom: '#F7F9F5',
    glowA: 'rgba(42, 161, 179, 0.16)',
    glowB: 'rgba(16, 185, 129, 0.13)',
    cardBg: 'rgba(255, 255, 255, 0.86)',
    cardBorder: 'rgba(29, 122, 138, 0.14)',
    cardSubtleBg: 'rgba(237, 246, 247, 0.78)',
    textPrimary: '#122B33',
    textSecondary: '#35545E',
    textMuted: '#658089',
    accent: '#187586',
    accentSoft: 'rgba(24, 117, 134, 0.10)',
    accentBorder: 'rgba(24, 117, 134, 0.24)',
    emerald: '#0F8A62',
    emeraldSoft: 'rgba(15, 138, 98, 0.12)',
    amber: '#C47E19',
    orbEmpty: 'rgba(18, 43, 51, 0.11)',
    footerBg: 'rgba(255, 255, 255, 0.78)',
    footerBorder: 'rgba(29, 122, 138, 0.16)',
    isDark: false,
  },
  {
    id: 'misty-forest',
    nameZh: '夜露青黛',
    nameEn: 'Misty Forest',
    swatch: '#13262A',
    swatchAccent: '#4DD0B8',
    bgTop: '#0E1F24',
    bgMid: '#13282D',
    bgBottom: '#0C1A1E',
    glowA: 'rgba(77, 208, 184, 0.18)',
    glowB: 'rgba(56, 189, 248, 0.13)',
    cardBg: 'rgba(22, 44, 49, 0.84)',
    cardBorder: 'rgba(124, 214, 200, 0.16)',
    cardSubtleBg: 'rgba(15, 32, 36, 0.72)',
    textPrimary: '#ECF8F6',
    textSecondary: '#B3D1CD',
    textMuted: '#7EA39E',
    accent: '#54D4BE',
    accentSoft: 'rgba(84, 212, 190, 0.14)',
    accentBorder: 'rgba(84, 212, 190, 0.30)',
    emerald: '#57D9A3',
    emeraldSoft: 'rgba(87, 217, 163, 0.15)',
    amber: '#F0B85A',
    orbEmpty: 'rgba(236, 248, 246, 0.12)',
    footerBg: 'rgba(18, 37, 42, 0.90)',
    footerBorder: 'rgba(124, 214, 200, 0.18)',
    isDark: true,
  },
  {
    id: 'warm-paper',
    nameZh: '宣纸手账',
    nameEn: 'Warm Paper',
    swatch: '#FBF7F0',
    swatchAccent: '#2B6E68',
    bgTop: '#FCF8F1',
    bgMid: '#F8F2E7',
    bgBottom: '#F5EFE3',
    glowA: 'rgba(217, 155, 78, 0.13)',
    glowB: 'rgba(43, 110, 104, 0.11)',
    cardBg: 'rgba(255, 253, 249, 0.88)',
    cardBorder: 'rgba(120, 96, 68, 0.14)',
    cardSubtleBg: 'rgba(244, 237, 224, 0.72)',
    textPrimary: '#2D2720',
    textSecondary: '#5A4F43',
    textMuted: '#887B6C',
    accent: '#276B65',
    accentSoft: 'rgba(39, 107, 101, 0.10)',
    accentBorder: 'rgba(39, 107, 101, 0.24)',
    emerald: '#2F7D57',
    emeraldSoft: 'rgba(47, 125, 87, 0.12)',
    amber: '#B97324',
    orbEmpty: 'rgba(45, 39, 32, 0.10)',
    footerBg: 'rgba(255, 252, 246, 0.85)',
    footerBorder: 'rgba(120, 96, 68, 0.16)',
    isDark: false,
  },
];

export function getShareTheme(id: ShareCardThemeId): ShareThemeSpec {
  return SHARE_CARD_THEMES.find((t) => t.id === id) ?? SHARE_CARD_THEMES[0];
}

export function buildEmotionalMoodStamp(data: TrajectoryShareData): ShareMoodStamp {
  const isZh = data.locale === 'zh-CN';
  const focusLabel = formatFocusedDuration(data.totalFocusedSec, data.locale);

  if (data.totalCompleted === 0 && data.totalFocusedSec === 0) {
    return isZh
      ? {
          badge: '静水留白',
          headline: '允许自己慢半拍，也是专注的一部分',
          poeticNote:
            '这几天暂且把水面留给呼吸与休整。不必追赶打卡，当你准备好时，下一个念头自然会泛起微澜。',
        }
      : {
          badge: 'Quiet Pause',
          headline: 'Rest and stillness are part of the rhythm too',
          poeticNote:
            'A calm stretch with room to breathe. No broken streaks here — whenever you are ready, the next gentle ripple begins.',
        };
  }

  if (data.streakDays >= 5) {
    return isZh
      ? {
          badge: '静水深流',
          headline: `连续 ${data.streakDays} 天，把节奏稳稳握在手里`,
          poeticNote: `近 ${data.rangeDays} 天累计专注 ${focusLabel}，点亮 ${data.totalCompleted} 颗嫩芽。不喧哗、不焦躁，你正在用每天一点点推进，悄悄把大目标走成风景。`,
        }
      : {
          badge: 'Steady Stream',
          headline: `${data.streakDays} calm days in a row — rhythm held gently`,
          poeticNote: `${focusLabel} of focused time and ${data.totalCompleted} completed tasks over the last ${data.rangeDays} days. Quiet consistency compounds more than frantic bursts.`,
        };
  }

  if (data.highPriorityDone >= 2) {
    return isZh
      ? {
          badge: '笃定破浪',
          headline: `拿下 ${data.highPriorityDone} 项关键硬骨头，今天值得为自己鼓掌`,
          poeticNote: `近 ${data.rangeDays} 天共沉淀 ${focusLabel} 专注时光，完成 ${data.totalCompleted} 项事项。敢于直面最重要的小事，就已经胜过忙碌一整天。`,
        }
      : {
          badge: 'Clear Momentum',
          headline: `${data.highPriorityDone} high-priority milestones carried across the line`,
          poeticNote: `${focusLabel} invested across ${data.activeDays} active days with ${data.totalCompleted} tasks wrapped up. Moving what truly matters beats staying busy.`,
        };
  }

  if (data.totalFocusedSec >= 4 * 3600) {
    return isZh
      ? {
          badge: '心流澄澈',
          headline: `为自己留出了 ${focusLabel} 不被打扰的专注时光`,
          poeticNote: data.peakWindowLabel
            ? `你的状态在「${data.peakWindowLabel}」尤为舒展，近 ${data.rangeDays} 天点亮了 ${data.totalCompleted} 颗微澜嫩芽——每一次沉浸，都在悄悄滋养未来的你。`
            : `近 ${data.rangeDays} 天点亮了 ${data.totalCompleted} 颗微澜嫩芽——每一次不被打扰的沉浸，都在悄悄把生活推向更澄明的地方。`,
        }
      : {
          badge: 'Deep Ripple',
          headline: `${focusLabel} of uninterrupted focus carved out for yourself`,
          poeticNote: `${data.totalCompleted} tasks brought home over the last ${data.rangeDays} days. Every calm stretch of deep work quietly compounds.`,
        };
  }

  return isZh
    ? {
        badge: '微澜起势',
        headline: `每一次小小完成，都在桌面泛起温柔回声`,
        poeticNote: `近 ${data.rangeDays} 天有 ${Math.max(1, data.activeDays)} 天向前推进，点亮了 ${data.totalCompleted} 颗嫩芽${data.totalFocusedSec >= 60 ? `、沉淀 ${focusLabel} 专注` : ''}。不必完美，向前一步就是好日子。`,
      }
    : {
        badge: 'Gentle Ripple',
        headline: 'Every small finish sends a calm ripple forward',
        poeticNote: `${data.totalCompleted} completed tasks across ${Math.max(1, data.activeDays)} active days. Progress does not need to be loud to be real.`,
      };
}

export function buildSocialCaption(
  data: TrajectoryShareData,
  style: ShareCaptionStyle,
  hideTaskTitles: boolean,
): string {
  const isZh = data.locale === 'zh-CN';
  const focusLabel = formatFocusedDuration(data.totalFocusedSec, data.locale);
  const stamp = buildEmotionalMoodStamp(data);
  const topTask = !hideTaskTitles && data.highlights.length > 0 ? data.highlights[0].title : null;

  if (!isZh) {
    if (style === 'minimal') {
      return `${stamp.headline}.\n${focusLabel} focused · ${data.totalCompleted} tasks completed in the last ${data.rangeDays} days.\n— tracked calmly with RippleDesk (github.com/stupidwolfchen/FloatPlan)`;
    }
    if (style === 'xiaohongshu') {
      const peakLine = data.peakWindowLabel ? `Best flow window: ${data.peakWindowLabel} (${data.peakWindowRange}).\n` : '';
      return `My calm ${data.rangeDays}-day focus rhythm ✨\n\nFocused: ${focusLabel} | Completed: ${data.totalCompleted} | Active: ${data.activeDays} days\n${peakLine}${topTask ? `Highlight: "${topTask}"\n` : ''}\nNo streak guilt — just floating today's essentials gently on my desktop with RippleDesk (open-source & free).\n#RippleDesk #FocusRhythm #DeepWork #DesktopSetup`;
    }
    return `Wrapped up the last ${data.rangeDays} days with ${focusLabel} of calm focus and ${data.totalCompleted} completed tasks.${topTask ? ` Glad I finally finished "${topTask}".` : ''}\n\nReally enjoying this lightweight floating focus companion (RippleDesk) — keeps today's tasks gently in view without nagging.`;
  }

  if (style === 'minimal') {
    return `${stamp.headline}。\n近 ${data.rangeDays} 天专注 ${focusLabel}，点亮 ${data.totalCompleted} 颗微澜嫩芽。\n—— 用「微澜 RippleDesk」记下的专注回声`;
  }

  if (style === 'xiaohongshu') {
    const peakLine = data.peakWindowLabel
      ? `✨ 黄金心流时段：${data.peakWindowLabel}（${data.peakWindowRange}）\n`
      : '';
    const highlightLine = topTask ? `🌱 最近最有成就感的一件事：${topTask}\n` : '';
    return `把专注变成看得见的温柔回声 🫧｜近 ${data.rangeDays} 天复盘\n\n不数断签、不贩卖焦虑，只记录每一次真正往前走的小水花：\n⏱ 累计专注：${focusLabel}\n🌿 点亮嫩芽：${data.totalCompleted} 项${data.highPriorityDone > 0 ? `（含 ${data.highPriorityDone} 项关键事）` : ''}\n${peakLine}${highlightLine}\n最近一直在用开源免费的小工具「微澜 RippleDesk」，平常缩成桌面上一枚小小的悬浮时间胶囊，不打扰视线，却能时刻提醒自己当下在做什么。\n\n如果你也在找一款克制又治愈的桌面专注伴侣，可以在 GitHub 搜 FloatPlan 试试看～\n#微澜RippleDesk #桌面专注 #工作效率 #复盘打卡 #独立开发 #宝藏效率工具`;
  }

  if (data.totalCompleted === 0 && data.totalFocusedSec === 0) {
    return `允许自己慢半拍，也是专注的一部分。这几天给自己留了一段安静的空白期，准备重新轻盈起势。\n\n用开源免费的小工具「微澜 RippleDesk」记录日常，不数断签、不催促，把今日温柔浮在手边。🫧`;
  }

  // moments (朋友圈 / 即刻)
  const peakPart = data.peakWindowLabel ? `，最容易进入状态的是${data.peakWindowLabel}` : '';
  const taskPart = topTask ? `，尤其开心把「${topTask}」顺利收尾了` : '';
  return `复盘了一下近 ${data.rangeDays} 天的专注轨迹：累计专注 ${focusLabel}，完成了 ${data.totalCompleted} 件小事${peakPart}${taskPart}。\n\n很喜欢「微澜 RippleDesk」这种不数断签的记录方式——把今日浮在手边，每一次不被打扰的沉浸，都值得被好好看见。🫧`;
}

// ---------------------------------------------------------------------------
// Canvas 2D High-DPI Poster Renderer (900 x 1200, 3:4 aspect ratio)
// ---------------------------------------------------------------------------

const CARD_W = 900;
const CARD_H = 1200;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsis on last line if truncated
  const consumed = lines.join('').length;
  if (consumed < text.replace(/\n/g, '').length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

function drawRippleEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  accent: string,
  emerald: string,
) {
  ctx.save();
  // Outer ripple
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = Math.max(1.5, size * 0.055);
  ctx.stroke();

  // Middle ripple
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.31, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = Math.max(1.8, size * 0.065);
  ctx.stroke();

  // Core droplet
  const grad = ctx.createLinearGradient(cx - size * 0.16, cy - size * 0.16, cx + size * 0.16, cy + size * 0.16);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, emerald);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.globalAlpha = 1;
  ctx.fill();
  ctx.restore();
}

function drawSproutIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  bg: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Stem
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.42);
  ctx.lineTo(cx, cy - r * 0.16);
  ctx.stroke();
  // Left leaf
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.05);
  ctx.quadraticCurveTo(cx - r * 0.46, cy - r * 0.02, cx - r * 0.36, cy - r * 0.40);
  ctx.quadraticCurveTo(cx - r * 0.02, cy - r * 0.34, cx, cy + r * 0.05);
  ctx.fillStyle = color;
  ctx.fill();
  // Right leaf
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.06);
  ctx.quadraticCurveTo(cx + r * 0.44, cy - r * 0.12, cx + r * 0.36, cy - r * 0.44);
  ctx.quadraticCurveTo(cx + r * 0.04, cy - r * 0.38, cx, cy - r * 0.06);
  ctx.fill();
  ctx.restore();
}

export function renderTrajectoryShareCard(
  data: TrajectoryShareData,
  options: ShareCardOptions,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const theme = getShareTheme(options.theme);
  const stamp = buildEmotionalMoodStamp(data);
  const isZh = data.locale === 'zh-CN';
  const fontSans =
    '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const fontMono =
    '"SF Mono", ui-monospace, "JetBrains Mono", Menlo, Monaco, Consolas, monospace';

  // 1. Background gradient + atmospheric watercolor glows
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.52, theme.bgMid);
  bgGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Top-left & bottom-right soft radial watercolor washes
  const glow1 = ctx.createRadialGradient(130, 120, 20, 130, 120, 420);
  glow1.addColorStop(0, theme.glowA);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow2 = ctx.createRadialGradient(780, 960, 20, 780, 960, 440);
  glow2.addColorStop(0, theme.glowB);
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Decorative faint concentric ripples in top-right corner
  ctx.save();
  ctx.strokeStyle = theme.accent;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(810, 110, 48 + i * 38, 0, Math.PI * 2);
    ctx.globalAlpha = 0.065 - i * 0.012;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  const padX = 56;
  const contentW = CARD_W - padX * 2;
  let y = 52;

  // 2. Top Brand & Period Bar
  drawRippleEmblem(ctx, padX + 20, y + 18, 36, theme.accent, theme.emerald);

  ctx.fillStyle = theme.textPrimary;
  ctx.font = `600 22px ${fontSans}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(isZh ? '微澜回声' : 'Ripple Echo', padX + 48, y + 18);

  // Period pill on right
  const periodText = isZh
    ? `近 ${data.rangeDays} 天 · 截至 ${data.logicalToday}`
    : `Last ${data.rangeDays}d · ${data.logicalToday}`;
  ctx.font = `500 16px ${fontMono}`;
  const periodW = ctx.measureText(periodText).width + 28;
  roundRectPath(ctx, CARD_W - padX - periodW, y + 2, periodW, 32, 16);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = theme.textSecondary;
  ctx.textAlign = 'center';
  ctx.fillText(periodText, CARD_W - padX - periodW / 2, y + 18);
  ctx.textAlign = 'left';

  y += 66;

  // 3. Hero Emotional Reflection Card
  const heroH = 238;
  roundRectPath(ctx, padX, y, contentW, heroH, 28);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Mood stamp pill inside Hero
  ctx.font = `600 16px ${fontSans}`;
  const badgeLabel = `✦  ${stamp.badge}`;
  const badgeW = ctx.measureText(badgeLabel).width + 26;
  roundRectPath(ctx, padX + 32, y + 28, badgeW, 32, 16);
  ctx.fillStyle = theme.accentSoft;
  ctx.fill();
  ctx.strokeStyle = theme.accentBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = theme.accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, padX + 45, y + 44);

  // Emotional headline
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `700 32px ${fontSans}`;
  ctx.textBaseline = 'top';
  const headlineLines = wrapTextLines(ctx, stamp.headline, contentW - 64, 2);
  let hy = y + 78;
  for (const line of headlineLines) {
    ctx.fillText(line, padX + 32, hy);
    hy += 44;
  }

  // Poetic warm body
  ctx.fillStyle = theme.textSecondary;
  ctx.font = `400 20px ${fontSans}`;
  const noteLines = wrapTextLines(ctx, stamp.poeticNote, contentW - 64, 3);
  let ny = hy + 10;
  for (const line of noteLines) {
    ctx.fillText(line, padX + 32, ny);
    ny += 31;
  }

  y += heroH + 22;

  // 4. Three Bento KPI Tiles
  const kpiGap = 18;
  const kpiW = (contentW - kpiGap * 2) / 3;
  const kpiH = 122;
  const kpis = [
    {
      label: isZh ? '累计专注' : 'Focused',
      value: formatFocusedDuration(data.totalFocusedSec, data.locale),
      sub:
        data.peakWindowLabel
          ? isZh
            ? `黄金时段 · ${data.peakWindowLabel}`
            : `Peak · ${data.peakWindowLabel}`
          : isZh
            ? '每一分钟都算数'
            : 'Every minute counts',
      color: theme.accent,
    },
    {
      label: isZh ? '点亮嫩芽' : 'Completed',
      value: isZh ? `${data.totalCompleted} 项` : `${data.totalCompleted}`,
      sub:
        data.highPriorityDone > 0
          ? isZh
            ? `含 ${data.highPriorityDone} 项关键事`
            : `${data.highPriorityDone} key milestones`
          : isZh
            ? `含 ${data.totalSubtasksDone} 个子步骤`
            : `${data.totalSubtasksDone} steps done`,
      color: theme.emerald,
    },
    {
      label: isZh ? '微澜节律' : 'Rhythm',
      value:
        data.streakDays >= 2
          ? isZh
            ? `连 ${data.streakDays} 天`
            : `${data.streakDays}d flow`
          : isZh
            ? `${data.activeDays} 天`
            : `${data.activeDays}d`,
      sub: isZh ? `近 ${data.rangeDays} 天有推进` : `Active in ${data.rangeDays}d`,
      color: theme.amber,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = padX + idx * (kpiW + kpiGap);
    roundRectPath(ctx, kx, y, kpiW, kpiH, 22);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.textMuted;
    ctx.font = `500 16px ${fontSans}`;
    ctx.fillText(kpi.label, kx + 22, y + 18);

    ctx.fillStyle = kpi.color;
    ctx.font = `700 31px ${fontMono}`;
    ctx.fillText(kpi.value, kx + 22, y + 46);

    ctx.fillStyle = theme.textSecondary;
    ctx.font = `400 14.5px ${fontSans}`;
    const subLines = wrapTextLines(ctx, kpi.sub, kpiW - 40, 1);
    ctx.fillText(subLines[0] ?? '', kx + 22, y + 89);
  });

  y += kpiH + 22;

  // 5. Visual Ripple Rhythm Strip Card
  const rhythmH = data.rangeDays === 7 ? 176 : 196;
  roundRectPath(ctx, padX, y, contentW, rhythmH, 24);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `600 19px ${fontSans}`;
  ctx.fillText(isZh ? '专注节律涟漪' : 'Focus Ripple Rhythm', padX + 28, y + 22);

  ctx.fillStyle = theme.textMuted;
  ctx.font = `400 15px ${fontSans}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    isZh ? '不数断签，只记录每一次向前泛起的涟漪' : 'Every calm ripple forward counts',
    CARD_W - padX - 28,
    y + 25,
  );
  ctx.textAlign = 'left';

  if (data.rangeDays === 7) {
    const colW = (contentW - 56) / 7;
    const baseY = y + 96;
    data.buckets.slice(-7).forEach((b, idx) => {
      const cx = padX + 28 + colW * idx + colW / 2;
      const isToday = b.dateStr === data.logicalToday;
      const radius = b.intensity === 0 ? 11 : Math.round(14 + b.intensity * 17);

      if (b.intensity > 0.25) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, baseY, radius + 9, 0, Math.PI * 2);
        ctx.fillStyle = theme.accentSoft;
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, baseY, radius, 0, Math.PI * 2);
      ctx.fillStyle = b.intensity === 0 ? theme.orbEmpty : theme.accent;
      ctx.globalAlpha = b.intensity === 0 ? 1 : 0.42 + b.intensity * 0.58;
      ctx.fill();
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isToday ? theme.accent : theme.textMuted;
      ctx.font = `${isToday ? '600' : '500'} 15px ${fontSans}`;
      ctx.fillText(isToday ? (isZh ? '今日' : 'Now') : isZh ? `周${b.weekdayLabel}` : b.weekdayLabel, cx, y + 138);
    });
    ctx.textAlign = 'left';
  } else {
    // 30-day 10x3 matrix
    const cols = 10;
    const gap = 10;
    const gridW = contentW - 56;
    const tileW = (gridW - gap * (cols - 1)) / cols;
    const tileH = 30;
    const startX = padX + 28;
    const startY = y + 66;
    data.buckets.slice(-30).forEach((b, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = startX + col * (tileW + gap);
      const ty = startY + row * (tileH + gap);
      roundRectPath(ctx, tx, ty, tileW, tileH, 9);
      ctx.save();
      ctx.fillStyle = b.intensity === 0 ? theme.orbEmpty : theme.accent;
      ctx.globalAlpha = b.intensity === 0 ? 1 : 0.28 + b.intensity * 0.72;
      ctx.fill();
      ctx.restore();
    });
  }

  y += rhythmH + 22;

  // 6. Highlight Moments or Privacy Rhythm Sanctuary Card
  const footerH = 122;
  const footerY = CARD_H - 48 - footerH;
  const momentsH = Math.max(180, footerY - y - 22);

  roundRectPath(ctx, padX, y, contentW, momentsH, 24);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `600 19px ${fontSans}`;
  ctx.fillText(
    options.hideTaskTitles
      ? isZh
        ? '专注留白 · 隐私模式'
        : 'Focus Sanctuary · Private Mode'
      : isZh
        ? '高光时刻'
        : 'Highlight Moments',
    padX + 28,
    y + 22,
  );

  if (options.hideTaskTitles || data.highlights.length === 0) {
    const boxY = y + 64;
    const boxH = momentsH - 88;
    roundRectPath(ctx, padX + 28, boxY, contentW - 56, boxH, 18);
    ctx.fillStyle = theme.cardSubtleBg;
    ctx.fill();

    ctx.fillStyle = theme.textSecondary;
    ctx.font = `500 19px ${fontSans}`;
    const sanctuaryHeadline = options.hideTaskTitles
      ? isZh
        ? '已隐去具体工作事项标题，仅分享这段安静向前的节律'
        : 'Specific task titles are hidden — sharing only the calm rhythm'
      : isZh
        ? '完成事项后，你的高光轨迹会在这里温柔沉淀'
        : 'Completed milestones will gently gather here';
    const sLines = wrapTextLines(ctx, sanctuaryHeadline, contentW - 110, 2);
    let sy = boxY + Math.max(24, (boxH - sLines.length * 30 - 34) / 2);
    for (const line of sLines) {
      ctx.fillText(line, padX + 54, sy);
      sy += 30;
    }

    ctx.fillStyle = theme.textMuted;
    ctx.font = `400 16px ${fontSans}`;
    const metaParts: string[] = [];
    if (data.peakWindowLabel) {
      metaParts.push(
        isZh
          ? `黄金心流：${data.peakWindowLabel} (${data.peakWindowRange})`
          : `Golden hour: ${data.peakWindowLabel} (${data.peakWindowRange})`,
      );
    }
    if (data.totalSubtasksDone > 0) {
      metaParts.push(isZh ? `推进 ${data.totalSubtasksDone} 个子步骤` : `${data.totalSubtasksDone} subtasks done`);
    }
    if (metaParts.length === 0) {
      metaParts.push(isZh ? '不追赶完美，只记录每一次真实推进' : 'Steady progress over perfection');
    }
    ctx.fillText(metaParts.join('  ·  '), padX + 54, sy + 8);
  } else {
    const maxItems = momentsH >= 285 ? 4 : 3;
    const items = data.highlights.slice(0, maxItems);
    const rowGap = 12;
    const availH = momentsH - 78;
    const rowH = Math.min(54, Math.floor((availH - rowGap * (items.length - 1)) / items.length));

    items.forEach((item, idx) => {
      const ry = y + 60 + idx * (rowH + rowGap);
      roundRectPath(ctx, padX + 26, ry, contentW - 52, rowH, 14);
      ctx.fillStyle = theme.cardSubtleBg;
      ctx.fill();

      drawSproutIcon(ctx, padX + 52, ry + rowH / 2, 13, theme.emerald, theme.emeraldSoft);

      // Right meta (duration + date)
      const durText = item.focusedSec >= 60 ? formatFocusedDuration(item.focusedSec, data.locale) : '';
      const metaText = durText ? `${durText} · ${item.dateLabel}` : item.dateLabel;
      ctx.font = `500 14.5px ${fontMono}`;
      const metaW = ctx.measureText(metaText).width;
      ctx.fillStyle = theme.textMuted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(metaText, CARD_W - padX - 42, ry + rowH / 2);

      // Title
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `500 18px ${fontSans}`;
      const maxTitleW = contentW - 52 - 58 - metaW - 28;
      const tLine = wrapTextLines(ctx, item.title, Math.max(120, maxTitleW), 1)[0] ?? item.title;
      ctx.fillText(tLine, padX + 76, ry + rowH / 2);
    });
  }

  // 7. Tasteful Organic Promo Footer for 微澜 RippleDesk
  roundRectPath(ctx, padX, footerY, contentW, footerH, 24);
  ctx.fillStyle = theme.footerBg;
  ctx.fill();
  ctx.strokeStyle = theme.footerBorder;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  drawRippleEmblem(ctx, padX + 46, footerY + footerH / 2, 46, theme.accent, theme.emerald);

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('微澜 · RippleDesk', padX + 86, footerY + 25);

  ctx.fillStyle = theme.textSecondary;
  ctx.font = `400 16px ${fontSans}`;
  ctx.fillText(
    isZh
      ? '把今日浮在手边，让专注泛起微澜'
      : 'Keep today gently afloat — calm desktop focus companion',
    padX + 86,
    footerY + 56,
  );

  ctx.fillStyle = theme.textMuted;
  ctx.font = `500 14px ${fontMono}`;
  ctx.fillText(
    isZh
      ? '开源免费桌面轻专注伴侣 · github.com/stupidwolfchen/FloatPlan'
      : 'Open-source & free · github.com/stupidwolfchen/FloatPlan',
    padX + 86,
    footerY + 84,
  );

  // Right subtle pill badge
  const tagText = isZh ? 'macOS · Windows' : 'macOS · Win';
  ctx.font = `500 13.5px ${fontMono}`;
  const tagW = ctx.measureText(tagText).width + 24;
  roundRectPath(ctx, CARD_W - padX - 24 - tagW, footerY + 26, tagW, 28, 14);
  ctx.fillStyle = theme.accentSoft;
  ctx.fill();
  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, CARD_W - padX - 24 - tagW / 2, footerY + 40);
  ctx.textAlign = 'left';

  return canvas;
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG'));
      },
      'image/png',
      1,
    );
  });
}
