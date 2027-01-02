import type { PetDailyGoalMin, PetMood } from './appearance';
import type { ResolvedLocale } from './i18n';

export type PetScenePhase = 'morning' | 'day' | 'afternoon' | 'evening' | 'night';
export type PetGrowthStage = 'seed' | 'sprout' | 'bloom' | 'starlight';
export type PetCareState = 'none' | 'tea_break' | 'task_overrun' | 'resting' | 'rest_done';

export const PET_TEA_BREAK_TRIGGER_SEC = 45 * 60;
export const PET_TEA_BREAK_SNOOZE_MS = 20 * 60 * 1000;
export const PET_REST_TIMER_SEC = 5 * 60;

export function resolvePetScenePhase(now: Date = new Date()): PetScenePhase {
  const h = now.getHours();
  if (h >= 6 && h < 9) return 'morning';
  if (h >= 9 && h < 14) return 'day';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 21) return 'evening';
  return 'night';
}

export function getPetSceneMeta(
  phase: PetScenePhase,
  locale: ResolvedLocale,
): { label: string; cue: string } {
  const isZh = locale === 'zh-CN';
  const map: Record<PetScenePhase, { label: string; cue: string }> = isZh
    ? {
        morning: { label: '晨光', cue: '窗边有淡淡青雾，适合安静开场' },
        day: { label: '白昼', cue: '光线清透，稳稳推进眼前这一件' },
        afternoon: { label: '午后', cue: '茶烟轻起，放慢呼吸保持手感' },
        evening: { label: '暮色', cue: '晚风落下来，收好今天的尾声' },
        night: { label: '夜阑', cue: '灯火轻柔，做不完的留给明早' },
      }
    : {
        morning: { label: 'Morning', cue: 'Soft celadon mist by the sill, a gentle start' },
        day: { label: 'Daylight', cue: 'Clear daylight for the one thing in front of you' },
        afternoon: { label: 'Afternoon', cue: 'Warm tea steam and an unhurried afternoon pace' },
        evening: { label: 'Evening', cue: 'Dusk settles in; time to gather loose threads' },
        night: { label: 'Night', cue: 'Soft lamplight; the rest can wait until morning' },
      };
  return map[phase];
}

export function resolvePetGrowthStage(todayFocusedSec: number): PetGrowthStage {
  const safeSec = Number.isFinite(todayFocusedSec) ? Math.max(0, todayFocusedSec) : 0;
  if (safeSec >= 120 * 60) return 'starlight';
  if (safeSec >= 60 * 60) return 'bloom';
  if (safeSec >= 25 * 60) return 'sprout';
  return 'seed';
}

export function getPetGrowthMeta(
  stage: PetGrowthStage,
  locale: ResolvedLocale,
): { label: string; nextHint: string | null; thresholdMin: number } {
  const isZh = locale === 'zh-CN';
  if (stage === 'sprout') {
    return isZh
      ? { label: '嫩枝', nextHint: '专注满 60 分钟，点亮初绽花苞', thresholdMin: 25 }
      : { label: 'Sprout', nextHint: 'Reach 60m today to bloom a small bud', thresholdMin: 25 };
  }
  if (stage === 'bloom') {
    return isZh
      ? { label: '初绽', nextHint: '专注满 120 分钟，聚起微光星辉', thresholdMin: 60 }
      : { label: 'Bloom', nextHint: 'Reach 120m today to gather starlight', thresholdMin: 60 };
  }
  if (stage === 'starlight') {
    return isZh
      ? { label: '星辉', nextHint: null, thresholdMin: 120 }
      : { label: 'Starlight', nextHint: null, thresholdMin: 120 };
  }
  return isZh
    ? { label: '初芽', nextHint: '专注满 25 分钟，抽出一片小嫩芽', thresholdMin: 0 }
    : { label: 'Seed', nextHint: 'Reach 25m today to wake a tiny sprout', thresholdMin: 0 };
}

