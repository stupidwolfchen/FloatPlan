import { isDesktopRuntime } from './platform';
import type { Settings, Task } from '../types';
import type { ResolvedLocale } from './i18n';

export interface ReminderAlert {
  key: string;
  title: string;
  body: string;
  isUrgent: boolean;
  taskIds: string[];
}

export function isRemindersMuted(settings: Settings, now: Date = new Date()): boolean {
  if (settings.remindersMuted) return true;
  if (!settings.remindersMutedUntil) return false;
  const untilMs = Date.parse(settings.remindersMutedUntil);
  if (Number.isNaN(untilMs)) return false;
  return untilMs > now.getTime();
}


export interface MuteStatusInfo {
  active: boolean;
  forever: boolean;
  label: string;
  remainingText: string;
}

export function formatMuteStatusLabel(
  remindersMuted: boolean,
  remindersMutedUntil: string | null,
  locale: ResolvedLocale = 'zh-CN',
  now: Date = new Date(),
): MuteStatusInfo {
  const isEn = locale === 'en';
  if (remindersMuted) {
    return {
      active: true,
      forever: true,
      label: isEn ? 'Muted indefinitely' : '持续静音中',
      remainingText: isEn ? 'Indefinite' : '持续静音',
    };
  }
  if (remindersMutedUntil) {
    const untilMs = Date.parse(remindersMutedUntil);
    if (!Number.isNaN(untilMs) && untilMs > now.getTime()) {
      const diffMin = Math.max(1, Math.ceil((untilMs - now.getTime()) / 60_000));
      const d = new Date(untilMs);
      const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const hours = Math.floor(diffMin / 60);
      const mins = diffMin % 60;
      const remain = isEn
        ? hours > 0
          ? mins > 0
            ? `${hours}h ${mins}m left`
            : `${hours}h left`
          : `${diffMin}m left`
        : hours > 0
          ? mins > 0
            ? `剩余 ${hours}小时${mins}分`
            : `剩余 ${hours}小时`
          : `剩余 ${diffMin}分钟`;
      return {
        active: true,
        forever: false,
        label: isEn ? `${remain} (until ${hhmm})` : `${remain}（至 ${hhmm}）`,
        remainingText: remain,
      };
    }
  }
  return {
    active: false,
    forever: false,
    label: isEn ? 'Alerts active' : '正常提醒',
    remainingText: isEn ? 'Active' : '正常提醒',
  };
}

