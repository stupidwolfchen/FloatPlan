import type { Task } from '../types';
import type { ResolvedLocale } from './i18n';
import { formatFocusedDuration } from '../components/VisualFeedback';
import type { PetVariantId } from './appearance';
import { getPetPosterQuote } from '../components/CompanionPet';

export type ShareCardThemeId = 'warm-paper';
export type ShareCardLayout = 'mobile' | 'desktop';
export type ShareCaptionStyle = 'moments' | 'xiaohongshu' | 'minimal';

export interface ShareCardLayoutSpec {
  id: ShareCardLayout;
  width: number;
  height: number;
  aspectRatio: string;
  labelZh: string;
  labelEn: string;
  hintZh: string;
  hintEn: string;
}

export const SHARE_CARD_LAYOUTS: ShareCardLayoutSpec[] = [
  {
    id: 'mobile',
    width: 900,
    height: 1200,
    aspectRatio: '3 / 4',
    labelZh: '手机端 3:4',
    labelEn: 'Mobile 3:4',
    hintZh: '小红书 · 朋友圈 · 即刻',
    hintEn: 'RedNote · Moments · Stories',
  },
  {
    id: 'desktop',
    width: 1600,
    height: 900,
    aspectRatio: '16 / 9',
    labelZh: '电脑端 16:9',
    labelEn: 'Desktop 16:9',
    hintZh: '桌面端 · 博客 · X · 飞书',
    hintEn: 'Desktop · Blog · X · Slack',
  },
];

export function getShareLayout(id?: ShareCardLayout): ShareCardLayoutSpec {
  return SHARE_CARD_LAYOUTS.find((l) => l.id === id) ?? SHARE_CARD_LAYOUTS[0];
}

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
  layout?: ShareCardLayout;
  /** Gentle bottom brand colophon ("微澜待办 · Floating Todo"); defaults to true and can be toggled off with 1 click. */
  showBrandColophon?: boolean;
  /** Optional companion pet signature badge & quote on the watercolor recap poster (#65). */
  petVariant?: PetVariantId;
  petName?: string;
}

export function resolveShowBrandColophon(
  options?: Pick<ShareCardOptions, 'showBrandColophon'>,
): boolean {
  return options?.showBrandColophon !== false;
}

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function buildColophonCopy(locale: 'zh-CN' | 'en'): {
  brand: string;
  tagline: string;
  searchHint: string;
} {
  const isZh = locale === 'zh-CN';
  return {
    brand: isZh ? '微澜待办 · Floating Todo' : 'Floating Todo',
    tagline: isZh
      ? '把今日浮在手边，让专注泛起微澜'
      : 'Keep today gently afloat — calm desktop focus companion',
    searchHint: isZh ? '开源免费 · 搜「微澜待办」' : 'Open Source · FloatPlan',
  };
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
  glowC: string;
  hairline: string;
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
  rippleAxis: string;
  isDark: boolean;
}

