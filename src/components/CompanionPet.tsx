import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PetMood, PetVariantId } from '../lib/appearance';
import type { ResolvedLocale } from '../lib/i18n';

export type PetTimePhase = 'morning' | 'day' | 'noon' | 'afternoon' | 'evening' | 'night';
export type PetMilestone = 'none' | 'flow45' | 'deep90';

export function resolvePetTimePhase(now: Date = new Date()): PetTimePhase {
  const hour = now.getHours();
  if (hour >= 6 && hour < 9) return 'morning';
  if (hour >= 9 && hour < 12) return 'day';
  if (hour >= 12 && hour < 14) return 'noon';
  if (hour >= 14 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

export function resolvePetMilestone(focusedSec: number = 0): PetMilestone {
  if (focusedSec >= 90 * 60) return 'deep90';
  if (focusedSec >= 45 * 60) return 'flow45';
  return 'none';
}

export interface ResolvePetMoodInput {
  isFocusing: boolean;
  isCelebrating?: boolean;
  hasReminder?: boolean;
  allDoneToday?: boolean;
  now?: Date;
}

export function resolveAutoPetMood({
  isFocusing,
  isCelebrating = false,
  hasReminder = false,
  allDoneToday = false,
  now = new Date(),
}: ResolvePetMoodInput): PetMood {
  if (isCelebrating) return 'celebrating';
  if (hasReminder) return 'reminder';
  if (isFocusing) return 'focusing';
  const hour = now.getHours();
  if (hour >= 22 || hour < 6) return 'sleepy';
  if (allDoneToday) return 'celebrating';
  return 'idle';
}

const PET_LINES_ZH: Record<PetVariantId, Record<PetMood, string[]>> = {
  dewdrop: {
    idle: ['水面平静，随时出发', '慢慢来，我在这儿陪你'],
    focusing: ['静心推进中，稳稳的', '涟漪轻轻，守住这一件事'],
    celebrating: ['太棒啦，又点亮一颗嫩芽！', '完成得漂亮，轻轻鼓掌'],
    reminder: ['起身喝口水，伸个懒腰吧', '眼睛歇一下，回来更清醒'],
    sleepy: ['夜深了，早点收工休息哦', '打个哈欠…记得照顾好自己'],
    petted: ['嘿嘿，被摸头能量 +1', '轻拍微澜，好运荡开来～', '继续加油，你做得很好'],
  },
  cat: {
    idle: ['喵～今天想先做哪一件？', '伸个懒腰，随时开工'],
    focusing: ['戴好耳机，陪你一起专注', '嘘，我在旁边安静守着你'],
    celebrating: ['喵呜！完美收下一项！', '击掌！离收工又近一步'],
    reminder: ['喵！该喝水放松一下啦', '别盯太久屏幕，眨眨眼～'],
    sleepy: ['呼噜呼噜…该准备收工啦', '困困的，明天再继续吧'],
    petted: ['呼噜呼噜～最喜欢被撸啦', '蹭蹭你，专注力满格！', '喵～给你递上今日好运'],
  },
  otter: {
    idle: ['阿獭待命中，捧好小贝壳', '今天也按自己的节奏来'],
    focusing: ['全神贯注模式 ON！', '稳住节奏，一块块拿下'],
    celebrating: ['耶！任务通关 +1！', '漂亮操作，阿獭点赞！'],
    reminder: ['咕嘟咕嘟，补水时间到！', '站起来晃两下再继续吧'],
    sleepy: ['电量偏低…建议早点休息', '夜深啦，存档准备收工'],
    petted: ['+1 心情值！继续冲鸭', '阿獭开心得原地蹦两下', '被投喂鼓励，元气满满！'],
  },
};

const PET_LINES_EN: Record<PetVariantId, Record<PetMood, string[]>> = {
  dewdrop: {
    idle: ['Calm waters, ready when you are', 'Taking it gently, right beside you'],
    focusing: ['Steady flow, one thing at a time', 'Quiet ripples, deep focus'],
    celebrating: ['Another sprout lit! Nicely done', 'Clean finish, gentle applause'],
    reminder: ['Time for a sip of water & stretch', 'Rest your eyes for a moment'],
    sleepy: ['Getting late—remember to wrap up', 'Yawn... take care of yourself'],
    petted: ['Headpat received, +1 calm energy', 'Gentle ripples, good momentum!'],
  },
  cat: {
    idle: ['Meow~ What shall we tackle first?', 'Stretching paws, ready to roll'],
    focusing: ['Headphones on, focusing with you', 'Quietly keeping watch beside you'],
    celebrating: ['Purr-fect! Another task done!', 'High paw! One step closer'],
    reminder: ['Meow! Hydrate & look away a bit', 'Quick stretch break?'],
    sleepy: ['Purrr... almost time to wrap up', 'Sleepy paws, rest well tonight'],
    petted: ['Purring happily~ focus boosted!', 'Nuzzle! You are doing great'],
  },
  otter: {
    idle: ['Otter ready, holding lucky shell', 'Steady pace, zero rush'],
    focusing: ['Focus mode ON!', 'Locked in, crushing it step by step'],
    celebrating: ['Quest cleared +1!', 'Nice move! Otter approves'],
    reminder: ['Hydration check! Grab some water', 'Quick stretch checkpoint!'],
    sleepy: ['Low battery... time to save & rest', 'Late night—wrap up soon'],
    petted: ['+1 Morale! Let us keep going', 'Happy otter hop!'],
  },
};

const PET_PHASE_LINES_ZH: Partial<Record<PetTimePhase, string>> = {
  morning: '早安日光！伸个懒腰轻盈开跑',
  noon: '午间小憩喝口热茶，慢慢来',
  afternoon: '午后咖啡节奏，稳步推进中',
  evening: '落日温柔，注意护眼别太累',
  night: '月牙挂起啦，早点收工休息哦',
};

const PET_PHASE_LINES_EN: Partial<Record<PetTimePhase, string>> = {
  morning: 'Morning sunbeam! Stretch & start light',
  noon: 'Midday tea break—pace gently',
  afternoon: 'Afternoon coffee rhythm, steady flow',
  evening: 'Warm sunset glow—go easy on your eyes',
  night: 'Moonlit hours—remember to wrap up',
};

export interface PetLineContext {
  timePhase?: PetTimePhase;
  milestone?: PetMilestone;
}

export function getPetLine(
  variant: PetVariantId,
  mood: PetMood,
  locale: ResolvedLocale,
  seed: number = 0,
  context?: PetLineContext,
): string {
  const isEn = locale === 'en';
  if (context?.milestone === 'deep90' && mood === 'focusing') {
    return isEn
      ? '90m+ deep flow! Hydrate & stretch soon'
      : '已深度专注 90 分钟+！超稳，记得喝口水';
  }
  if (context?.milestone === 'flow45' && mood === 'focusing') {
    return isEn
      ? '45m+ steady focus! Keeping great pace'
      : '专注已满 45 分钟，状态正好～';
  }
  if (context?.timePhase && (mood === 'idle' || mood === 'sleepy')) {
    const phaseLine = isEn
      ? PET_PHASE_LINES_EN[context.timePhase]
      : PET_PHASE_LINES_ZH[context.timePhase];
    if (phaseLine && Math.abs(seed) % 2 === 0) {
      return phaseLine;
    }
  }
  const dict = isEn ? PET_LINES_EN : PET_LINES_ZH;
  const list = dict[variant][mood];
  return list[Math.abs(seed) % list.length];
}

interface PetSvgProps {
  variant: PetVariantId;
  mood: PetMood;
  size?: number;
  paused?: boolean;
  timePhase?: PetTimePhase;
  focusedSec?: number;
  className?: string;
}

function moodAnimClass(mood: PetMood, timePhase?: PetTimePhase): string {
  switch (mood) {
    case 'focusing':
      return 'fp-pet-focus';
    case 'celebrating':
      return 'fp-pet-hop';
    case 'reminder':
      return 'fp-pet-wiggle';
    case 'sleepy':
      return 'fp-pet-sleep';
    case 'petted':
      return 'fp-pet-petted';
    case 'idle':
    default:
      return timePhase === 'morning' ? 'fp-pet-morning-stretch' : 'fp-pet-float';
  }
}

const DewdropSvg: React.FC<{ mood: PetMood; size: number; uid: string }> = ({
  mood,
  size,
  uid,
}) => {
  const isHappy = mood === 'celebrating' || mood === 'petted';
  const isSleepy = mood === 'sleepy';
  const isFocus = mood === 'focusing';
  const isReminder = mood === 'reminder';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="overflow-visible block"
    >
      <defs>
        <linearGradient id={`${uid}-drop`} x1="18" y1="6" x2="18" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="55%" stopColor="#5EEAD4" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id={`${uid}-leaf`} x1="18" y1="2" x2="26" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>

      {/* Soft ground ripple */}
      <ellipse cx="18" cy="32.5" rx="9" ry="2.2" fill="var(--fp-accent)" fillOpacity="0.18" />

      {/* Sprout on top */}
      <g className="fp-pet-ear-twitch" style={{ transformOrigin: '18px 9.2px' }}>
        <path
          d="M18 9.2C18 6.8 18.4 5.2 19.6 4"
          stroke="#10B981"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M19.4 6.5C20.2 3.4 23.2 2.4 25.8 3.2C25 6.1 22.5 7.4 19.4 6.5Z"
          fill={`url(#${uid}-leaf)`}
        />
      </g>

      {/* Dewdrop body */}
      <path
        d="M18 8.2C18 8.2 7.8 17 7.8 23.2C7.8 28.4 12.3 31.8 18 31.8C23.7 31.8 28.2 28.4 28.2 23.2C28.2 17 18 8.2 18 8.2Z"
        fill={`url(#${uid}-drop)`}
        stroke="#FFFFFF"
        strokeOpacity="0.65"
        strokeWidth="1"
      />
      {/* Highlight sheen */}
      <ellipse cx="13.5" cy="18.2" rx="2.1" ry="3.4" transform="rotate(-22 13.5 18.2)" fill="#FFFFFF" fillOpacity="0.55" />

      {/* Cheeks */}
      <ellipse cx="12.2" cy="24.2" rx="2" ry="1.15" fill="#FB7185" fillOpacity={isHappy ? 0.55 : 0.34} />
      <ellipse cx="23.8" cy="24.2" rx="2" ry="1.15" fill="#FB7185" fillOpacity={isHappy ? 0.55 : 0.34} />

      {/* Eyes */}
      {isHappy ? (
        <>
          <path d="M12.5 22C13.3 20.6 14.9 20.6 15.7 22" stroke="#134E4A" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M20.3 22C21.1 20.6 22.7 20.6 23.5 22" stroke="#134E4A" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : isSleepy ? (
        <>
          <path d="M12.5 22.2H15.8" stroke="#134E4A" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M20.2 22.2H23.5" stroke="#134E4A" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : (
        <g className="fp-pet-blink" style={{ transformOrigin: '18px 21.8px' }}>
          <circle cx="14.2" cy="21.8" r="1.65" fill="#134E4A" />
          <circle cx="21.8" cy="21.8" r="1.65" fill="#134E4A" />
          <circle cx="14.7" cy="21.2" r="0.55" fill="#FFFFFF" />
          <circle cx="22.3" cy="21.2" r="0.55" fill="#FFFFFF" />
        </g>
      )}

      {/* Mouth */}
      {isHappy ? (
        <path d="M16.2 24.4C17.1 25.8 18.9 25.8 19.8 24.4" stroke="#134E4A" strokeWidth="1.5" strokeLinecap="round" />
      ) : isSleepy ? (
        <circle cx="18" cy="25.2" r="1.15" fill="#134E4A" fillOpacity="0.7" />
      ) : isFocus ? (
        <path d="M16.8 24.8H19.2" stroke="#134E4A" strokeWidth="1.4" strokeLinecap="round" />
      ) : (
        <path d="M16.7 24.5C17.4 25.2 18.6 25.2 19.3 24.5" stroke="#134E4A" strokeWidth="1.4" strokeLinecap="round" />
      )}

      {/* Mood props */}
      {isFocus && (
        <circle cx="18" cy="22" r="12.5" stroke="var(--fp-accent)" strokeOpacity="0.32" strokeWidth="1" strokeDasharray="3 3" />
      )}
      {isReminder && (
        <g>
          <rect x="26.2" y="13.5" width="6.2" height="6.8" rx="1.6" fill="#FFFFFF" stroke="#0EA5E9" strokeWidth="1.2" />
          <path d="M27.4 16.5H31.2" stroke="#38BDF8" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
      {mood === 'celebrating' && (
        <>
          <path d="M6 12L7.2 14.2L9.5 14.6L7.7 16.2L8.1 18.5L6 17.3L3.9 18.5L4.3 16.2L2.5 14.6L4.8 14.2Z" fill="#FBBF24" />
          <circle cx="30" cy="11" r="1.6" fill="#34D399" />
        </>
      )}
      {mood === 'petted' && (
        <path
          d="M29 10.2C29 9 27.6 8.4 26.8 9.3C26 8.4 24.6 9 24.6 10.2C24.6 11.7 26.8 13.1 26.8 13.1C26.8 13.1 29 11.7 29 10.2Z"
          fill="#FB7185"
          className="fp-pet-heart"
        />
      )}
    </svg>
  );
};

const CatSvg: React.FC<{ mood: PetMood; size: number; uid: string }> = ({
  mood,
  size,
  uid,
}) => {
  const isHappy = mood === 'celebrating' || mood === 'petted';
  const isSleepy = mood === 'sleepy';
  const isFocus = mood === 'focusing';
  const isReminder = mood === 'reminder';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="overflow-visible block"
    >
      <defs>
        <linearGradient id={`${uid}-fur`} x1="18" y1="8" x2="18" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#FDE6C4" />
        </linearGradient>
      </defs>

      {/* Tail */}
      <path
        d="M27.5 28C31.5 27.5 33.2 24.2 31.6 21.4"
        stroke="#F5CBA0"
        strokeWidth="2.8"
        strokeLinecap="round"
        className="fp-pet-tail"
        style={{ transformOrigin: '27.5px 28px' }}
      />

      {/* Ears */}
      <g className="fp-pet-ear-twitch" style={{ transformOrigin: '18px 13px' }}>
        <path d="M9.5 16L10.8 7.6L16.5 12.2Z" fill="#FDE6C4" stroke="#D9A373" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M26.5 16L25.2 7.6L19.5 12.2Z" fill="#FDE6C4" stroke="#D9A373" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M11 14.3L11.7 9.8L14.9 12.3Z" fill="#FDA4AF" fillOpacity="0.7" />
        <path d="M25 14.3L24.3 9.8L21.1 12.3Z" fill="#FDA4AF" fillOpacity="0.7" />
      </g>

      {/* Round body + head */}
      <ellipse cx="18" cy="22.4" rx="11.4" ry="10.2" fill={`url(#${uid}-fur)`} stroke="#D9A373" strokeWidth="1.15" />

      {/* Forehead stripes */}
      <path d="M18 12.6V15.2M15.4 13.2L16 15.2M20.6 13.2L20 15.2" stroke="#D9A373" strokeWidth="1.2" strokeLinecap="round" />

      {/* Focus headphones */}
      {isFocus && (
        <g>
          <path d="M7.5 21C7.5 12.2 12.2 8.2 18 8.2C23.8 8.2 28.5 12.2 28.5 21" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="5.4" y="19" width="3.2" height="5.8" rx="1.6" fill="#10B981" />
          <rect x="27.4" y="19" width="3.2" height="5.8" rx="1.6" fill="#10B981" />
        </g>
      )}

      {/* Cheeks & Whiskers */}
      <ellipse cx="11.6" cy="23.8" rx="2.1" ry="1.1" fill="#FB7185" fillOpacity={isHappy ? 0.52 : 0.3} />
      <ellipse cx="24.4" cy="23.8" rx="2.1" ry="1.1" fill="#FB7185" fillOpacity={isHappy ? 0.52 : 0.3} />
      <path d="M6.4 22.4H9.4M6.8 24.4H9.6M26.6 22.4H29.6M26.4 24.4H29.2" stroke="#C08A5B" strokeWidth="1" strokeLinecap="round" />

      {/* Eyes */}
      {isHappy ? (
        <>
          <path d="M12.2 21.3C13 19.8 14.7 19.8 15.5 21.3" stroke="#451A03" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M20.5 21.3C21.3 19.8 23 19.8 23.8 21.3" stroke="#451A03" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : isSleepy ? (
        <>
          <path d="M12.2 21.4C13.2 22.2 14.5 22.2 15.5 21.4" stroke="#451A03" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M20.5 21.4C21.5 22.2 22.8 22.2 23.8 21.4" stroke="#451A03" strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : (
        <g className="fp-pet-blink" style={{ transformOrigin: '18px 21px' }}>
          <circle cx="13.8" cy="21" r="1.7" fill="#451A03" />
          <circle cx="22.2" cy="21" r="1.7" fill="#451A03" />
          <circle cx="14.3" cy="20.4" r="0.55" fill="#FFFFFF" />
          <circle cx="22.7" cy="20.4" r="0.55" fill="#FFFFFF" />
        </g>
      )}

      {/* Nose & cat mouth */}
      <polygon points="18,22.4 17,23.5 19,23.5" fill="#F472B6" />
      <path d="M16.2 24.6C16.8 25.3 17.6 25.1 18 24.3C18.4 25.1 19.2 25.3 19.8 24.6" stroke="#78350F" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />

      {/* Paws */}
      <ellipse cx="13.6" cy="31.5" rx="2.6" ry="1.6" fill="#FFFBEB" stroke="#D9A373" strokeWidth="1" />
      <ellipse cx="22.4" cy="31.5" rx="2.6" ry="1.6" fill="#FFFBEB" stroke="#D9A373" strokeWidth="1" />

      {/* Props */}
      {isReminder && (
        <g>
          <rect x="26.8" y="13" width="6.2" height="5.8" rx="1.4" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="1.2" />
          <path d="M29 11.4V12.5M31 11V12.4" stroke="#F59E0B" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      )}
      {mood === 'celebrating' && (
        <circle cx="29.5" cy="10.5" r="2.2" fill="#FBBF24" />
      )}
      {mood === 'petted' && (
        <path
          d="M30 9.6C30 8.4 28.6 7.8 27.8 8.7C27 7.8 25.6 8.4 25.6 9.6C25.6 11.1 27.8 12.5 27.8 12.5C27.8 12.5 30 11.1 30 9.6Z"
          fill="#FB7185"
          className="fp-pet-heart"
        />
      )}
    </svg>
  );
};

const OtterPixelSvg: React.FC<{ mood: PetMood; size: number }> = ({ mood, size }) => {
  const isHappy = mood === 'celebrating' || mood === 'petted';
  const isSleepy = mood === 'sleepy';
  const isReminder = mood === 'reminder';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="overflow-visible block"
    >
      {/* Ears */}
      <g className="fp-pet-ear-twitch" style={{ transformOrigin: '8px 4px' }}>
        <rect x="3" y="3" width="2" height="2" fill="#8B5A2B" />
        <rect x="11" y="3" width="2" height="2" fill="#8B5A2B" />
      </g>
      {/* Head & Body */}
      <rect x="4" y="3" width="8" height="2" fill="#A97142" />
      <rect x="3" y="5" width="10" height="5" fill="#A97142" />
      <rect x="4" y="10" width="8" height="4" fill="#8B5A2B" />
      {/* Light cream face & belly */}
      <rect x="4" y="6" width="8" height="4" fill="#F5DFC6" />
      <rect x="5" y="10" width="6" height="3" fill="#F5DFC6" />
      {/* Feet */}
      <rect x="4" y="14" width="2" height="1" fill="#6F4520" />
      <rect x="10" y="14" width="2" height="1" fill="#6F4520" />
      {/* Tail */}
      <rect x="12" y="11" width="2" height="2" fill="#6F4520" />

      {/* Eyes */}
      {isHappy ? (
        <>
          <rect x="5" y="7" width="2" height="1" fill="#291A0E" />
          <rect x="9" y="7" width="2" height="1" fill="#291A0E" />
        </>
      ) : isSleepy ? (
        <>
          <rect x="5" y="8" width="2" height="1" fill="#291A0E" />
          <rect x="9" y="8" width="2" height="1" fill="#291A0E" />
        </>
      ) : (
        <g className="fp-pet-blink" style={{ transformOrigin: '8px 7.5px' }}>
          <rect x="5" y="7" width="1" height="2" fill="#291A0E" />
          <rect x="10" y="7" width="1" height="2" fill="#291A0E" />
        </g>
      )}

      {/* Nose & Cheeks */}
      <rect x="7" y="8" width="2" height="1" fill="#4A2E1B" />
      <rect x="4" y="8" width="1" height="1" fill="#F472B6" fillOpacity={isHappy ? 0.8 : 0.45} />
      <rect x="11" y="8" width="1" height="1" fill="#F472B6" fillOpacity={isHappy ? 0.8 : 0.45} />

      {/* Lucky shell / water cup on belly */}
      {isReminder ? (
        <>
          <rect x="6" y="10" width="4" height="3" fill="#38BDF8" />
          <rect x="7" y="11" width="2" height="1" fill="#E0F2FE" />
        </>
      ) : (
        <>
          <rect x="6" y="11" width="4" height="2" fill="#34D399" />
          <rect x="7" y="10" width="2" height="1" fill="#A7F3D0" />
        </>
      )}

      {/* Mood pixel sparks */}
      {mood === 'focusing' && (
        <>
          <rect x="2" y="2" width="1" height="1" fill="#38BDF8" />
          <rect x="13" y="2" width="1" height="1" fill="#34D399" />
        </>
      )}
      {mood === 'celebrating' && (
        <>
          <rect x="1" y="2" width="2" height="2" fill="#FBBF24" />
          <rect x="13" y="1" width="2" height="2" fill="#34D399" />
        </>
      )}
      {mood === 'petted' && (
        <g className="fp-pet-heart">
          <rect x="12" y="1" width="1" height="1" fill="#FB7185" />
          <rect x="14" y="1" width="1" height="1" fill="#FB7185" />
          <rect x="12" y="2" width="3" height="1" fill="#FB7185" />
          <rect x="13" y="3" width="1" height="1" fill="#FB7185" />
        </g>
      )}
    </svg>
  );
};

const PetAmbientOverlaySvg: React.FC<{
  size: number;
  timePhase: PetTimePhase;
  milestone: PetMilestone;
  mood: PetMood;
}> = ({ size, timePhase, milestone, mood }) => {
  if (mood === 'reminder' || mood === 'petted') return null;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible block"
    >
      {timePhase === 'morning' && mood !== 'celebrating' && (
        <g className="fp-pet-sun-pulse" style={{ transformOrigin: '6.5px 6.5px' }}>
          <circle cx="6.5" cy="6.5" r="2.6" fill="#FBBF24" fillOpacity="0.92" />
          <path
            d="M6.5 2V3.2M6.5 9.8V11M2 6.5H3.2M9.8 6.5H11M3.4 3.4L4.3 4.3M8.7 8.7L9.6 9.6M9.6 3.4L8.7 4.3M4.3 8.7L3.4 9.6"
            stroke="#F59E0B"
            strokeWidth="1"
            strokeLinecap="round"
          />
        </g>
      )}

      {timePhase === 'noon' && mood !== 'sleepy' && (
        <g>
          <path d="M27.8 25.2C27.3 24.1 28.4 23.4 28 22.4" stroke="#94A3B8" strokeWidth="1" strokeLinecap="round" className="fp-pet-steam" />
          <path d="M30.2 25.2C29.8 24 30.8 23.2 30.4 22.1" stroke="#94A3B8" strokeWidth="1" strokeLinecap="round" className="fp-pet-steam" />
          <rect x="26.8" y="26.5" width="5" height="4.2" rx="1.4" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.05" />
          <path d="M31.8 27.6C33 27.6 33 29.8 31.8 29.8" stroke="#10B981" strokeWidth="1.05" strokeLinecap="round" />
        </g>
      )}

      {timePhase === 'afternoon' && mood !== 'sleepy' && (
        <g>
          <path d="M28.2 25C27.8 23.8 28.8 23.2 28.4 22.2" stroke="#D97706" strokeOpacity="0.7" strokeWidth="1" strokeLinecap="round" className="fp-pet-steam" />
          <rect x="27" y="26.5" width="4.8" height="4.2" rx="1.2" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.05" />
          <path d="M31.8 27.5C32.9 27.5 32.9 29.6 31.8 29.6" stroke="#D97706" strokeWidth="1.05" strokeLinecap="round" />
        </g>
      )}

      {timePhase === 'evening' && mood !== 'sleepy' && (
        <g className="fp-pet-evening-glow" style={{ transformOrigin: '6.5px 8.5px' }}>
          <path d="M3.2 10.5A3.6 3.6 0 0 1 10.2 10.5Z" fill="#FB923C" fillOpacity="0.88" />
          <path d="M2.2 11.4H11.2" stroke="#F97316" strokeWidth="1.1" strokeLinecap="round" strokeOpacity="0.85" />
        </g>
      )}

      {(timePhase === 'night' || mood === 'sleepy') && (
        <>
          {timePhase === 'night' && (
            <path
              d="M7.8 4.2A3.3 3.3 0 1 0 10.5 8.8A2.6 2.6 0 1 1 7.8 4.2Z"
              fill="#FDE047"
              stroke="#EAB308"
              strokeWidth="0.6"
            />
          )}
          {(mood === 'sleepy' || mood === 'idle') && (
            <g className="fp-pet-zzz" style={{ transformOrigin: '29px 10px' }}>
              <text x="26.2" y="11.5" fill="var(--fp-accent)" fontSize="6.4" fontWeight="700" fontFamily="monospace">
                z
              </text>
              <text x="29.6" y="7.5" fill="var(--fp-accent)" fillOpacity="0.75" fontSize="5" fontWeight="700" fontFamily="monospace">
                Z
              </text>
            </g>
          )}
        </>
      )}

      {milestone !== 'none' && (
        <>
          <path
            d="M30 4.5L30.8 6.4L32.7 7.2L30.8 8L30 9.9L29.2 8L27.3 7.2L29.2 6.4Z"
            fill="#FBBF24"
            className="fp-pet-sparkle"
            style={{ transformOrigin: '30px 7.2px' }}
          />
          {milestone === 'deep90' && (
            <path
              d="M6.5 14L7.1 15.3L8.4 15.9L7.1 16.5L6.5 17.8L5.9 16.5L4.6 15.9L5.9 15.3Z"
              fill="#34D399"
              className="fp-pet-sparkle-delay"
              style={{ transformOrigin: '6.5px 15.9px' }}
            />
          )}
        </>
      )}
    </svg>
  );
};

