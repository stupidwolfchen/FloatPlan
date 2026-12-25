import { api, isTauriEnv } from './api';
import { saveAppearancePrefs } from './appearance';
import { markOnboardingSeeded } from './onboarding';
import type { Task } from '../types';

export interface VerifyConfig {
  active: boolean;
  suite: string;
  outDir: string;
  platform: string;
  fixedDate: string;
  dataDir: string;
}

interface VerifyDbDiagnostics {
  journalMode: string;
  indexes: string[];
  taskCount: number;
  subtaskCount: number;
  dailyFocusCount: number;
}

interface VerifyWindowGeometry {
  label: string;
  visible: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  logicalWidth: number;
  logicalHeight: number;
  scaleFactor: number;
}

interface VerifyCaptureResult {
  sceneId: string;
  windowLabel: string;
  file: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
  bytes: number;
}

interface PanelBootstrapFull {
  kind: 'full';
  stateRev: number;
}

interface PanelBootstrapUnchanged {
  kind: 'unchanged';
  stateRev: number;
}

type PanelBootstrapResult = PanelBootstrapFull | PanelBootstrapUnchanged;

interface CapsuleEngineStatus {
  requestedMode: string;
  activeMode: string;
  fallbackReason?: string | null;
  tokensVersion: string;
}

interface AssertionRecord {
  name: string;
  passed: boolean;
  detail: string;
}

interface WebGlReport {
  sceneId: string;
  hasCanvas: boolean;
  webglReady: boolean;
  hasFallback: boolean;
  renderer: string | null;
}

interface VerifyPhaseReport {
  suite: string;
  platform: string;
  fixedDate: string;
  startedAt: string;
  finishedAt: string;
  passed: boolean;
  assertions: AssertionRecord[];
  errors: string[];
  webgl: WebGlReport[];
  captures: VerifyCaptureResult[];
  dbDiagnostics?: VerifyDbDiagnostics;
  capsuleEngineStatus?: CapsuleEngineStatus;
  persistTaskId?: string;
}

const REQUIRED_ROUTE_B_INDEXES = [
  'idx_tasks_active_sched',
  'idx_tasks_status_sched',
  'idx_subtasks_task_order',
  'idx_daily_focus_date_sec',
];

const PERSIST_TASK_TITLE = '[VERIFY] Cold-Restart Persistence Task';
const PERSIST_SUBTASK_1 = 'Subtask Alpha (done)';
const PERSIST_SUBTASK_2 = 'Subtask Beta (pending)';

const capturedErrors: string[] = [];
let errorHooksInstalled = false;

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitForFrames(count = 3): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      // Guard against macOS WKWebView throttling requestAnimationFrame when occluded
      const fallbackTimer = window.setTimeout(done, 120);
      window.requestAnimationFrame(() => {
        window.clearTimeout(fallbackTimer);
        done();
      });
    });
  }
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 8000,
  intervalMs = 100,
): Promise<boolean> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (predicate()) return true;
    await sleep(intervalMs);
  }
  return predicate();
}

function installGlobalErrorCollectors(): void {
  if (errorHooksInstalled || typeof window === 'undefined') return;
  errorHooksInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.error?.stack || event.message || String(event.error || 'Unknown window error');
    capturedErrors.push(`[window.error] ${msg}`);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error
      ? event.reason.stack || event.reason.message
      : String(event.reason);
    capturedErrors.push(`[unhandledrejection] ${reason}`);
  });

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const rendered = args
      .map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a)))
      .join(' ');
    capturedErrors.push(`[console.error] ${rendered}`);
    origConsoleError(...args);
  };
}

function installFrozenClock(fixedDate: string): void {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fixedDate);
  const year = match ? Number(match[1]) : 2026;
  const month = match ? Number(match[2]) - 1 : 11;
  const day = match ? Number(match[3]) : 25;
  const OriginalDate = globalThis.Date;
  const fixedMs = new OriginalDate(year, month, day, 10, 30, 0, 0).getTime();

  class FrozenDate extends OriginalDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixedMs);
      } else if (args.length === 1) {
        super(args[0] as string | number | Date);
      } else {
        super(
          args[0] as number,
          args[1] as number,
          (args[2] as number | undefined) ?? 1,
          (args[3] as number | undefined) ?? 0,
          (args[4] as number | undefined) ?? 0,
          (args[5] as number | undefined) ?? 0,
          (args[6] as number | undefined) ?? 0,
        );
      }
    }

    static override now(): number {
      return fixedMs;
    }
  }

  Object.setPrototypeOf(FrozenDate, OriginalDate);
  globalThis.Date = FrozenDate as DateConstructor;
}

