import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import lanzai3dPeek from '../assets/pets/lanzai-3d-peek.png';
import lanzai3dCelebrate from '../assets/pets/lanzai-3d-celebrate.png';
import tuanzi3dPeek from '../assets/pets/tuanzi-3d-peek.png';
import tuanzi3dCelebrate from '../assets/pets/tuanzi-3d-celebrate.png';
import ata3dPeek from '../assets/pets/ata-3d-peek.png';
import ata3dCelebrate from '../assets/pets/ata-3d-celebrate.png';
import {
  PET_ACCESSORIES,
  PET_VARIANTS,
  earnPetRippleEnergy,
  loadAppearancePrefs,
  saveAppearancePrefs,
  subscribePetEvent,
  type PetAccessoryId,
  type PetMood,
  type PetVariantId,
} from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';
import {
  PET_LONG_PRESS_MS,
  PET_MANUAL_FEED_COOLDOWN_MS,
  clampPetBubbleCoords,
  shouldCancelLongPressOnMove,
  type ClampedPetBubbleCoords,
  type PetBubblePlacement,
  type PetMicroAction,
} from '../lib/petMotion';

export type PetTimePhase = 'morning' | 'day' | 'noon' | 'afternoon' | 'evening' | 'night';
export type PetMilestone = 'none' | 'flow45' | 'deep90';

export function resolvePetTimePhase(now: Date = new Date()): PetTimePhase {
  const h = now.getHours();
  if (h >= 6 && h < 9) return 'morning';
  if (h >= 9 && h < 12) return 'day';
  if (h >= 12 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 20) return 'evening';
  return 'night';
}

export function resolvePetMilestone(focusedSec: number): PetMilestone {
  if (focusedSec >= 90 * 60) return 'deep90';
  if (focusedSec >= 45 * 60) return 'flow45';
  return 'none';
}

/**
 * Derive automatic mood from current focus & time context (#69).
 * Priority: celebrating > feeding > reminder > ai_waiting > focusing > paused > overdue > sleepy > idle
 */
export function resolveAutoPetMood(params: {
  isFocusing: boolean;
  isPaused?: boolean;
  hasOverdue?: boolean;
  hasAiWaiting?: boolean;
  isFeeding?: boolean;
  hasReminder?: boolean;
  allDoneToday?: boolean;
  now?: Date;
}): PetMood {
  if (params.allDoneToday) return 'celebrating';
  if (params.isFeeding) return 'feeding';
  if (params.hasReminder) return 'reminder';
  if (params.hasAiWaiting) return 'ai_waiting';
  if (params.isFocusing) return 'focusing';
  if (params.isPaused) return 'paused';
  if (params.hasOverdue) return 'overdue';
  const hour = (params.now ?? new Date()).getHours();
  if (hour >= 22 || hour < 6) return 'sleepy';
  return 'idle';
}

/** Real-time-aligned shift/switch greeting (#70). */
export function getPetShiftGreeting(
  variant: PetVariantId,
  locale: ResolvedLocale,
  now: Date = new Date(),
  petName?: string,
): string {
  const isZh = locale === 'zh-CN';
  const phase = resolvePetTimePhase(now);
  const name = getPetDisplayName(variant, locale, petName);

  const phaseZh: Record<PetTimePhase, string> = {
    morning: '早安晨光正好',
    day: '上午思路清透',
    noon: '午间慢半拍',
    afternoon: '午后茶歇时分',
    evening: '傍晚余晖温柔',
    night: now.getHours() >= 20 && now.getHours() < 22 ? '晚间灯火轻柔' : '夜深灯火轻柔',
  };
  const phaseEn: Record<PetTimePhase, string> = {
    morning: 'Good morning',
    day: 'Bright morning',
    noon: 'Midday breather',
    afternoon: 'Afternoon flow',
    evening: 'Calm evening',
    night: 'Late night',
  };

  if (variant === 'otter') {
    return isZh
      ? `${phaseZh[phase]}，我拎着小灯来接班啦`
      : `${phaseEn[phase]} — ${name} checking in with the warm lantern`;
  }
  if (variant === 'cat') {
    return isZh
      ? `${phaseZh[phase]}，我伸个懒腰来陪你啦喵`
      : `${phaseEn[phase]} — ${name} stretched in to cheer you on~`;
  }
  return isZh
    ? `${phaseZh[phase]}，我来为你守着安静水面啦`
    : `${phaseEn[phase]} — ${name} keeping the water calm beside you`;
}

export function getPetDisplayName(
  variant: PetVariantId,
  locale: ResolvedLocale,
  customName?: string,
): string {
  const trimmed = customName?.trim();
  if (trimmed) return trimmed;
  const meta = PET_VARIANTS.find((v) => v.id === variant);
  if (!meta) return locale === 'zh-CN' ? '澜仔' : 'Dew';
  return locale === 'zh-CN' ? meta.nameZh : meta.nameEn;
}

// ==================== PERSONA-DRIVEN LINE POOLS (#62, #65) ====================
// 澜仔 (dewdrop): calm, poetic daytime guardian
// 团子 (cat): warm, chatty, foodie cheerleader
// 阿獭 (otter): cozy night-owl lantern keeper

type PersonaLineMap = Record<PetMood, string[]>;

const ZH_PERSONA_LINES: Record<PetVariantId, PersonaLineMap> = {
  dewdrop: {
    idle: [
      '水面平平，挑一件小事泛起第一圈微澜吧',
      '微澜待命，先做最轻的那一步就好',
      '我在角落静静飘着，等你点亮今天',
      '不急不赶，按自己的呼吸节奏来',
      '水面清透，适合把思绪理成一条线',
      '喝口温水，顺手看看下一件小事？',
      '今天留点白也没关系，慢慢来',
      '哪怕只推进五分钟，水面也会亮起来',
    ],
    focusing: [
      '心流已起，我帮你守着这片安静水面',
      '只看眼前这一件事，外面的喧嚣我挡着',
      '稳稳推进中，每一分钟都在泛起微澜',
      '呼吸放慢，手感正好，继续往前吧',
      '这一段安静的时间，完全属于你',
      '思路像溪水一样流得很顺呢',
      '我在旁边轻声陪着，不打扰你',
      '专注的涟漪一圈圈扩开啦',
    ],
    paused: [
      '暂歇一下也好，伸个懒腰再回来',
      '进度我都帮你按在水面上了，放心去倒杯水',
      '停顿不是中断，是给思绪透口气',
      '眨眨眼，看看窗外远处歇十秒吧',
      '我替你看着计时器，歇好了再点继续',
      '松松肩膀，等下回来会更顺手',
      '短暂留白，往往能冒出好点子',
      '不着急，我在原地等你回来',
    ],
    overdue: [
      '有点超预估啦，没关系，拆成更小一步试试？',
      '时间悄悄溜走了一点，先深呼吸再接着做',
      '节奏偏慢也是常事，调整一下就好，不焦虑',
      '这件事比想象中厚重一点，允许它多花点时间',
      '要不要先收个尾，剩下的顺延到明天？',
      '别责怪自己，能一直在推进就很棒了',
      '水流慢一点也能到岸，我们稳稳来',
      '超时只是提醒看看节奏，不是催促你哦',
    ],
    ai_waiting: [
      'AI 伙伴那边举起小牌子啦，等你点个头',
      '有位 AI 协作者完成了阶段活，等你确认哦',
      '水面传来轻响，AI 小队在等你下一句指令',
      'AI 助手举手示意中，方便时瞄一眼吧',
      '协作节点到了，点开看看 AI 准备好的结果？',
      '不用急，AI 伙伴乖乖举牌等你回来',
      '那边亮起小绿灯了，去接力一下吧',
      '我帮你记着呢，AI 正在安静等你批复',
    ],
    celebrating: [
      '今日微澜圆满落幕，给自己泡杯喜欢的吧',
      '全部清零！水面亮晶晶的，你真棒',
      '每一颗嫩芽都点亮啦，安心享受余下的时光',
      '今天节奏握得太稳了，收工快乐',
      '清清爽爽的清单，是最好的晚风礼物',
      '为你鼓掌，今天的自己值得好好夸一夸',
      '水面一片澄澈，去放松一下眼睛吧',
      '又一段安静而笃定的日子收官啦',
    ],
    reminder: [
      '轻拍一下：起来走两步、喝口温水吧',
      '眼睛辛苦啦，眺望远处二十秒歇一歇',
      '水面提醒：松松颈椎，喝口水润润喉',
      '站起来活动一下手腕，回来更有精神',
      '给大脑换换气，喝口水再继续呀',
      '温柔插播：眨眨眼，放松一下眉心',
      '久坐提醒到站，伸个大大的懒腰吧',
      '休息也是专注的一部分，歇两分钟吧',
    ],
    sleepy: [
      '夜色渐沉，剩下的留给明早的自己吧',
      '水面泛着月光，差不多可以安心收工啦',
      '晚风温柔，早点休息明天思路更清澈',
      '灯火轻柔，我陪你把最后一点收个尾',
      '困了就别硬撑，清单我都帮你守着呢',
      '今夜的涟漪够美啦，祝你好梦',
      '夜深了，眼睛也需要关机充充电',
      '慢慢收心，明早阳光里再见呀',
    ],
    petted: [
      '嘿嘿，水面泛起一圈开心的小波纹～',
      '被摸头啦！能量瞬间满格一点点',
      '咕噜～今天也要温柔对待自己哦',
      '贴贴！我在桌角一直陪着你呢',
      '呀，痒痒的，像被春风吹过水面',
      '收到你的好运拍拍，回你一朵小水花',
      '摸摸头，烦恼统统漂走啦',
      '开心！随时点我，我都在这儿',
    ],
    feeding: [
      '咕噜咕噜～喝下一滴清甜的涟漪水！',
      '子步骤 +1，嫩芽又长高了一毫米呢',
      '哇，清凉的水滴能量补给到位！',
      '一小步一小步，汇成大大的进步啦',
      '吸溜～真甜！继续推进下一小步吧',
      '水花叮咚响，感谢投喂今日进度！',
      '每一颗小水滴都被好好存起来啦',
      '能量 +1，离解锁新配饰又近一点啦',
    ],
  },
  cat: {
    idle: [
      '喵呜～今天先叼哪件小事开张呀？',
      '团子蹲好啦，要不要先来块小鱼干（我是说小任务）？',
      '尾巴摇摇，随时准备给你加油打气！',
      '软乎乎地趴在桌角，等你点名开干～',
      '先挑个 5 分钟能搞定的，热热身喵！',
      '喵？今天看起来元气满满的样子！',
      '肚子不饿，但很想看你勾选完成键！',
      '我在晒太阳等你，挑件顺眼的开始吧',
    ],
    focusing: [
      '嘘——团子收起爪爪，乖乖蹲在旁边守着你',
      '全神贯注的你超帅！干完这票奖励自己喝奶茶喵',
      '我在心里给你挥小旗子，冲鸭！',
      '稳住稳住，这波专注含金量拉满～',
      '耳朵竖起来帮你挡噪音，放心沉浸吧',
      '喵呜，这个节奏太丝滑了，保持住！',
      '团子全程围观，你已经超过好多分钟啦',
      '专注的样子闪闪发光，小鱼干都在朝你招手',
    ],
    paused: [
      '伸个大大的猫猫懒腰～喵呼！',
      '暂歇一下正好去倒杯热饮，团子帮你看摊儿',
      '揉揉爪子歇口气，等下回来一口气拿下',
      '暂停不是偷懒，是给猫猫（和你）充会儿电',
      '呼噜呼噜～歇完这几分钟状态更好哦',
      '我去舔舔毛，你去站起来晃两圈吧',
      '进度我都用肉垫按住了，跑不掉的喵',
      '喝口水吃颗糖，随时等你喊开始！',
    ],
    overdue: [
      '诶呀超了一点点时间，没关系，猫猫从不催人喵',
      '这件事比想象中难啃嘛，拆成两口慢慢嚼！',
      '别皱眉头啦，摸摸我，调整下节奏接着来',
      '超时而已，天不会塌，先做完手头这一小段',
      '要不要把剩下的留给明天？团子支持你！',
      '大工程本来就需要多点耐心，你已经很努力啦',
      '喵呜～给自己松松绑，慢一点也能赢',
      '不焦虑不焦虑，深呼吸三秒，我陪着你呢',
    ],
    ai_waiting: [
      '喵！AI 小伙伴举牌找你啦，快去瞅一眼～',
      '那边叮咚响啦，AI 干完活在等你验收呢',
      '团子帮你举着小牌子：AI 伙伴喊你接力！',
      'AI 协作者正在乖乖坐等你的下一句指令喵',
      '有新进展送达！方便时点开看看吧',
      '小耳朵听见啦，AI 在等你点个确认键',
      'AI 小队发来信号，去看看它交的作业吧',
      '别急，我帮你盯着呢，AI 一直在原地等你',
    ],
    celebrating: [
      '喵哈哈哈！全部清空，今晚加餐庆祝！',
      '太强啦！团子原地转三圈为你欢呼！',
      '今日任务大满贯，奖励自己一顿好吃的吧',
      '耶！清单干干净净，本喵宣布你今天满分！',
      '撒花撒花！快去躺平刷会儿喜欢的吧',
      '呼噜呼噜～和你一起收工太有成就感啦',
      '所有小鱼干都叼回窝里啦，棒呆！',
      '今日份闪闪发光已达成，安心玩耍去吧',
    ],
    reminder: [
      '喵呜！站起来扭扭腰，喝口水再继续呀',
      '团子提醒：再盯着屏幕眼睛要变成蚊香圈啦',
      '喝水时间到！咕咚咕咚，本喵监督你',
      '起来走两步吧，顺便活动一下发僵的肩膀',
      '休息两分钟，效率翻倍喵～',
      '眨眨眼看看窗外，给眼睛放个小假',
      '猫猫伸懒腰时间，你也跟着伸一下嘛',
      '喝口热茶润润嗓子，回来继续神勇！',
    ],
    sleepy: [
      '哈欠——团子卷成毛球啦，你也早点歇着吧',
      '天黑啦，剩下的交给明早精力满满的你喵',
      '眼皮打架了吗？快收工去钻被窝吧',
      '呼噜呼噜…明天的事明天再叼回来做',
      '夜深了别熬啦，猫猫陪你关灯晚安',
      '今天已经超棒了，快去好好睡一觉吧',
      '月亮挂起来了，团子宣布进入省电模式',
      '晚安喵～明天太阳出来再一起玩！',
    ],
    petted: [
      '呼噜呼噜呼噜～下巴下面再挠两下喵！',
      '喵呜～被顺毛的感觉太幸福啦',
      '贴贴蹭蹭！给你沾满今天的好运猫毛',
      '开心到踩奶！今天一定会顺顺利利的',
      '诶嘿，耳朵被摸得暖烘烘的～',
      '收到投喂的爱意！回你一个大大的呼噜',
      '再来一下嘛，团子今天超黏人',
      '被夸夸啦，尾巴翘成小天线咯！',
    ],
    feeding: [
      '啊呜！接住一颗亮晶晶的子步骤水滴！',
      '咔嚓咔嚓，推进一小步真香喵～',
      '投喂成功！团子感觉又能再陪你战十回合',
      '哇塞，进度条又往前拱了一截！',
      '咕咚～清爽的能量水滴，比小鱼干还解渴',
      '又啃下一小块，离整件完成超近啦！',
      '喵呜谢谢投喂，涟漪能量 +1 到账！',
      '步步为营，本喵给你打满分！',
    ],
  },
  otter: {
    idle: [
      '阿獭拎着小提灯来值班啦，不紧不慢往前漂',
      '漂在水面上最舒服，挑件小事一起顺流走吧',
      '怀里揣好小石头，随时准备陪你开工',
      '世界很吵，这里很静，按你的节奏来就好',
      '先做最顺手的一件，剩下的慢慢漂过来',
      '喝口热茶，我们把今天理得明明白白',
      '阿獭浮在水面等你，想什么时候开始都行',
      '稳扎稳打，每一件小事都会稳稳靠岸',
    ],
    focusing: [
      '小灯调暖了，阿獭安静浮在旁边陪你潜行',
      '顺流而下，这段专注手感真稳呀',
      '别管外界纷扰，我替你照亮手边这一小块',
      '一点点凿开硬骨头，你比想象中更有韧性',
      '安静的河流走得最远，继续保持这个节奏',
      '阿獭抱着小石子默默为你打拍子',
      '沉下心来的每一分钟，都在悄悄发光',
      '灯火不熄，我陪你把这件事稳稳做完',
    ],
    paused: [
      '靠岸歇口气吧，阿獭拉着你的手浮一会儿',
      '把船桨收起来歇两分钟，不着急赶路',
      '暂歇一下，去倒杯温水暖暖手吧',
      '进度都安安稳稳停在港湾里，歇好再出发',
      '闭上眼深呼吸三次，肩膀立刻就松下来啦',
      '水流不急，歇一歇再划更有劲儿',
      '阿獭替你看着水面，放心去走动一下',
      '缓一缓节奏，回来思路会更清亮',
    ],
    overdue: [
      '比预想多漂了一会儿，没关系，安全靠岸最重要',
      '时间多走了一点，说明这事本来就需要细磨',
      '别急着自责，看看能不能拆个小段先收尾',
      '顺水逆水都是风景，调整下配速接着走就好',
      '阿獭提着灯陪你，不催不赶，稳稳来',
      '要不要把尾声留给明天？体面收工也是智慧',
      '超预估只是刻度提醒，你的努力我都看见了',
      '深吸一口气，先完成眼前最小的一小步吧',
    ],
    ai_waiting: [
      '小提灯闪了闪：AI 伙伴举牌在岸边等你啦',
      'AI 协作者送来一封回信，方便时看看吧',
      '水面漂来信号灯，AI 小队等你确认下一步',
      '阿獭帮你举着提示牌，AI 正在安静候场呢',
      '那边忙完一轮了，去给 AI 伙伴点个头吧',
      '协作接力棒传到你手边啦，不急，随时看',
      '有位 AI 助手举手请示，点开就能接着跑',
      '灯火提示：AI 节点待确认，我帮你记着呢',
    ],
    celebrating: [
      '今日全部靠岸！阿獭为你点亮整片星光水面',
      '干得漂亮！收起船桨，今晚好好犒劳自己吧',
      '清单清零的瞬间，连晚风都变温柔了呢',
      '稳稳拿下今天，给你递上一杯热乎乎的晚安茶',
      '所有小石子都收进兜里啦，满满当当的成就感',
      '真了不起，安心关掉待办去享受生活吧',
      '水面星光点点，这是属于你的完美收工',
      '为你的笃定鼓掌，明天我们再一起漂呀',
    ],
    reminder: [
      '阿獭轻敲小灯：起身活动一下，喝口温水吧',
      '眼睛盯着屏幕好久啦，看看远处放松一下',
      '靠岸补给两分钟，伸个懒腰再继续航行',
      '松松肩颈，喝口热茶，状态立刻回血',
      '水波提醒：站起来走十步，别久坐哦',
      '给大脑吹吹风，歇一小会儿更清醒',
      '眨眨眼，喝口水，阿獭陪你慢半拍',
      '照顾好身体，才是最长久的专注秘诀',
    ],
    sleepy: [
      '夜深啦，阿獭点亮夜行提灯，陪你安心收尾',
      '星星都出来了，剩下的留给明天清晨吧',
      '困意是身体在喊你回家，早点休息哦',
      '拎着小灯送你去休息，清单我替你看着',
      '今夜已经做得够好了，盖好被子睡个好觉',
      '月光洒在水面上，祝你一夜好梦呀',
      '别熬太晚啦，阿獭也要抱着石子打盹咯',
      '晚安，明早我们再一起慢慢出发',
    ],
    petted: [
      '嘿嘿，阿獭把最亮的小石子分你一半！',
      '被拍拍头啦，肚皮暖洋洋的～',
      '拉住你的手一起漂，就不会飘散啦',
      '谢谢你的摸摸，小提灯都亮了一度呢',
      '咕噜～水獭肚皮特供治愈，烦恼退散！',
      '收到温柔补给，我也会好好陪着你的',
      '摇摇小尾巴，今天辛苦啦！',
      '贴贴！不管多晚，阿獭都在这里亮着灯',
    ],
    feeding: [
      '接住一滴清泉！阿獭开心地拍拍肚皮～',
      '子步骤落地，小提灯的暖光又亮了一格',
      '叮咚～一颗清凉涟漪水滴收入囊中！',
      '一小步一小步，我们离靠岸越来越近啦',
      '真甜！谢谢投喂，涟漪能量稳稳 +1',
      '水面泛起一圈金光，又完成一个小台阶',
      '积微成著，阿獭为你记下这颗小水滴',
      '能量满满，我们继续稳稳往前漂吧',
    ],
  },
};