export const CompanionPetVisual: React.FC<PetSvgProps> = ({
  variant,
  mood,
  size = 24,
  paused = false,
  timePhase,
  focusedSec = 0,
  className = '',
}) => {
  const uid = useId();
  const effectivePhase = timePhase ?? resolvePetTimePhase();
  const milestone = resolvePetMilestone(focusedSec);
  const anim = paused ? '' : moodAnimClass(mood, effectivePhase);
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${anim} ${className}`}
      style={{ width: size, height: size }}
    >
      {variant === 'cat' ? (
        <CatSvg mood={mood} size={size} uid={uid} />
      ) : variant === 'otter' ? (
        <OtterPixelSvg mood={mood} size={size} />
      ) : (
        <DewdropSvg mood={mood} size={size} uid={uid} />
      )}
      {!paused && (
        <PetAmbientOverlaySvg
          size={size}
          timePhase={effectivePhase}
          milestone={milestone}
          mood={mood}
        />
      )}
    </span>
  );
};

interface CompanionPetButtonProps {
  variant: PetVariantId;
  mood: PetMood;
  locale: ResolvedLocale;
  size?: number;
  showBubble?: boolean;
  bubbleAlign?: 'left' | 'center' | 'right';
  paused?: boolean;
  timePhase?: PetTimePhase;
  focusedSec?: number;
  className?: string;
}

export const CompanionPetButton: React.FC<CompanionPetButtonProps> = ({
  variant,
  mood,
  locale,
  size = 24,
  showBubble = false,
  bubbleAlign = 'left',
  paused = false,
  timePhase,
  focusedSec = 0,
  className = '',
}) => {
  const [petted, setPetted] = useState(false);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [tapCount, setTapCount] = useState(0);
  const [clockPhase, setClockPhase] = useState<PetTimePhase>(() => resolvePetTimePhase());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timePhase) return;
    const interval = window.setInterval(() => {
      setClockPhase(resolvePetTimePhase());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [timePhase]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const effectivePhase = timePhase ?? clockPhase;
  const milestone = resolvePetMilestone(focusedSec);
  const effectiveMood: PetMood = petted ? 'petted' : mood;
  const titleHint = useMemo(() => {
    const line = getPetLine(variant, effectiveMood, locale, tapCount, {
      timePhase: effectivePhase,
      milestone,
    });
    return locale === 'en' ? `${line} · Click to pet` : `${line} · 点击撸一撸`;
  }, [variant, effectiveMood, locale, tapCount, effectivePhase, milestone]);

  const handlePet = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextTap = tapCount + 1;
    setTapCount(nextTap);
    setPetted(true);
    if (showBubble) {
      setBubbleText(
        getPetLine(variant, 'petted', locale, nextTap, {
          timePhase: effectivePhase,
          milestone,
        }),
      );
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setPetted(false);
      setBubbleText(null);
      timerRef.current = null;
    }, 2000);
  };

  const bubblePosClass =
    bubbleAlign === 'right'
      ? 'right-0'
      : bubbleAlign === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      <button
        type="button"
        onClick={handlePet}
        onPointerDown={(e) => e.stopPropagation()}
        className="inline-flex items-center justify-center rounded-full p-0.5 transition-transform hover:scale-110 active:scale-95 focus:outline-none"
        title={titleHint}
        aria-label={titleHint}
      >
        <CompanionPetVisual
          variant={variant}
          mood={effectiveMood}
          size={size}
          paused={paused}
          timePhase={effectivePhase}
          focusedSec={focusedSec}
        />
      </button>
      {showBubble && bubbleText && (
        <span
          className={`pointer-events-none absolute top-full mt-1.5 z-40 ${bubblePosClass} whitespace-nowrap rounded-xl px-2.5 py-1 text-[10.5px] font-medium shadow-lg fp-spring-enter`}
          style={{
            backgroundColor: 'var(--fp-card)',
            border: '1px solid var(--fp-accent-border)',
            color: 'var(--fp-text)',
          }}
        >
          {bubbleText}
        </span>
      )}
    </span>
  );
};