export function computePetRingProgress(
  todayFocusedSec: number,
  dailyGoalMin: PetDailyGoalMin = 120,
): {
  ratio: number;
  percent: number;
  isGoalReached: boolean;
  focusedMin: number;
  goalMin: number;
} {
  const safeSec = Number.isFinite(todayFocusedSec) ? Math.max(0, todayFocusedSec) : 0;
  const goalMin: PetDailyGoalMin =
    dailyGoalMin === 60 || dailyGoalMin === 120 || dailyGoalMin === 180 ? dailyGoalMin : 120;
  const goalSec = goalMin * 60;
  const focusedMin = Math.floor(safeSec / 60);
  const ratio = Math.max(0, Math.min(1, safeSec / goalSec));
  const isGoalReached = focusedMin >= goalMin || safeSec >= goalSec;
  const percent = isGoalReached ? 100 : Math.min(99, Math.round(ratio * 100));
  return { ratio, percent, isGoalReached, focusedMin, goalMin };
}

export function evaluatePetCareState(params: {
  isFocusing: boolean;
  sessionElapsedSec: number;
  isTaskOverEstimate: boolean;
  snoozedUntilMs: number | null;
  restEndsAtMs: number | null;
  restCompletedAcked: boolean;
  nowMs: number;
}): { state: PetCareState; restRemainingSec: number; sessionMinutes: number } {
  const {
    isFocusing,
    sessionElapsedSec,
    isTaskOverEstimate,
    snoozedUntilMs,
    restEndsAtMs,
    restCompletedAcked,
    nowMs,
  } = params;
  const safeElapsed = Number.isFinite(sessionElapsedSec) ? Math.max(0, sessionElapsedSec) : 0;
  const sessionMinutes = Math.max(0, Math.floor(safeElapsed / 60));

  if (restEndsAtMs !== null && restEndsAtMs > nowMs) {
    return {
      state: 'resting',
      restRemainingSec: Math.ceil((restEndsAtMs - nowMs) / 1000),
      sessionMinutes,
    };
  }
  if (restEndsAtMs !== null && restEndsAtMs <= nowMs && !restCompletedAcked) {
    return {
      state: 'rest_done',
      restRemainingSec: 0,
      sessionMinutes,
    };
  }
  if (
    isFocusing &&
    safeElapsed >= PET_TEA_BREAK_TRIGGER_SEC &&
    !(snoozedUntilMs && nowMs < snoozedUntilMs)
  ) {
    return {
      state: 'tea_break',
      restRemainingSec: 0,
      sessionMinutes,
    };
  }
  if (isFocusing && isTaskOverEstimate) {
    return {
      state: 'task_overrun',
      restRemainingSec: 0,
      sessionMinutes,
    };
  }
  return {
    state: 'none',
    restRemainingSec: 0,
    sessionMinutes,
  };
}

export function formatRestCountdown(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const remSec = String(safe % 60).padStart(2, '0');
  return `${mins}:${remSec}`;
}

// ==================== FLAGSHIP QINGTUAN (PIP) STORYBOOK COPY ====================