export const SHARE_CARD_THEMES: ShareThemeSpec[] = [
  {
    id: 'warm-paper',
    nameZh: '美术馆暖纸',
    nameEn: 'Gallery Paper',
    swatch: '#F9F7F2',
    swatchAccent: '#176969',
    bgTop: '#F9F7F2',
    bgMid: '#F9F7F2',
    bgBottom: '#F5F1E8',
    glowA: 'rgba(23, 105, 105, 0.08)',
    glowB: 'rgba(178, 97, 64, 0.09)',
    glowC: 'rgba(226, 222, 214, 0.32)',
    hairline: '#E2DED6',
    cardBg: '#FEFDFA',
    cardBorder: '#E2DED6',
    cardSubtleBg: '#F0EDE5',
    textPrimary: '#1E1A16',
    textSecondary: '#5B5650',
    textMuted: '#76716A',
    accent: '#176969',
    accentSoft: 'rgba(23, 105, 105, 0.09)',
    accentBorder: 'rgba(23, 105, 105, 0.24)',
    emerald: '#296E4B',
    emeraldSoft: 'rgba(41, 110, 75, 0.12)',
    amber: '#B26140',
    orbEmpty: 'rgba(30, 26, 22, 0.10)',
    rippleAxis: 'rgba(23, 105, 105, 0.22)',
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
          poeticNote: `近 ${data.rangeDays} 天累计专注 ${focusLabel}，点亮 ${data.totalCompleted} 颗嫩芽。不喧哗、不焦躁，把每天一点点推进走成风景。`,
        }
      : {
          badge: 'Steady Stream',
          headline: `${data.streakDays} calm days in a row — rhythm held gently`,
          poeticNote: `${focusLabel} of focused time and ${plural(data.totalCompleted, 'completed task', 'completed tasks')} over the last ${plural(data.rangeDays, 'day', 'days')}. Quiet consistency compounds more than frantic bursts.`,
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
          headline: `${data.highPriorityDone} high-priority ${data.highPriorityDone === 1 ? 'milestone' : 'milestones'} carried across the line`,
          poeticNote: `${focusLabel} invested across ${plural(data.activeDays, 'active day', 'active days')} with ${plural(data.totalCompleted, 'task', 'tasks')} wrapped up. Moving what truly matters beats staying busy.`,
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
          poeticNote: `${plural(data.totalCompleted, 'task', 'tasks')} brought home over the last ${plural(data.rangeDays, 'day', 'days')}. Every calm stretch of deep work quietly compounds.`,
        };
  }

  return isZh
    ? {
        badge: '微澜起势',
        headline: '每一次小小完成，都在桌面泛起温柔回声',
        poeticNote: `近 ${data.rangeDays} 天有 ${Math.max(1, data.activeDays)} 天向前推进，点亮了 ${data.totalCompleted} 颗嫩芽${data.totalFocusedSec >= 60 ? `、沉淀 ${focusLabel} 专注` : ''}。不必完美，向前一步就是好日子。`,
      }
    : {
        badge: 'Gentle Ripple',
        headline: 'Every small finish sends a calm ripple forward',
        poeticNote: `${plural(data.totalCompleted, 'completed task', 'completed tasks')} across ${plural(Math.max(1, data.activeDays), 'active day', 'active days')}. Progress does not need to be loud to be real.`,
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
    const doneLabel = `${plural(data.totalCompleted, 'task', 'tasks')} completed`;
    const activeLabel = plural(data.activeDays, 'day', 'days');
    if (style === 'minimal') {
      return `${stamp.headline}.\n${focusLabel} focused · ${doneLabel} in the last ${plural(data.rangeDays, 'day', 'days')}.\n— tracked calmly with Floating Todo (github.com/stupidwolfchen/FloatPlan)`;
    }
    if (style === 'xiaohongshu') {
      const peakLine = data.peakWindowLabel ? `Best flow window: ${data.peakWindowLabel} (${data.peakWindowRange}).\n` : '';
      return `My calm ${data.rangeDays}-day focus rhythm\n\nFocused: ${focusLabel} | Completed: ${data.totalCompleted} | Active: ${activeLabel}\n${peakLine}${topTask ? `Highlight: "${topTask}"\n` : ''}\nNo streak guilt — just floating today's essentials gently on my desktop with Floating Todo (open-source & free).\n#FloatingTodo #FocusRhythm #DeepWork #DesktopSetup`;
    }
    return `Wrapped up the last ${plural(data.rangeDays, 'day', 'days')} with ${focusLabel} of calm focus and ${plural(data.totalCompleted, 'completed task', 'completed tasks')}.${topTask ? ` Glad I finally finished "${topTask}".` : ''}\n\nReally enjoying this lightweight floating focus companion (Floating Todo) — keeps today's tasks gently in view without nagging.`;
  }

  if (style === 'minimal') {
    return `${stamp.headline}。\n近 ${data.rangeDays} 天专注 ${focusLabel}，点亮 ${data.totalCompleted} 颗微澜嫩芽。\n—— 用「微澜待办 Floating Todo」记下的专注回声`;
  }

  if (style === 'xiaohongshu') {
    const peakLine = data.peakWindowLabel
      ? `✨ 黄金心流时段：${data.peakWindowLabel}（${data.peakWindowRange}）\n`
      : '';
    const highlightLine = topTask ? `🌱 最近最有成就感的一件事：${topTask}\n` : '';
    return `把专注变成看得见的温柔回声 🫧｜近 ${data.rangeDays} 天复盘\n\n不数断签、不贩卖焦虑，只记录每一次真正往前走的小水花：\n⏱ 累计专注：${focusLabel}\n🌿 点亮嫩芽：${data.totalCompleted} 项${data.highPriorityDone > 0 ? `（含 ${data.highPriorityDone} 项关键事）` : ''}\n${peakLine}${highlightLine}\n最近一直在用开源免费的小工具「微澜待办 Floating Todo」，平常缩成桌面上一枚小小的悬浮时间胶囊，不打扰视线，却能时刻提醒自己当下在做什么。\n\n如果你也在找一款克制又治愈的桌面专注伴侣，可以在 GitHub 搜 FloatPlan 试试看～\n#微澜待办 #桌面专注 #工作效率 #复盘打卡 #独立开发 #宝藏效率工具`;
  }

  if (data.totalCompleted === 0 && data.totalFocusedSec === 0) {
    return `允许自己慢半拍，也是专注的一部分。这几天给自己留了一段安静的空白期，准备重新轻盈起势。\n\n用开源免费的小工具「微澜待办 Floating Todo」记录日常，不数断签、不催促，把今日温柔浮在手边。🫧`;
  }

  // moments (朋友圈 / 即刻)
  const peakPart = data.peakWindowLabel ? `，最容易进入状态的是${data.peakWindowLabel}` : '';
  const taskPart = topTask ? `，尤其开心把「${topTask}」顺利收尾了` : '';
  return `复盘了一下近 ${data.rangeDays} 天的专注轨迹：累计专注 ${focusLabel}，完成了 ${data.totalCompleted} 件小事${peakPart}${taskPart}。\n\n很喜欢「微澜待办 Floating Todo」这种不数断签的记录方式——把今日浮在手边，每一次不被打扰的沉浸，都值得被好好看见。🫧`;
}

// ---------------------------------------------------------------------------
// Canvas 2D Editorial Poster Renderer
// Supports Mobile 3:4 (900 x 1200) and Desktop 16:9 (1600 x 900)
// ---------------------------------------------------------------------------

const FONT_SERIF =
  '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "PMingLiU", Georgia, "Times New Roman", serif';
const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO =
  '"SF Mono", ui-monospace, "JetBrains Mono", Menlo, Monaco, Consolas, monospace';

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