function injectDeterministicFreezeStyle(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('fp-verify-freeze-style')) return;
  const style = document.createElement('style');
  style.id = 'fp-verify-freeze-style';
  style.textContent = `
    *, *::before, *::after {
      animation-duration: 0.001s !important;
      animation-delay: 0s !important;
      transition-duration: 0.001s !important;
      transition-delay: 0s !important;
      caret-color: transparent !important;
    }
  `;
  document.head.appendChild(style);
}

function probeWebGlRenderer(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const webgl = gl as WebGLRenderingContext;
    const ext = webgl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      return String(webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    }
    return String(webgl.getParameter(webgl.RENDERER));
  } catch {
    return null;
  }
}

function inspectCapsuleWebGl(sceneId: string, renderer: string | null): WebGlReport {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="liquid-capsule-canvas"]');
  const fallback = document.querySelector<HTMLElement>('[data-testid="liquid-capsule-fallback"]');
  return {
    sceneId,
    hasCanvas: Boolean(canvas),
    webglReady: canvas?.dataset.webglReady === 'true',
    hasFallback: Boolean(fallback),
    renderer,
  };
}

function resetDeterministicLocalStorage(): void {
  try {
    localStorage.clear();
  } catch {
    // ignore storage errors
  }
  markOnboardingSeeded();
  saveAppearancePrefs({
    preset: 'celadon',
    mode: 'light',
    reduceMotion: false,
    petMode: 'off',
    capsuleAutoCarousel: false,
    capsuleTiltEnabled: false,
    capsuleSoundReactive: false,
  });
}

function makeAssertor(assertions: AssertionRecord[]) {
  return (name: string, passed: boolean, detail: string) => {
    assertions.push({ name, passed, detail });
  };
}

async function clickPrimaryTab(tabId: 'tasks' | 'calendar' | 'trajectory' | 'settings'): Promise<boolean> {
  const found = await waitForCondition(() => {
    return Boolean(document.querySelector<HTMLButtonElement>(`button[role="tab"][data-tab-id="${tabId}"]`));
  }, 6000);
  if (!found) return false;
  const btn = document.querySelector<HTMLButtonElement>(`button[role="tab"][data-tab-id="${tabId}"]`);
  if (!btn) return false;
  btn.click();
  await waitForCondition(() => btn.getAttribute('aria-selected') === 'true', 3000);
  await waitForFrames(4);
  await sleep(320);
  return btn.getAttribute('aria-selected') === 'true';
}

async function ensureDeterministicSeedTasks(fixedDate: string): Promise<Task[]> {
  const snap = await api.getSnapshot(fixedDate);
  if (snap.todayTasks.length > 0) {
    for (const existing of snap.todayTasks) {
      await api.softDeleteTask(existing.id);
    }
  }

  const t1 = await api.createTask({
    title: 'Finalize v0.3 capsule optics benchmark',
    priority: 'P0',
    estimatedMin: 45,
    scheduledDate: fixedDate,
    notes: 'Verify WKWebView and WebView2 rendering parity',
  });
  await api.addSubtask(t1.id, 'Capture 10 deterministic desktop scenes');
  await api.addSubtask(t1.id, 'Verify SQLite WAL cold-restart recovery');

  const t2 = await api.createTask({
    title: 'Review Route B dual-plane hot store PR',
    priority: 'P1',
    estimatedMin: 30,
    scheduledDate: fixedDate,
    notes: 'Confirm zero-Base64 IPC and covering indexes',
  });

  const t3 = await api.createTask({
    title: 'Prepare release notes for v0.2.0',
    priority: 'P2',
    estimatedMin: 20,
    scheduledDate: fixedDate,
  });

  await sleep(450);
  return [t1, t2, t3];
}

