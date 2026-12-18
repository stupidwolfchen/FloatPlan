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
        title: 'Click the circle on the left to check me off and feel the calm ripple feedback',
        priority: 'P3',
        estimatedMin: 5,
        recurrence: null,
        notes: 'Completed tasks settle gently into the Done section — no harsh red badges or streak guilt.',
        subtasks: [],
      },
      {
        title: 'Click this title to expand, then drag its 2 subtasks to reorder',
        priority: 'P1',
        estimatedMin: 15,
        recurrence: null,
        notes: 'Check off every subtask and the parent task completes automatically.',
        subtasks: [
          'Hover the left handle or drag directly to swap the order of these two steps',
          'Check both steps off to trigger auto-complete on the parent task',
        ],
      },
      {
        title: 'Press Alt+Space or click "+" below to try "Grab coffee 15:00 15m"',
        priority: 'P2',
        estimatedMin: 15,
        recurrence: null,
        notes: 'Quick Capture recognizes priority, time, duration, and recurrence (daily / weekdays / weekly) automatically.',
        subtasks: [],
      },
      {
        title: 'Click the top-right dock button to fold me into the screen-edge capsule',
        priority: 'P0',
        estimatedMin: 20,
        recurrence: null,
        notes: 'Double-click the Time Capsule anytime to expand back, or drag it to a screen edge to auto-dock.',
        subtasks: [
          'Double-click the capsule to switch between Panel & Capsule',
          'Drag the capsule to the left, right, or top screen edge to auto-dock',
        ],
      },
    ];
  }

  return [
    {
      title: '点左侧圆圈划掉我，感受「露珠微光」完成反馈',
      priority: 'P3',
      estimatedMin: 5,
      recurrence: null,
      notes: '勾选后会伴随轻柔微澜动画落入已完成区，不制造红点压迫与断签焦虑。',
      subtasks: [],
    },
    {
      title: '点标题展开这条任务，试着拖拽调整 2 个子步骤顺序',
      priority: 'P1',
      estimatedMin: 15,
      recurrence: null,
      notes: '子步骤全部勾选后会自动完成主任务，随时可在「设置 → 通用」开关双向联动。',
      subtasks: [
        '悬停左侧手柄或直接拖拽，调换我们两个的顺序',
        '把两个子步骤都勾掉，看看主任务自动完成',
      ],
    },
    {
      title: '按 Alt + Space 或点右下角「+」输入「买咖啡 15:00 15m」试一试',
      priority: 'P2',
      estimatedMin: 15,
      recurrence: null,
      notes: '极速录入支持自动识别优先级、时间、预估时长与「每日 / 工作日 / 每周」重复周期。',
      subtasks: [],
    },
    {
      title: '点右上角贴边按钮，把我收进屏幕边缘时间胶囊',
      priority: 'P0',
      estimatedMin: 20,
      recurrence: null,
      notes: '双击时间胶囊可随时展开主面板，拖到屏幕左 / 右 / 顶边缘会自动贴边收起，全屏不挡视线。',
      subtasks: [
        '双击时间胶囊，快速在主面板与悬浮胶囊间切换',
        '把胶囊拖到屏幕左 / 右 / 顶边缘，试试柔和贴边吸附',
      ],
    },
  ];
}