const EN_PERSONA_LINES: Record<PetVariantId, PersonaLineMap> = {
  dewdrop: {
    idle: [
      'Calm water ahead — pick one small thing to ripple',
      'Standing by gently; start with the lightest step',
      'Drifting softly here whenever you are ready',
      'No rush at all — move at your own breathing pace',
      'Clear water makes a great canvas for one small win',
      'Take a sip of water and pick your next calm step',
      'Slow starts count too; ease in whenever it feels right',
      'Even five quiet minutes will brighten the surface',
    ],
    focusing: [
      'Flow engaged — keeping the water still beside you',
      'One thing at a time; I will guard the quiet',
      'Steady ripples building with every focused minute',
      'Breathe easy, you are right in your groove',
      'This uninterrupted stretch belongs completely to you',
      'Smooth current ahead — keep riding this wave',
      'Floating quietly beside you, zero interruptions',
      'Every focused minute leaves a lasting gentle ripple',
    ],
    paused: [
      'Good pause — stretch your shoulders and take a breath',
      'Progress safely held on the surface while you rest',
      'A brief pause keeps the current clear and fresh',
      'Look away from the screen for ten calm seconds',
      'Watching your timer while you grab a sip of water',
      'Unclench your jaw; you will come back sharper',
      'Quiet white space often sparks the best ideas',
      'No hurry — I am right here when you resume',
    ],
    overdue: [
      'Running a bit over — totally okay, try splitting a tiny step',
      'Time drifted a little; take a calm breath and continue',
      'Some tasks weigh more than expected — no guilt here',
      'Pace adjustments happen; steady beats hurried every time',
      'Want to wrap this slice and carry the rest to tomorrow?',
      'Be kind to yourself — showing up matters most',
      'Even a slower stream reaches the shore smoothly',
      'Just a gentle time nudge, never a scold',
    ],
    ai_waiting: [
      'Your AI teammate raised a little sign — ready for your nod',
      'An AI collaborator finished a step and awaits your review',
      'Gentle ping: AI squad is waiting on your next cue',
      'AI helper has its hand up whenever you have a moment',
      'Relay point reached — peek at what AI prepared',
      'No rush, your AI partner is patiently holding the sign',
      'Green light from AI squad — ready for a quick check',
      'Holding the note for you while AI waits calmly',
    ],
    celebrating: [
      'Every ripple landed cleanly — enjoy your well-earned rest',
      'All clear! The water is sparkling bright today',
      'Every sprout lit up — time to unwind with peace',
      'Such a steady day; give yourself a quiet cheer',
      'A clear list is the gentlest gift to your evening',
      'Bravo — you carried today with calm grace',
      'Crystal-clear finish; go rest your eyes',
      'Another grounded day wrapped up beautifully',
    ],
    reminder: [
      'Gentle tap: stand up, stretch, and grab some water',
      'Give your eyes a 20-second horizon break',
      'Water check — roll your shoulders and breathe out',
      'Loosen your wrists for a minute; you will feel fresher',
      'Fresh air for your mind, then back to calm flow',
      'Soft nudge: unclench your brow and blink slowly',
      'Break stop arrived — treat yourself to a big stretch',
      'Resting is part of deep focus too',
    ],
    sleepy: [
      'Night is settling in — leave the rest for fresh morning light',
      'Moonlight on the water; a lovely moment to wrap up',
      'Rest well tonight so tomorrow feels crisp and light',
      'Soft lamp glow — finishing the last gentle ripple with you',
      'If your eyes feel heavy, I will keep your list safe',
      'Enough ripples for tonight — sweet dreams ahead',
      'Time to let both screen and mind power down',
      'Winding down gently; see you in the morning',
    ],
    petted: [
      'Hehe, happy little ripples spreading across the corner~',
      'Head pat received! Feeling a little brighter already',
      'Bloop~ remember to be gentle with yourself today',
      'Right here cheering quietly in your corner',
      'Tickles like a warm breeze across calm water',
      'Sending a tiny splash of good luck back your way',
      'Pat pat — letting every stray worry drift away',
      'Always happy to see you tap by!',
    ],
    feeding: [
      'Gulp~ sipping a crisp droplet of ripple energy!',
      'Subtask +1! Our little sprout grew another millimeter',
      'Refreshing droplet boost delivered!',
      'Tiny steps quietly add up to big finishes',
      'Mmm, sweet progress! Ready for the next little step',
      'Splash~ thanks for feeding today’s momentum!',
      'Every single droplet is treasured and saved',
      'Ripple +1 — one step closer to a new accessory!',
    ],
  },
  cat: {
    idle: [
      'Meow~ which little task are we pouncing on first?',
      'Mochi is curled up and ready to cheer you on!',
      'Tail wagging — pick a quick 5-minute win to warm up',
      'Cozy in the corner, waiting for your first check-off~',
      'Looking bright today! Let us snag one easy task',
      'Meow? Ready to turn one tiny todo into a treat?',
      'Sunbathing here until you hit start on something fun',
      'No pressure — just bat one little pebble forward',
    ],
    focusing: [
      'Shh— paws tucked in, cheering quietly beside you',
      'You look unstoppable! Treat yourself after this sprint~',
      'Waving a tiny invisible cheer flag for you!',
      'Purr-fect rhythm — keep that smooth momentum rolling',
      'Ears perked to block distractions while you dive in',
      'Meow, this focus streak is pure gold!',
      'Watching proudly as the minutes stack up',
      'Glowing with focus — snacks await at the finish line',
    ],
    paused: [
      'Biiig kitty stretch~ mrrrow!',
      'Great time to grab a warm drink; Mochi will guard the desk',
      'Rest those paws for a minute, then pounce back fresh',
      'Pausing is just recharging your cozy battery',
      'Purr~ a short breather makes the next sprint breeze by',
      'Going to groom my whiskers while you stretch your legs',
      'Holding your spot with both paws — nothing will slip',
      'Sip something nice; tap resume whenever you are set!',
    ],
    overdue: [
      'Ran a little past estimate — zero stress, cats never rush!',
      'Tougher biscuit than expected; break it into two bites',
      'No frowning allowed — pet me, reset, and take one step',
      'Overtime happens; wrap this bite and breathe easy',
      'Want to slide the rest to tomorrow? Mochi approves!',
      'Big projects take cozy patience — you are doing great',
      'Meow~ loosen the grip; slow progress still wins',
      'Zero guilt zone here — deep breath, I am right beside you',
    ],
    ai_waiting: [
      'Meow! Your AI buddy is holding up a sign for you~',
      'Ding-dong! AI wrapped a piece and wants your eyes on it',
      'Holding up a tiny paw-sign: AI needs your go-ahead!',
      'AI teammate is sitting politely waiting for your cue',
      'Fresh update from AI squad — peek when you have a sec',
      'My ears caught a ping! AI is ready for your check',
      'AI finished its turn — go see what it brought back!',
      'Keeping an eye on the sign while you finish your thought',
    ],
    celebrating: [
      'Meow-za!! All clear — celebratory snack time!',
      'Doing three happy spins for you right now!',
      'Full sweep today! You earned the coziest evening',
      'Sparkling clean list — Mochi gives you 10/10!',
      'Confetti and purrs! Go relax and enjoy your night',
      'Every single treat brought home — awesome job!',
      'Purring at max volume for today’s finish!',
      'You nailed it! Time to curl up and unwind',
    ],
    reminder: [
      'Meow! Stand up, stretch like a cat, and drink water',
      'Break bell! Rest your eyes before they get dizzy',
      'Hydration check — Mochi is watching you take a sip!',
      'Shake out those wrists and walk around for a minute',
      'Two-minute recharge = double the purr-formance~',
      'Look out the window and let your eyes soften',
      'Stretch o’clock! Arch your back and breathe deep',
      'Grab a warm sip, then come back refreshed',
    ],
    sleepy: [
      'Yawn— curling into a warm loaf; time to rest soon~',
      'Stars are out — save the leftovers for fresh morning energy',
      'Heavy eyelids? Wrap up and head somewhere cozy',
      'Purr… tomorrow’s tasks will happily wait till sunrise',
      'Late night alert! Mochi votes for good sleep',
      'You did plenty today — off to dreamland soon',
      'Moon is up, switching to low-power kitty mode',
      'Goodnight meow~ see you in the morning sun!',
    ],
    petted: [
      'Purrrrr~ right under the chin, please!',
      'Meow~ nothing beats a mid-day head scratch',
      'Nuzzle nuzzle! Sharing lucky cozy vibes with you',
      'Happy biscuit-making activated! Today is going great',
      'Hehe, warm ears and happy whiskers~',
      'Love received! Returning one loud purr',
      'One more pat? Mochi is feeling extra clingy today',
      'Tail straight up like a happy antenna!',
    ],
    feeding: [
      'Nom! Caught a sparkling subtask droplet!',
      'Crunch crunch — tiny progress tastes amazing~',
      'Treat received! Mochi is hyped to cheer ten more rounds',
      'Whoa, that progress bar just hopped forward!',
      'Slurp~ crisp ripple energy, even better than fish snacks',
      'Another bite done — almost at the finish line!',
      'Meow thanks for the treat! Ripple +1 banked',
      'Step by step — Mochi gives you full marks!',
    ],
  },
  otter: {
    idle: [
      'Pip is here with the lantern — drifting steady and calm',
      'Floating easy; pick one small task to drift along with',
      'Favorite pebble tucked in, ready whenever you start',
      'The world is noisy, this corner is quiet — take your time',
      'Start with the smoothest stone, let the rest follow',
      'Warm tea ready? Let us tidy today step by step',
      'Floating right here — jump in whenever it feels right',
      'Steady strokes bring every small task safely to shore',
    ],
    focusing: [
      'Lantern set to warm glow — drifting quietly beside you',
      'Smooth current right now — lovely steady focus',
      'Keeping this little patch of water bright for you',
      'Chipping away calmly — you are steadier than you know',
      'Still rivers travel the farthest; keep your pace',
      'Tapping my pebble softly in rhythm with your work',
      'Every quiet minute here adds real light to your day',
      'Lantern stays lit until you bring this one home',
    ],
    paused: [
      'Pull up to the bank for a breather; Pip will hold your paw',
      'Rest the oars for a couple minutes — no rush downstream',
      'Good moment for warm water and relaxed shoulders',
      'Your progress is moored safely; come back when ready',
      'Three slow breaths and your mind will feel crisp again',
      'The river is patient — rest makes the next stretch lighter',
      'Watching the water for you while you take a quick walk',
      'Ease off for a moment; clarity loves a short pause',
    ],
    overdue: [
      'Drifted a bit past estimate — safe arrival beats speed',
      'Took a little longer because it deserved careful hands',
      'Zero guilt; see if one small slice can wrap up first',
      'Calm water or headwind, adjust the stroke and keep going',
      'Holding the lantern beside you — zero rushing here',
      'Carrying the tail end to tomorrow is smart pacing too',
      'Just a soft clock check; your steady effort still counts',
      'Deep breath — just focus on the very next tiny step',
    ],
    ai_waiting: [
      'Lantern blinked softly: your AI partner is holding a sign',
      'An AI teammate sent a dispatch when you have a moment',
      'Signal on the water — AI squad awaits your next nod',
      'Holding up the quiet sign: AI is ready for your review',
      'One AI leg finished — pop over to pass the baton',
      'Relay note waiting at the dock — check whenever ready',
      'AI helper raised a hand; one click keeps it moving',
      'Keeping the lantern on that AI check-in for you',
    ],
    celebrating: [
      'Every boat docked safely! Starlight across the water tonight',
      'Well done — stow the oars and enjoy a peaceful rest',
      'An empty list makes the evening breeze feel extra soft',
      'Steady work today; pouring you a warm mug of night tea',
      'Every pebble safely pocketed — what a grounded finish',
      'Truly proud of your calm rhythm; go enjoy your evening',
      'Starlight ripples all around — you earned this quiet',
      'Bravo! We will drift again together tomorrow',
    ],
    reminder: [
      'Soft lantern tap: stretch your back and sip some water',
      'Your eyes have rowed far — gaze into the distance a bit',
      'Quick dockside break: big stretch, then back smoothly',
      'Drop your shoulders and grab a warm sip',
      'Ripple reminder: stand up and take ten easy steps',
      'Let a little fresh breeze clear your head',
      'Blink slowly and hydrate — Pip is taking a sip too',
      'Caring for yourself is the secret to lasting focus',
    ],
    sleepy: [
      'Night has arrived — Pip lit the lantern to help you wrap up',
      'Stars are out; morning you will handle the rest with ease',
      'Sleepiness is a kind signal — time to dock for the night',
      'Lighting your path to rest; your list is safe with me',
      'You did enough today — cozy up and sleep deeply',
      'Moonlight on the stream — wishing you gentle dreams',
      'Do not stay up too late; even otters need their nap',
      'Goodnight — see you when the morning mist lifts',
    ],
    petted: [
      'Hehe, Pip shares half of the shiniest pebble with you!',
      'Head pat received — feeling warm from nose to tail~',
      'Holding paws so we never drift apart on the current',
      'Thanks for the pat — my lantern just glowed a bit warmer',
      'Otter-belly comfort delivered; let the stress float away',
      'Gentle energy received; right here keeping you company',
      'Little tail splash! You have worked hard today',
      'No matter how late, Pip keeps a warm light on for you',
    ],
    feeding: [
      'Caught a fresh spring droplet! Happy otter belly taps~',
      'Subtask landed — the night lantern glows one notch brighter',
      'Plink~ one crisp ripple droplet tucked safely away',
      'One small stroke at a time, shore is getting closer',
      'Sweet progress! Ripple +1 happily collected',
      'A tiny golden ring on the water for that finished step',
      'Small drops make steady rivers — well done!',
      'Refreshed and ready to drift to the next step with you',
    ],
  },
};

