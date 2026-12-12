import type { Priority, RecurrenceRule, Task } from '../types';
import type { ResolvedLocale } from './i18n';

export const ONBOARDING_SOURCE_APP = 'onboarding';
export const ONBOARDING_SEEDED_KEY = 'floatplan_onboarding_seeded_v1';

export interface OnboardingTaskSeed {
  title: string;
  priority: Priority;
  estimatedMin: number;
  recurrence: RecurrenceRule | null;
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

export function hasPendingOnboardingTasks(tasks: Task[]): boolean {
  return tasks.some((t) => !t.deletedAt && t.sourceApp === ONBOARDING_SOURCE_APP && t.status === 'pending');
}

export function getOnboardingSeeds(locale: ResolvedLocale): OnboardingTaskSeed[] {
  if (locale === 'en') {
    return [
      {
        title: 'Click Focus, then collapse into the floating Time Capsule',
        priority: 'P0',
        estimatedMin: 15,
        recurrence: null,
        notes: 'Double-click the Time Capsule anytime to expand back, or drag it to a screen edge to auto-dock.',
        subtasks: [
          'Double-click the capsule to switch between Panel & Capsule',
          'Drag the capsule to the left or right screen edge to auto-dock',
        ],
      },
      {
        title: 'Press Alt/⌥+Space and try typing "Tomorrow 14:00 !must Ship plan"',
        priority: 'P2',
        estimatedMin: 10,
        recurrence: null,
        notes: 'Quick Capture recognizes priority, time, duration, and recurrence (daily / weekdays / weekly) automatically.',
        subtasks: [],
      },
      {
        title: 'Check this off, then open Trajectory to view your Ripple Echo poster',
        priority: 'P3',
        estimatedMin: 5,
        recurrence: 'daily',
        notes: 'Recurring tasks automatically schedule their next occurrence when completed.',
        subtasks: [],
      },
    ];
  }

  return [
    {
      title: '点右侧「专注」再收起面板，体验桌面时间胶囊',
      priority: 'P0',
      estimatedMin: 15,
      recurrence: null,
      notes: '双击时间胶囊可随时展开主面板，拖到屏幕左/右边缘会自动贴边收起，不遮挡视线。',
      subtasks: [
        '双击时间胶囊，快速在主面板与悬浮胶囊间切换',
        '把胶囊拖到屏幕左右边缘，试试柔和贴边吸附',
      ],
    },
    {
      title: '按 ⌥Space / Alt+Space 呼出极速录入，试试「明早9点 必做 写周报 工作日」',
      priority: 'P2',
      estimatedMin: 10,
      recurrence: null,
      notes: '极速录入支持自动识别优先级、时间、预估时长与「每日 / 工作日 / 每周」重复周期。',
      subtasks: [],
    },
    {
      title: '勾掉这条任务，点进「轨迹」看看嫩芽成长与隐私分享海报',
      priority: 'P3',
      estimatedMin: 5,
      recurrence: 'daily',
      notes: '带有「每日 / 工作日 / 每周」周期的任务，勾选完成后会自动为你排好下一期。',
      subtasks: [],
    },
  ];
}
