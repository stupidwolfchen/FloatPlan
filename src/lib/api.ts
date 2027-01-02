import type {
  AiIntegrationInfo,
  AppSnapshot,
  CreateTaskInput,
  FocusState,
  CapsulePreviewPayload,
  ReminderPopupPayload,
  Settings,
  Subtask,
  Task,
  UpdateTaskInput,
  WindowMode,
} from '../types';
import { getLogicalDateString } from './nlp';
import {
  applyImportedAppearancePrefs,
  type AppearancePrefs,
} from './appearance';
import { isDesktopRuntime } from './platform';
import { buildParityDemoTasks, isParityDemoModeRequested } from './demoSeed';
import { computeNextOccurrenceDate, normalizeRecurrence, shiftTaskTimestampsToDate } from './recurrence';

const STORAGE_KEY_TASKS = 'floatplan_dev_tasks';
const STORAGE_KEY_SETTINGS = 'floatplan_dev_settings';
const STORAGE_KEY_DAILY_FOCUS = 'floatplan_daily_focus_v1';
const STORAGE_KEY_OPACITY_MIGRATED = 'floatplan_panel_opacity_default_v2_migrated';
const STORAGE_KEY_SHORTCUT_V3_MIGRATED = 'floatplan_shortcut_quick_capture_v3_migrated';

function normalizeTagList(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const cleaned = String(item ?? '').trim().replace(/^#+/, '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export const DEFAULT_SETTINGS: Settings = {
  opacity: 0.96,
  dailyCapacityMin: 480,
  rolloverHour: 4,
  sortMode: 'smart',
  showCapsuleTimer: false,
  soundEnabled: true,
  autostartEnabled: false,
  windowMode: 'panel',
  periodicReminders: [
    {
      id: 'rest-default',
      title: '久坐休息，起来活动一下',
      intervalMin: 60,
      startTime: '09:00',
      endTime: '18:00',
      weekdaysOnly: true,
      enabled: true,
      quietRanges: [{ startTime: '12:00', endTime: '13:30' }],
    },
  ],
  shortcutQuickCapture: 'Alt+N',
  shortcutToggleMode: 'Alt+M',
  drawerDockEdge: 'right',
  drawerYRatio: 0.42,
  drawerCustomHeight: null,
  drawerPinned: false,
  drawerHoverOpen: true,
  earFocusStripPinned: false,
  remindersMuted: false,
  remindersMutedUntil: null,
  panelX: null,
  panelY: null,
  panelWidth: null,
  panelHeight: null,
  capsuleX: null,
  capsuleY: null,
  capsuleOpacity: 0.84,
  capsuleSize: 'standard',
  capsuleShowOverFullscreen: true,
  capsuleAutoHide: true,
  capsuleEdgePeek: true,
  capsuleEdgePeekIntervalMin: 15,
  capsuleDockEdge: 'none',
  reminderPosition: 'top-right',
  reminderX: null,
  reminderY: null,
  language: 'auto',
  respectCnHolidays: false,
  aiApiEnabled: false,
  aiApiPort: 21740,
  aiApiToken: 'dev-preview-token',
  autoCompleteOnSubtasksDone: true,
};

export function isTauriEnv(): boolean {
  return isDesktopRuntime();
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function loadDevTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TASKS);
    const parsed = raw ? (JSON.parse(raw) as Task[]) : [];
    return Array.isArray(parsed)
      ? parsed.map((t) => ({ ...t, tags: normalizeTagList(t.tags) }))
      : [];
  } catch {
    return [];
  }
}

function saveDevTasks(tasks: Task[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TASKS, JSON.stringify(tasks));
  } catch {
    // Ignore QuotaExceededError in browser preview mode
  }
  window.dispatchEvent(new CustomEvent('floatplan-dev-updated'));
}