const TIME_PHASE_IDLE_LINES_ZH: Record<PetTimePhase, string[]> = {
  morning: ['早安！伸个大懒腰，点亮今天第一颗嫩芽吧', '晨光正好，挑一件最轻的小事开场'],
  day: ['上午思路最清澈，先攻克最关键的一件事吧', '水面平平，挑一件小事泛起微澜'],
  noon: ['午间慢半拍，吃好饭再回来慢慢推进呀', '午后之前，先给大脑留一点柔软呼吸'],
  afternoon: ['下午茶时间到，喝口水把节奏拉回手边', '稳住下午场，一小步一小步最踏实'],
  evening: ['傍晚啦，把今天最想收尾的事画个温柔句号', '落日余晖里，整理一下今天的涟漪吧'],
  night: ['夜深了，剩下的交给明早的自己吧', '灯火轻柔，做完手头这件就早点休息哦'],
};

const TIME_PHASE_IDLE_LINES_EN: Record<PetTimePhase, string[]> = {
  morning: ['Good morning! Big stretch — light up your first sprout', 'Fresh morning air — start with one light win'],
  day: ['Morning clarity is here — tackle one meaningful step', 'Calm water ahead — pick one small thing to ripple'],
  noon: ['Midday pause — nourish yourself before the next wave', 'Noon breather — keep the pace light and easy'],
  afternoon: ['Afternoon tea check — hydrate and glide forward', 'Steady afternoon strokes — small steps count'],
  evening: ['Evening glow — give today a gentle, tidy wrap-up', 'Soft sunset light — celebrate what already landed'],
  night: ['Late evening — let tomorrow carry the rest', 'Soft lamp light — wrap up gently and rest soon'],
};

export function getPetLine(
  variant: PetVariantId,
  mood: PetMood,
  locale: ResolvedLocale,
  seed: number = 0,
  context?: { now?: Date; focusedSec?: number; petName?: string },
): string {
  const isZh = locale === 'zh-CN';
  const milestone = resolvePetMilestone(context?.focusedSec ?? 0);

  if (mood === 'focusing' && milestone !== 'none' && seed % 2 === 0) {
    if (milestone === 'deep90') {
      return isZh
        ? '今日已专注 90m+ 啦！真了不起，记得起身喝口水哦'
        : '90m+ of calm focus today! Stand up and sip some water';
    }
    return isZh
      ? '已经稳稳专注 45 分钟啦，节奏超棒！'
      : '45 minutes of steady flow already — wonderful pace!';
  }

  const personaPool = (isZh ? ZH_PERSONA_LINES : EN_PERSONA_LINES)[variant]?.[mood];
  const fallbackPool = (isZh ? ZH_PERSONA_LINES : EN_PERSONA_LINES).dewdrop.idle;
  const pool = personaPool && personaPool.length > 0 ? personaPool : fallbackPool;

  // Blend real time-of-day lines on idle mood when context.now is provided or on even seeds
  if (mood === 'idle' && context?.now) {
    const phase = resolvePetTimePhase(context.now);
    const phasePool = (isZh ? TIME_PHASE_IDLE_LINES_ZH : TIME_PHASE_IDLE_LINES_EN)[phase];
    const combined = [...phasePool, ...pool];
    return combined[Math.abs(seed) % combined.length];
  }

  return pool[Math.abs(seed) % pool.length];
}