const ZH_MOOD_LINES: Record<PetMood, readonly string[]> = {
  idle: [
    '窗台还静着，先挑一件轻的小事慢慢落笔。',
    '我收好尾羽蹲在角落，等你轻点今天的开头。',
    '不急着追赶清单，按自己的呼吸节奏就好。',
    '桌上留一点白也没关系，五分钟也算出发。',
    '晨昏自有节律，先挑最顺眼的那一步吧。',
    '喝口温水，让思绪像宣纸上的水色缓缓晕开。',
    '风把纸页吹得很轻，随时可以开始第一段专注。',
    '我替你守着这方青瓷小窗，慢慢来不着急。',
  ],
  focusing: [
    '心流铺开了，我收起翅膀替你挡住窗外喧嚣。',
    '只看眼前这一件事，剩下的留给下一阵风。',
    '呼吸放平，笔尖与键盘的节奏刚刚好。',
    '这一段安静的光阴完全属于你，我只轻声陪着。',
    '思路像小溪绕过青石，正顺顺地往前淌。',
    '我在窗棂上乖乖打盹，不吵你这一刻的澄明。',
    '一分钟一分钟地落下来，纸面已经染出好看的颜色。',
    '稳稳推进就好，我把安静留在这间书房里。',
  ],
  paused: [
    '停下来喘口气也好，我替你压住这页书签。',
    '去窗边看一眼远处的树梢，回来再接上刚刚的念头。',
    '暂歇不是打断，是让墨迹先稳稳干透。',
    '我把计时轻轻折好，等你舒展开肩膀再继续。',
    '松开手指喝口茶，思绪会在留白里自己排好队。',
    '不催你，我蜷成一只小团子就在原地等你。',
    '眼角歇十秒，再回到纸面会清亮很多。',
    '小憩片刻吧，好点子常在停顿里自己落下来。',
  ],
  overdue: [
    '比原计划久了些，没关系，拆成更轻的一小步试试。',
    '时间走得快了些，先深呼吸，再决定要不要顺延。',
    '这件事本就厚重些，多给它一点耐心也无妨。',
    '节奏偏慢也是常有的事，不必苛责此刻的自己。',
    '要不要先收好手边这一小段，余下的交给明天。',
    '慢一点也能走到岸边，我陪你稳稳理清。',
    '超出的只是估时，不是对你的催促。',
    '合上眼缓两息，我们换个更温柔的切口接着做。',
  ],
  ai_waiting: [
    '那边的 AI 伙伴递来一张小纸条，等你抽空过目。',
    '有一段协作已经告一段落，方便时去点个头吧。',
    '窗外传来轻叩声，AI 正在安静等你确认下一步。',
    '我帮你记着这件协作事，不急，忙完眼前再看。',
    '那边的小灯亮起啦，去接力收个尾吧。',
    '协作的纸页停在桌边，等你落笔批注。',
    'AI 伙伴乖乖候着呢，随时可以切过去瞧一眼。',
    '这一段接力等你回应，我继续替你守着这里。',
  ],
  celebrating: [
    '今天的纸页都写满了清亮颜色，安心收工吧。',
    '清单轻轻归零，去泡一杯喜欢的温饮慰劳自己。',
    '窗边的嫩芽都舒展开了，这一天过得真踏实。',
    '你握住了很稳的节奏，把余下的光阴还给生活吧。',
    '案头清清爽爽，是最好的傍晚礼物。',
    '轻轻鼓掌，今天的自己值得被温柔记下来。',
    '所有微光都落进碗里了，去歇歇眼睛吧。',
    '又一段安静而笃定的日子，漂亮地收好尾啦。',
  ],
  reminder: [
    '轻啄一下窗框：起来走两步，喝口温水润润喉。',
    '眼睛辛苦啦，望向远处树梢歇二十秒吧。',
    '松一松肩颈，再回来会轻盈不少。',
    '给手腕绕个小圈，让血液慢慢醒一醒。',
    '窗外有风，站起来换一口新鲜空气吧。',
    '眨眨眼，把皱起的眉心轻轻舒展开。',
    '久坐到点了，伸一个舒展的懒腰再坐回案前。',
    '休息本就是专注的底色，安心歇两分钟。',
  ],
  sleepy: [
    '夜色沉下来了，没写完的留给明早的晨光吧。',
    '窗纸透着淡淡月色，差不多可以合上本子了。',
    '晚风很轻，早些歇息，明早思路会清澈许多。',
    '灯火调柔和些，我陪你把最后一点收成句号。',
    '困了就别硬撑，清单我都替你安静看着呢。',
    '今晚已经足够好了，安心去睡个沉稳的觉。',
    '眼睛也该关灯了，明天醒来我们重新铺纸。',
    '我先拢起羽毛打个盹，明早窗边再见。',
  ],
  petted: [
    '羽尖微微抖了一下，谢谢你轻柔地拍拍我。',
    '像被晴天的微风梳过头顶，心里暖洋洋的。',
    '咕噜一声，今天也记得像这样温柔待自己。',
    '我往你手边挪近半寸，安静陪你坐一会儿。',
    '痒痒的，像春雨落在青瓷檐角上一样轻。',
    '收到这份好心情，回你一根蓬松的小羽绒。',
    '轻抚一下，案头的小烦躁好像也跟着淡了。',
    '随时伸手点我，我一直在这扇窗边呢。',
  ],
  feeding: [
    '轻轻啄下一颗温润的小茶果，力气补回来一点。',
    '又向前迈出了一小步，案头的芽又舒展半分。',
    '清甜的点心收进小肚兜，感谢你的今日进度。',
    '一步一印，安静地攒出满满的踏实感。',
    '细细嚼完这一口，陪你继续写下一行。',
    '竹碟轻轻响了一声，今天的照料被好好存下来了。',
    '一点点积累，就像宣纸慢慢洇开柔和的青色。',
    '补给到位，不慌不忙地往下走就好。',
  ],
};

