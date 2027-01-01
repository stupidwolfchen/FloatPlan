import type { SortMode, Task } from '../types';
import type { ResolvedLocale } from './i18n';
import { getProjectedRecurringTasksForDate } from './recurrence';
import { sortTasks } from './sorting';

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAY_SHORT_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_SHORT_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getMondayOfWeek(ymd: string, weekOffset = 0): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  return addDaysYmd(ymd, offsetToMon + weekOffset * 7);
}

export function formatHoursCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0h';
  if (safe < 60) return `${safe}m`;
  const h = Math.round(safe / 6) / 10;
  return `${h}h`;
}

export interface WeeklyPlanDay {
  dateStr: string;
  dayNum: number;
  mmdd: string;
  weekdayLabel: string;
  weekdayShort: string;
  isToday: boolean;
  isPast: boolean;
  pendingTasks: Task[];
  completedTasks: Task[];
  projectedTasks: Task[];
  pendingMin: number;
  loadRatio: number;
  isEmptyDay: boolean;
}

export interface WeeklyPlanModel {
  weekStart: string;
  weekEnd: string;
  rangeLabel: string;
  nextMondayDateStr: string;
  dailyCapacityMin: number;
  totalPendingCount: number;
  totalPendingMin: number;
  flexibleTasks: Task[];
  days: WeeklyPlanDay[];
}

export function buildWeeklyPlanDays(params: {
  logicalToday: string;
  weekOffset: number;
  tasks: Task[];
  sortMode: SortMode;
  dailyCapacityMin?: number;
  respectCnHolidays?: boolean;
  locale: ResolvedLocale;
}): WeeklyPlanModel {
  const {
    logicalToday,
    weekOffset,
    tasks,
    sortMode,
    dailyCapacityMin = 480,
    respectCnHolidays = false,
    locale,
  } = params;
  const isZh = locale === 'zh-CN';
  const capacity = Math.max(60, dailyCapacityMin || 480);
  const mon = getMondayOfWeek(logicalToday, weekOffset);
  const sun = addDaysYmd(mon, 6);
  const nextMondayDateStr = addDaysYmd(mon, 7);

  let totalPendingCount = 0;
  let totalPendingMin = 0;

  // Deduplicate historical completed onboarding seed tasks when an active starter task with the same title exists in this week (#105)
  const pendingOnboardingTitles = new Set(
    tasks
      .filter(
        (t) =>
          !t.deletedAt &&
          t.status === 'pending' &&
          t.sourceApp === 'onboarding' &&
          t.scheduledDate >= mon &&
          t.scheduledDate <= sun,
      )
      .map((t) => t.title.trim()),
  );

  const flexibleTasks: Task[] = [];

  const days: WeeklyPlanDay[] = Array.from({ length: 7 }, (_, idx) => {
    const dateStr = addDaysYmd(mon, idx);
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    const wd = dt.getDay();

    const dayTasks = tasks.filter(
      (t) => !t.deletedAt && t.status !== 'abandoned' && t.scheduledDate === dateStr,
    );
    const allPendingTasks = sortTasks(
      dayTasks.filter((t) => t.status === 'pending'),
      sortMode,
    );
    const pendingTasks = allPendingTasks.filter((t) => Boolean(t.startAt || t.dueAt));
    for (const pt of allPendingTasks) {
      if (!pt.startAt && !pt.dueAt) {
        flexibleTasks.push(pt);
      }
    }
    const completedTasks = dayTasks.filter(
      (t) =>
        t.status === 'completed' &&
        !(t.sourceApp === 'onboarding' && pendingOnboardingTitles.has(t.title.trim())),
    );
    const projectedTasks = getProjectedRecurringTasksForDate(tasks, dateStr, { respectCnHolidays });

    // Column load reflects scheduled pending work on this day (untimed items live exclusively in flexibleTasks)
    const pendingMin = pendingTasks.reduce(
      (sum, t) => sum + (t.estimatedMin && t.estimatedMin > 0 ? t.estimatedMin : 30),
      0,
    );
    const allPendingMin = allPendingTasks.reduce(
      (sum, t) => sum + (t.estimatedMin && t.estimatedMin > 0 ? t.estimatedMin : 30),
      0,
    );
    const loadRatio = Math.min(1, pendingMin / capacity);

    totalPendingCount += allPendingTasks.length;
    totalPendingMin += allPendingMin;

    return {
      dateStr,
      dayNum: dt.getDate(),
      mmdd: dateStr.slice(5),
      weekdayLabel: isZh ? WEEKDAY_ZH[wd] : WEEKDAY_EN[wd],
      weekdayShort: isZh ? WEEKDAY_SHORT_ZH[wd] : WEEKDAY_SHORT_EN[wd],
      isToday: dateStr === logicalToday,
      isPast: dateStr < logicalToday,
      pendingTasks,
      completedTasks,
      projectedTasks,
      pendingMin,
      loadRatio,
      isEmptyDay:
        pendingTasks.length === 0 &&
        completedTasks.length === 0 &&
        projectedTasks.length === 0,
    };
  });

  const fmtShort = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
  const rangeLabel = `${fmtShort(mon)} – ${fmtShort(sun)}`;

  return {
    weekStart: mon,
    weekEnd: sun,
    rangeLabel,
    nextMondayDateStr,
    dailyCapacityMin: capacity,
    totalPendingCount,
    totalPendingMin,
    flexibleTasks,
    days,
  };
}