/** Personalized wrap-up line for ExitRitualModal (#65). */
export function getPetFarewellLine(
  variant: PetVariantId,
  params: {
    completedCount: number;
    pendingCount: number;
    todayFocusedSec: number;
    hour: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): string {
  const isZh = locale === 'zh-CN';
  const name = getPetDisplayName(variant, locale, params.petName);
  const isNight = params.hour >= 21 || params.hour < 5;
  const allDone = params.pendingCount === 0 && params.completedCount > 0;

  if (variant === 'cat') {
    if (allDone) {
      return isZh
        ? `${name}：今日全部清空喵！今晚奖励自己吃顿好的，明天继续一起冲！`
        : `${name}: Full sweep today! Treat yourself tonight — see you tomorrow~`;
    }
    if (isNight) {
      return isZh
        ? `${name}：哈欠～剩下的小鱼干我都藏好啦，快去钻被窝吧喵！`
        : `${name}: *Yawn* — I tucked the rest safely away. Go get cozy sleep!`;
    }
    return isZh
      ? `${name}：已经推进 ${params.completedCount} 项啦，歇会儿充电，回来我还在桌角等你～`
      : `${name}: ${params.completedCount} done already! Recharge well — I will hold the corner for you~`;
  }

  if (variant === 'otter') {
    if (allDone) {
      return isZh
        ? `${name}：所有小船都稳稳靠岸啦，提灯为你亮到收工最后一刻。晚安！`
        : `${name}: Every boat safely docked. Keeping the lantern warm till you rest.`;
    }
    if (isNight) {
      return isZh
        ? `${name}：夜深啦，拎着小灯送你去休息，未完的事明早我们再慢慢漂。`
        : `${name}: Late night — walking you off with my lantern. Tomorrow will greet us gently.`;
    }
    return isZh
      ? `${name}：哪怕只划了一小段，水面也记着你的笃定。放心暂别，我守着港湾。`
      : `${name}: Even a gentle stretch leaves a clear wake. Step away calmly — harbor is safe.`;
  }

  // dewdrop
  if (allDone) {
    return isZh
      ? `${name}：今日每一颗嫩芽都已点亮，水面一片澄澈，安心享受属于你的时光吧。`
      : `${name}: Every sprout lit up today — crystal-clear water. Enjoy your peaceful rest.`;
  }
  if (isNight) {
    return isZh
      ? `${name}：月光落在水面上啦，今天已经够努力了，愿你一夜好梦。`
      : `${name}: Moonlight on calm water — you did plenty today. Wishing you restful sleep.`;
  }
  return isZh
    ? `${name}：进度已稳稳落在水面上，暂别片刻，随时回来都有微澜相伴。`
    : `${name}: Everything is safely held on the water. Take a calm break — I will be right here.`;
}

/** Personalized watercolor poster signature quote for TrajectoryShareCard (#65). */
export function getPetPosterQuote(
  variant: PetVariantId,
  params: {
    totalCompleted: number;
    totalFocusedSec: number;
    streakDays: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): { speaker: string; quote: string } {
  const isZh = locale === 'zh-CN';
  const speaker = getPetDisplayName(variant, locale, params.petName);
  const hours = Math.round((params.totalFocusedSec / 3600) * 10) / 10;

  if (variant === 'cat') {
    return {
      speaker,
      quote: isZh
        ? params.totalCompleted > 0
          ? `「这段时间一起叼回 ${params.totalCompleted} 颗小鱼干，呼噜呼噜为你骄傲喵！」`
          : '「留白晒太阳的日子也超治愈，随时准备陪你再开张喵！」'
        : params.totalCompleted > 0
          ? `"Brought home ${params.totalCompleted} wins together — purring with pride!"`
          : '"Sunbathing pause days count too — ready whenever you pounce next!"',
    };
  }

  if (variant === 'otter') {
    return {
      speaker,
      quote: isZh
        ? hours >= 1
          ? `「提着小灯陪你潜行 ${hours} 小时，每一段安静航程都算数。」`
          : `「稳稳靠岸 ${params.totalCompleted} 次，夜色和水面都记得你的步调。」`
        : hours >= 1
          ? `"Kept the lantern lit across ${hours}h of calm focus — every stroke counts."`
          : `"${params.totalCompleted} gentle landings — the river remembers your steady pace."`,
    };
  }

  return {
    speaker,
    quote: isZh
      ? params.streakDays >= 3
        ? `「陪你泛起连续 ${params.streakDays} 天微澜，静水深流最动人。」`
        : `「点亮 ${params.totalCompleted} 颗嫩芽，每一次轻推都在悄悄滋养你。」`
      : params.streakDays >= 3
        ? `"${params.streakDays} calm days of ripples together — quiet consistency shines."`
        : `"${params.totalCompleted} sprouts lit — every small nudge quietly compounds."`,
  };
}

// ==================== SVG PET RENDERING + ACCESSORIES (#63, #64) ====================

export interface PetVisualProps {
  variant: PetVariantId;
  mood: PetMood;
  size?: number;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  facing?: 'left' | 'right';
  easterEgg?: 'none' | 'spin' | 'yawn';
  quiet?: boolean;
  className?: string;
}

const MOOD_ANIM_CLASS: Record<PetMood, string> = {
  idle: 'fp-pet-float',
  focusing: 'fp-pet-focus',
  paused: 'fp-pet-nap',
  overdue: 'fp-pet-float',
  ai_waiting: 'fp-pet-float',
  celebrating: 'fp-pet-celebrate-hop',
  reminder: 'fp-pet-wiggle',
  sleepy: 'fp-pet-nap',
  petted: 'fp-pet-petted',
  feeding: 'fp-pet-feed',
};

const ACTION_ANIM_CLASS: Partial<Record<PetMicroAction, string>> = {
  walk: 'fp-pet-walk-bob',
  sit: 'fp-pet-sit',
  yawn: 'fp-pet-yawn',
  stretch: 'fp-pet-stretch',
  hop: 'fp-pet-celebrate-hop',
  peek: 'fp-pet-peek',
  spin: 'fp-pet-spin',
  wave: 'fp-pet-wave',
  nap: 'fp-pet-nap',
};

/** Visible ripple expansion + enlarged heart/star burst overlay on task completion (#81, #85). */
const CelebrationBurstOverlay: React.FC<{ active: boolean; quiet?: boolean }> = ({ active, quiet }) => {
  if (!active || quiet) return null;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <circle
        cx="50"
        cy="54"
        r="38"
        fill="none"
        stroke="#34D399"
        strokeWidth="4.4"
        className="fp-pet-celebrate-ring"
      />
      <circle
        cx="50"
        cy="54"
        r="28"
        fill="none"
        stroke="#FBBF24"
        strokeWidth="3.6"
        className="fp-pet-celebrate-ring"
        style={{ animationDelay: '0.22s' }}
      />
      <path
        className="fp-pet-celebrate-particle"
        style={{ ['--px' as string]: '-34px', ['--py' as string]: '-38px' } as React.CSSProperties}
        d="M30 22 C30 16.5 23.6 14.2 21.2 18.8 C18.8 14.2 12.4 16.5 12.4 22 C12.4 28.4 21.2 34.4 21.2 34.4 C21.2 34.4 30 28.4 30 22 Z"
        fill="#FB7185"
      />
      <path
        className="fp-pet-celebrate-particle"
        style={{ ['--px' as string]: '34px', ['--py' as string]: '-40px', animationDelay: '0.12s' } as React.CSSProperties}
        d="M87.6 20 C87.6 14.5 81.2 12.2 78.8 16.8 C76.4 12.2 70 14.5 70 20 C70 26.4 78.8 32.4 78.8 32.4 C78.8 32.4 87.6 26.4 87.6 20 Z"
        fill="#F43F5E"
      />
      <polygon
        className="fp-pet-celebrate-particle"
        style={{ ['--px' as string]: '0px', ['--py' as string]: '-44px', animationDelay: '0.06s' } as React.CSSProperties}
        points="50,-4 54.2,6.5 65,7.4 56.6,14.2 59.3,24.8 50,19.1 40.7,24.8 43.4,14.2 35,7.4 45.8,6.5"
        fill="#FBBF24"
      />
      <circle
        className="fp-pet-celebrate-particle"
        style={{ ['--px' as string]: '-40px', ['--py' as string]: '-14px', animationDelay: '0.18s' } as React.CSSProperties}
        cx="18"
        cy="34"
        r="5.6"
        fill="#34D399"
      />
      <circle
        className="fp-pet-celebrate-particle"
        style={{ ['--px' as string]: '40px', ['--py' as string]: '-16px', animationDelay: '0.24s' } as React.CSSProperties}
        cx="82"
        cy="34"
        r="5.6"
        fill="#38BDF8"
      />
    </g>
  );
};

const AccessoryOverlay: React.FC<{
  accessory?: PetAccessoryId;
  variant: PetVariantId;
}> = ({ accessory, variant }) => {
  if (!accessory || accessory === 'none') return null;

  if (accessory === 'leaf_hat') {
    const yOff = variant === 'dewdrop' ? 4 : variant === 'cat' ? 14 : 13;
    return (
      <g transform={`translate(0, ${yOff})`}>
        <ellipse cx="50" cy="14" rx="17" ry="5.5" fill="#22C55E" opacity="0.94" />
        <path d="M50 10 C50 2, 62 0, 67 6.5 C61.5 10, 55 11.5, 50 10 Z" fill="#4ADE80" />
        <path d="M50 11 C47.5 3.5, 37.5 1.5, 33.5 7.5 C39 10.5, 44.5 11.8, 50 11 Z" fill="#16A34A" />
      </g>
    );
  }

  if (accessory === 'scarf') {
    const yOff = variant === 'dewdrop' ? 76 : variant === 'cat' ? 74 : 74;
    return (
      <g>
        <path
          d={`M26 ${yOff} Q50 ${yOff + 9} 74 ${yOff} L71 ${yOff + 9} Q50 ${yOff + 16} 29 ${yOff + 9} Z`}
          fill="#FB7185"
        />
        <path d={`M59 ${yOff + 6} L67 ${yOff + 20} L59 ${yOff + 21} L54 ${yOff + 8} Z`} fill="#F43F5E" />
        <line x1="33" y1={yOff + 4.5} x2="67" y2={yOff + 4.5} stroke="#FFE4E6" strokeWidth="2.4" strokeDasharray="5 5" />
      </g>
    );
  }

  if (accessory === 'night_lamp') {
    return (
      <g className="lantern">
        <circle cx="88.5" cy="74" r="11" fill="#ffdf8a" opacity="0.45" />
        <rect x="82" y="66" width="13" height="16" rx="4" fill="#ffe9a8" stroke="#8a6d3b" strokeWidth="2" />
        <circle cx="88.5" cy="74" r="3.4" fill="#ffb84d" />
      </g>
    );
  }

  return null;
};

const MoodPropOverlay: React.FC<{ mood: PetMood; action?: PetMicroAction; quiet?: boolean }> = ({
  mood,
  action,
  quiet,
}) => {
  if (mood === 'ai_waiting' || action === 'ai_flag') {
    return (
      <g className={quiet ? undefined : 'fp-pet-sign-bob'}>
        <line x1="84" y1="68" x2="84" y2="24" stroke="var(--fp-accent)" strokeWidth="3.6" strokeLinecap="round" />
        <rect
          x="68"
          y="9"
          width="29"
          height="17"
          rx="6"
          fill="var(--fp-accent)"
          stroke="#FFFFFF"
          strokeWidth="2.2"
        />
        <text
          x="82.5"
          y="21.5"
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#FFFFFF"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          AI
        </text>
      </g>
    );
  }

  if (mood === 'overdue') {
    return (
      <g>
        <circle cx="83" cy="23" r="11" fill="#FEF3C7" stroke="#D97706" strokeWidth="2.6" />
        <path d="M83 17 V23 L87.5 25.8" stroke="#B45309" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      </g>
    );
  }

  if (mood === 'paused' && action !== 'nap') {
    return (
      <g opacity="0.88">
        <path d="M78 27 Q81.5 21 78 16.5" stroke="var(--fp-text-3)" strokeWidth="2.8" strokeLinecap="round" fill="none" />
        <path d="M86 29 Q89.5 23 86 18.5" stroke="var(--fp-text-3)" strokeWidth="2.8" strokeLinecap="round" fill="none" />
      </g>
    );
  }

  if (mood === 'feeding') {
    return (
      <g className={quiet ? undefined : 'fp-pet-drop'}>
        <path
          d="M50 2 C50 2 41 12 41 18 C41 23 45 26.5 50 26.5 C55 26.5 59 23 59 18 C59 12 50 2 50 2 Z"
          fill="#38BDF8"
          stroke="#0284C7"
          strokeWidth="2"
        />
        <ellipse cx="46.8" cy="16" rx="2" ry="3.2" fill="#FFFFFF" opacity="0.88" />
      </g>
    );
  }

  return null;
};

/**
 * 1. Dewdrop (澜仔) — Official watercolor SVG asset (viewBox 0 0 100 100, feet y=94) (#73, #76)
 */
export const DewdropSvg: React.FC<{
  mood: PetMood;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  quiet?: boolean;
}> = ({ mood, accessory, action, quiet }) => {
  const uid = useId().replace(/:/g, '');
  const gId = `lz-g-${uid}`;
  const bellyId = `lz-belly-${uid}`;
  const clipId = `lz-clip-${uid}`;

  const isSleepy = mood === 'sleepy' || action === 'nap';
  const isYawn = action === 'yawn';
  const isHappy =
    mood === 'celebrating' ||
    mood === 'petted' ||
    mood === 'feeding' ||
    mood === 'paused' ||
    isSleepy ||
    isYawn ||
    action === 'hop' ||
    action === 'spin';
  const isOpenMouth = isYawn || mood === 'feeding';
  const isWalking = action === 'walk';
  const isSitting = action === 'sit';
  const isArmsUp = mood === 'celebrating' || mood === 'petted' || mood === 'feeding' || action === 'stretch' || action === 'hop';
  const isWaving = action === 'wave';

  const footLClass = !quiet ? (isWalking ? 'foot foot-l fp-pet-foot-l' : isSitting ? 'foot foot-l fp-pet-foot-sit-l' : 'foot foot-l') : 'foot foot-l';
  const footRClass = !quiet ? (isWalking ? 'foot foot-r fp-pet-foot-r' : isSitting ? 'foot foot-r fp-pet-foot-sit-r' : 'foot foot-r') : 'foot foot-r';
  const armLClass = !quiet && isWalking ? 'arm arm-l fp-pet-arm-walk-l' : 'arm arm-l';
  const armRClass = !quiet ? (isWaving ? 'arm arm-r fp-pet-arm-wave' : isWalking ? 'arm arm-r fp-pet-arm-walk-r' : 'arm arm-r') : 'arm arm-r';

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="w-full h-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={gId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b8eef6" />
          <stop offset=".45" stopColor="#5fc9dd" />
          <stop offset="1" stopColor="#1f9bbd" />
        </linearGradient>
        <radialGradient id={bellyId} cx=".5" cy=".45" r=".55">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clipId}>
          <path d="M50 8 C50 8 14 42 14 63 a36 32 0 0 0 72 0 C86 42 50 8 50 8Z" />
        </clipPath>
      </defs>

      <g>
        {!isArmsUp && (
          <ellipse
            className={armLClass}
            cx={17}
            cy={70}
            rx={7}
            ry={10}
            fill="#2aa8c4"
            opacity=".95"
            transform="rotate(24 17 70)"
          />
        )}
        {!isArmsUp && !isWaving && (
          <ellipse
            className={armRClass}
            cx={83}
            cy={70}
            rx={7}
            ry={10}
            fill="#2aa8c4"
            opacity=".95"
            transform="rotate(-24 83 70)"
          />
        )}
        {isArmsUp && (
          <>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-l fp-pet-arm-stretch-l' : 'arm arm-l'}
              style={{ transformOrigin: '24px 48px' }}
            >
              <ellipse cx="13" cy="24" rx="7.5" ry="16" fill="#2aa8c4" stroke="#0f766e" strokeWidth="2.2" transform="rotate(-24 13 24)" />
              <circle cx="9" cy="14" r="3" fill="#b8eef6" opacity=".85" />
            </g>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-r fp-pet-arm-stretch-r' : 'arm arm-r'}
              style={{ transformOrigin: '76px 48px' }}
            >
              <ellipse cx="87" cy="24" rx="7.5" ry="16" fill="#2aa8c4" stroke="#0f766e" strokeWidth="2.2" transform="rotate(24 87 24)" />
              <circle cx="91" cy="14" r="3" fill="#b8eef6" opacity=".85" />
            </g>
            {action === 'stretch' && (
              <g stroke="#0891B2" strokeWidth="2.4" strokeLinecap="round" opacity=".78">
                <path d="M36 4 L33 -3" />
                <path d="M50 0 L50 -7" />
                <path d="M64 4 L67 -3" />
              </g>
            )}
          </>
        )}
        {isWaving && (
          <g className={quiet ? 'arm arm-r' : 'arm arm-r fp-pet-arm-wave'} style={{ transformOrigin: '78px 46px' }}>
            <ellipse cx="90" cy="23" rx="8" ry="16.5" fill="#2aa8c4" stroke="#0f766e" strokeWidth="2.2" transform="rotate(22 90 23)" />
            <circle cx="95" cy="12" r="3.2" fill="#b8eef6" opacity=".88" />
            <g stroke="#0891B2" strokeWidth="2.8" strokeLinecap="round" fill="none" opacity=".9">
              <path d="M101 8 q8 8 2 18" />
              <path d="M107 4 q9 11 2 24" opacity=".62" />
            </g>
          </g>
        )}
        <path d="M50 8 C50 8 14 42 14 63 a36 32 0 0 0 72 0 C86 42 50 8 50 8Z" fill={`url(#${gId})`} stroke="#0f766e" strokeWidth="2.4" strokeOpacity=".48" />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="34" cy="78" rx="26" ry="18" fill="#166f96" opacity=".52" />
          <ellipse cx="68" cy="44" rx="20" ry="24" fill="#8fe3ee" opacity=".5" />
          <ellipse cx="50" cy="90" rx="30" ry="12" fill="#0c5c7d" opacity=".46" />
          <circle cx="28" cy="56" r="7" fill="#ffffff" opacity=".35" />
          <circle cx="74" cy="70" r="5" fill="#bdeef7" opacity=".5" />
        </g>
        <ellipse cx="50" cy="72" rx="21" ry="17" fill={`url(#${bellyId})`} />
        <ellipse cx="35" cy="38" rx="9" ry="14" fill="#fff" opacity=".5" transform="rotate(-18 35 38)" />
        {accessory !== 'leaf_hat' && (
          <g className={quiet ? 'sprout' : 'sprout fp-pet-sprout'}>
            <path d="M50 12 q1 -6 4 -9" stroke="#43a047" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M54 4 q10 -5 13 3 q-8 6 -13 -3Z" fill="#66bb6a" opacity=".92" />
            <path d="M50 8 q-9 -6 -13 1 q7 7 13 -1Z" fill="#81c784" opacity=".92" />
          </g>
        )}
        <g
          className={quiet ? 'eyes-open' : action === 'look_around' ? 'eyes-open fp-pet-look' : 'eyes-open fp-pet-blink'}
          style={{ display: isHappy ? 'none' : undefined }}
        >
          <ellipse cx="38" cy="60" rx="5.6" ry="7" fill="#123a44" />
          <ellipse cx="62" cy="60" rx="5.6" ry="7" fill="#123a44" />
          <circle cx="40" cy="57" r="2.1" fill="#fff" />
          <circle cx="64" cy="57" r="2.1" fill="#fff" />
          <circle cx="36.4" cy="63" r="1.1" fill="#bdeef7" />
          <circle cx="60.4" cy="63" r="1.1" fill="#bdeef7" />
        </g>
        <g className="eyes-happy" style={{ display: isHappy ? undefined : 'none' }}>
          <path d="M31 61 q7 -8 14 0" stroke="#123a44" strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M55 61 q7 -8 14 0" stroke="#123a44" strokeWidth="3.6" fill="none" strokeLinecap="round" />
        </g>
        <ellipse className={!quiet && isYawn ? "mouth-o fp-pet-yawn-mouth" : "mouth-o"} cx="50" cy="72" rx="5.2" ry="6.5" fill="#123a44" style={{ display: isOpenMouth ? undefined : 'none' }} />
        <path
          className="mouth"
          d="M44 70 q6 6 12 0"
          stroke="#123a44"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
          style={{ display: isOpenMouth ? 'none' : undefined }}
        />
        <ellipse cx="27" cy="69" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.88' : '.75'} />
        <ellipse cx="73" cy="69" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.88' : '.75'} />
        <ellipse className={footLClass} cx={isSitting ? 34 : 37} cy="94" rx="8.6" ry="5.2" fill="#1787a8" stroke="#0c5c7d" strokeWidth="1.6" strokeOpacity=".55" />
        <ellipse className={footRClass} cx={isSitting ? 66 : 63} cy="94" rx="8.6" ry="5.2" fill="#1787a8" stroke="#0c5c7d" strokeWidth="1.6" strokeOpacity=".55" />
      </g>

      {(isSleepy || mood === 'paused') && (
        <g className={quiet ? undefined : 'fp-pet-zzz'}>
          <text x="72" y="28" fontSize="17" fontWeight="800" fill="#0891B2">z</text>
          <text x="84" y="15" fontSize="14" fontWeight="800" fill="#06B6D4" opacity=".88">Z</text>
        </g>
      )}
      <CelebrationBurstOverlay active={mood === 'celebrating'} quiet={quiet} />
      {mood === 'reminder' && (
        <g>
          <circle cx="84" cy="22" r="10.5" fill="#F59E0B" />
          <text x="84" y="27.5" textAnchor="middle" fontSize="16" fontWeight="800" fill="#FFFFFF">!</text>
        </g>
      )}
      {mood === 'celebrating' && (
        <g fill="#FBBF24">
          <circle cx="15" cy="24" r="3.6" />
          <circle cx="85" cy="22" r="4" />
          <circle cx="79" cy="11" r="2.8" fill="#34D399" />
        </g>
      )}
      {mood === 'petted' && (
        <path
          className={quiet ? undefined : 'fp-pet-heart'}
          d="M84 26 C84 22.2, 79.2 20.5, 77.5 23.8 C75.8 20.5, 71 22.2, 71 26 C71 30.5, 77.5 34.8, 77.5 34.8 C77.5 34.8, 84 30.5, 84 26 Z"
          fill="#FB7185"
        />
      )}

      <AccessoryOverlay accessory={accessory} variant="dewdrop" />
      <MoodPropOverlay mood={mood} action={action} quiet={quiet} />
    </svg>
  );
};