const EN_MOOD_LINES: Record<PetMood, readonly string[]> = {
  idle: [
    'The window sill is quiet; pick one light task to begin.',
    'Wings folded neatly in the corner, waiting for your first step.',
    'No need to rush the list. Move at your own breathing pace.',
    'Leaving a little margin on the page is welcome; five minutes counts.',
    'Every hour has its own tide. Start with whatever feels clearest.',
    'A sip of warm water helps thoughts settle like watercolor on paper.',
    'The breeze turns the page softly whenever you are ready to start.',
    'I will keep this small celadon window calm until you begin.',
  ],
  focusing: [
    'Focus has settled in; I will keep the noise outside the sill.',
    'Only the task in front of you matters right now.',
    'Steady breath, unhurried hands. The rhythm feels just right.',
    'This quiet stretch belongs entirely to you; I am simply here.',
    'Thoughts drift smoothly forward, like a brook over smooth stone.',
    'I am tucked softly on the perch so nothing disturbs this clarity.',
    'Minute by minute, the page is filling with calm, even wash.',
    'Steady progress is enough; I will guard the stillness here.',
  ],
  paused: [
    'Stepping back is fine; I will hold your bookmark right here.',
    'Glance toward the distant trees, then return when ready.',
    'A pause is not a break in the thread; let the ink dry gently.',
    'Your timer is folded safely aside until your shoulders drop.',
    'Sip something warm and let thoughts sort themselves in the margin.',
    'No hurry at all. I will stay curled softly right on this perch.',
    'Rest your eyes for ten seconds; the page will look brighter after.',
    'Good ideas often settle quietly inside a short pause.',
  ],
  overdue: [
    'This ran past its estimate. Try softening it into one smaller step.',
    'Time slipped ahead a bit; take a breath before deciding to defer.',
    'Some tasks are heavier than they first appear, and that is okay.',
    'A slower pace happens often. No need to be hard on yourself.',
    'Consider wrapping this small piece and leaving the rest for tomorrow.',
    'Slow water still reaches the shore; we can tidy this calmly.',
    'An estimate is just a compass, never a scold.',
    'Ease your breath for a moment and re-enter from a gentler angle.',
  ],
  ai_waiting: [
    'An AI companion tucked a quiet note beside the window for your review.',
    'A collaborative step is ready whenever you have a spare moment.',
    'Soft knock on the sill: an AI helper is waiting for your nod.',
    'I am holding that note safely; finish this thought first if you like.',
    'The small relay light is lit whenever you want to glance over.',
    'A shared draft rests on the desk, waiting for your margin note.',
    'Your AI helper is waiting patiently for the next direction.',
    'Whenever you switch over to confirm, I will keep your place warm.',
  ],
  celebrating: [
    'Today is painted in clear, calm washes. You can rest easily now.',
    'The list is softly cleared. Pour a warm cup for yourself.',
    'Every small leaf along the sill opened today. Well done.',
    'You held a steady, gentle rhythm. Give the rest of the day to life.',
    'A tidy desk is the kindest gift at dusk.',
    'A quiet round of applause for showing up with such care.',
    'All the little lights are gathered. Give your eyes a good rest.',
    'Another calm, faithful day folded neatly into its close.',
  ],
  reminder: [
    'A soft tap on the frame: stand up, stretch, and sip warm water.',
    'Your eyes have worked steadily. Look into the distance for twenty seconds.',
    'Let your shoulders drop away from your ears before resuming.',
    'Roll your wrists gently to invite a little ease back in.',
    'There is fresh air by the window; take a quiet breath there.',
    'Blink slowly and smooth out the space between your brows.',
    'Time for a brief stretch before returning to the desk.',
    'Rest is part of the focus wash; take two gentle minutes.',
  ],
  sleepy: [
    'Night has settled in; save the unfinished lines for morning light.',
    'Pale moonlight rests on the paper. It is a good hour to close up.',
    'Early rest clears tomorrow more kindly than pushing late.',
    'The lamp is soft now. Let us place a quiet period on the day.',
    'Do not force tired eyes; I will keep the list safe overnight.',
    'Tonight is already enough. Sleep softly and well.',
    'Even lamps need to dim. We can lay fresh paper in the morning.',
    'I am tucking my beak into my wing; see you at first light.',
  ],
  petted: [
    'My feathers fluffed a little. Thank you for the gentle pat.',
    'Feels like a warm afternoon breeze smoothing over my crest.',
    'A soft chirp back to you. Remember to be just as kind to yourself.',
    'I hopped half an inch closer to keep you quiet company.',
    'Light as spring rain tapping the celadon eaves.',
    'Message received. Sharing one fluffy feather of calm in return.',
    'A gentle pat clears a bit of static from the desk.',
    'Tap anytime; I will be perched right here by your corner.',
  ],
  feeding: [
    'A quiet nibble of warm berry tea; energy feels a shade steadier.',
    'One small step forward, and the little sprout leans a touch higher.',
    'Thank you for sharing today’s progress with me.',
    'Small steps gather into quiet, sturdy ground.',
    'I finished every crumb; ready to sit beside you for the next line.',
    'A gentle clink of the ceramic dish. Today’s care is saved safely.',
    'Little gains spread softly, like celadon wash across warm paper.',
    'All nourished now. Let us continue at an unhurried pace.',
  ],
};

