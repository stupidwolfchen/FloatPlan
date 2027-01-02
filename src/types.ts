export type Priority = 'P0' | 'P1' | 'P2' | 'P3';

export type RecurrenceRule =
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | `every:${number}d`;

export type TaskStatus = 'pending' | 'completed' | 'abandoned';

export type SortMode = 'smart' | 'manual';

export type WindowMode = 'ear' | 'panel' | 'capsule';

export type DrawerDockEdge = 'left' | 'right';

export type AppLanguage = 'auto' | 'zh-CN' | 'en';

export type CapsuleSize = 'compact' | 'standard' | 'large';

export type CapsuleDockEdge = 'none' | 'left' | 'right' | 'top';

export type FocusState = 'focusing' | 'waiting' | 'needs_attention';

export type ReminderPosition =
  | 'top-right'
  | 'top-left'
  | 'top-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'custom';

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  priority: Priority;
  estimatedMin: number | null;
  startAt: string | null;
  dueAt: string | null;
  notes?: string | null;
  tags?: string[];
  scheduledDate: string;
  recurrence?: RecurrenceRule | null;
  status: TaskStatus;
  isFocused: boolean;
  focusStartedAt: string | null;
  focusState?: FocusState;
  attentionMessage?: string | null;
  sourceApp?: string | null;
  sourceBundleId?: string | null;
  sourceWindowTitle?: string | null;
  sourcePid?: number | null;
  sourceCwd?: string | null;
  actualSec: number;
  manualOrder: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deletedAt: string | null;
  subtasks: Subtask[];
}

export interface QuietTimeRange {
  startTime: string;
  endTime: string;
}

export interface PeriodicReminder {
  id: string;
  title: string;
  intervalMin: number;
  startTime: string;
  endTime: string;
  weekdaysOnly: boolean;
  enabled: boolean;
  quietRanges?: QuietTimeRange[];
}

export interface Settings {
  opacity: number;
  dailyCapacityMin: number;
  rolloverHour: number;
  sortMode: SortMode;
  showCapsuleTimer: boolean;
  soundEnabled: boolean;
  autostartEnabled: boolean;
  windowMode: WindowMode;
  periodicReminders: PeriodicReminder[];
  shortcutQuickCapture: string;
  shortcutToggleMode: string;
  drawerDockEdge?: DrawerDockEdge;
  drawerYRatio?: number;
  drawerCustomHeight?: number | null;
  drawerPinned?: boolean;
  drawerHoverOpen?: boolean;
  earFocusStripPinned?: boolean;
  remindersMuted: boolean;
  remindersMutedUntil: string | null;
  panelX: number | null;
  panelY: number | null;
  panelWidth: number | null;
  panelHeight: number | null;
  capsuleX: number | null;
  capsuleY: number | null;
  capsuleOpacity: number;
  capsuleSize: CapsuleSize;
  capsuleShowOverFullscreen: boolean;
  capsuleAutoHide?: boolean;
  capsuleEdgePeek?: boolean;
  capsuleEdgePeekIntervalMin?: number;
  capsuleDockEdge?: CapsuleDockEdge;
  reminderPosition: ReminderPosition;
  reminderX: number | null;
  reminderY: number | null;
  language: AppLanguage;
  respectCnHolidays?: boolean;
  aiApiEnabled: boolean;
  aiApiPort: number;
  aiApiToken: string;
  autoCompleteOnSubtasksDone: boolean;
}

export interface AiIntegrationInfo {
  enabled: boolean;
  running: boolean;
  host: string;
  port: number;
  baseUrl: string;
  token: string;
  binaryPath: string;
  mcpConfigJson: string;
  cliExample: string;
  curlExample: string;
}

export interface BackupStatus {
  dbOk: boolean;
  dbPath: string;
  lastBackupAt: string | null;
  backupCount: number;
}

export interface AppSnapshot {
  logicalToday: string;
  todayTasks: Task[];
  inboxTasks?: Task[];
  rolloverTasks: Task[];
  upcomingTasks: Task[];
  todayFocusedSec: number;
  settings: Settings;
  backupStatus: BackupStatus;
}

export interface CreateTaskInput {
  title: string;
  priority?: Priority;
  estimatedMin?: number | null;
  startAt?: string | null;
  dueAt?: string | null;
  notes?: string | null;
  tags?: string[];
  scheduledDate: string;
  recurrence?: RecurrenceRule | null;
  sourceApp?: string | null;
}

export interface UpdateTaskInput {
  id: string;
  title?: string;
  priority?: Priority;
  estimatedMin?: number | null;
  startAt?: string | null;
  dueAt?: string | null;
  notes?: string | null;
  tags?: string[];
  scheduledDate?: string;
  recurrence?: RecurrenceRule | null;
}

export interface CapsulePreviewPayload {
  kind: 'size' | 'edge_peek';
  capsuleSize: CapsuleSize;
  dockEdge: CapsuleDockEdge;
  opacity: number;
  locale?: string;
  runId: number;
}

export interface ReminderPopupPayload {
  kind: 'periodic' | 'task';
  id: string;
  title: string;
  subtitle: string;
  taskId: string | null;
  isPreview: boolean;
  dockEdge?: CapsuleDockEdge;
}

export interface ReminderPopupActionEvent {
  action: 'dismiss' | 'snooze_10m' | 'focus_task' | 'defer_1h';
  kind: 'periodic' | 'task';
  id: string;
  taskId: string | null;
  isPreview: boolean;
}

export interface InlineTaskAlert {
  id: string;
  taskId: string | null;
  title: string;
  subtitle: string;
  isPreview?: boolean;
}

export type AiActivityKind =
  | 'created'
  | 'updated'
  | 'completed'
  | 'subtask_added'
  | 'waiting'
  | 'needs_attention';

export interface AiActivityEvent {
  id: string;
  kind: AiActivityKind;
  taskId: string | null;
  title: string;
  sourceApp?: string | null;
  detail?: string | null;
  timestamp: number;
}