/**
 * 2. Mochi Cat (团子) — Official watercolor SVG asset (viewBox 0 0 100 100, feet y=94) (#73, #76)
 */
export const MochiCatSvg: React.FC<{
  mood: PetMood;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  quiet?: boolean;
}> = ({ mood, accessory, action, quiet }) => {
  const uid = useId().replace(/:/g, '');
  const furId = `tz-fur-${uid}`;
  const clipId = `tz-clip-${uid}`;

  const isSleepy = mood === 'sleepy' || action === 'nap';
  const isYawn = action === 'yawn';
  const isHappy =
    mood === 'celebrating' ||
    mood === 'petted' ||
    mood === 'feeding' ||
    mood === 'paused' ||
    isSleepy ||
    isYawn ||
    action === 'hop' ||
    action === 'spin';
  const isOpenMouth = isYawn || mood === 'feeding';
  const isWalking = action === 'walk';
  const isSitting = action === 'sit';
  const isArmsUp = mood === 'celebrating' || mood === 'petted' || mood === 'feeding' || action === 'stretch' || action === 'hop';
  const isWaving = action === 'wave';

  const footLClass = !quiet ? (isWalking ? 'foot foot-l fp-pet-foot-l' : isSitting ? 'foot foot-l fp-pet-foot-sit-l' : 'foot foot-l') : 'foot foot-l';
  const footRClass = !quiet ? (isWalking ? 'foot foot-r fp-pet-foot-r' : isSitting ? 'foot foot-r fp-pet-foot-sit-r' : 'foot foot-r') : 'foot foot-r';
  const armLClass = !quiet && isWalking ? 'arm arm-l fp-pet-arm-walk-l' : 'arm arm-l';
  const armRClass = !quiet ? (isWaving ? 'arm arm-r fp-pet-arm-wave' : isWalking ? 'arm arm-r fp-pet-arm-walk-r' : 'arm arm-r') : 'arm arm-r';

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="w-full h-full overflow-visible" aria-hidden="true">
      <defs>
        <radialGradient id={furId} cx=".42" cy=".36" r=".85">
          <stop offset="0" stopColor="#ffd9a8" />
          <stop offset=".55" stopColor="#ffb26b" />
          <stop offset="1" stopColor="#f08c3e" />
        </radialGradient>
        <clipPath id={clipId}>
          <ellipse cx="50" cy="60" rx="37" ry="34" />
        </clipPath>
      </defs>

      <g>
        <path
          className={quiet ? 'tail' : 'tail fp-pet-tail'}
          d="M84 78 q16 -4 12 -22"
          stroke="#f59a4e"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          opacity=".95"
        />
        <path d="M24 34 L18 12 L40 24Z" fill="#f7a856" />
        <path d="M76 34 L82 12 L60 24Z" fill="#f7a856" />
        <path d="M26 30 L22 18 L36 25Z" fill="#ffc4c4" />
        <path d="M74 30 L78 18 L64 25Z" fill="#ffc4c4" />
        {!isArmsUp && (
          <ellipse
            className={armLClass}
            cx={16}
            cy={72}
            rx={7}
            ry={10}
            fill="#f59a4e"
            transform="rotate(24 16 72)"
          />
        )}
        {!isArmsUp && !isWaving && (
          <ellipse
            className={armRClass}
            cx={84}
            cy={72}
            rx={7}
            ry={10}
            fill="#f59a4e"
            transform="rotate(-24 84 72)"
          />
        )}
        {isArmsUp && (
          <>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-l fp-pet-arm-stretch-l' : 'arm arm-l'}
              style={{ transformOrigin: '24px 48px' }}
            >
              <ellipse cx="12" cy="23" rx="7.5" ry="16" fill="#f59a4e" stroke="#b45309" strokeWidth="2.2" transform="rotate(-24 12 23)" />
              <circle cx="8" cy="13" r="3" fill="#fff3e2" opacity=".9" />
            </g>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-r fp-pet-arm-stretch-r' : 'arm arm-r'}
              style={{ transformOrigin: '76px 48px' }}
            >
              <ellipse cx="88" cy="23" rx="7.5" ry="16" fill="#f59a4e" stroke="#b45309" strokeWidth="2.2" transform="rotate(24 88 23)" />
              <circle cx="92" cy="13" r="3" fill="#fff3e2" opacity=".9" />
            </g>
            {action === 'stretch' && (
              <g stroke="#D97706" strokeWidth="2.4" strokeLinecap="round" opacity=".8">
                <path d="M36 4 L33 -3" />
                <path d="M50 0 L50 -7" />
                <path d="M64 4 L67 -3" />
              </g>
            )}
          </>
        )}
        {isWaving && (
          <g className={quiet ? 'arm arm-r' : 'arm arm-r fp-pet-arm-wave'} style={{ transformOrigin: '78px 46px' }}>
            <ellipse cx="90" cy="23" rx="8" ry="16.5" fill="#f59a4e" stroke="#b45309" strokeWidth="2.2" transform="rotate(22 90 23)" />
            <circle cx="95" cy="12" r="3.2" fill="#fff3e2" opacity=".92" />
            <g stroke="#D97706" strokeWidth="2.8" strokeLinecap="round" fill="none" opacity=".9">
              <path d="M101 8 q8 8 2 18" />
              <path d="M107 4 q9 11 2 24" opacity=".62" />
            </g>
          </g>
        )}
        <ellipse cx="50" cy="60" rx="37" ry="34" fill={`url(#${furId})`} stroke="#b45309" strokeWidth="2.4" strokeOpacity=".46" />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="32" cy="82" rx="24" ry="16" fill="#c75e12" opacity=".48" />
          <ellipse cx="70" cy="40" rx="18" ry="20" fill="#ffe3bd" opacity=".55" />
          <ellipse cx="50" cy="92" rx="28" ry="11" fill="#a84e0d" opacity=".44" />
        </g>
        <ellipse cx="50" cy="74" rx="20" ry="16" fill="#fff3e2" opacity=".95" />
        <path
          d="M38 30 q3 6 0 10 M50 28 q3 6 0 10 M62 30 q3 6 0 10"
          stroke="#e8842c"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
          opacity=".8"
        />
        <g
          className={quiet ? 'eyes-open' : action === 'look_around' ? 'eyes-open fp-pet-look' : 'eyes-open fp-pet-blink'}
          style={{ display: isHappy ? 'none' : undefined }}
        >
          <ellipse cx="37" cy="58" rx="5.6" ry="7.2" fill="#3a2410" />
          <ellipse cx="63" cy="58" rx="5.6" ry="7.2" fill="#3a2410" />
          <circle cx="39" cy="55" r="2.1" fill="#fff" />
          <circle cx="65" cy="55" r="2.1" fill="#fff" />
        </g>
        <g className="eyes-happy" style={{ display: isHappy ? undefined : 'none' }}>
          <path d="M30 59 q7 -8 14 0" stroke="#3a2410" strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M56 59 q7 -8 14 0" stroke="#3a2410" strokeWidth="3.6" fill="none" strokeLinecap="round" />
        </g>
        <path d="M47 66 h6 l-3 4Z" fill="#ff8fa3" />
        <ellipse className={!quiet && isYawn ? "mouth-o fp-pet-yawn-mouth" : "mouth-o"} cx="50" cy="75" rx="5.1" ry="6.3" fill="#3a2410" style={{ display: isOpenMouth ? undefined : 'none' }} />
        <path
          className="mouth"
          d="M50 70 q-2 5 -7 4 M50 70 q2 5 7 4"
          stroke="#3a2410"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          style={{ display: isOpenMouth ? 'none' : undefined }}
        />
        <path d="M12 62 h14 M14 70 l13 -2 M88 62 H74 M86 70 l-13 -2" stroke="#e8c39a" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="26" cy="68" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.88' : '.75'} />
        <ellipse cx="74" cy="68" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.88' : '.75'} />
        <ellipse className={footLClass} cx={isSitting ? 34 : 37} cy="94" rx="8.8" ry="5.2" fill="#f59a4e" stroke="#b45309" strokeWidth="1.6" strokeOpacity=".55" />
        <ellipse className={footRClass} cx={isSitting ? 66 : 63} cy="94" rx="8.8" ry="5.2" fill="#f59a4e" stroke="#b45309" strokeWidth="1.6" strokeOpacity=".55" />
      </g>

      {(isSleepy || mood === 'paused') && (
        <g className={quiet ? undefined : 'fp-pet-zzz'}>
          <text x="73" y="26" fontSize="17" fontWeight="800" fill="#D97706">z</text>
          <text x="85" y="13" fontSize="14" fontWeight="800" fill="#F59E0B" opacity=".88">Z</text>
        </g>
      )}
      <CelebrationBurstOverlay active={mood === 'celebrating'} quiet={quiet} />
      {mood === 'reminder' && (
        <g>
          <circle cx="84" cy="20" r="10.5" fill="#F59E0B" />
          <text x="84" y="25.5" textAnchor="middle" fontSize="16" fontWeight="800" fill="#FFFFFF">!</text>
        </g>
      )}
      {mood === 'celebrating' && (
        <g fill="#F43F5E">
          <circle cx="14" cy="22" r="3.6" />
          <circle cx="86" cy="21" r="4" fill="#FBBF24" />
        </g>
      )}
      {mood === 'petted' && (
        <path
          className={quiet ? undefined : 'fp-pet-heart'}
          d="M84 24 C84 20.2, 79.2 18.5, 77.5 21.8 C75.8 18.5, 71 20.2, 71 24 C71 28.5, 77.5 32.8, 77.5 32.8 C77.5 32.8, 84 28.5, 84 24 Z"
          fill="#FB7185"
        />
      )}

      <AccessoryOverlay accessory={accessory} variant="cat" />
      <MoodPropOverlay mood={mood} action={action} quiet={quiet} />
    </svg>
  );
};