const ZH_PHASE_IDLE_LINES: Record<PetScenePhase, readonly string[]> = {
  morning: [
    '晨雾还挂在檐角，挑一件最清透的小事开场吧。',
    '早上的光线柔和，我陪你把今日第一笔落稳。',
  ],
  day: [
    '白昼朗润，趁头脑清醒先做最值得投入的那一件。',
    '日色正好，我安静落在桌边替你留出整块时光。',
  ],
  afternoon: [
    '午后茶气袅袅，慢一点把余下的事理成一条线。',
    '下午光线暖了许多，先挑轻巧的一步找回手感吧。',
  ],
  evening: [
    '暮色落在纸边，看看今天还想收哪一个安静的尾。',
    '晚风刚起，不添新负担，只整理此刻最要紧的。',
  ],
  night: [
    '夜色温柔，若是累了就把未完的留给明早的自己。',
    '灯下宜静不宜赶，挑一件轻的收尾便好。',
  ],
};

const EN_PHASE_IDLE_LINES: Record<PetScenePhase, readonly string[]> = {
  morning: [
    'Morning mist still lingers on the eaves; start with something clear and light.',
    'First light is soft today. I will sit close as you lay down the opening line.',
  ],
  day: [
    'Daylight is clear and bright; a kind hour for the task that matters most.',
    'The desk is bathed in calm daylight whenever you are ready to begin.',
  ],
  afternoon: [
    'Tea steam drifts through the afternoon; ease back in with one small step.',
    'Warm afternoon light suits an unhurried, steady rhythm.',
  ],
  evening: [
    'Dusk brushes the edge of the paper; pick one loose thread to gather softly.',
    'Evening wind is rising. Keep things light and tidy what truly matters.',
  ],
  night: [
    'Night sits softly outside. If you are tired, morning will hold the rest.',
    'Lamplight favors calm finishing touches rather than starting a storm.',
  ],
};

const ZH_GROWTH_CHEER_LINES: Record<Exclude<PetGrowthStage, 'seed'>, readonly string[]> = {
  sprout: [
    '今日已满 25 分钟，窗边的嫩芽轻轻探出了头。',
    '第一段 25 分钟落袋啦，青绿小芽正在悄悄舒展。',
  ],
  bloom: [
    '今日已专注满 60 分钟，枝头开出了一朵淡青小花苞。',
    '稳稳走过 60 分钟，这一页的水色已经很丰润了。',
  ],
  starlight: [
    '今日专注已满 120 分钟，微光星辉静静落在窗棂上。',
    '走过 120 分钟的安静长路，今天的光阴已经非常饱满。',
  ],
};

const EN_GROWTH_CHEER_LINES: Record<Exclude<PetGrowthStage, 'seed'>, readonly string[]> = {
  sprout: [
    'Past 25m today. A tiny green sprout has woken by the sill.',
    'Your first 25m wash is dry, and the sprout is leaning into the light.',
  ],
  bloom: [
    'Past 60m today. A soft celadon bud has opened along the branch.',
    'Sixty calm minutes gathered; the watercolor wash feels rich and steady.',
  ],
  starlight: [
    'Past 120m today. Quiet starlight now rests across the window frame.',
    'Two full hours of steady care. Today’s cup is gracefully full.',
  ],
};