export function collectDueReminders(
  tasks: Task[],
  notifiedKeys: Set<string>,
  now: Date = new Date(),
  locale: ResolvedLocale = 'zh-CN',
): ReminderAlert[] {
  const nowMs = now.getTime();
  const minuteBucket = Math.floor(nowMs / 60_000);
  const candidates: Array<{
    task: Task;
    leadMin: number;
    kind: 'due' | 'start';
    dedupeKey: string;
  }> = [];

  for (const task of tasks) {
    if (task.status !== 'pending') continue;

    if (task.dueAt) {
      const dueMs = Date.parse(task.dueAt);
      if (!Number.isNaN(dueMs)) {
        const diffMin = (dueMs - nowMs) / 60_000;
        const threshold = task.priority === 'P0' ? 10 : task.priority === 'P1' ? 15 : 0;
        if (!(threshold === 0 && diffMin > 0) && diffMin <= threshold && diffMin >= -180) {
          const isOverdue = diffMin <= 0;
          const phase = isOverdue ? 'overdue' : 'upcoming';
          const dedupeKey = `${task.id}:${phase}:${Math.floor(dueMs / 60_000)}`;
          if (!notifiedKeys.has(dedupeKey)) {
            const leadMin = isOverdue ? Math.floor(diffMin) : Math.ceil(diffMin);
            candidates.push({ task, leadMin, kind: 'due', dedupeKey });
          }
        }
      }
    }

    if (task.startAt) {
      const startMs = Date.parse(task.startAt);
      if (!Number.isNaN(startMs)) {
        const diffMin = (startMs - nowMs) / 60_000;
        if (diffMin <= 5 && diffMin >= -10) {
          const dedupeKey = `${task.id}:start:${Math.floor(startMs / 60_000)}`;
          if (!notifiedKeys.has(dedupeKey)) {
            const leadMin = diffMin <= 0 ? Math.floor(diffMin) : Math.ceil(diffMin);
            candidates.push({ task, leadMin, kind: 'start', dedupeKey });
          }
        }
      }
    }
  }

  if (candidates.length === 0) return [];

  for (const { dedupeKey } of candidates) {
    notifiedKeys.add(dedupeKey);
  }

  const hasP0 = candidates.some(
    (c) => c.kind === 'due' && (c.task.priority === 'P0' || c.leadMin <= 0),
  );
  const isEn = locale === 'en';
  if (candidates.length === 1) {
    const { task, leadMin, kind } = candidates[0];
    const body =
      kind === 'start'
        ? leadMin <= 0
          ? isEn
            ? `"${task.title}" is scheduled to start now`
            : `「${task.title}」已到计划开始时间`
          : isEn
            ? `"${task.title}" starts in ${leadMin} min`
            : `「${task.title}」将在 ${leadMin} 分钟后开始`
        : leadMin <= 0
          ? isEn
            ? `"${task.title}" is past its deadline`
            : `「${task.title}」已到达或超过截止时间`
          : isEn
            ? `"${task.title}" is due in ${leadMin} min`
            : `「${task.title}」将在 ${leadMin} 分钟后到期`;
    return [
      {
        key: `${task.id}:${minuteBucket}`,
        title:
          kind === 'start'
            ? isEn
              ? 'Floating Todo Start Reminder'
              : '微澜待办 开始提醒'
            : hasP0
              ? isEn
                ? 'Floating Todo Urgent Alert'
                : '微澜待办 紧急提醒'
              : isEn
                ? 'Floating Todo Task Reminder'
                : '微澜待办 任务提醒',
        body,
        isUrgent: hasP0,
        taskIds: [task.id],
      },
    ];
  }

  const titles = candidates.map((c) => c.task.title).slice(0, 3).join(isEn ? ', ' : '、');
  return [
    {
      key: `batch:${minuteBucket}`,
      title: isEn
        ? `Floating Todo · ${candidates.length} Task Alerts`
        : `微澜待办 · ${candidates.length} 项任务时间提醒`,
      body: titles + (candidates.length > 3 ? (isEn ? ' ...' : ' 等') : ''),
      isUrgent: hasP0,
      taskIds: candidates.map((c) => c.task.id),
    },
  ];
}

export async function dispatchSystemNotification(title: string, body: string): Promise<void> {
  try {
    const isTauri = isDesktopRuntime();
    if (!isTauri) return;
    const { isPermissionGranted, requestPermission, sendNotification } = await import(
      '@tauri-apps/plugin-notification'
    );
    let granted = await isPermissionGranted();
    if (!granted) {
      const perm = await requestPermission();
      granted = perm === 'granted';
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // Ignore notification errors in headless/browser fallback
  }
}

let sharedReminderAudioCtx: AudioContext | null = null;

function getReminderAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedReminderAudioCtx || sharedReminderAudioCtx.state === 'closed') {
      sharedReminderAudioCtx = new AudioCtx();
    }
    if (sharedReminderAudioCtx.state === 'suspended') {
      void sharedReminderAudioCtx.resume().catch(() => {});
    }
    return sharedReminderAudioCtx;
  } catch {
    return null;
  }
}

export function playSoftChime(): void {
  try {
    const ctx = getReminderAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio context restrictions
  }
}

export function playCompletionSound(): void {
  try {
    const ctx = getReminderAudioContext();
    if (!ctx) return;
    const t0 = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(784, t0);
    osc1.frequency.exponentialRampToValueAtTime(1046.5, t0 + 0.08);
    gain1.gain.setValueAtTime(0.045, t0);
    gain1.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(t0);
    osc1.stop(t0 + 0.15);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1318.5, t0 + 0.065);
    gain2.gain.setValueAtTime(0.04, t0 + 0.065);
    gain2.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t0 + 0.065);
    osc2.stop(t0 + 0.25);
  } catch {
    // Ignore audio context restrictions
  }
}