function loadDevDailyFocus(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DAILY_FOCUS);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function recordDevFocusSegment(startedIso: string | null, endDate: Date, rolloverHour: number): number {
  if (!startedIso) return 0;
  const startMs = Date.parse(startedIso);
  const endMs = endDate.getTime();
  if (Number.isNaN(startMs) || endMs <= startMs) return 0;

  const rollover = Math.max(0, Math.min(6, rolloverHour));
  const map = loadDevDailyFocus();
  let cursorMs = startMs;
  while (cursorMs < endMs) {
    const logicalDate = getLogicalDateString(new Date(cursorMs), rollover);
    const nextDay = new Date(`${logicalDate}T${String(rollover).padStart(2, '0')}:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const nextBoundaryMs = nextDay.getTime();
    const segEndMs = nextBoundaryMs > cursorMs && nextBoundaryMs < endMs ? nextBoundaryMs : endMs;
    const segSec = Math.max(0, Math.floor((segEndMs - cursorMs) / 1000));
    if (segSec > 0) {
      map[logicalDate] = (map[logicalDate] ?? 0) + segSec;
    }
    if (segEndMs <= cursorMs) break;
    cursorMs = segEndMs;
  }
  try {
    localStorage.setItem(STORAGE_KEY_DAILY_FOCUS, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  return Math.max(0, Math.floor((endMs - startMs) / 1000));
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function loadDevSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    const parsed = raw ? (JSON.parse(raw) as Partial<Settings>) : null;
    let mutated = false;
    if (localStorage.getItem(STORAGE_KEY_OPACITY_MIGRATED) !== '1') {
      localStorage.setItem(STORAGE_KEY_OPACITY_MIGRATED, '1');
      if (parsed && typeof parsed.opacity === 'number' && Math.abs(parsed.opacity - 0.92) < 0.001) {
        parsed.opacity = 0.96;
        mutated = true;
      }
    }
    if (localStorage.getItem(STORAGE_KEY_SHORTCUT_V3_MIGRATED) !== '1') {
      localStorage.setItem(STORAGE_KEY_SHORTCUT_V3_MIGRATED, '1');
      if (parsed && typeof parsed.shortcutQuickCapture === 'string' && parsed.shortcutQuickCapture.toLowerCase() === 'alt+space') {
        parsed.shortcutQuickCapture = 'Alt+N';
        mutated = true;
      }
    }
    if (mutated && parsed) {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify({ ...DEFAULT_SETTINGS, ...parsed }));
    }
    return parsed ? { ...DEFAULT_SETTINGS, ...parsed } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveDevSettings(settings: Settings): Settings {
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore QuotaExceededError in browser preview mode
  }
  window.dispatchEvent(new CustomEvent('floatplan-dev-updated'));
  return settings;
}

function generateDevHexToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildDevAiIntegrationInfo(settings: Settings): AiIntegrationInfo {
  const host = '127.0.0.1';
  const port = settings.aiApiPort || 21740;
  const baseUrl = `http://${host}:${port}`;
  const token = settings.aiApiToken || 'dev-preview-token';
  const binaryPath = '/Applications/Floating Todo.app/Contents/MacOS/Floating Todo';
  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'weilan-floating-todo': {
          command: binaryPath,
          args: ['mcp'],
        },
      },
    },
    null,
    2,
  );
  const cliExample = `${binaryPath} cli summary`;
  const curlExample = `curl -s ${baseUrl}/api/v1/summary -H "Authorization: Bearer ${token}"`;
  return {
    enabled: settings.aiApiEnabled,
    running: settings.aiApiEnabled,
    host,
    port,
    baseUrl,
    token,
    binaryPath,
    mcpConfigJson,
    cliExample,
    curlExample,
  };
}

const TASKS_MUTATED_EVENT = 'fp:tasks-mutated';
const tasksMutatedListeners = new Set<() => void>();

export function notifyTasksMutated(): void {
  tasksMutatedListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TASKS_MUTATED_EVENT));
  }
}

export function subscribeTasksMutated(listener: () => void): () => void {
  tasksMutatedListeners.add(listener);
  return () => {
    tasksMutatedListeners.delete(listener);
  };
}

const TASK_MUTATION_METHODS = new Set<string>([
  'createTask',
  'updateTask',
  'toggleComplete',
  'setTaskCompleted',
  'toggleFocus',
  'stopFocus',
  'setFocusState',
  'softDeleteTask',
  'restoreTask',
  'deferTask',
  'rolloverTasks',
  'reorderTasks',
  'addSubtask',
  'toggleSubtask',
  'deleteSubtask',
  'reorderSubtasks',
  'importFromFile',
]);

export const QUICK_CAPTURE_CONTEXT_KEY = 'floatplan:quick-capture-context';

export interface QuickCaptureLaunchContext {
  defaultScheduledDate?: string;
  defaultFocusImmediately?: boolean;
  prefillText?: string;
  nonce: number;
}