const ZH_CARE_LINES: Record<Exclude<PetCareState, 'none'>, readonly string[]> = {
  tea_break: [
    '已经专注满 45 分钟啦，起来倒杯温茶、望望远处五分钟吧。',
    '连续守了 45 分钟纸面，让我陪你歇一盏茶的功夫。',
  ],
  task_overrun: [
    '当前任务比估时多走了一点，要不要拆轻些，或先喘口气再续上。',
    '估时悄悄走完啦，不必紧张，顺手调整一下节奏就好。',
  ],
  resting: [
    '茶歇计时中，安心让眼睛望向远处，我替你看着时间。',
    '小憩这几分钟里什么都不用想，只听窗外风声就好。',
  ],
  rest_done: [
    '五分钟歇息到啦，茶还温着，精神准备好了再点继续。',
    '眼睛舒展开了吧？我已把纸页铺平，随时可以再出发。',
  ],
};

const EN_CARE_LINES: Record<Exclude<PetCareState, 'none'>, readonly string[]> = {
  tea_break: [
    'You have focused for 45 minutes. Pour some warm tea and rest for five.',
    'A quiet 45m stretch is complete. Let us take a gentle tea break together.',
  ],
  task_overrun: [
    'This task ran a little past its estimate. Feel free to soften the step or pause.',
    'The estimate has slipped by gently. Adjust the pace whenever it helps.',
  ],
  resting: [
    'Tea break in progress. Let your gaze wander while I watch the clock.',
    'Nothing needs solving in these quiet minutes; just breathe and soften your eyes.',
  ],
  rest_done: [
    'Your five-minute rest is complete. Return whenever your focus feels fresh.',
    'Eyes rested and shoulders lighter? The page is laid flat whenever you are ready.',
  ],
};

function resolveDisplayName(locale: ResolvedLocale, petName?: string): string {
  const trimmed = petName?.trim();
  if (trimmed) return trimmed;
  return locale === 'zh-CN' ? '青团' : 'Pip';
}

function pickFromPool(pool: readonly string[], seed?: number): string {
  const raw = typeof seed === 'number' && Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0;
  return pool[raw % pool.length];
}