async function runPhase1(config: VerifyConfig): Promise<VerifyPhaseReport> {
  const startedAt = new Date().toISOString();
  const assertions: AssertionRecord[] = [];
  const webgl: WebGlReport[] = [];
  const captures: VerifyCaptureResult[] = [];
  const assert = makeAssertor(assertions);

  let dbDiagnostics: VerifyDbDiagnostics | undefined;
  let capsuleEngineStatus: CapsuleEngineStatus | undefined;
  let persistTaskId: string | undefined;

  const glRenderer = probeWebGlRenderer();

  try {
    // Wait for main panel hydration
    const hydrated = await waitForCondition(
      () => Boolean(document.querySelector('[role="tablist"]')),
      12000,
    );
    assert('panel-hydrated', hydrated, hydrated ? 'MainPanel tablist mounted' : 'Timed out waiting for MainPanel');

    // Normalize settings to deterministic English + panel mode
    const initialSnap = await api.getSnapshot(config.fixedDate);
    await api.saveSettings({
      ...initialSnap.settings,
      language: 'en',
      windowMode: 'panel',
      opacity: 0.94,
      capsuleOpacity: 0.88,
      capsuleSize: 'standard',
      capsuleDockEdge: 'none',
      capsuleAutoHide: false,
      capsuleEdgePeek: false,
      showCapsuleTimer: false,
      soundEnabled: false,
      remindersMuted: true,
    });
    await api.setWindowMode('panel');
    await sleep(400);

    // Seed clean deterministic tasks
    const [seedTask1] = await ensureDeterministicSeedTasks(config.fixedDate);
    assert('seed-tasks-created', Boolean(seedTask1?.id), `Primary seed task id=${seedTask1?.id ?? 'none'}`);

    // Position panel cleanly inside safe work area (fits 1024x768 without Dock/Taskbar overlap)
    const panelGeom = await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
      windowLabel: 'main',
      logicalX: 64,
      logicalY: 44,
      logicalWidth: 520,
      logicalHeight: 650,
    });
    assert(
      'panel-window-geometry',
      panelGeom.visible && panelGeom.logicalWidth >= 440 && panelGeom.logicalHeight >= 540,
      `visible=${panelGeom.visible} logical=${panelGeom.logicalWidth}x${panelGeom.logicalHeight} scale=${panelGeom.scaleFactor}`,
    );

    const captureScene = async (windowLabel: string, sceneId: string) => {
      await waitForFrames(4);
      await sleep(350);
      const res = await invokeTauri<VerifyCaptureResult>('verify_capture_window', {
        windowLabel,
        sceneId,
        outDir: config.outDir,
      });
      captures.push(res);
      assert(`capture-${sceneId}`, res.bytes > 0, `${res.file} (${res.width}x${res.height}, ${res.bytes}B)`);
      return res;
    };

    // Scene 01: Panel Tasks (Light - celadon)
    saveAppearancePrefs({ preset: 'celadon', mode: 'light', reduceMotion: false, petMode: 'off' });
    const tabTasksOk = await clickPrimaryTab('tasks');
    assert('tab-tasks-selected', tabTasksOk, 'Switched to tasks tab');
    await captureScene('main', '01-panel-tasks-light');

    // Scene 02: Panel Calendar (Light)
    const tabCalOk = await clickPrimaryTab('calendar');
    assert('tab-calendar-selected', tabCalOk, 'Switched to calendar tab');
    await captureScene('main', '02-panel-calendar-light');

    // Scene 03: Panel Journey (Light)
    const tabJourneyOk = await clickPrimaryTab('trajectory');
    assert('tab-journey-selected', tabJourneyOk, 'Switched to trajectory/journey tab');
    await captureScene('main', '03-panel-journey-light');

    // Scene 04: Panel Settings (Light)
    const tabSettingsOk = await clickPrimaryTab('settings');
    assert('tab-settings-selected', tabSettingsOk, 'Switched to settings tab');
    await captureScene('main', '04-panel-settings-light');

    // Return to Tasks tab before switching to Capsule
    await clickPrimaryTab('tasks');

    // Scene 05: Capsule Idle (Light)
    await api.setWindowMode('capsule');
    const capsuleMounted = await waitForCondition(
      () =>
        Boolean(
          document.querySelector('[data-testid="liquid-capsule-canvas"]') ||
            document.querySelector('[data-testid="liquid-capsule-fallback"]'),
        ),
      8000,
    );
    assert('capsule-mounted-light', capsuleMounted, 'FocusCapsule rendered');
    await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
      windowLabel: 'main',
      logicalX: 120,
      logicalY: 120,
      logicalWidth: null,
      logicalHeight: null,
    });
    await waitForFrames(5);
    await sleep(450);
    const glLight = inspectCapsuleWebGl('05-capsule-idle-light', glRenderer);
    webgl.push(glLight);
    assert(
      'webgl-or-fallback-light',
      glLight.webglReady || glLight.hasFallback,
      `webglReady=${glLight.webglReady} hasFallback=${glLight.hasFallback} renderer=${glLight.renderer ?? 'none'}`,
    );
    await captureScene('main', '05-capsule-idle-light');

    // Scene 06: Capsule Focus Active (Light)
    await api.toggleFocus(seedTask1.id);
    await sleep(550);
    await captureScene('main', '06-capsule-focus-light');

    // Stop focus on seed task before collapsing
    await api.stopFocus(seedTask1.id);
    await sleep(300);

    // Scene 07: Capsule Collapsed (Edge-docked strip)
    await api.setCapsuleCollapsed(true, false);
    await sleep(500);
    const collapsedGeom = await invokeTauri<VerifyWindowGeometry>('verify_get_window_geometry', {
      windowLabel: 'main',
    });
    const isCollapsedSmall =
      collapsedGeom.visible &&
      ((collapsedGeom.logicalWidth <= 48 && collapsedGeom.logicalHeight <= 140) ||
        (collapsedGeom.logicalWidth <= 180 && collapsedGeom.logicalHeight <= 48));
    assert(
      'capsule-collapsed-geometry',
      isCollapsedSmall,
      `collapsed logical=${collapsedGeom.logicalWidth}x${collapsedGeom.logicalHeight}`,
    );
    await captureScene('main', '07-capsule-collapsed-light');

    // Uncollapse capsule
    await api.setCapsuleCollapsed(false, false);
    await sleep(350);

    // Scene 08: Panel Tasks (Dark - neon)
    saveAppearancePrefs({ preset: 'neon', mode: 'dark', reduceMotion: false, petMode: 'off' });
    await api.setWindowMode('panel');
    await waitForCondition(() => Boolean(document.querySelector('[role="tablist"]')), 8000);
    await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
      windowLabel: 'main',
      logicalX: 64,
      logicalY: 44,
      logicalWidth: 520,
      logicalHeight: 650,
    });
    await clickPrimaryTab('tasks');
    await captureScene('main', '08-panel-tasks-dark');

    // Scene 09: Capsule Idle (Dark - neon)
    await api.setWindowMode('capsule');
    await waitForCondition(
      () =>
        Boolean(
          document.querySelector('[data-testid="liquid-capsule-canvas"]') ||
            document.querySelector('[data-testid="liquid-capsule-fallback"]'),
        ),
      8000,
    );
    await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
      windowLabel: 'main',
      logicalX: 120,
      logicalY: 120,
      logicalWidth: null,
      logicalHeight: null,
    });
    await waitForFrames(5);
    await sleep(450);
    const glDark = inspectCapsuleWebGl('09-capsule-idle-dark', glRenderer);
    webgl.push(glDark);
    assert(
      'webgl-or-fallback-dark',
      glDark.webglReady || glDark.hasFallback,
      `webglReady=${glDark.webglReady} hasFallback=${glDark.hasFallback} renderer=${glDark.renderer ?? 'none'}`,
    );
    await captureScene('main', '09-capsule-idle-dark');

    // Scene 10: Quick Capture Secondary Window (Light)
    saveAppearancePrefs({ preset: 'celadon', mode: 'light', reduceMotion: false, petMode: 'off' });
    await api.setWindowMode('panel');
    await waitForCondition(() => Boolean(document.querySelector('[role="tablist"]')), 8000);
    await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
      windowLabel: 'main',
      logicalX: 64,
      logicalY: 44,
      logicalWidth: 520,
      logicalHeight: 650,
    });
    await api.toggleQuickCapture();
    let qcGeom: VerifyWindowGeometry | null = null;
    let qcLastDetail = 'not found';
    for (let attempt = 0; attempt < 25; attempt += 1) {
      await sleep(200);
      try {
        const g = await invokeTauri<VerifyWindowGeometry>('verify_get_window_geometry', {
          windowLabel: 'quick-capture',
        });
        qcLastDetail = `visible=${g.visible} logical=${g.logicalWidth}x${g.logicalHeight}`;
        if (g.visible && g.logicalWidth >= 300) {
          qcGeom = g;
          break;
        }
      } catch (err) {
        qcLastDetail = String(err);
      }
    }
    assert(
      'quick-capture-window-open',
      Boolean(qcGeom && qcGeom.visible && qcGeom.logicalWidth >= 400 && qcGeom.logicalHeight >= 140),
      qcGeom
        ? `visible=${qcGeom.visible} logical=${qcGeom.logicalWidth}x${qcGeom.logicalHeight}`
        : `quick-capture window did not become visible (${qcLastDetail})`,
    );
    if (qcGeom) {
      await invokeTauri<VerifyWindowGeometry>('verify_prepare_window', {
        windowLabel: 'quick-capture',
        logicalX: 160,
        logicalY: 160,
        logicalWidth: null,
        logicalHeight: null,
      });
      await sleep(600);
      await captureScene('quick-capture', '10-quick-capture-light');
    }
    await api.hideQuickCapture();
    await sleep(250);

    // Route B Core Assertions
    const bootFull = await invokeTauri<PanelBootstrapResult>('get_panel_bootstrap', {
      logicalToday: config.fixedDate,
      sinceRev: null,
    });
    const bootUnchanged = await invokeTauri<PanelBootstrapResult>('get_panel_bootstrap', {
      logicalToday: config.fixedDate,
      sinceRev: bootFull.stateRev,
    });
    assert(
      'route-b-bootstrap-short-circuit',
      bootFull.kind === 'full' && bootUnchanged.kind === 'unchanged' && bootFull.stateRev === bootUnchanged.stateRev,
      `first=${bootFull.kind}(rev=${bootFull.stateRev}), second=${bootUnchanged.kind}(rev=${bootUnchanged.stateRev})`,
    );

    capsuleEngineStatus = await invokeTauri<CapsuleEngineStatus>('get_capsule_engine_status');
    assert(
      'route-b-capsule-engine-status',
      (capsuleEngineStatus.activeMode === 'webview' || capsuleEngineStatus.activeMode === 'native') &&
        Boolean(capsuleEngineStatus.tokensVersion),
      `requested=${capsuleEngineStatus.requestedMode} active=${capsuleEngineStatus.activeMode} tokens=${capsuleEngineStatus.tokensVersion}`,
    );

    dbDiagnostics = await invokeTauri<VerifyDbDiagnostics>('verify_get_db_diagnostics');
    const missingIndexes = REQUIRED_ROUTE_B_INDEXES.filter((idx) => !dbDiagnostics!.indexes.includes(idx));
    assert(
      'route-b-sqlite-wal-and-indexes',
      dbDiagnostics.journalMode.toLowerCase() === 'wal' && missingIndexes.length === 0,
      `journal=${dbDiagnostics.journalMode} missingIndexes=[${missingIndexes.join(', ')}]`,
    );

    // Phase 1 Business Write + Focus Persistence Setup (for Phase 2 Cold Restart)
    const persistTask = await api.createTask({
      title: PERSIST_TASK_TITLE,
      priority: 'P0',
      estimatedMin: 30,
      scheduledDate: config.fixedDate,
      notes: 'Created in Phase 1 to verify SQLite cold-restart persistence',
    });
    persistTaskId = persistTask.id;

    const sub1 = await api.addSubtask(persistTask.id, PERSIST_SUBTASK_1);
    await api.addSubtask(persistTask.id, PERSIST_SUBTASK_2);
    await api.toggleSubtask(sub1.id);

    await api.toggleFocus(persistTask.id);
    await sleep(2300);
    await api.stopFocus(persistTask.id);
    await api.setTaskCompleted(persistTask.id, true);
    await sleep(350);

    const postWriteSnap = await api.getSnapshot(config.fixedDate);
    const verifiedTask = postWriteSnap.todayTasks.find((t) => t.id === persistTask.id);
    const sub1After = verifiedTask?.subtasks.find((s) => s.title === PERSIST_SUBTASK_1);
    const sub2After = verifiedTask?.subtasks.find((s) => s.title === PERSIST_SUBTASK_2);
    assert(
      'phase1-business-write-state',
      Boolean(
        verifiedTask &&
          verifiedTask.status === 'completed' &&
          verifiedTask.actualSec >= 1 &&
          verifiedTask.subtasks.length === 2 &&
          sub1After?.completed === true &&
          sub2After?.completed === false,
      ),
      verifiedTask
        ? `status=${verifiedTask.status} actualSec=${verifiedTask.actualSec} subtasks=${verifiedTask.subtasks.length} sub1=${sub1After?.completed} sub2=${sub2After?.completed}`
        : 'Persist task not found after write',
    );

    dbDiagnostics = await invokeTauri<VerifyDbDiagnostics>('verify_get_db_diagnostics');
    assert(
      'phase1-sqlite-focus-logged',
      dbDiagnostics.dailyFocusCount >= 1,
      `tasks=${dbDiagnostics.taskCount} subtasks=${dbDiagnostics.subtaskCount} dailyFocusRows=${dbDiagnostics.dailyFocusCount}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    capturedErrors.push(`[phase1-exception] ${msg}`);
    assert('phase1-no-uncaught-exception', false, msg);
  }

  assert(
    'zero-runtime-console-errors',
    capturedErrors.length === 0,
    capturedErrors.length === 0 ? '0 errors' : `${capturedErrors.length} error(s): ${capturedErrors[0]}`,
  );

  const passed = assertions.every((a) => a.passed) && capturedErrors.length === 0;
  return {
    suite: 'phase1',
    platform: config.platform,
    fixedDate: config.fixedDate,
    startedAt,
    finishedAt: new Date().toISOString(),
    passed,
    assertions,
    errors: [...capturedErrors],
    webgl,
    captures,
    dbDiagnostics,
    capsuleEngineStatus,
    persistTaskId,
  };
}

async function runPhase2(config: VerifyConfig): Promise<VerifyPhaseReport> {
  const startedAt = new Date().toISOString();
  const assertions: AssertionRecord[] = [];
  const assert = makeAssertor(assertions);
  let dbDiagnostics: VerifyDbDiagnostics | undefined;
  let persistTaskId: string | undefined;

  try {
    const hydrated = await waitForCondition(
      () => Boolean(document.querySelector('[role="tablist"]')),
      12000,
    );
    assert('phase2-panel-hydrated', hydrated, hydrated ? 'MainPanel hydrated after cold restart' : 'Timeout waiting for MainPanel');

    // Read Phase 1 report to correlate persistTaskId
    const phase1Raw = await invokeTauri<string | null>('verify_read_report', {
      outDir: config.outDir,
      fileName: 'verify-phase1.json',
    });
    if (phase1Raw) {
      const parsed = JSON.parse(phase1Raw) as Partial<VerifyPhaseReport>;
      persistTaskId = parsed.persistTaskId;
    }

    dbDiagnostics = await invokeTauri<VerifyDbDiagnostics>('verify_get_db_diagnostics');
    const missingIndexes = REQUIRED_ROUTE_B_INDEXES.filter((idx) => !dbDiagnostics!.indexes.includes(idx));
    assert(
      'phase2-sqlite-wal-and-indexes',
      dbDiagnostics.journalMode.toLowerCase() === 'wal' && missingIndexes.length === 0 && dbDiagnostics.dailyFocusCount >= 1,
      `journal=${dbDiagnostics.journalMode} missing=[${missingIndexes.join(', ')}] dailyFocusRows=${dbDiagnostics.dailyFocusCount}`,
    );

    const snap = await api.getSnapshot(config.fixedDate);
    const recovered = snap.todayTasks.find(
      (t) => (persistTaskId && t.id === persistTaskId) || t.title === PERSIST_TASK_TITLE,
    );
    const sub1 = recovered?.subtasks.find((s) => s.title === PERSIST_SUBTASK_1);
    const sub2 = recovered?.subtasks.find((s) => s.title === PERSIST_SUBTASK_2);

    assert(
      'phase2-task-recovered',
      Boolean(recovered && recovered.status === 'completed'),
      recovered ? `id=${recovered.id} status=${recovered.status}` : 'Persist task missing after cold restart',
    );
    assert(
      'phase2-subtasks-recovered',
      Boolean(recovered && recovered.subtasks.length === 2 && sub1?.completed === true && sub2?.completed === false),
      recovered
        ? `count=${recovered.subtasks.length} sub1=${sub1?.completed} sub2=${sub2?.completed}`
        : 'No task to check subtasks',
    );
    assert(
      'phase2-focus-seconds-recovered',
      Boolean(recovered && recovered.actualSec >= 1),
      recovered ? `actualSec=${recovered.actualSec}` : 'No task to check actualSec',
    );

    // Ensure settings persisted across cold restart
    assert(
      'phase2-settings-recovered',
      snap.settings.language === 'en' && snap.settings.windowMode === 'panel',
      `language=${snap.settings.language} windowMode=${snap.settings.windowMode}`,
    );

    await waitForFrames(3);
    await sleep(250);
  } catch (err) {
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    capturedErrors.push(`[phase2-exception] ${msg}`);
    assert('phase2-no-uncaught-exception', false, msg);
  }

  assert(
    'phase2-zero-runtime-console-errors',
    capturedErrors.length === 0,
    capturedErrors.length === 0 ? '0 errors' : `${capturedErrors.length} error(s): ${capturedErrors[0]}`,
  );

  const passed = assertions.every((a) => a.passed) && capturedErrors.length === 0;
  return {
    suite: 'phase2',
    platform: config.platform,
    fixedDate: config.fixedDate,
    startedAt,
    finishedAt: new Date().toISOString(),
    passed,
    assertions,
    errors: [...capturedErrors],
    webgl: [],
    captures: [],
    dbDiagnostics,
    persistTaskId,
  };
}

/**
 * Probes whether the binary was built with `--features verify-harness` and
 * launched with `FLOATPLAN_VERIFY_SUITE=phase1|phase2`.
 * In normal production builds, `verify_get_config` does not exist and this
 * resolves immediately as a no-op.
 */
export async function bootstrapVerifyHarness(): Promise<void> {
  if (!isTauriEnv()) return;

  let config: VerifyConfig;
  try {
    config = await invokeTauri<VerifyConfig>('verify_get_config');
  } catch {
    return;
  }

  if (!config || !config.active) return;

  installGlobalErrorCollectors();
  installFrozenClock(config.fixedDate);
  injectDeterministicFreezeStyle();

  const viewParam = new URLSearchParams(window.location.search).get('view');
  // Secondary windows (e.g. quick-capture) inherit deterministic clock & style only
  if (viewParam) {
    return;
  }

  if (config.suite === 'phase1') {
    resetDeterministicLocalStorage();
  } else {
    markOnboardingSeeded();
  }

  // Schedule verification orchestration after React mounts
  window.setTimeout(() => {
    void (async () => {
      const report =
        config.suite === 'phase2'
          ? await runPhase2(config)
          : await runPhase1(config);

      const reportFile = config.suite === 'phase2' ? 'verify-phase2.json' : 'verify-phase1.json';
      try {
        await invokeTauri<string>('verify_write_report', {
          outDir: config.outDir,
          fileName: reportFile,
          content: JSON.stringify(report, null, 2),
        });
      } catch (writeErr) {
        console.error('Failed to write verify report:', writeErr);
      }

      try {
        await invokeTauri<void>('verify_exit', {
          exitCode: report.passed ? 0 : 1,
        });
      } catch {
        // fallback if exit command fails
      }
    })();
  }, 1200);
}
