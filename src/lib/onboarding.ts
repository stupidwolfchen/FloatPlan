import type { Priority, RecurrenceRule, Task } from '../types';
import type { ResolvedLocale } from './i18n';

export const ONBOARDING_SOURCE_APP = 'onboarding';
export const ONBOARDING_SEEDED_KEY = 'floatplan_onboarding_seeded_v1';
export const FIRST_STYLE_CHOICE_KEY = 'floatplan_v3_style_choice_done';
export const AUTOSTART_NUDGE_KEY = 'floatplan_v3_autostart_nudge_done';
export const V3_UPGRADE_NOTICE_KEY = 'floatplan_v3_upgrade_notice_done';

export interface OnboardingTaskSeed {
  title: string;
  priority: Priority;
  estimatedMin: number;
  recurrence: RecurrenceRule | null;
  tags: string[];
  notes: string;
  subtasks: string[];
}

export function isOnboardingSeeded(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_SEEDED_KEY) === '1';
  } catch {
    return true;
  }
}

export function markOnboardingSeeded(): void {
  try {
    localStorage.setItem(ONBOARDING_SEEDED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function isFirstStyleChoiceDismissed(): boolean {
  try {
    return localStorage.getItem(FIRST_STYLE_CHOICE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markFirstStyleChoiceDismissed(): void {
  try {
    localStorage.setItem(FIRST_STYLE_CHOICE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function isAutostartNudgeDismissed(): boolean {
  try {
    return localStorage.getItem(AUTOSTART_NUDGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markAutostartNudgeDismissed(): void {
  try {
    localStorage.setItem(AUTOSTART_NUDGE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function isV3UpgradeNoticeDismissed(): boolean {
  try {
    return localStorage.getItem(V3_UPGRADE_NOTICE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markV3UpgradeNoticeDismissed(): void {
  try {
    localStorage.setItem(V3_UPGRADE_NOTICE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function hasPendingOnboardingTasks(tasks: Task[]): boolean {
  return tasks.some((t) => !t.deletedAt && t.sourceApp === ONBOARDING_SOURCE_APP && t.status === 'pending');
}

export function getOnboardingSeeds(locale: ResolvedLocale): OnboardingTaskSeed[] {
  if (locale === 'en') {
    return [
      {
        title: 'Check the circle on the left to feel the calm completion ripple',
        priority: 'P3',
        estimatedMin: 5,
        recurrence: null,
        tags: ['start'],
        notes: 'Completed items settle quietly into Done — no streak guilt or red badges.',
        subtasks: [],
      },
      {
        title: 'Press Alt+N and try "Grab coffee 15:00 15m #life" below',
        priority: 'P2',
        estimatedMin: 15,
        recurrence: null,
        tags: ['work'],
        notes: 'Structured #tags are clickable filters. Switch to Inbox anytime for undated ideas.',
        subtasks: [],
      },
      {
        title: 'Click Play on the right to enter the Pure Focus Capsule',
        priority: 'P1',
        estimatedMin: 20,
        recurrence: null,
        tags: ['start'],
        notes: 'One task at a time: the Drawer folds to the screen-edge Ear Tab while you focus.',
        subtasks: [
          'Click the top-right collapse button to dock into the Ear Tab',
          'Use the Pin button if you prefer keeping the Drawer open',
        ],
      },
    ];
  }

  return [
    {
      title: '点左侧圆圈划掉我，感受安静的完成微澜',
      priority: 'P3',
      estimatedMin: 5,
      recurrence: null,
      tags: ['入门'],
      notes: '完成后会轻柔落入已完成区，没有红点压迫与断签焦虑。',
      subtasks: [],
    },
    {
      title: '按 Alt + N 在底部输入「买咖啡 15:00 15m #生活」试一试',
      priority: 'P2',
      estimatedMin: 15,
      recurrence: null,
      tags: ['工作'],
      notes: '#标签会自动识别为可点击筛选芯片；暂时不定日期的事可放进「收集箱」。',
      subtasks: [],
    },
    {
      title: '点击右侧开始按钮，体验单任务纯净专注胶囊',
      priority: 'P1',
      estimatedMin: 20,
      recurrence: null,
      tags: ['入门'],
      notes: '专注时抽屉自动收起为屏幕边缘耳签，胶囊只呈现当前这一件事。',
      subtasks: [
        '点右上角收起按钮，将抽屉收进边缘耳签',
        '若习惯常驻面板，可随时点击顶栏「图钉」锁定',
      ],
    },
  ];
}
