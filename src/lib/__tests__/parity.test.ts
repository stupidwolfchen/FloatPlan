import { describe, expect, it } from 'vitest';
import { BUILD_INFO } from '../buildInfo';
import { buildParityDemoAiSessions, buildParityDemoTasks } from '../demoSeed';
import { getPlatformCapabilities, getPlatformOs, isDesktopRuntime } from '../platform';

describe('Tauri/Web parity modules (#92)', () => {
  it('exposes build version and commit stamp', () => {
    expect(BUILD_INFO.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(BUILD_INFO.commit.length).toBeGreaterThan(0);
    expect(BUILD_INFO.label).toBe(`v${BUILD_INFO.version} (${BUILD_INFO.commit})`);
  });

  it('reports consistent web runtime capabilities when Tauri internals are absent', () => {
    expect(isDesktopRuntime()).toBe(false);
    const caps = getPlatformCapabilities();
    expect(caps.isDesktop).toBe(false);
    expect(caps.globalShortcuts).toBe(false);
    expect(caps.clickThrough).toBe(false);
    expect(caps.edgeDocking).toBe(false);
    expect(caps.alwaysOnTop).toBe(false);
    expect(getPlatformOs()).toBe('web');
  });

  it('builds deterministic parity demo tasks and AI sessions', () => {
    const tasks = buildParityDemoTasks('2026-04-19');
    expect(tasks).toHaveLength(3);
    expect(tasks[0].isFocused).toBe(true);
    expect(tasks[0].scheduledDate).toBe('2026-04-19');
    expect(tasks[0].subtasks).toHaveLength(2);
    expect(tasks[2].status).toBe('completed');

    const sessions = buildParityDemoAiSessions(1_700_000_000_000);
    expect(sessions).toHaveLength(3);
    expect(sessions.map((s) => s.status)).toEqual(['needs_approval', 'running', 'completed']);
  });
});