/**
 * 3. Pip Otter (阿獭) — Official watercolor SVG asset (viewBox 0 0 100 100, feet y=94) (#73, #76)
 */
export const PipOtterSvg: React.FC<{
  mood: PetMood;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  quiet?: boolean;
}> = ({ mood, accessory, action, quiet }) => {
  const uid = useId().replace(/:/g, '');
  const furId = `at-fur-${uid}`;
  const clipId = `at-clip-${uid}`;

  const isSleepy = mood === 'sleepy' || action === 'nap';
  const isYawn = action === 'yawn';
  const isHappy =
    mood === 'celebrating' ||
    mood === 'petted' ||
    mood === 'feeding' ||
    mood === 'paused' ||
    isSleepy ||
    isYawn ||
    action === 'hop' ||
    action === 'spin';
  const isOpenMouth = isYawn || mood === 'feeding';
  const isWalking = action === 'walk';
  const isSitting = action === 'sit';
  const isArmsUp = mood === 'celebrating' || mood === 'petted' || mood === 'feeding' || action === 'stretch' || action === 'hop';
  const isWaving = action === 'wave';

  const footLClass = !quiet ? (isWalking ? 'foot foot-l fp-pet-foot-l' : isSitting ? 'foot foot-l fp-pet-foot-sit-l' : 'foot foot-l') : 'foot foot-l';
  const footRClass = !quiet ? (isWalking ? 'foot foot-r fp-pet-foot-r' : isSitting ? 'foot foot-r fp-pet-foot-sit-r' : 'foot foot-r') : 'foot foot-r';
  const armLClass = !quiet && isWalking ? 'arm arm-l fp-pet-arm-walk-l' : 'arm arm-l';
  const armRClass = !quiet ? (isWaving ? 'arm arm-r fp-pet-arm-wave' : isWalking ? 'arm arm-r fp-pet-arm-walk-r' : 'arm arm-r') : 'arm arm-r';

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="w-full h-full overflow-visible" aria-hidden="true">
      <defs>
        <radialGradient id={furId} cx=".42" cy=".36" r=".85">
          <stop offset="0" stopColor="#c4a582" />
          <stop offset=".55" stopColor="#9a7a5e" />
          <stop offset="1" stopColor="#6f5138" />
        </radialGradient>
        <clipPath id={clipId}>
          <ellipse cx="50" cy="60" rx="37" ry="35" />
        </clipPath>
      </defs>

      <g>
        <path
          className={quiet ? 'tail' : 'tail fp-pet-tail'}
          d="M82 84 q18 2 14 -14"
          stroke="#7a5a44"
          strokeWidth="9"
          fill="none"
          strokeLinecap="round"
          opacity=".95"
        />
        <circle cx="26" cy="30" r="10" fill="#8a6a52" />
        <circle cx="74" cy="30" r="10" fill="#8a6a52" />
        <circle cx="26" cy="30" r="5" fill="#d9bfa8" />
        <circle cx="74" cy="30" r="5" fill="#d9bfa8" />
        {!isArmsUp && (
          <ellipse
            className={armLClass}
            cx={16}
            cy={72}
            rx={7}
            ry={10}
            fill="#7a5a44"
            transform="rotate(24 16 72)"
          />
        )}
        {!isArmsUp && !isWaving && (
          <ellipse
            className={armRClass}
            cx={84}
            cy={72}
            rx={7}
            ry={10}
            fill="#7a5a44"
            transform="rotate(-24 84 72)"
          />
        )}
        {isArmsUp && (
          <>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-l fp-pet-arm-stretch-l' : 'arm arm-l'}
              style={{ transformOrigin: '24px 48px' }}
            >
              <ellipse cx="12" cy="23" rx="7.5" ry="16" fill="#7a5a44" stroke="#4a3222" strokeWidth="2.2" transform="rotate(-24 12 23)" />
              <circle cx="8" cy="13" r="3" fill="#e8d5c0" opacity=".9" />
            </g>
            <g
              className={!quiet && action === 'stretch' ? 'arm arm-r fp-pet-arm-stretch-r' : 'arm arm-r'}
              style={{ transformOrigin: '76px 48px' }}
            >
              <ellipse cx="88" cy="23" rx="7.5" ry="16" fill="#7a5a44" stroke="#4a3222" strokeWidth="2.2" transform="rotate(24 88 23)" />
              <circle cx="92" cy="13" r="3" fill="#e8d5c0" opacity=".9" />
            </g>
            {action === 'stretch' && (
              <g stroke="#7a5a44" strokeWidth="2.4" strokeLinecap="round" opacity=".82">
                <path d="M36 4 L33 -3" />
                <path d="M50 0 L50 -7" />
                <path d="M64 4 L67 -3" />
              </g>
            )}
          </>
        )}
        {isWaving && (
          <g className={quiet ? 'arm arm-r' : 'arm arm-r fp-pet-arm-wave'} style={{ transformOrigin: '78px 46px' }}>
            <ellipse cx="90" cy="23" rx="8" ry="16.5" fill="#7a5a44" stroke="#4a3222" strokeWidth="2.2" transform="rotate(22 90 23)" />
            <circle cx="95" cy="12" r="3.2" fill="#e8d5c0" opacity=".92" />
            <g stroke="#7a5a44" strokeWidth="2.8" strokeLinecap="round" fill="none" opacity=".9">
              <path d="M101 8 q8 8 2 18" />
              <path d="M107 4 q9 11 2 24" opacity=".62" />
            </g>
          </g>
        )}
        <ellipse cx="50" cy="60" rx="37" ry="35" fill={`url(#${furId})`} stroke="#5c3d24" strokeWidth="2.4" strokeOpacity=".48" />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="32" cy="84" rx="24" ry="16" fill="#3f2b1b" opacity=".5" />
          <ellipse cx="70" cy="38" rx="18" ry="20" fill="#e0c8a8" opacity=".5" />
          <ellipse cx="50" cy="93" rx="28" ry="11" fill="#2f2014" opacity=".46" />
        </g>
        <ellipse cx="50" cy="66" rx="26" ry="24" fill="#e8d5c0" opacity=".96" />
        <ellipse cx="50" cy="76" rx="17" ry="13" fill="#f7ecdd" />
        <g
          className={quiet ? 'eyes-open' : action === 'look_around' ? 'eyes-open fp-pet-look' : 'eyes-open fp-pet-blink'}
          style={{ display: isHappy ? 'none' : undefined }}
        >
          <ellipse cx="37" cy="54" rx="5.4" ry="6.8" fill="#2b1c10" />
          <ellipse cx="63" cy="54" rx="5.4" ry="6.8" fill="#2b1c10" />
          <circle cx="39" cy="51" r="2" fill="#fff" />
          <circle cx="65" cy="51" r="2" fill="#fff" />
        </g>
        <g className="eyes-happy" style={{ display: isHappy ? undefined : 'none' }}>
          <path d="M30 55 q7 -8 14 0" stroke="#2b1c10" strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M56 55 q7 -8 14 0" stroke="#2b1c10" strokeWidth="3.6" fill="none" strokeLinecap="round" />
        </g>
        <ellipse cx="50" cy="63" rx="6" ry="4.4" fill="#2b1c10" />
        <ellipse className={!quiet && isYawn ? "mouth-o fp-pet-yawn-mouth" : "mouth-o"} cx="50" cy="74" rx="5.1" ry="6.3" fill="#2b1c10" style={{ display: isOpenMouth ? undefined : 'none' }} />
        <path
          className="mouth"
          d="M50 67 q-1 5 -7 5 M50 67 q1 5 7 5"
          stroke="#2b1c10"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          style={{ display: isOpenMouth ? 'none' : undefined }}
        />
        <path d="M14 60 h13 M16 67 l12 -2 M86 60 H73 M84 67 l-12 -2" stroke="#cbb59c" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="25" cy="66" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.85' : '.7'} />
        <ellipse cx="75" cy="66" rx="7.5" ry="5" fill="#ff9fb0" opacity={isHappy ? '.85' : '.7'} />
        <ellipse className={footLClass} cx={isSitting ? 34 : 37} cy="94" rx="8.8" ry="5.2" fill="#7a5a44" stroke="#3f2b1b" strokeWidth="1.6" strokeOpacity=".58" />
        <ellipse className={footRClass} cx={isSitting ? 66 : 63} cy="94" rx="8.8" ry="5.2" fill="#7a5a44" stroke="#3f2b1b" strokeWidth="1.6" strokeOpacity=".58" />
        {accessory !== 'night_lamp' && mood !== 'ai_waiting' && action !== 'ai_flag' && (
          <g className={quiet ? 'lantern' : 'lantern fp-pet-lantern'}>
            <circle cx="88.5" cy="74" r="11" fill="#ffdf8a" opacity=".45" />
            <rect x="82" y="66" width="13" height="16" rx="4" fill="#ffe9a8" stroke="#8a6d3b" strokeWidth="2" />
            <circle cx="88.5" cy="74" r="3.4" fill="#ffb84d" />
          </g>
        )}
      </g>

      {(isSleepy || mood === 'paused') && (
        <g className={quiet ? undefined : 'fp-pet-zzz'}>
          <text x="73" y="26" fontSize="17" fontWeight="800" fill="#60A5FA">z</text>
          <text x="85" y="13" fontSize="14" fontWeight="800" fill="#93C5FD" opacity=".88">Z</text>
        </g>
      )}
      <CelebrationBurstOverlay active={mood === 'celebrating'} quiet={quiet} />
      {mood === 'reminder' && (
        <g>
          <circle cx="84" cy="20" r="10.5" fill="#F59E0B" />
          <text x="84" y="25.5" textAnchor="middle" fontSize="16" fontWeight="800" fill="#FFFFFF">!</text>
        </g>
      )}
      {mood === 'celebrating' && (
        <g fill="#FBBF24">
          <circle cx="14" cy="22" r="3.6" />
          <circle cx="86" cy="21" r="4" fill="#34D399" />
        </g>
      )}
      {mood === 'petted' && (
        <path
          className={quiet ? undefined : 'fp-pet-heart'}
          d="M84 24 C84 20.2, 79.2 18.5, 77.5 21.8 C75.8 18.5, 71 20.2, 71 24 C71 28.5, 77.5 32.8, 77.5 32.8 C77.5 32.8, 84 28.5, 84 24 Z"
          fill="#FB7185"
        />
      )}

      <AccessoryOverlay accessory={accessory} variant="otter" />
      <MoodPropOverlay mood={mood} action={action} quiet={quiet} />
    </svg>
  );
};