function drawHairline(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 1,
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const isCjkOrBreak = (s: string) => /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u3000-\u303f\uff00-\uffef]/.test(s);
  const lines: string[] = [];
  const paragraphs = text.split('\n');
  let truncated = false;

  for (let p = 0; p < paragraphs.length; p += 1) {
    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
    const para = paragraphs[p];
    if (!para) {
      lines.push('');
      continue;
    }

    const tokens =
      para.match(
        /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u3000-\u303f\uff00-\uffef]|[^\s\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u3000-\u303f\uff00-\uffef]+|\s+/g,
      ) ?? [];
    let current = '';

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!current && /^\s+$/.test(tok)) continue;
      const candidate = current + tok;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        const trimmed = current.trimEnd();
        const isClosingPunct = '。，、；：！？）》」】…—,.!?;:'.includes(tok.trim());
        if (isClosingPunct && isCjkOrBreak(trimmed.slice(-1)) && trimmed.length > 1) {
          const prevChars = Array.from(trimmed);
          const lastChar = prevChars.pop() ?? '';
          lines.push(prevChars.join(''));
          current = lastChar + tok;
        } else {
          lines.push(trimmed);
          current = /^\s+$/.test(tok) ? '' : tok;
        }
        if (lines.length >= maxLines) {
          truncated = i < tokens.length - 1 || current.length > 0 || p < paragraphs.length - 1;
          current = '';
          break;
        }
      }

      if (current && ctx.measureText(current).width > maxWidth) {
        const chars = Array.from(current);
        let chunk = '';
        for (let c = 0; c < chars.length; c += 1) {
          const nextChunk = chunk + chars[c];
          if (ctx.measureText(nextChunk).width > maxWidth && chunk.length > 0) {
            lines.push(chunk);
            chunk = chars[c];
            if (lines.length >= maxLines) {
              truncated = true;
              current = '';
              break;
            }
          } else {
            chunk = nextChunk;
          }
        }
        current = lines.length < maxLines ? chunk : '';
      }
    }

    if (current && lines.length < maxLines) {
      lines.push(current.trimEnd());
    } else if (current) {
      truncated = true;
    }
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1].trimEnd();
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines.slice(0, maxLines);
}

function drawAtmosphericBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ShareThemeSpec,
) {
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.55, theme.bgMid);
  bgGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft watercolor washes (upper-right, lower-left, center-right)
  const g1 = ctx.createRadialGradient(
    width * 0.84,
    height * 0.16,
    24,
    width * 0.84,
    height * 0.16,
    Math.max(width, height) * 0.44,
  );
  g1.addColorStop(0, theme.glowA);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  const g2 = ctx.createRadialGradient(
    width * 0.14,
    height * 0.86,
    20,
    width * 0.14,
    height * 0.86,
    Math.max(width, height) * 0.42,
  );
  g2.addColorStop(0, theme.glowB);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  const g3 = ctx.createRadialGradient(
    width * 0.52,
    height * 0.52,
    10,
    width * 0.52,
    height * 0.52,
    Math.max(width, height) * 0.48,
  );
  g3.addColorStop(0, theme.glowC);
  g3.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g3;
  ctx.fillRect(0, 0, width, height);

  // Delicate architectural concentric water ripples radiating from top-right margin
  ctx.save();
  const originX = width * 0.94;
  const originY = height * 0.08;
  const baseR = Math.min(width, height) * 0.15;
  const stepR = Math.min(width, height) * 0.085;
  ctx.strokeStyle = theme.accent;
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(originX, originY, baseR + i * stepR, 0, Math.PI * 2);
    ctx.globalAlpha = (theme.isDark ? 0.12 : 0.095) - i * 0.015;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
  ctx.restore();
}

function drawWaterDropEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  accent: string,
  emerald: string,
  withHalo = false,
) {
  ctx.save();
  if (withHalo) {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.12;
    ctx.fill();
  }

  // Elliptical water ripple base rings
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.2, size * 0.045);

  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.16, size * 0.44, size * 0.18, 0, 0, Math.PI * 2);
  ctx.globalAlpha = 0.36;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.16, size * 0.28, size * 0.11, 0, 0, Math.PI * 2);
  ctx.globalAlpha = 0.68;
  ctx.stroke();

  // Serene water droplet rising from center
  const dropTopY = cy - size * 0.34;
  const dropBotY = cy + size * 0.14;
  const dropR = size * 0.18;
  const grad = ctx.createLinearGradient(cx, dropTopY, cx, dropBotY);
  grad.addColorStop(0, emerald);
  grad.addColorStop(1, accent);

  ctx.beginPath();
  ctx.moveTo(cx, dropTopY);
  ctx.bezierCurveTo(
    cx + dropR * 1.15,
    cy - size * 0.06,
    cx + dropR * 1.15,
    dropBotY,
    cx,
    dropBotY,
  );
  ctx.bezierCurveTo(
    cx - dropR * 1.15,
    dropBotY,
    cx - dropR * 1.15,
    cy - size * 0.06,
    cx,
    dropTopY,
  );
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.globalAlpha = 0.92;
  ctx.fill();

  // Tiny specular highlight inside droplet
  ctx.beginPath();
  ctx.arc(cx - dropR * 0.26, cy - size * 0.04, size * 0.038, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 0.72;
  ctx.fill();
  ctx.restore();
}

function drawSproutLeafIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.8, r * 0.15);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Stem
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.58);
  ctx.lineTo(cx, cy - r * 0.16);
  ctx.stroke();

  // Left leaf
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.12);
  ctx.quadraticCurveTo(cx - r * 0.75, cy - r * 0.02, cx - r * 0.56, cy - r * 0.56);
  ctx.quadraticCurveTo(cx - r * 0.02, cy - r * 0.44, cx, cy + r * 0.12);
  ctx.fillStyle = color;
  ctx.fill();

  // Right leaf
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.04);
  ctx.quadraticCurveTo(cx + r * 0.72, cy - r * 0.16, cx + r * 0.58, cy - r * 0.64);
  ctx.quadraticCurveTo(cx + r * 0.06, cy - r * 0.52, cx, cy - r * 0.04);
  ctx.fill();
  ctx.restore();
}

function drawConcentricRippleOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  intensity: number,
  isToday: boolean,
  maxRadius: number,
  theme: ShareThemeSpec,
) {
  ctx.save();
  const activeColor = isToday ? theme.emerald : theme.accent;

  if (intensity <= 0 && !isToday) {
    ctx.beginPath();
    ctx.arc(cx, cy, maxRadius * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = theme.orbEmpty;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, maxRadius * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = theme.orbEmpty;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
    return;
  }

  const norm = isToday ? Math.max(0.75, intensity) : Math.max(0.28, intensity);
  const outerR = maxRadius * (0.60 + norm * 0.40);

  // Soft outer watercolor halo
  const haloGrad = ctx.createRadialGradient(cx, cy, outerR * 0.15, cx, cy, outerR * 1.15);
  haloGrad.addColorStop(0, activeColor);
  haloGrad.addColorStop(0.68, activeColor);
  haloGrad.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.beginPath();
  ctx.arc(cx, cy, outerR * 1.12, 0, Math.PI * 2);
  ctx.fillStyle = haloGrad;
  ctx.globalAlpha = isToday ? 0.24 : 0.10 + norm * 0.12;
  ctx.fill();

  // Concentric translucent water rings (3 layers)
  const rings = [1.0, 0.72, 0.45];
  rings.forEach((factor, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * factor, 0, Math.PI * 2);
    ctx.fillStyle = activeColor;
    ctx.globalAlpha = isToday
      ? 0.14 + idx * 0.12
      : 0.08 + idx * (0.07 + norm * 0.06);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, outerR * factor, 0, Math.PI * 2);
    ctx.strokeStyle = activeColor;
    ctx.globalAlpha = isToday ? 0.42 - idx * 0.06 : 0.24 + norm * 0.14;
    ctx.lineWidth = isToday ? 1.5 : 1.05;
    ctx.stroke();
  });

  // Crisp luminous core
  const coreR = Math.max(6, outerR * (isToday ? 0.28 : 0.22));
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
  ctx.fillStyle = activeColor;
  ctx.globalAlpha = isToday ? 0.96 : 0.48 + norm * 0.42;
  ctx.fill();

  if (isToday) {
    ctx.beginPath();
    ctx.arc(cx, cy, coreR + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = theme.isDark ? '#ECF8F6' : '#FFFFFF';
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

function buildKpis(data: TrajectoryShareData, theme: ShareThemeSpec) {
  const isZh = data.locale === 'zh-CN';
  return [
    {
      label: isZh ? '累计专注' : 'Focused',
      value: formatFocusedDuration(data.totalFocusedSec, data.locale),
      sub: data.peakWindowLabel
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
            : plural(data.highPriorityDone, 'key milestone', 'key milestones')
          : isZh
            ? `含 ${data.totalSubtasksDone} 个子步骤`
            : `${plural(data.totalSubtasksDone, 'step', 'steps')} done`,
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
}

function drawTopEditorialHeader(
  ctx: CanvasRenderingContext2D,
  width: number,
  padX: number,
  y: number,
  data: TrajectoryShareData,
  theme: ShareThemeSpec,
) {
  const isZh = data.locale === 'zh-CN';
  const dateDisplay = data.logicalToday.replace(/-/g, '.');

  drawWaterDropEmblem(ctx, padX + 20, y + 18, 38, theme.accent, theme.emerald);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  // Delicate hairline date pill on right (measure first so header title never overlaps pill)
  const periodText = isZh
    ? `近 ${data.rangeDays} 天 · ${dateDisplay}`
    : `Last ${data.rangeDays}d · ${dateDisplay}`;
  ctx.font = `500 15.5px ${FONT_MONO}`;
  const pillW = ctx.measureText(periodText).width + 32;
  const pillX = width - padX - pillW;

  ctx.fillStyle = theme.textSecondary;
  ctx.font = `500 19px ${FONT_SANS}`;
  const maxHeaderTitleW = Math.max(120, pillX - (padX + 52) - 18);
  ctx.fillText(
    isZh ? '微澜回声  ·  RIPPLE ECHO' : 'RIPPLE ECHO',
    padX + 52,
    y + 19,
    maxHeaderTitleW,
  );
  roundRectPath(ctx, pillX, y + 1, pillW, 36, 18);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.accentBorder;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = theme.textSecondary;
  ctx.textAlign = 'center';
  ctx.fillText(periodText, pillX + pillW / 2, y + 19);
  ctx.textAlign = 'left';

  drawHairline(ctx, padX, y + 54, width - padX, y + 54, theme.hairline, 1);
  return y + 54;
}

function drawHeroEditorialStatement(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  stamp: ShareMoodStamp,
  theme: ShareThemeSpec,
  headlineSize: number,
  noteSize: number,
  maxHeadlineLines: number,
  maxNoteLines: number,
): number {
  // Refined mood stamp pill
  ctx.font = `600 16px ${FONT_SANS}`;
  const badgeLabel = `✦  ${stamp.badge}`;
  const badgeW = ctx.measureText(badgeLabel).width + 30;
  roundRectPath(ctx, x, y, badgeW, 34, 17);
  ctx.fillStyle = theme.accentSoft;
  ctx.fill();
  ctx.strokeStyle = theme.accentBorder;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, x + 15, y + 17);

  // Editorial Serif Headline
  let curY = y + 56;
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `700 ${headlineSize}px ${FONT_SERIF}`;
  ctx.textBaseline = 'top';
  const headlineLines = wrapTextLines(ctx, stamp.headline, maxW, maxHeadlineLines);
  const headlineStep = Math.round(headlineSize * 1.38);
  for (const line of headlineLines) {
    ctx.fillText(line, x, curY, maxW);
    curY += headlineStep;
  }

  // Calm Poetic Subtitle
  curY += 14;
  ctx.fillStyle = theme.textSecondary;
  ctx.font = `400 ${noteSize}px ${FONT_SANS}`;
  const noteLines = wrapTextLines(ctx, stamp.poeticNote, maxW, maxNoteLines);
  const noteStep = Math.round(noteSize * 1.56);
  for (const line of noteLines) {
    ctx.fillText(line, x, curY);
    curY += noteStep;
  }

  return curY;
}

function drawArchitecturalMetricStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  data: TrajectoryShareData,
  theme: ShareThemeSpec,
  numSize: number,
) {
  const kpis = buildKpis(data, theme);
  const colW = width / 3;
  const subOffsetY = 30 + Math.round(numSize * 1.24);
  const colH = Math.max(108, subOffsetY + 24);

  kpis.forEach((kpi, idx) => {
    const colX = x + idx * colW;
    const textX = idx === 0 ? colX : colX + 22;
    const maxColTextW = Math.max(80, colW - (idx === 0 ? 18 : 32));

    if (idx > 0) {
      drawHairline(ctx, colX, y + 4, colX, y + colH - 4, theme.hairline, 1);
    }

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.textMuted;
    ctx.font = `500 15.5px ${FONT_SANS}`;
    ctx.fillText(kpi.label, textX, y + 2, maxColTextW);

    let fittedSize = numSize;
    ctx.fillStyle = kpi.color;
    ctx.font = `700 ${fittedSize}px ${FONT_SERIF}`;
    while (fittedSize > 24 && ctx.measureText(kpi.value).width > maxColTextW) {
      fittedSize -= 2;
      ctx.font = `700 ${fittedSize}px ${FONT_SERIF}`;
    }
    ctx.fillText(kpi.value, textX, y + 28, maxColTextW);

    ctx.fillStyle = theme.textSecondary;
    ctx.font = `400 14.5px ${FONT_SANS}`;
    const subLine = wrapTextLines(ctx, kpi.sub, maxColTextW, 1)[0] ?? '';
    ctx.fillText(subLine, textX, y + subOffsetY, maxColTextW);
  });

  return y + colH;
}

function drawRhythmShowcasePanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  data: TrajectoryShareData,
  theme: ShareThemeSpec,
) {
  const isZh = data.locale === 'zh-CN';

  // Single frosted-vellum container
  roundRectPath(ctx, x, y, width, height, 24);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const innerPadX = 30;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const rhythmTitle = isZh ? '专注节律涟漪' : 'Focus Ripple Rhythm';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `600 19px ${FONT_SANS}`;
  const rhythmTitleW = ctx.measureText(rhythmTitle).width;
  ctx.fillText(rhythmTitle, x + innerPadX, y + 24);

  ctx.fillStyle = theme.textMuted;
  ctx.font = `400 14.5px ${FONT_SANS}`;
  ctx.textAlign = 'right';
  const maxRhythmSubW = Math.max(120, width - innerPadX * 2 - rhythmTitleW - 20);
  ctx.fillText(
    isZh ? '不数断签，只记录每一次向前泛起的涟漪' : 'Every calm ripple forward counts',
    x + width - innerPadX,
    y + 27,
    maxRhythmSubW,
  );
  ctx.textAlign = 'left';

  if (data.rangeDays === 7) {
    const usableW = width - innerPadX * 2;
    const colW = usableW / 7;
    const axisY = y + Math.round(height * 0.56);
    const maxOrbR = Math.min(40, Math.round(colW * 0.36));

    // Subtle horizontal dashed water axis
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 5]);
    ctx.moveTo(x + innerPadX + 12, axisY);
    ctx.lineTo(x + width - innerPadX - 12, axisY);
    ctx.strokeStyle = theme.rippleAxis;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    const buckets = data.buckets.slice(-7);
    const displayBuckets: ShareDayBucket[] =
      buckets.length === 7
        ? buckets
        : Array.from({ length: 7 }, (_, i) =>
            buckets[i] ?? {
              dateStr: '',
              shortLabel: '',
              weekdayLabel: ['一', '二', '三', '四', '五', '六', '日'][i] ?? '',
              completedCount: 0,
              focusedSec: 0,
              intensity: 0,
            },
          );

    displayBuckets.forEach((b, idx) => {
      const cx = x + innerPadX + colW * idx + colW / 2;
      const isToday = b.dateStr === data.logicalToday || (buckets.length === 0 && idx === 6);
      drawConcentricRippleOrb(ctx, cx, axisY, b.intensity, isToday, maxOrbR, theme);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isToday ? theme.emerald : theme.textMuted;
      ctx.font = `${isToday ? '600' : '500'} 14.5px ${FONT_SANS}`;
      const dayLabel = isToday
        ? isZh
          ? '今日'
          : 'Now'
        : isZh
          ? `周${b.weekdayLabel}`
          : b.weekdayLabel;
      ctx.fillText(dayLabel, cx, axisY + maxOrbR + 14);
    });
    ctx.textAlign = 'left';
  } else {
    // 30-day 10x3 translucent ripple matrix
    const cols = 10;
    const rows = 3;
    const gap = 10;
    const gridW = width - innerPadX * 2;
    const tileW = (gridW - gap * (cols - 1)) / cols;
    const gridAvailH = height - 88;
    const tileH = Math.min(34, Math.floor((gridAvailH - gap * (rows - 1)) / rows));
    const startX = x + innerPadX;
    const startY = y + 66 + Math.max(0, Math.floor((gridAvailH - (tileH * rows + gap * (rows - 1))) / 2));

    data.buckets.slice(-30).forEach((b, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = startX + col * (tileW + gap);
      const ty = startY + row * (tileH + gap);
      const isToday = b.dateStr === data.logicalToday;

      roundRectPath(ctx, tx, ty, tileW, tileH, 9);
      ctx.save();
      ctx.fillStyle =
        b.intensity === 0 ? theme.orbEmpty : isToday ? theme.emerald : theme.accent;
      ctx.globalAlpha = b.intensity === 0 ? 1 : 0.24 + b.intensity * 0.72;
      ctx.fill();
      if (isToday) {
        ctx.strokeStyle = theme.emerald;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    });
  }
}

function drawHighlightsSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  availH: number,
  data: TrajectoryShareData,
  options: ShareCardOptions,
  theme: ShareThemeSpec,
) {
  const isZh = data.locale === 'zh-CN';

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `700 20px ${FONT_SERIF}`;
  ctx.fillText(
    options.hideTaskTitles
      ? isZh
        ? '专注留白 · 隐私模式'
        : 'Focus Sanctuary · Private Mode'
      : isZh
        ? '高光时刻'
        : 'Highlight Moments',
    x,
    y,
  );

  const listTop = y + 36;

  if (options.hideTaskTitles || data.highlights.length === 0) {
    const boxH = Math.max(106, Math.min(148, availH - 42));
    roundRectPath(ctx, x, listTop, width, boxH, 18);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = theme.textSecondary;
    ctx.font = `500 17.5px ${FONT_SANS}`;
    const sanctuaryHeadline = options.hideTaskTitles
      ? isZh
        ? '已隐去具体工作事项标题，仅分享这段安静向前的节律'
        : 'Specific task titles are hidden — sharing only the calm rhythm'
      : isZh
        ? '完成事项后，你的高光轨迹会在这里温柔沉淀'
        : 'Completed milestones will gently gather here';
    const sLines = wrapTextLines(ctx, sanctuaryHeadline, width - 52, 2);
    let sy = listTop + Math.max(22, Math.floor((boxH - sLines.length * 28 - 28) / 2));
    for (const line of sLines) {
      ctx.fillText(line, x + 26, sy);
      sy += 28;
    }

    ctx.fillStyle = theme.textMuted;
    ctx.font = `400 14.5px ${FONT_SANS}`;
    const metaParts: string[] = [];
    if (data.peakWindowLabel) {
      metaParts.push(
        isZh
          ? `黄金心流：${data.peakWindowLabel} (${data.peakWindowRange})`
          : `Golden hour: ${data.peakWindowLabel} (${data.peakWindowRange})`,
      );
    }
    if (data.totalSubtasksDone > 0) {
      metaParts.push(isZh ? `推进 ${data.totalSubtasksDone} 个子步骤` : `${plural(data.totalSubtasksDone, 'subtask', 'subtasks')} done`);
    }
    if (metaParts.length === 0) {
      metaParts.push(isZh ? '不追赶完美，只记录每一次真实推进' : 'Steady progress over perfection');
    }
    const metaLine = wrapTextLines(ctx, metaParts.join('  ·  '), width - 52, 1)[0] ?? '';
    ctx.fillText(metaLine, x + 26, sy + 6, width - 52);
    return;
  }

  const maxItems = availH >= 232 ? 4 : availH >= 180 ? 3 : 2;
  const items = data.highlights.slice(0, maxItems);
  const rowH = Math.min(52, Math.floor((availH - 42) / Math.max(1, items.length)));

  items.forEach((item, idx) => {
    const ry = listTop + idx * rowH;
    const midY = ry + rowH / 2;

    if (idx > 0) {
      drawHairline(ctx, x, ry, x + width, ry, theme.hairline, 1);
    }

    drawSproutLeafIcon(ctx, x + 12, midY + 1, 11.5, theme.emerald);

    // Right-aligned subtle mono duration + date
    const durText = item.focusedSec >= 60 ? formatFocusedDuration(item.focusedSec, data.locale) : '';
    const metaText = durText ? `${durText} · ${item.dateLabel}` : item.dateLabel;
    ctx.font = `500 14.5px ${FONT_MONO}`;
    const metaW = ctx.measureText(metaText).width;
    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(metaText, x + width, midY);

    // Left task title
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `500 17.5px ${FONT_SANS}`;
    const maxTitleW = Math.max(120, width - 36 - metaW - 22);
    const tLine = wrapTextLines(ctx, item.title, maxTitleW, 1)[0] ?? item.title;
    ctx.fillText(tLine, x + 34, midY, maxTitleW);
  });
  ctx.textBaseline = 'top';
}

function drawPetPosterEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  theme: ShareThemeSpec,
) {
  ctx.save();

  // Soft watercolor halo behind emblem
  const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.28);
  halo.addColorStop(0, theme.accent);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.28, 0, Math.PI * 2);
  ctx.fill();

  // Small upturned feathered tail (left rear)
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = theme.emerald;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.45, cy + r * 0.3);
  ctx.quadraticCurveTo(cx - r * 0.88, cy + r * 0.08, cx - r * 0.96, cy - r * 0.16);
  ctx.quadraticCurveTo(cx - r * 0.72, cy - r * 0.02, cx - r * 0.38, cy + r * 0.2);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.74;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.22);
  ctx.quadraticCurveTo(cx - r * 0.96, cy - r * 0.08, cx - r * 1.04, cy - r * 0.42);
  ctx.quadraticCurveTo(cx - r * 0.78, cy - r * 0.26, cx - r * 0.34, cy + r * 0.08);
  ctx.closePath();
  ctx.fill();

  // Soft celadon wings tucked on lower flanks
  ctx.globalAlpha = 0.58;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.62, cy + r * 0.22, r * 0.24, r * 0.38, -0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.62, cy + r * 0.22, r * 0.24, r * 0.38, 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Tiny resting feet
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = theme.amber;
  ctx.lineWidth = Math.max(1.2, r * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.2, cy + r * 0.72);
  ctx.lineTo(cx - r * 0.24, cy + r * 0.88);
  ctx.moveTo(cx + r * 0.2, cy + r * 0.72);
  ctx.lineTo(cx + r * 0.24, cy + r * 0.88);
  ctx.stroke();

  // Plump cream-paper body
  const bodyGrad = ctx.createRadialGradient(
    cx - r * 0.16,
    cy - r * 0.22,
    r * 0.12,
    cx,
    cy + r * 0.08,
    r * 0.88,
  );
  bodyGrad.addColorStop(0, theme.cardBg);
  bodyGrad.addColorStop(1, theme.cardSubtleBg);

  ctx.globalAlpha = 1;
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = Math.max(1.1, r * 0.065);
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.08, r * 0.78, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.3;
  ctx.stroke();

  // Delicate celadon crown wash cap
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.08, r * 0.78, r * 0.68, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.56, r * 0.72, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional tiny emerald sprout accent on crown
  ctx.globalAlpha = 0.88;
  ctx.strokeStyle = theme.emerald;
  ctx.lineWidth = Math.max(1.1, r * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.58);
  ctx.quadraticCurveTo(cx + r * 0.02, cy - r * 0.78, cx + r * 0.04, cy - r * 0.84);
  ctx.stroke();

  ctx.fillStyle = theme.emerald;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.13, cy - r * 0.84, r * 0.14, r * 0.08, 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.17, cy - r * 0.86, r * 0.15, r * 0.08, -0.48, 0, Math.PI * 2);
  ctx.fill();

  // Warm tea cheek blushes
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = theme.amber;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.39, cy + r * 0.16, r * 0.14, r * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.39, cy + r * 0.16, r * 0.14, r * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();

  // Happy crescent smile eyes
  ctx.globalAlpha = 0.86;
  ctx.strokeStyle = theme.textPrimary;
  ctx.lineWidth = Math.max(1.5, r * 0.095);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - r * 0.25, cy + r * 0.06, r * 0.115, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + r * 0.25, cy + r * 0.06, r * 0.115, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Tiny amber beak
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = theme.amber;
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.06);
  ctx.lineTo(cx + r * 0.11, cy + r * 0.14);
  ctx.lineTo(cx, cy + r * 0.22);
  ctx.lineTo(cx - r * 0.11, cy + r * 0.14);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawColophonFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  footerTopY: number,
  padX: number,
  data: TrajectoryShareData,
  theme: ShareThemeSpec,
  options?: ShareCardOptions,
) {
  const copy = buildColophonCopy(data.locale);
  drawHairline(ctx, padX, footerTopY, width - padX, footerTopY, theme.hairline, 1);

  const midY = footerTopY + 46;
  if (options?.petVariant) {
    drawPetPosterEmblem(ctx, padX + 22, midY, 18, theme);
    const petQuote = getPetPosterQuote(
      options.petVariant,
      {
        totalCompleted: data.totalCompleted,
        totalFocusedSec: data.totalFocusedSec,
        streakDays: data.streakDays,
        petName: options.petName,
      },
      data.locale,
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `600 16.5px ${FONT_SANS}`;
    ctx.fillText(`${petQuote.speaker} · ${copy.brand}`, padX + 54, footerTopY + 22);

    ctx.fillStyle = theme.textSecondary;
    ctx.font = `400 14px ${FONT_SANS}`;
    ctx.fillText(petQuote.quote, padX + 54, footerTopY + 48);
  } else {
    drawWaterDropEmblem(ctx, padX + 20, midY, 34, theme.accent, theme.emerald, true);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `600 18px ${FONT_SANS}`;
    ctx.fillText(copy.brand, padX + 54, footerTopY + 23);

    ctx.fillStyle = theme.textMuted;
    ctx.font = `400 14.5px ${FONT_SANS}`;
    ctx.fillText(copy.tagline, padX + 54, footerTopY + 49);
  }

  // Subtle right-aligned discovery cue for social sharing (Xiaohongshu / Moments)
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textMuted;
  ctx.globalAlpha = 0.78;
  ctx.font = `500 13.5px ${FONT_SANS}`;
  ctx.fillText(copy.searchHint, width - padX, midY);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

function renderMobilePoster(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: TrajectoryShareData,
  options: ShareCardOptions,
  theme: ShareThemeSpec,
  stamp: ShareMoodStamp,
) {
  const padX = 60;
  const contentW = width - padX * 2;

  // 1. Top Editorial Header
  let y = drawTopEditorialHeader(ctx, width, padX, 44, data, theme);
  y += 34;

  // 2. Open-Canvas Hero Statement
  y = drawHeroEditorialStatement(ctx, padX, y, contentW, stamp, theme, 44, 19.5, 2, 3);
  y += 26;

  // 3. Hairline + 3-Column Architectural Metric Strip
  drawHairline(ctx, padX, y, width - padX, y, theme.hairline, 1);
  y += 24;
  y = drawArchitecturalMetricStrip(ctx, padX, y, contentW, data, theme, 40);
  y += 26;

  // 4. Frosted Vellum Rhythm Showcase
  const rhythmH = data.rangeDays === 7 ? 216 : 226;
  drawRhythmShowcasePanel(ctx, padX, y, contentW, rhythmH, data, theme);
  y += rhythmH + 34;

  // 5. Open-Canvas Highlight Moments / Privacy Sanctuary
  const showColophon = resolveShowBrandColophon(options);
  const footerTopY = showColophon ? height - 108 : height - 48;
  const availH = Math.max(104, footerTopY - y - 16);
  drawHighlightsSection(ctx, padX, y, contentW, availH, data, options, theme);

  // 6. Quiet Gallery Colophon Footer (on by default, 1-click toggleable)
  if (showColophon) {
    drawColophonFooter(ctx, width, footerTopY, padX, data, theme, options);
  }
}

function renderDesktopPoster(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: TrajectoryShareData,
  options: ShareCardOptions,
  theme: ShareThemeSpec,
  stamp: ShareMoodStamp,
) {
  const padX = 72;
  const contentW = width - padX * 2;

  // 1. Top Full-Width Editorial Header
  const headerBottom = drawTopEditorialHeader(ctx, width, padX, 42, data, theme);
  const showColophon = resolveShowBrandColophon(options);
  const bodyTop = headerBottom + 44;
  const footerTopY = showColophon ? height - 106 : height - 48;
  const bodyH = footerTopY - bodyTop - 28;

  // Two-column editorial spread
  const colGap = 64;
  const leftW = Math.round(contentW * 0.45);
  const rightX = padX + leftW + colGap;
  const rightW = contentW - leftW - colGap;

  // Left Column: Hero Statement + Hairline + 3-Column Metric Strip (poised editorial balance)
  const heroStartY = bodyTop + 36;
  const heroEndY = drawHeroEditorialStatement(ctx, padX, heroStartY, leftW, stamp, theme, 46, 20, 3, 4);
  const metricDividerY = Math.min(footerTopY - 196, Math.max(heroEndY + 62, bodyTop + 310));
  drawHairline(ctx, padX, metricDividerY, padX + leftW, metricDividerY, theme.hairline, 1);
  drawArchitecturalMetricStrip(ctx, padX, metricDividerY + 32, leftW, data, theme, 38);

  // Subtle vertical editorial rule between columns
  drawHairline(ctx, padX + leftW + colGap / 2, bodyTop + 6, padX + leftW + colGap / 2, footerTopY - 34, theme.hairline, 1);

  // Right Column Top: Frosted Vellum Rhythm Showcase
  const rhythmH = data.rangeDays === 7 ? 236 : 244;
  drawRhythmShowcasePanel(ctx, rightX, bodyTop, rightW, rhythmH, data, theme);

  // Right Column Bottom: Highlight Moments / Privacy Sanctuary
  const highlightsTop = bodyTop + rhythmH + 34;
  const highlightsAvailH = Math.max(170, bodyH - rhythmH - 34);
  drawHighlightsSection(ctx, rightX, highlightsTop, rightW, highlightsAvailH, data, options, theme);

  // Bottom Full-Width Gallery Colophon Footer (on by default, 1-click toggleable)
  if (showColophon) {
    drawColophonFooter(ctx, width, footerTopY, padX, data, theme, options);
  }
}

export function renderTrajectoryShareCard(
  data: TrajectoryShareData,
  options: ShareCardOptions,
): HTMLCanvasElement {
  const layout = getShareLayout(options.layout);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const theme = getShareTheme(options.theme);
  const stamp = buildEmotionalMoodStamp(data);

  drawAtmosphericBackdrop(ctx, layout.width, layout.height, theme);

  if (layout.id === 'desktop') {
    renderDesktopPoster(ctx, layout.width, layout.height, data, options, theme, stamp);
  } else {
    renderMobilePoster(ctx, layout.width, layout.height, data, options, theme, stamp);
  }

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