export function consumeQuickCaptureLaunchContext(): QuickCaptureLaunchContext | null {
  try {
    const raw = window.localStorage.getItem(QUICK_CAPTURE_CONTEXT_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(QUICK_CAPTURE_CONTEXT_KEY);
    const parsed = JSON.parse(raw) as Partial<QuickCaptureLaunchContext>;
    if (!parsed || typeof parsed.nonce !== 'number') return null;
    return {
      defaultScheduledDate:
        typeof parsed.defaultScheduledDate === 'string' ? parsed.defaultScheduledDate : undefined,
      defaultFocusImmediately:
        typeof parsed.defaultFocusImmediately === 'boolean'
          ? parsed.defaultFocusImmediately
          : undefined,
      prefillText: typeof parsed.prefillText === 'string' ? parsed.prefillText : undefined,
      nonce: parsed.nonce,
    };
  } catch {
    return null;
  }
}

const rawApi = {
  async getSnapshot(logicalToday: string): Promise<AppSnapshot> {
    if (isParityDemoModeRequested()) {
      const demoTasks = buildParityDemoTasks(logicalToday);
      return {
        logicalToday,
        todayTasks: demoTasks,
        inboxTasks: [],
        rolloverTasks: [],
        upcomingTasks: [],
        todayFocusedSec: 33 * 60,
        settings: loadDevSettings(),
        backupStatus: {
          dbOk: true,
          dbPath: 'parity-demo-seed',
          lastBackupAt: logicalToday,
          backupCount: 1,
        },
      };
    }
    if (isTauriEnv()) {
      return invokeTauri<AppSnapshot>('get_snapshot', { logicalToday });
    }
    let rawAll = loadDevTasks();
    let sanitizedCrossDay = false;
    const devRollover = loadDevSettings().rolloverHour;
    rawAll = rawAll.map((t) => {
      if (t.focusStartedAt) {
        const startedMs = Date.parse(t.focusStartedAt);
        const startedDay = Number.isFinite(startedMs) ? getLogicalDateString(new Date(startedMs), devRollover) : null;
        if (startedDay && startedDay < logicalToday) {
          sanitizedCrossDay = true;
          return { ...t, focusStartedAt: null };
        }
      }
      return t;
    });
    if (sanitizedCrossDay) {
      saveDevTasks(rawAll);
    }
    const all = rawAll.filter((t) => !t.deletedAt);
    const upcomingEnd = addDaysYmd(logicalToday, 7);
    const dailyFocus = loadDevDailyFocus();
    return {
      logicalToday,
      todayTasks: all.filter((t) => {
        if (t.scheduledDate === logicalToday && t.status !== 'abandoned') return true;
        if (t.scheduledDate !== '' && t.scheduledDate < logicalToday && t.status === 'pending' && t.dueAt) {
          const d = new Date(t.dueAt);
          if (!Number.isNaN(d.getTime())) {
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            return ymd >= logicalToday;
          }
        }
        return false;
      }),
      inboxTasks: all
        .filter((t) => t.scheduledDate === '' && t.status === 'pending')
        .sort((a, b) => a.manualOrder - b.manualOrder),
      rolloverTasks: all.filter((t) => {
        if (t.scheduledDate === '' || t.scheduledDate >= logicalToday || t.status !== 'pending') return false;
        if (t.dueAt) {
          const d = new Date(t.dueAt);
          if (!Number.isNaN(d.getTime())) {
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (ymd >= logicalToday) return false;
          }
        }
        return true;
      }),
      upcomingTasks: all
        .filter(
          (t) =>
            t.status === 'pending' &&
            t.scheduledDate > logicalToday &&
            t.scheduledDate <= upcomingEnd,
        )
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.manualOrder - b.manualOrder),
      todayFocusedSec: dailyFocus[logicalToday] ?? 0,
      settings: loadDevSettings(),
      backupStatus: {
        dbOk: true,
        dbPath: 'localStorage (浏览器预览模式)',
        lastBackupAt: logicalToday,
        backupCount: 1,
      },
    };
  },

  async searchTasks(query: string, tag?: string | null, limit = 50): Promise<Task[]> {
    if (isTauriEnv()) {
      return invokeTauri<Task[]>('search_tasks', {
        query,
        tag: tag ?? null,
        limit,
      });
    }
    const q = query.trim().toLowerCase();
    const tagNorm = (tag ?? '').trim().replace(/^#+/, '').trim().toLowerCase();
    return loadDevTasks()
      .filter((t) => !t.deletedAt && t.status !== 'abandoned')
      .filter((t) => {
        if (tagNorm && !(t.tags ?? []).some((x) => x.toLowerCase() === tagNorm)) {
          return false;
        }
        if (q) {
          const inTitle = t.title.toLowerCase().includes(q);
          const inNotes = (t.notes ?? '').toLowerCase().includes(q);
          const inTags = (t.tags ?? []).some((x) => x.toLowerCase().includes(q));
          return inTitle || inNotes || inTags;
        }
        return true;
      })
      .sort((a, b) => {
        const pa = a.status === 'pending' ? 0 : 1;
        const pb = b.status === 'pending' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      })
      .slice(0, Math.max(1, Math.min(200, limit)));
  },

  async getHistoryTasks(days = 30): Promise<Task[]> {
    if (isTauriEnv()) {
      try {
        return await invokeTauri<Task[]>('list_recent_tasks', { days });
      } catch {
        return [];
      }
    }
    const tasks = loadDevTasks();
    return tasks.filter((t) => !t.deletedAt);
  },

  async createTask(input: CreateTaskInput): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('create_task', {
        input: { ...input, tags: normalizeTagList(input.tags) },
      });
    }
    const now = new Date().toISOString();
    const tasks = loadDevTasks();
    const nextOrder = tasks.reduce((max, t) => Math.max(max, t.manualOrder), -1) + 1;
    const task: Task = {
      id: crypto.randomUUID(),
      title: input.title.trim(),
      priority: input.priority ?? 'P1',
      estimatedMin: input.estimatedMin ?? null,
      startAt: input.startAt ?? null,
      dueAt: input.dueAt ?? null,
      notes: input.notes ?? null,
      tags: normalizeTagList(input.tags),
      scheduledDate: input.scheduledDate.trim(),
      recurrence: normalizeRecurrence(input.recurrence),
      status: 'pending',
      isFocused: false,
      focusStartedAt: null,
      focusState: 'focusing',
      attentionMessage: null,
      sourceApp: input.sourceApp ?? null,
      sourceBundleId: null,
      sourceWindowTitle: null,
      sourcePid: null,
      sourceCwd: null,
      actualSec: 0,
      manualOrder: nextOrder,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      deletedAt: null,
      subtasks: [],
    };
    tasks.push(task);
    saveDevTasks(tasks);
    return task;
  },

  async updateTask(input: UpdateTaskInput): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('update_task', {
        input:
          input.tags !== undefined
            ? { ...input, tags: normalizeTagList(input.tags) }
            : input,
      });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === input.id);
    if (idx === -1) throw new Error('Task not found');
    const nextScheduledDate =
      input.scheduledDate !== undefined ? input.scheduledDate.trim() : tasks[idx].scheduledDate;
    const updated: Task = {
      ...tasks[idx],
      title: input.title ?? tasks[idx].title,
      priority: input.priority ?? tasks[idx].priority,
      estimatedMin: input.estimatedMin !== undefined ? input.estimatedMin : tasks[idx].estimatedMin,
      startAt: input.startAt !== undefined ? input.startAt : tasks[idx].startAt,
      dueAt: input.dueAt !== undefined ? input.dueAt : tasks[idx].dueAt,
      notes: input.notes !== undefined ? input.notes : tasks[idx].notes,
      tags: input.tags !== undefined ? normalizeTagList(input.tags) : normalizeTagList(tasks[idx].tags),
      scheduledDate: nextScheduledDate,
      recurrence: input.recurrence !== undefined ? normalizeRecurrence(input.recurrence) : tasks[idx].recurrence ?? null,
      isFocused:
        input.scheduledDate !== undefined && nextScheduledDate !== tasks[idx].scheduledDate
          ? false
          : tasks[idx].isFocused,
      focusStartedAt:
        input.scheduledDate !== undefined && nextScheduledDate !== tasks[idx].scheduledDate
          ? null
          : tasks[idx].focusStartedAt,
      updatedAt: new Date().toISOString(),
    };
    tasks[idx] = updated;
    saveDevTasks(tasks);
    return updated;
  },

  async toggleComplete(id: string): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('toggle_complete', { id });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const t = tasks[idx];
    const now = new Date();
    const extraSec =
      t.isFocused && t.focusStartedAt
        ? recordDevFocusSegment(t.focusStartedAt, now, loadDevSettings().rolloverHour)
        : 0;
    const nextStatus = t.status === 'completed' ? 'pending' : 'completed';
    const updated: Task = {
      ...t,
      status: nextStatus,
      isFocused: nextStatus === 'completed' ? false : t.isFocused,
      focusStartedAt: nextStatus === 'completed' ? null : t.focusStartedAt,
      actualSec: t.actualSec + extraSec,
      completedAt: nextStatus === 'completed' ? now.toISOString() : null,
      updatedAt: now.toISOString(),
    };
    tasks[idx] = updated;
    const rule = normalizeRecurrence(updated.recurrence);
    if (nextStatus === 'completed' && rule) {
      const todayYmd = getLogicalDateString(now, loadDevSettings().rolloverHour);
      const nextDate = computeNextOccurrenceDate(updated.scheduledDate, rule, todayYmd, {
        respectCnHolidays: Boolean(loadDevSettings().respectCnHolidays),
      });
      const alreadyExists = tasks.some(
        (item) =>
          !item.deletedAt &&
          item.status === 'pending' &&
          item.title === updated.title &&
          item.scheduledDate === nextDate &&
          normalizeRecurrence(item.recurrence) === rule,
      );
      if (!alreadyExists) {
        const nextId = crypto.randomUUID();
        const nextOrder = tasks.reduce((max, item) => Math.max(max, item.manualOrder), -1) + 1;
        const nowIso = now.toISOString();
        const shifted = shiftTaskTimestampsToDate(
          updated.startAt,
          updated.dueAt,
          updated.scheduledDate,
          nextDate,
        );
        tasks.push({
          ...updated,
          id: nextId,
          scheduledDate: nextDate,
          startAt: shifted.startAt,
          dueAt: shifted.dueAt,
          status: 'pending',
          isFocused: false,
          focusStartedAt: null,
          focusState: 'focusing',
          attentionMessage: null,
          actualSec: 0,
          manualOrder: nextOrder,
          createdAt: nowIso,
          updatedAt: nowIso,
          completedAt: null,
          deletedAt: null,
          subtasks: updated.subtasks.map((st, sIdx) => ({
            id: crypto.randomUUID(),
            taskId: nextId,
            title: st.title,
            completed: false,
            sortOrder: sIdx,
            createdAt: nowIso,
          })),
        });
      }
    }
    saveDevTasks(tasks);
    return updated;
  },

  async setTaskCompleted(id: string, completed: boolean): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('set_task_completed', { id, completed });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const existing = tasks[idx];
    if (completed && existing.status === 'completed') return existing;
    if (!completed && existing.status === 'pending') return existing;
    if (!completed && existing.status === 'abandoned') {
      const updated: Task = {
        ...existing,
        status: 'pending',
        completedAt: null,
        updatedAt: new Date().toISOString(),
      };
      tasks[idx] = updated;
      saveDevTasks(tasks);
      return updated;
    }
    return this.toggleComplete(id);
  },

  async setPresentationDnd(enabled: boolean): Promise<void> {
    if (isTauriEnv()) {
      await invokeTauri<void>('set_presentation_dnd', { enabled });
    }
  },

  async isFullscreenAppActive(): Promise<boolean> {
    if (isTauriEnv()) {
      try {
        return await invokeTauri<boolean>('is_fullscreen_app_active');
      } catch {
        return false;
      }
    }
    return false;
  },

  async toggleFocus(id: string): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('toggle_focus', { id });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const t = tasks[idx];
    const now = new Date();
    let updated: Task;
    if (!t.isFocused) {
      for (let i = 0; i < tasks.length; i += 1) {
        if (i !== idx && tasks[i].isFocused) {
          const other = tasks[i];
          const otherExtra = other.focusStartedAt
            ? recordDevFocusSegment(other.focusStartedAt, now, loadDevSettings().rolloverHour)
            : 0;
          tasks[i] = {
            ...other,
            isFocused: false,
            focusStartedAt: null,
            focusState: 'focusing',
            attentionMessage: null,
            actualSec: other.actualSec + otherExtra,
            updatedAt: now.toISOString(),
          };
        }
      }
      updated = {
        ...t,
        isFocused: true,
        focusStartedAt: now.toISOString(),
        focusState: 'focusing',
        attentionMessage: null,
        updatedAt: now.toISOString(),
      };
    } else if (t.focusStartedAt) {
      const extraSec = recordDevFocusSegment(t.focusStartedAt, now, loadDevSettings().rolloverHour);
      updated = {
        ...t,
        focusStartedAt: null,
        actualSec: t.actualSec + extraSec,
        updatedAt: now.toISOString(),
      };
    } else {
      for (let i = 0; i < tasks.length; i += 1) {
        if (i !== idx && tasks[i].isFocused) {
          const other = tasks[i];
          const otherExtra = other.focusStartedAt
            ? recordDevFocusSegment(other.focusStartedAt, now, loadDevSettings().rolloverHour)
            : 0;
          tasks[i] = {
            ...other,
            isFocused: false,
            focusStartedAt: null,
            focusState: 'focusing',
            attentionMessage: null,
            actualSec: other.actualSec + otherExtra,
            updatedAt: now.toISOString(),
          };
        }
      }
      updated = {
        ...t,
        focusStartedAt: now.toISOString(),
        focusState: 'focusing',
        attentionMessage: null,
        updatedAt: now.toISOString(),
      };
    }
    tasks[idx] = updated;
    saveDevTasks(tasks);
    return updated;
  },

  async stopFocus(id: string): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('stop_focus', { id });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const t = tasks[idx];
    const now = new Date();
    const extraSec = t.focusStartedAt
      ? recordDevFocusSegment(t.focusStartedAt, now, loadDevSettings().rolloverHour)
      : 0;
    const updated: Task = {
      ...t,
      isFocused: false,
      focusStartedAt: null,
      focusState: 'focusing',
      attentionMessage: null,
      actualSec: t.actualSec + extraSec,
      updatedAt: now.toISOString(),
    };
    tasks[idx] = updated;
    saveDevTasks(tasks);
    return updated;
  },

  async setFocusState(
    id: string,
    focusState: FocusState,
    attentionMessage?: string | null,
  ): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('set_focus_state', {
        id,
        focusState,
        attentionMessage: attentionMessage ?? null,
      });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const t = tasks[idx];
    const now = new Date();
    const extraSec =
      t.focusStartedAt && focusState !== 'focusing'
        ? recordDevFocusSegment(t.focusStartedAt, now, loadDevSettings().rolloverHour)
        : 0;
    const updated: Task = {
      ...t,
      focusState,
      attentionMessage: focusState === 'focusing' ? null : (attentionMessage ?? t.attentionMessage ?? null),
      focusStartedAt:
        focusState === 'focusing'
          ? (t.focusStartedAt ?? now.toISOString())
          : null,
      actualSec: t.actualSec + extraSec,
      updatedAt: now.toISOString(),
    };
    tasks[idx] = updated;
    saveDevTasks(tasks);
    return updated;
  },

  async jumpToSourceWindow(id: string): Promise<string> {
    if (isTauriEnv()) {
      return invokeTauri<string>('jump_to_source_window', { id });
    }
    return 'Preview';
  },

  async softDeleteTask(id: string): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('soft_delete_task', { id });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx !== -1) {
      const now = new Date();
      const extraSec = tasks[idx].focusStartedAt
        ? recordDevFocusSegment(tasks[idx].focusStartedAt, now, loadDevSettings().rolloverHour)
        : 0;
      tasks[idx] = {
        ...tasks[idx],
        deletedAt: now.toISOString(),
        isFocused: false,
        focusStartedAt: null,
        actualSec: tasks[idx].actualSec + extraSec,
      };
      saveDevTasks(tasks);
    }
  },

  async restoreTask(id: string): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('restore_task', { id });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    tasks[idx] = { ...tasks[idx], deletedAt: null, updatedAt: new Date().toISOString() };
    saveDevTasks(tasks);
    return tasks[idx];
  },

  async deferTask(id: string, mode: '+1h' | 'tomorrow', logicalToday: string): Promise<Task> {
    if (isTauriEnv()) {
      return invokeTauri<Task>('defer_task', { id, mode, logicalToday });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    const t = tasks[idx];
    const now = new Date();
    let updated: Task;
    if (mode === '+1h') {
      const baseMs = t.dueAt && Date.parse(t.dueAt) > now.getTime() ? Date.parse(t.dueAt) : now.getTime();
      updated = {
        ...t,
        dueAt: new Date(baseMs + 3_600_000).toISOString(),
        scheduledDate: logicalToday,
        updatedAt: now.toISOString(),
      };
    } else {
      const d = new Date(`${logicalToday}T00:00:00`);
      d.setDate(d.getDate() + 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const shiftOneDay = (iso: string | null): string | null => {
        if (!iso) return null;
        const ms = Date.parse(iso);
        if (Number.isNaN(ms)) return null;
        return new Date(ms + 86_400_000).toISOString();
      };
      const extraSec = t.focusStartedAt
        ? recordDevFocusSegment(t.focusStartedAt, now, loadDevSettings().rolloverHour)
        : 0;
      updated = {
        ...t,
        scheduledDate: `${y}-${m}-${day}`,
        startAt: shiftOneDay(t.startAt),
        dueAt: shiftOneDay(t.dueAt),
        isFocused: false,
        focusStartedAt: null,
        actualSec: t.actualSec + extraSec,
        updatedAt: now.toISOString(),
      };
    }
    tasks[idx] = updated;
    saveDevTasks(tasks);
    return updated;
  },

  async rolloverTasks(
    action: 'move_all' | 'move_to_inbox' | 'abandon_all',
    ids: string[],
    logicalToday: string,
  ): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('rollover_tasks', { action, ids, logicalToday });
    }
    const nowIso = new Date().toISOString();
    const tasks = loadDevTasks().map((t) => {
      if (!ids.includes(t.id) || t.status !== 'pending') return t;
      if (action === 'move_all') {
        return { ...t, scheduledDate: logicalToday, updatedAt: nowIso };
      }
      if (action === 'move_to_inbox') {
        return {
          ...t,
          scheduledDate: '',
          startAt: null,
          dueAt: null,
          isFocused: false,
          focusStartedAt: null,
          updatedAt: nowIso,
        };
      }
      return { ...t, status: 'abandoned' as const, isFocused: false, focusStartedAt: null, updatedAt: nowIso };
    });
    saveDevTasks(tasks);
  },

  async reorderTasks(orderedIds: string[]): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('reorder_tasks', { orderedIds });
    }
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    const tasks = loadDevTasks().map((t) =>
      orderMap.has(t.id) ? { ...t, manualOrder: orderMap.get(t.id)! } : t,
    );
    saveDevTasks(tasks);
  },

  async addSubtask(taskId: string, title: string): Promise<Subtask> {
    if (isTauriEnv()) {
      return invokeTauri<Subtask>('add_subtask', { taskId, title });
    }
    const tasks = loadDevTasks();
    const idx = tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error('Task not found');
    const sub: Subtask = {
      id: crypto.randomUUID(),
      taskId,
      title: title.trim(),
      completed: false,
      sortOrder: tasks[idx].subtasks.length,
      createdAt: new Date().toISOString(),
    };
    tasks[idx].subtasks.push(sub);
    saveDevTasks(tasks);
    return sub;
  },

  async toggleSubtask(subtaskId: string): Promise<void> {
    if (isTauriEnv()) {
      await invokeTauri('toggle_subtask', { subtaskId });
      return;
    }
    const tasks = loadDevTasks();
    let parentTaskId: string | null = null;
    for (const t of tasks) {
      const sub = t.subtasks.find((s) => s.id === subtaskId);
      if (sub) {
        sub.completed = !sub.completed;
        parentTaskId = t.id;
        break;
      }
    }
    saveDevTasks(tasks);

    if (parentTaskId && loadDevSettings().autoCompleteOnSubtasksDone !== false) {
      const parent = tasks.find((t) => t.id === parentTaskId);
      if (parent && parent.subtasks.length > 0) {
        const allDone = parent.subtasks.every((s) => s.completed);
        if (allDone && parent.status === 'pending') {
          await this.toggleComplete(parent.id);
        } else if (!allDone && parent.status === 'completed') {
          await this.toggleComplete(parent.id);
        }
      }
    }
  },

  async renameSubtask(subtaskId: string, title: string): Promise<void> {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (isTauriEnv()) {
      return invokeTauri<void>('rename_subtask', { subtaskId, title: trimmed });
    }
    const tasks = loadDevTasks();
    for (const t of tasks) {
      const sub = t.subtasks.find((s) => s.id === subtaskId);
      if (sub) {
        sub.title = trimmed;
        t.updatedAt = new Date().toISOString();
        break;
      }
    }
    saveDevTasks(tasks);
  },

  async deleteSubtask(subtaskId: string): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('delete_subtask', { subtaskId });
    }
    const tasks = loadDevTasks();
    for (const t of tasks) {
      t.subtasks = t.subtasks.filter((s) => s.id !== subtaskId);
    }
    saveDevTasks(tasks);
  },

  async reorderSubtasks(taskId: string, orderedIds: string[]): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('reorder_subtasks', { taskId, orderedIds });
    }
    const tasks = loadDevTasks();
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const rank = new Map(orderedIds.map((id, i) => [id, i]));
    task.subtasks = [...task.subtasks]
      .sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))
      .map((s, idx) => ({ ...s, sortOrder: idx }));
    task.updatedAt = new Date().toISOString();
    saveDevTasks(tasks);
  },

  async saveSettings(settings: Settings): Promise<Settings> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('save_settings', { settings });
    }
    return saveDevSettings(settings);
  },

  async getAiIntegrationInfo(): Promise<AiIntegrationInfo> {
    if (isTauriEnv()) {
      return invokeTauri<AiIntegrationInfo>('get_ai_integration_info');
    }
    return buildDevAiIntegrationInfo(loadDevSettings());
  },

  async regenerateAiApiToken(): Promise<AiIntegrationInfo> {
    if (isTauriEnv()) {
      return invokeTauri<AiIntegrationInfo>('regenerate_ai_api_token');
    }
    const next = saveDevSettings({
      ...loadDevSettings(),
      aiApiToken: generateDevHexToken(),
    });
    return buildDevAiIntegrationInfo(next);
  },

  async setWindowMode(mode: WindowMode): Promise<string> {
    if (isTauriEnv()) {
      return invokeTauri<string>('set_window_mode', { mode });
    }
    const s = loadDevSettings();
    saveDevSettings({ ...s, windowMode: mode });
    return mode;
  },

  async setDrawerPinned(pinned: boolean): Promise<Settings> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('set_drawer_pinned', { pinned });
    }
    return saveDevSettings({ ...loadDevSettings(), drawerPinned: pinned });
  },

  async setDrawerDockEdge(edge: 'left' | 'right'): Promise<Settings> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('set_drawer_dock_edge', { edge });
    }
    return saveDevSettings({ ...loadDevSettings(), drawerDockEdge: edge });
  },

  async setEarYRatio(yRatio: number): Promise<Settings> {
    const clamped = Math.max(0.12, Math.min(0.88, yRatio));
    if (isTauriEnv()) {
      return invokeTauri<Settings>('set_ear_y_ratio', { yRatio: clamped });
    }
    return saveDevSettings({ ...loadDevSettings(), drawerYRatio: clamped });
  },

  async setEarSurfaceLayout(
    width: number,
    height: number,
    interactive: boolean,
  ): Promise<void> {
    if (isTauriEnv()) {
      await invokeTauri<void>('set_ear_surface_layout', {
        width,
        height,
        interactive,
      });
    }
  },

  async setPanelHeadroom(topExtra: number): Promise<number> {
    if (isTauriEnv()) {
      try {
        return await invokeTauri<number>('set_panel_headroom', { topExtra });
      } catch {
        return 0;
      }
    }
    return 0;
  },

  async setCapsuleLayout(
    topExtra: number,
    bottomExtra: number,
    width?: number,
    baseHeightOverride?: number,
  ): Promise<'top' | 'bottom'> {
    if (isTauriEnv()) {
      const res = await invokeTauri<string>('set_capsule_layout', {
        width: width ?? null,
        topExtra,
        bottomExtra,
        baseHeightOverride: baseHeightOverride ?? null,
      });
      return res === 'bottom' ? 'bottom' : 'top';
    }
    return 'top';
  },

  async toggleQuickCapture(): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('toggle_quick_capture');
    }
  },

  async openQuickCapture(
    context?: Omit<QuickCaptureLaunchContext, 'nonce'>,
  ): Promise<void> {
    try {
      if (
        context &&
        (context.defaultScheduledDate ||
          context.defaultFocusImmediately !== undefined ||
          context.prefillText)
      ) {
        const payload: QuickCaptureLaunchContext = {
          ...context,
          nonce: Date.now(),
        };
        window.localStorage.setItem(QUICK_CAPTURE_CONTEXT_KEY, JSON.stringify(payload));
      } else {
        window.localStorage.removeItem(QUICK_CAPTURE_CONTEXT_KEY);
      }
    } catch {
      // ignore storage errors
    }
    if (isTauriEnv()) {
      return invokeTauri<void>('toggle_quick_capture');
    }
  },

  async hideQuickCapture(): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('hide_quick_capture');
    }
  },

  async setQuickCaptureExpanded(expanded: boolean): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('set_quick_capture_expanded', { expanded });
    }
  },

  async setQuickCaptureHeight(height: number): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('set_quick_capture_height', { height });
    }
  },

  async showReminderPopup(payload: ReminderPopupPayload): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('show_reminder_popup', { payload });
    }
  },

  async getReminderPopup(): Promise<ReminderPopupPayload | null> {
    if (isTauriEnv()) {
      return invokeTauri<ReminderPopupPayload | null>('get_reminder_popup');
    }
    return null;
  },

  async hideReminderPopup(): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('hide_reminder_popup');
    }
  },

  async showCapsulePreview(payload: CapsulePreviewPayload): Promise<CapsulePreviewPayload | null> {
    if (isTauriEnv()) {
      return invokeTauri<CapsulePreviewPayload>('show_capsule_preview', { payload });
    }
    return payload;
  },

  async getCapsulePreviewData(): Promise<CapsulePreviewPayload | null> {
    if (isTauriEnv()) {
      return invokeTauri<CapsulePreviewPayload | null>('get_capsule_preview');
    }
    return null;
  },

  async hideCapsulePreview(): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('hide_capsule_preview');
    }
  },

  async saveReminderPopupPosition(): Promise<Settings | null> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('save_reminder_popup_position');
    }
    return null;
  },

  async handleReminderPopupAction(
    action: 'dismiss' | 'snooze_10m' | 'focus_task' | 'defer_1h',
    payload: ReminderPopupPayload,
    logicalToday: string,
  ): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('handle_reminder_popup_action', {
        action,
        kind: payload.kind,
        id: payload.id,
        taskId: payload.taskId,
        isPreview: payload.isPreview,
        logicalToday,
      });
    }
  },

  async resetPanelSize(): Promise<Settings> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('reset_panel_size');
    }
    const next = { ...loadDevSettings(), panelWidth: null, panelHeight: null };
    return saveDevSettings(next);
  },

  async updateShortcuts(
    quickCapture: string,
    toggleMode: string,
  ): Promise<Settings> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('update_shortcuts', {
        quickCapture,
        toggleMode,
      });
    }
    if (quickCapture === toggleMode) {
      throw new Error('2 个全局快捷键不能重复');
    }
    const next: Settings = {
      ...loadDevSettings(),
      shortcutQuickCapture: quickCapture,
      shortcutToggleMode: toggleMode,
    };
    return saveDevSettings(next);
  },

  async exportToFile(
    format: 'json' | 'md',
    logicalToday: string,
    appearancePrefs?: AppearancePrefs,
  ): Promise<string | null> {
    if (isTauriEnv()) {
      return invokeTauri<string | null>('export_to_file', {
        format,
        logicalToday,
        appearancePrefs: appearancePrefs ?? null,
      });
    }
    const data =
      format === 'md'
        ? `# FloatPlan (${logicalToday})\n`
        : JSON.stringify(
            {
              version: 2,
              exportedAt: new Date().toISOString(),
              settings: loadDevSettings(),
              tasks: loadDevTasks().filter((t) => !t.deletedAt),
              dailyFocusLogs: Object.entries(loadDevDailyFocus()).map(([logicalDate, focusedSec]) => ({
                logicalDate,
                focusedSec,
                updatedAt: new Date().toISOString(),
              })),
              ...(appearancePrefs ? { appearancePrefs } : {}),
            },
            null,
            2,
          );
    const blob = new Blob([data], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FloatPlan-${logicalToday}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    return a.download;
  },

  async saveShareImage(blob: Blob, defaultName: string): Promise<string | null> {
    if (isTauriEnv()) {
      // Route B T2.1: Zero-Base64 Tauri v2 Raw Binary IPC (ArrayBuffer -> InvokeBody::Raw)
      const arrayBuffer = await blob.arrayBuffer();
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        return await invoke<string | null>('save_share_image_raw', arrayBuffer, {
          headers: { 'x-default-name': encodeURIComponent(defaultName) },
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const isUnsupportedRawCmd = /unknown command|not found|expected raw binary|not allowed/i.test(errMsg);
        if (!isUnsupportedRawCmd) {
          throw err;
        }
        // Fallback to raw Vec<u8> command only if an older backend binary lacks save_share_image_raw
        return invokeTauri<string | null>('save_share_image', {
          bytes: Array.from(new Uint8Array(arrayBuffer)),
          defaultName,
        });
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return defaultName;
  },

  async importFromFile(): Promise<number> {
    if (isTauriEnv()) {
      const res = await invokeTauri<number | { tasksImported?: number; appearancePrefs?: unknown }>(
        'import_from_file',
      );
      if (typeof res === 'number') return res;
      if (res && res.appearancePrefs !== undefined) {
        applyImportedAppearancePrefs(res.appearancePrefs);
      }
      return res?.tasksImported ?? 0;
    }
    return new Promise<number>((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(0);
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read backup file'));
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result ?? '{}')) as {
              tasks?: Task[];
              settings?: Settings;
              dailyFocusLogs?: Array<{ logicalDate: string; focusedSec: number }>;
              appearancePrefs?: unknown;
            };
            const existing = loadDevTasks();
            const map = new Map(existing.map((t) => [t.id, t]));
            let count = 0;
            for (const tk of Array.isArray(parsed.tasks) ? parsed.tasks : []) {
              if (!tk?.id || !tk?.title) continue;
              map.set(tk.id, { ...tk, tags: normalizeTagList(tk.tags) });
              count += 1;
            }
            saveDevTasks(Array.from(map.values()));
            if (parsed.settings && typeof parsed.settings === 'object') {
              saveDevSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
            }
            if (Array.isArray(parsed.dailyFocusLogs)) {
              const logs = loadDevDailyFocus();
              for (const row of parsed.dailyFocusLogs) {
                if (row?.logicalDate && typeof row.focusedSec === 'number' && row.focusedSec >= 0) {
                  logs[row.logicalDate] = row.focusedSec;
                }
              }
              try {
                localStorage.setItem(STORAGE_KEY_DAILY_FOCUS, JSON.stringify(logs));
              } catch {
                // ignore quota errors
              }
            }
            if (parsed.appearancePrefs !== undefined) {
              applyImportedAppearancePrefs(parsed.appearancePrefs);
            }
            window.dispatchEvent(new CustomEvent('floatplan-dev-updated'));
            resolve(count);
          } catch (err) {
            reject(err instanceof Error ? err : new Error('Invalid backup JSON'));
          }
        };
        reader.readAsText(file);
      };
      input.click();
    });
  },

  async startWindowDrag(): Promise<void> {
    if (!isTauriEnv()) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().startDragging();
  },

  async finishCapsuleDrag(): Promise<Settings | null> {
    if (isTauriEnv()) {
      return invokeTauri<Settings>('finish_capsule_drag');
    }
    return null;
  },

  async setCapsuleCollapsed(collapsed: boolean, passivePeek = false): Promise<boolean> {
    if (isTauriEnv()) {
      return invokeTauri<boolean>('set_capsule_collapsed', { collapsed, passivePeek });
    }
    return collapsed;
  },

  async readClipboardText(): Promise<string> {
    if (isTauriEnv()) {
      try {
        return await invokeTauri<string>('read_clipboard_text');
      } catch {
        // Fallback below
      }
    }
    try {
      if (navigator?.clipboard?.readText) {
        return await navigator.clipboard.readText();
      }
    } catch {
      // Clipboard read denied or unavailable
    }
    return '';
  },

  async openExternalUrl(url: string): Promise<void> {
    if (isTauriEnv()) {
      return invokeTauri<void>('open_external_url', { url });
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async quitApp(): Promise<void> {
    if (isTauriEnv()) {
      await invokeTauri<void>('quit_app');
      return;
    }
    window.close();
  },

  getDefaultLogicalToday(): string {
    return getLogicalDateString(new Date(), 4);
  },
};

export const api: typeof rawApi = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const val = Reflect.get(target, prop, receiver);
    if (typeof prop === 'string' && TASK_MUTATION_METHODS.has(prop) && typeof val === 'function') {
      return async (...args: unknown[]) => {
        const res = await (val as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        notifyTasksMutated();
        return res;
      };
    }
    return val;
  },
});