function formatDurationBrief(totalSec: number, locale: ResolvedLocale): string {
  const safeMin = Math.max(0, Math.floor((Number.isFinite(totalSec) ? totalSec : 0) / 60));
  const hours = Math.floor(safeMin / 60);
  const mins = safeMin % 60;
  if (locale === 'zh-CN') {
    if (hours > 0 && mins > 0) return `${hours} 小时 ${mins} 分钟`;
    if (hours > 0) return `${hours} 小时`;
    return `${safeMin} 分钟`;
  }
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${safeMin}m`;
}

export function getQingtuanLine(params: {
  mood: PetMood;
  locale: ResolvedLocale;
  seed?: number;
  scenePhase?: PetScenePhase;
  growthStage?: PetGrowthStage;
  careState?: PetCareState;
  focusedSec?: number;
  now?: Date;
  petName?: string;
}): string {
  const { mood, locale, seed, scenePhase, growthStage, careState, focusedSec, now } = params;
  const isZh = locale === 'zh-CN';

  if (careState && careState !== 'none') {
    const carePool = isZh ? ZH_CARE_LINES[careState] : EN_CARE_LINES[careState];
    return pickFromPool(carePool, seed);
  }

  const effectiveGrowth: PetGrowthStage | undefined =
    growthStage ?? (typeof focusedSec === 'number' ? resolvePetGrowthStage(focusedSec) : undefined);

  if (mood === 'focusing' && effectiveGrowth && effectiveGrowth !== 'seed') {
    const growthPool = isZh
      ? ZH_GROWTH_CHEER_LINES[effectiveGrowth]
      : EN_GROWTH_CHEER_LINES[effectiveGrowth];
    return pickFromPool(growthPool, seed);
  }

  const effectivePhase: PetScenePhase | undefined =
    scenePhase ?? (now ? resolvePetScenePhase(now) : undefined);

  if (mood === 'idle' && effectivePhase) {
    const phasePool = isZh ? ZH_PHASE_IDLE_LINES[effectivePhase] : EN_PHASE_IDLE_LINES[effectivePhase];
    const basePool = isZh ? ZH_MOOD_LINES.idle : EN_MOOD_LINES.idle;
    return pickFromPool([...phasePool, ...basePool], seed);
  }

  const moodPool = isZh ? ZH_MOOD_LINES[mood] : EN_MOOD_LINES[mood];
  return pickFromPool(moodPool, seed);
}

export function getQingtuanShiftGreeting(
  locale: ResolvedLocale,
  now: Date = new Date(),
  petName?: string,
): string {
  const isZh = locale === 'zh-CN';
  const phase = resolvePetScenePhase(now);
  const hour = now.getHours();
  const custom = petName?.trim();
  const name = resolveDisplayName(locale, petName);

  if (isZh) {
    const phaseZh: Record<PetScenePhase, string> = {
      morning: '晨光正好',
      day: '上午清透',
      afternoon: '午后茶歇时分',
      evening: '傍晚暮色轻柔',
      night: hour >= 21 && hour < 23 ? '晚间灯火轻柔' : '夜深灯火轻柔',
    };
    if (custom) {
      return `${phaseZh[phase]}，我是${custom}，已落回窗边安静陪你。`;
    }
    return `${phaseZh[phase]}，我已落回窗边，安静陪你铺开今天的纸页。`;
  }

  const phaseEn: Record<PetScenePhase, string> = {
    morning: 'Good morning',
    day: 'Clear daylight',
    afternoon: 'Calm afternoon',
    evening: 'Quiet evening',
    night: 'Late night',
  };
  return `${phaseEn[phase]} — ${name} is perched quietly by your window, ready when you are.`;
}

export function getQingtuanFarewellLine(
  params: {
    completedCount: number;
    pendingCount: number;
    todayFocusedSec: number;
    hour: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): string {
  const { completedCount, pendingCount, todayFocusedSec, hour, petName } = params;
  const isZh = locale === 'zh-CN';
  const name = resolveDisplayName(locale, petName);
  const focusedText = formatDurationBrief(todayFocusedSec, locale);
  const isLate = hour >= 21 || hour < 6;

  if (isZh) {
    if (completedCount > 0 && pendingCount === 0) {
      return `今天完成了 ${completedCount} 件事，安静专注了 ${focusedText}。${name}替你收好桌灯，放心去休息吧。`;
    }
    if (completedCount > 0) {
      return `今天已经推进完 ${completedCount} 件事（专注 ${focusedText}），剩下的 ${pendingCount} 件先放回明早，${name}陪你安心收工。`;
    }
    if (isLate) {
      return `夜色深了，今天没来得及的 ${pendingCount} 件事不必挂怀，${name}替你守到明早晨光。`;
    }
    return `今天也辛苦了。${name}把案头先轻轻合上，歇好了明天再从容出发。`;
  }

  if (completedCount > 0 && pendingCount === 0) {
    return `${completedCount} task${completedCount === 1 ? '' : 's'} closed and ${focusedText} of calm focus. ${name} is dimming the desk lamp for you.`;
  }
  if (completedCount > 0) {
    return `You finished ${completedCount} task${completedCount === 1 ? '' : 's'} (${focusedText} focused). Let the remaining ${pendingCount} wait until morning; ${name} will keep them safe.`;
  }
  if (isLate) {
    return `Night has settled in. Leave the ${pendingCount} remaining item${pendingCount === 1 ? '' : 's'} for first light; ${name} will hold your page overnight.`;
  }
  return `Rest easy today. ${name} has folded your bookmark softly so tomorrow starts light.`;
}

export function getQingtuanPosterQuote(
  params: {
    totalCompleted: number;
    totalFocusedSec: number;
    streakDays: number;
    petName?: string;
  },
  locale: ResolvedLocale,
): { speaker: string; quote: string } {
  const { totalCompleted, totalFocusedSec, streakDays, petName } = params;
  const isZh = locale === 'zh-CN';
  const speaker = resolveDisplayName(locale, petName);
  const focusedText = formatDurationBrief(totalFocusedSec, locale);

  if (isZh) {
    const streakPart = streakDays > 1 ? `，连续守候了 ${streakDays} 天` : '';
    return {
      speaker,
      quote: `我们安静走过 ${focusedText}，一起轻轻收好了 ${totalCompleted} 件小事${streakPart}。`,
    };
  }

  const streakPart = streakDays > 1 ? ` across ${streakDays} gentle days` : '';
  return {
    speaker,
    quote: `Together we gathered ${focusedText} of quiet focus and folded away ${totalCompleted} task${totalCompleted === 1 ? '' : 's'}${streakPart}.`,
  };
}