export const CompanionPetVisual: React.FC<PetVisualProps> = ({
  variant,
  mood,
  size = 24,
  accessory: _accessory = 'none',
  action,
  facing = 'right',
  easterEgg = 'none',
  quiet = false,
  className = '',
}) => {
  const animClass = quiet
    ? ''
    : easterEgg === 'spin'
      ? 'fp-pet-spin'
      : easterEgg === 'yawn'
        ? 'fp-pet-yawn'
        : mood === 'celebrating'
          ? 'fp-pet-celebrate-hop'
          : (mood === 'paused' || mood === 'sleepy') && action !== 'yawn'
            ? 'fp-pet-nap'
            : (action && ACTION_ANIM_CLASS[action]) || MOOD_ANIM_CLASS[mood];

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
      style={{
        width: size,
        height: size,
      }}
    >
      <span
        className="inline-flex items-center justify-center w-full h-full"
        style={{
          transform: facing === 'left' ? 'scaleX(-1)' : undefined,
        }}
      >
        {(() => {
          const isHappy =
            mood === 'celebrating' ||
            mood === 'petted' ||
            mood === 'feeding' ||
            action === 'hop';
          const isSleepy = mood === 'sleepy' || mood === 'paused' || action === 'nap';
          const src =
            variant === 'cat'
              ? isHappy
                ? tuanzi3dCelebrate
                : tuanzi3dPeek
              : variant === 'otter'
                ? isHappy
                  ? ata3dCelebrate
                  : ata3dPeek
                : isHappy
                  ? lanzai3dCelebrate
                  : lanzai3dPeek;
          const dropShadow =
            mood === 'petted'
              ? 'drop-shadow(0 5px 12px rgba(251, 113, 133, 0.45))'
              : mood === 'focusing'
                ? 'drop-shadow(0 4px 12px rgba(16, 185, 129, 0.52))'
                : variant === 'cat'
                  ? 'drop-shadow(0 4px 10px rgba(217, 119, 6, 0.34))'
                  : variant === 'otter'
                    ? 'drop-shadow(0 4px 10px rgba(13, 148, 136, 0.36))'
                    : 'drop-shadow(0 4px 10px rgba(16, 185, 129, 0.36))';
          return (
            <span className="relative inline-flex items-center justify-center w-full h-full">
              <img
                src={src}
                alt=""
                draggable={false}
                className={`w-full h-full object-contain select-none pointer-events-none ${
                  quiet
                    ? ''
                    : mood === 'petted'
                      ? 'fp-mascot-spring-pat'
                      : mood === 'celebrating'
                        ? 'fp-mascot-spring-celebrate'
                        : 'fp-dewdrop-3d-jelly'
                }`}
                style={{
                  transformOrigin: '50% 92%',
                  filter: dropShadow,
                }}
              />
              {mood === 'petted' && (
                <span
                  className={`pointer-events-none absolute -top-1.5 -right-1 text-[11px] leading-none font-bold text-[#fb7185] drop-shadow ${
                    quiet ? '' : 'fp-pet-heart'
                  }`}
                  aria-hidden="true"
                >
                  ♥
                </span>
              )}
              {mood === 'celebrating' && (
                <span
                  className={`pointer-events-none absolute -top-2 -right-1 text-[11px] leading-none font-bold text-[#fbbf24] drop-shadow ${
                    quiet ? '' : 'fp-pet-heart'
                  }`}
                  aria-hidden="true"
                >
                  ✦
                </span>
              )}
              {mood === 'ai_waiting' && (
                <span
                  className="pointer-events-none absolute -top-1.5 -right-1 rounded-full px-1 py-[1px] text-[9px] leading-none font-bold bg-[#f59e0b] text-white shadow"
                  aria-hidden="true"
                >
                  ⚡
                </span>
              )}
              {mood === 'reminder' && (
                <span
                  className="pointer-events-none absolute -top-1.5 -right-1 w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[9px] leading-none font-extrabold bg-[#f59e0b] text-white shadow"
                  aria-hidden="true"
                >
                  !
                </span>
              )}
              {isSleepy && mood !== 'petted' && mood !== 'celebrating' && mood !== 'ai_waiting' && (
                <span
                  className={`pointer-events-none absolute -top-1.5 -right-1 text-[9px] leading-none font-bold text-[#94a3b8] ${
                    quiet ? '' : 'fp-pet-zzz'
                  }`}
                  aria-hidden="true"
                >
                  zZ
                </span>
              )}
            </span>
          );
        })()}
      </span>
    </span>
  );
};

// ==================== INTERACTIVE PET BUTTON (#61-#65) ====================

export interface CompanionPetButtonProps {
  variant: PetVariantId;
  mood: PetMood;
  locale: ResolvedLocale;
  size?: number;
  accessory?: PetAccessoryId;
  action?: PetMicroAction;
  facing?: 'left' | 'right';
  petName?: string;
  focusedSec?: number;
  /** Render interactive speech bubble when patted or when events occur */
  showBubble?: boolean;
  /** Align speech bubble left or right */
  bubbleAlign?: 'left' | 'right';
  /** Smart pet-anchored bubble placement near top rail with auto-flip (#82) */
  bubblePlacement?: PetBubblePlacement;
  /** Quiet mode (DND / screen-share): suppresses unsolicited bubbles & animations (#63) */
  quiet?: boolean;
  /** Callback to jump straight to pet settings from right-click menu (#61) */
  onOpenSettings?: () => void;
  /** Notify parent (e.g. EdgePatrolPet) when user is hovering or holding so patrol pauses cleanly (#78) */
  onInteractChange?: (interacting: boolean) => void;
  className?: string;
}

export const CompanionPetButton: React.FC<CompanionPetButtonProps> = ({
  variant,
  mood,
  locale,
  size = 24,
  accessory = 'none',
  action,
  facing = 'right',
  petName,
  focusedSec = 0,
  showBubble = false,
  bubbleAlign = 'right',
  bubblePlacement,
  quiet = false,
  onOpenSettings,
  onInteractChange,
  className = '',
}) => {
  const isZh = locale === 'zh-CN';
  const [overrideMood, setOverrideMood] = useState<PetMood | null>(null);
  const [easterEgg, setEasterEgg] = useState<'none' | 'spin' | 'yawn'>('none');
  const [tapCount, setTapCount] = useState(0);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  const moodTimerRef = useRef<number | null>(null);
  const eggTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const streakCountRef = useRef(0);
  const streakResetRef = useRef<number | null>(null);
  const prevVariantRef = useRef<PetVariantId>(variant);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const longPressTriggeredAtRef = useRef<number>(0);
  const pressStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const lastManualFeedRef = useRef(0);
  const [isHoldingPress, setIsHoldingPress] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdRafRef = useRef<number | null>(null);
  const [justFedRing, setJustFedRing] = useState(false);
  const [bubbleHint, setBubbleHint] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const fedRingTimerRef = useRef<number | null>(null);
  const [clampedBubble, setClampedBubble] = useState<ClampedPetBubbleCoords | null>(null);

  const showTransientBubble = (
    text: string,
    durationMs: number = 3200,
    hint?: string | null,
    userInitiated: boolean = false,
  ) => {
    if (!showBubble) return;
    if (quiet && !userInitiated) return;
    setBubbleText(text);
    setBubbleHint(hint ?? null);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubbleText(null);
      setBubbleHint(null);
    }, durationMs);
  };

  const triggerTransientMood = (nextMood: PetMood, durationMs: number = 1400) => {
    setOverrideMood(nextMood);
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setOverrideMood(null), durationMs);
  };

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
      if (eggTimerRef.current) window.clearTimeout(eggTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (streakResetRef.current) window.clearTimeout(streakResetRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (fedRingTimerRef.current) window.clearTimeout(fedRingTimerRef.current);
    };
  }, []);

  // Shift-change toast aligned to real current time (#61, #70)
  useEffect(() => {
    if (prevVariantRef.current !== variant) {
      prevVariantRef.current = variant;
      showTransientBubble(getPetShiftGreeting(variant, locale, new Date(), petName), 3400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  // Subscribe to global pet events (task done, subtask feed, accessory unlocked) (#62, #64)
  useEffect(() => {
    return subscribePetEvent((ev) => {
      if (ev.kind === 'task_done') {
        triggerTransientMood('feeding', 1800);
        const title = ev.taskTitle ? ev.taskTitle.slice(0, 14) : '';
        const gain = ev.rippleGain ?? 2;
        const text = isZh
          ? title
            ? `「${title}」落地啦，涟漪 +${gain}！`
            : `完成一项啦，涟漪 +${gain}！`
          : title
            ? `"${title}" landed! Ripple +${gain}`
            : `Task landed! Ripple +${gain}`;
        showTransientBubble(text, 3400);
      } else if (ev.kind === 'all_done') {
        triggerTransientMood('celebrating', 2600);
        showTransientBubble(getPetLine(variant, 'celebrating', locale, Date.now()), 4000);
      } else if (ev.kind === 'paused') {
        triggerTransientMood('paused', 2200);
        showTransientBubble(getPetLine(variant, 'paused', locale, Date.now()), 2800);
      } else if (ev.kind === 'subtask_done') {
        triggerTransientMood('feeding', 1100);
        showTransientBubble(getPetLine(variant, 'feeding', locale, Date.now()), 2600);
      } else if (ev.kind === 'accessory_unlocked' && ev.accessoryId) {
        const acc = PET_ACCESSORIES.find((a) => a.id === ev.accessoryId);
        if (acc) {
          triggerTransientMood('celebrating', 2200);
          const text = isZh
            ? `解锁新配饰「${acc.nameZh}」！去设置里戴上吧`
            : `Unlocked "${acc.nameEn}"! Equip it in Pet Settings`;
          showTransientBubble(text, 4200);
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, locale, showBubble, quiet]);

  // Close right-click context menu on outside click or Escape (#84)
  useEffect(() => {
    if (!menuPos) return;
    const close = () => setMenuPos(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        clearLongPressTimer();
        onInteractChange?.(false);
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menuPos]);

  const effectiveMood: PetMood = overrideMood ?? mood;
  const displayName = getPetDisplayName(variant, locale, petName);

  const tooltip = useMemo(() => {
    const line = getPetLine(variant, effectiveMood, locale, tapCount, { focusedSec, petName });
    return `${displayName} · ${line}`;
  }, [variant, effectiveMood, locale, tapCount, focusedSec, petName, displayName]);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHoldingPress(false);
    setHoldProgress(0);
    pressStartRef.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    longPressTriggeredRef.current = false;
    pressStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
    setIsHoldingPress(true);
    setHoldProgress(0.08);
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
    }
    const holdStartAt = performance.now();
    const tickHold = (now: number) => {
      const ratio = Math.min(1, Math.max(0.08, (now - holdStartAt) / PET_LONG_PRESS_MS));
      setHoldProgress(ratio);
      if (ratio < 1 && longPressTimerRef.current !== null) {
        holdRafRef.current = window.requestAnimationFrame(tickHold);
      } else {
        holdRafRef.current = null;
      }
    };
    holdRafRef.current = window.requestAnimationFrame(tickHold);
    onInteractChange?.(true);
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      if (holdRafRef.current !== null) {
        window.cancelAnimationFrame(holdRafRef.current);
        holdRafRef.current = null;
      }
      longPressTriggeredRef.current = true;
      longPressTriggeredAtRef.current = Date.now();
      setIsHoldingPress(false);
      setHoldProgress(0);
      setJustFedRing(true);
      if (fedRingTimerRef.current) window.clearTimeout(fedRingTimerRef.current);
      fedRingTimerRef.current = window.setTimeout(() => setJustFedRing(false), 380);
      triggerTransientMood('feeding', 1400);
      const nowMs = Date.now();
      const canEarn = nowMs - lastManualFeedRef.current >= PET_MANUAL_FEED_COOLDOWN_MS;
      if (canEarn) {
        lastManualFeedRef.current = nowMs;
        const { total } = earnPetRippleEnergy(1);
        showTransientBubble(
          isZh
            ? `咕噜喝下一滴涟漪水！+1 涟漪（共 ${total} 滴）`
            : `Gulp~ sipped a droplet! +1 Ripple (${total} total)`,
          3400,
          null,
          true,
        );
      } else {
        const currentTotal = Math.max(0, Math.floor(loadAppearancePrefs().petRippleEnergy || 0));
        showTransientBubble(
          isZh
            ? `咕噜～刚喝饱啦（当前共 ${currentTotal} 滴涟漪）`
            : `All hydrated~ (${currentTotal} ripples total)`,
          2800,
          null,
          true,
        );
      }
    }, PET_LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = pressStartRef.current;
    if (!start || !longPressTimerRef.current) return;
    if (shouldCancelLongPressOnMove(start, { x: e.clientX, y: e.clientY })) {
      clearLongPressTimer();
      onInteractChange?.(false);
    }
  };

  const finishLongPress = (e?: React.PointerEvent<HTMLButtonElement>) => {
    const start = pressStartRef.current;
    if (e && start) {
      try {
        if (e.currentTarget.hasPointerCapture?.(start.pointerId)) {
          e.currentTarget.releasePointerCapture(start.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    clearLongPressTimer();
    onInteractChange?.(false);
  };

  const handlePat = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (longPressTriggeredRef.current || Date.now() - longPressTriggeredAtRef.current < 450) {
      longPressTriggeredRef.current = false;
      return;
    }
    const nextTap = tapCount + 1;
    setTapCount(nextTap);

    // Multi-tap easter egg counter (resets after 2.4s idle) (#62)
    streakCountRef.current += 1;
    if (streakResetRef.current) window.clearTimeout(streakResetRef.current);
    streakResetRef.current = window.setTimeout(() => {
      streakCountRef.current = 0;
    }, 2400);

    const streak = streakCountRef.current;

    if (streak >= 10) {
      streakCountRef.current = 0;
      setEasterEgg('yawn');
      triggerTransientMood('sleepy', 1600);
      if (eggTimerRef.current) window.clearTimeout(eggTimerRef.current);
      eggTimerRef.current = window.setTimeout(() => setEasterEgg('none'), 1200);
      showTransientBubble(
        isZh
          ? '哈欠～再摸我就要撸秃啦，先歇五秒'
          : '*Yawn* Too many pats… I need a tiny nap!',
        3200,
        null,
        true,
      );
      return;
    }

    if (streak === 3) {
      setEasterEgg('spin');
      triggerTransientMood('celebrating', 1300);
      if (eggTimerRef.current) window.clearTimeout(eggTimerRef.current);
      eggTimerRef.current = window.setTimeout(() => setEasterEgg('none'), 700);
      showTransientBubble(
        isZh
          ? '转个圈圈！我已经为你充好电啦'
          : 'Happy spin! All charged up to cheer you on',
        2800,
        null,
        true,
      );
      return;
    }

    let hint: string | null = null;
    try {
      if (localStorage.getItem('fp_pet_gesture_hint_seen') !== '1') {
        localStorage.setItem('fp_pet_gesture_hint_seen', '1');
        hint = isZh
          ? '双击贴贴 · 长按投喂 +1 涟漪 · 右键设置'
          : 'Double-tap pat · Hold to feed · Right-click menu';
      }
    } catch {
      // Ignore storage errors
    }

    triggerTransientMood('petted', 1200);
    showTransientBubble(
      getPetLine(variant, 'petted', locale, nextTap, { focusedSec, petName }),
      hint ? 4200 : 2800,
      hint,
      true,
    );
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerTransientMood('celebrating', 1400);
    showTransientBubble(
      isZh ? '双倍贴贴！我蹦起来给你比心啦～' : 'Double pat! I hopped up to send you a heart~',
      2800,
      null,
      true,
    );
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 148;
    const menuH = 114;
    const x = Math.min(window.innerWidth - menuW - 8, Math.max(8, e.clientX));
    const y = Math.min(window.innerHeight - menuH - 8, Math.max(8, e.clientY));
    setMenuPos({ x, y });
  };

  const handleCyclePet = () => {
    const idx = PET_VARIANTS.findIndex((v) => v.id === variant);
    const next = PET_VARIANTS[(idx + 1) % PET_VARIANTS.length];
    saveAppearancePrefs({ petVariant: next.id, petAutoRotate: false });
    setMenuPos(null);
  };

  const handleHidePet = () => {
    saveAppearancePrefs({ petMode: 'off' });
    setMenuPos(null);
  };

  const resolvedPlacement: PetBubblePlacement = bubblePlacement ?? {
    side: bubbleAlign === 'left' ? 'right' : 'left',
    tail: bubbleAlign === 'left' ? 'left' : 'right',
  };
  const renderHoldFoodSvg = () => {
    if (variant === 'cat') {
      return (
        <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" aria-hidden="true">
          <path d="M3 10c2.5-3.6 7.5-4.5 11.5-1.5L18 6.5v7l-3.5-2C10.5 14.5 5.5 13.6 3 10Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="7.2" cy="9.4" r="1.1" fill="#fff" />
        </svg>
      );
    }
    if (variant === 'otter') {
      return (
        <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" aria-hidden="true">
          <path d="M4 13.5C4 8.5 7 5 10 5s6 3.5 6 8.5c0 1.4-2.4 2.2-6 2.2s-6-.8-6-2.2Z" fill="#e8d5c0" stroke="#7a5a44" strokeWidth="1.3" />
          <path d="M10 5.5v10M7 6.8l1.5 8.4M13 6.8l-1.5 8.4" stroke="#9b7b63" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" aria-hidden="true">
        <path d="M10 3C10 3 5 9 5 12.6a5 5 0 0 0 10 0C15 9 10 3 10 3Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.3" strokeLinejoin="round" />
        <ellipse cx="8.3" cy="11.4" rx="1.1" ry="1.8" fill="#ffffff" opacity="0.7" transform="rotate(-18 8.3 11.4)" />
      </svg>
    );
  };

  // Compute viewport-clamped bubble coordinates so left/right edges never clip text (#84)
  useLayoutEffect(() => {
    if (!showBubble || !bubbleText || !buttonRef.current || typeof window === 'undefined') {
      setClampedBubble(null);
      return;
    }
    const updatePosition = () => {
      if (!buttonRef.current) return;
      const petRect = buttonRef.current.getBoundingClientRect();
      const measuredW = bubbleRef.current?.offsetWidth || 196;
      const measuredH = bubbleRef.current?.offsetHeight || 40;
      setClampedBubble(
        clampPetBubbleCoords({
          petLeft: petRect.left,
          petRight: petRect.right,
          petTop: petRect.top,
          petBottom: petRect.bottom,
          bubbleWidth: measuredW,
          bubbleHeight: measuredH,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredSide: resolvedPlacement.side,
        }),
      );
    };
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
    };
  }, [showBubble, bubbleText, bubbleHint, resolvedPlacement.side, size, variant]);

  return (
    <span className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        data-tauri-drag-region="false"
        onClick={handlePat}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishLongPress}
        onPointerCancel={finishLongPress}
        onLostPointerCapture={() => {
          if (pressStartRef.current) {
            clearLongPressTimer();
            onInteractChange?.(false);
          }
        }}
        onPointerEnter={() => onInteractChange?.(true)}
        onPointerLeave={() => {
          if (!pressStartRef.current) onInteractChange?.(false);
        }}
        title={tooltip}
        aria-label={isZh ? `互动陪伴宠物：${displayName}（长按投喂，右键更多选项）` : `Companion pet: ${displayName} (hold to feed, right-click for options)`}
        className={`relative inline-flex items-center justify-center rounded-full p-0.5 transition-transform focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--fp-accent)] cursor-pointer select-none ${
          isHoldingPress ? 'scale-105' : 'hover:scale-105 active:scale-95'
        }`}
      >
        {/* Circular hold-to-feed progress ring + rising treat indicator (#82, #86, #89) */}
        {isHoldingPress && (
          <>
            <svg
              viewBox="0 0 56 56"
              data-hold-ring="true"
              data-hold-progress={holdProgress.toFixed(2)}
              className="pointer-events-none absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] -rotate-90 z-30 overflow-visible"
              style={{ filter: 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.7))' }}
              aria-hidden="true"
            >
              <circle
                cx="28"
                cy="28"
                r="24"
                fill="rgba(16, 185, 129, 0.08)"
                stroke="rgba(16, 185, 129, 0.28)"
                strokeWidth="4.4"
              />
              <circle
                cx="28"
                cy="28"
                r="24"
                fill="none"
                stroke="var(--fp-emerald, #10b981)"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeDasharray="150.8"
                strokeDashoffset={String(Number((150.8 * (1 - holdProgress)).toFixed(2)))}
              />
            </svg>
            <span
              className="pointer-events-none absolute left-1/2 -top-2.5 z-30 text-[14px] leading-none fp-pet-hold-food"
              style={{ ['--fp-hold-ms' as string]: `${PET_LONG_PRESS_MS}ms` } as React.CSSProperties}
              aria-hidden="true"
            >
              {renderHoldFoodSvg()}
            </span>
          </>
        )}
        {justFedRing && !isHoldingPress && (
          <svg
            viewBox="0 0 48 48"
            className="pointer-events-none absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)] z-20 fp-pet-feed-complete-ring"
            aria-hidden="true"
          >
            <circle
              cx="24"
              cy="24"
              r="22"
              fill="none"
              stroke="var(--fp-emerald)"
              strokeWidth="4"
            />
          </svg>
        )}

        <CompanionPetVisual
          variant={variant}
          mood={effectiveMood}
          size={size}
          accessory={accessory}
          action={overrideMood ? undefined : action}
          facing={facing}
          easterEgg={easterEgg}
          quiet={quiet}
        />
      </button>

      {/* Viewport-clamped pet-following speech-tail bubble, never clipped at edges (#82, #84) */}
      {showBubble &&
        bubbleText &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={bubbleRef}
            role="status"
            data-pet-bubble-side={clampedBubble?.side ?? resolvedPlacement.side}
            className="pointer-events-none fixed z-[110] w-max rounded-2xl px-2.5 py-1.5 text-[11px] leading-snug shadow-lg fp-surface-enter"
            style={{
              left: clampedBubble ? `${clampedBubble.left}px` : '8px',
              top: clampedBubble ? `${clampedBubble.top}px` : '8px',
              maxWidth: clampedBubble ? `${clampedBubble.maxWidth}px` : '210px',
              visibility: clampedBubble ? 'visible' : 'hidden',
              backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
              border: '1px solid var(--fp-accent-border)',
              color: 'var(--fp-text)',
              backdropFilter: 'blur(10px)',
            }}
          >
            {/* Speech bubble tail pointing directly at the pet */}
            {clampedBubble && (
              <span
                aria-hidden="true"
                className={
                  clampedBubble.tail === 'bottom'
                    ? 'absolute -bottom-[5px] -translate-x-1/2 w-2.5 h-2.5 rotate-45'
                    : clampedBubble.tail === 'right'
                      ? 'absolute -right-[5px] -translate-y-1/2 w-2.5 h-2.5 rotate-45'
                      : 'absolute -left-[5px] -translate-y-1/2 w-2.5 h-2.5 rotate-45'
                }
                style={{
                  left: clampedBubble.tail === 'bottom' ? `${clampedBubble.tailOffsetPx}px` : undefined,
                  top: clampedBubble.tail !== 'bottom' ? `${clampedBubble.tailOffsetPx}px` : undefined,
                  backgroundColor: 'rgba(var(--fp-surface-rgb), 0.96)',
                  borderRight:
                    clampedBubble.tail === 'right' || clampedBubble.tail === 'bottom'
                      ? '1px solid var(--fp-accent-border)'
                      : undefined,
                  borderBottom:
                    clampedBubble.tail === 'bottom' || clampedBubble.tail === 'left'
                      ? '1px solid var(--fp-accent-border)'
                      : undefined,
                  borderTop: clampedBubble.tail === 'right' ? '1px solid var(--fp-accent-border)' : undefined,
                  borderLeft: clampedBubble.tail === 'left' ? '1px solid var(--fp-accent-border)' : undefined,
                }}
              />
            )}
            <div className="relative z-10">
              <span className="font-semibold mr-1" style={{ color: 'var(--fp-accent)' }}>
                {displayName}
              </span>
              {bubbleText}
            </div>
            {bubbleHint && (
              <div className="relative z-10 text-[9.5px] mt-0.5 opacity-75" style={{ color: 'var(--fp-text-3)' }}>
                {bubbleHint}
              </div>
            )}
          </div>,
          document.body,
        )}

      {/* Right-click quick context menu (#61) */}
      {menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onPointerDown={(e) => e.stopPropagation()}
            role="menu"
            className="fixed z-[120] min-w-[144px] rounded-xl p-1 shadow-xl fp-surface-enter text-[11.5px]"
            style={{
              left: menuPos.x,
              top: menuPos.y,
              backgroundColor: 'rgba(var(--fp-surface-rgb), 0.98)',
              border: '1px solid var(--fp-border-strong)',
              color: 'var(--fp-text)',
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleCyclePet}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors flex items-center justify-between"
            >
              <span>{isZh ? '换一只萌宠' : 'Switch Pet'}</span>
              <span className="text-[10px] opacity-60">↻</span>
            </button>
            {onOpenSettings && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuPos(null);
                  onOpenSettings();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              >
                {isZh ? '萌宠设置与配饰' : 'Pet Settings'}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={handleHidePet}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--fp-card-subtle)] transition-colors"
              style={{ color: 'var(--fp-text-3)' }}
            >
              {isZh ? '暂时隐藏萌宠' : 'Hide Pet'}
            </button>
          </div>,
          document.body,
        )}
    </span>
  );
};
