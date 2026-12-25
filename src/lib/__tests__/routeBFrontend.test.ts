import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

import { api } from '../api';
import {
  configureLocalAiToolMcp,
  detectLocalAiTools,
  invalidateLocalAiToolsCache,
} from '../mcpTools';

describe('Route B frontend optimizations (T2.1 raw binary IPC & T3.2 AI tool cache)', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invalidateLocalAiToolsCache();
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sends raw ArrayBuffer via save_share_image_raw with percent-encoded Chinese filename header', async () => {
    invokeMock.mockResolvedValueOnce('/tmp/微澜待办回声.png');
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const blob = new Blob([bytes], { type: 'image/png' });

    const savedPath = await api.saveShareImage(blob, '微澜待办回声-7天.png');
    expect(savedPath).toBe('/tmp/微澜待办回声.png');
    expect(invokeMock).toHaveBeenCalledTimes(1);

    const [cmd, body, opts] = invokeMock.mock.calls[0];
    expect(cmd).toBe('save_share_image_raw');
    expect(body).toBeInstanceOf(ArrayBuffer);
    expect(Array.from(new Uint8Array(body as ArrayBuffer))).toEqual(Array.from(bytes));
    expect(opts).toEqual({
      headers: { 'x-default-name': encodeURIComponent('微澜待办回声-7天.png') },
    });
  });

  it('falls back cleanly to raw byte-array save_share_image when save_share_image_raw rejects', async () => {
    invokeMock
      .mockRejectedValueOnce(new Error('unknown command save_share_image_raw'))
      .mockResolvedValueOnce('/tmp/fallback.png');
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const blob = new Blob([bytes], { type: 'image/png' });

    const savedPath = await api.saveShareImage(blob, 'fallback.png');
    expect(savedPath).toBe('/tmp/fallback.png');
    expect(invokeMock).toHaveBeenCalledTimes(2);
    expect(invokeMock.mock.calls[1][0]).toBe('save_share_image');
    expect(invokeMock.mock.calls[1][1]).toEqual({
      bytes: [1, 2, 3, 4],
      defaultName: 'fallback.png',
    });
  });

  it('caches detectLocalAiTools results for 60s and respects manual invalidation', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));

    const mockTools = [
      {
        id: 'cursor',
        tool: 'cursor',
        name: 'Cursor',
        configPath: '~/.cursor/mcp.json',
        integrationMode: 'MCP',
        installed: true,
        connected: true,
      },
    ];
    invokeMock.mockResolvedValue(mockTools);

    // 1st call hits Tauri backend
    const r1 = await detectLocalAiTools();
    expect(r1).toEqual(mockTools);
    expect(invokeMock).toHaveBeenCalledTimes(1);

    // 2nd call within 60s served from memory cache
    vi.advanceTimersByTime(30_000);
    const r2 = await detectLocalAiTools();
    expect(r2).toEqual(mockTools);
    expect(invokeMock).toHaveBeenCalledTimes(1);

    // Manual invalidation forces fresh probe
    invalidateLocalAiToolsCache();
    await detectLocalAiTools();
    expect(invokeMock).toHaveBeenCalledTimes(2);

    // Advancing past 60s TTL expires cache and re-probes
    vi.advanceTimersByTime(61_000);
    await detectLocalAiTools();
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });

  it('invalidates detectLocalAiTools cache automatically after configureLocalAiToolMcp', async () => {
    const beforeTools = [
      {
        id: 'cursor',
        tool: 'cursor',
        name: 'Cursor',
        configPath: '~/.cursor/mcp.json',
        integrationMode: 'MCP',
        installed: true,
        connected: false,
      },
    ];
    const afterTools = [{ ...beforeTools[0], connected: true }];
    invokeMock
      .mockResolvedValueOnce(beforeTools)
      .mockResolvedValueOnce({ ok: true, connected: true, configPath: '~/.cursor/mcp.json', message: 'Connected' })
      .mockResolvedValueOnce(afterTools);

    const first = await detectLocalAiTools();
    expect(first[0].connected).toBe(false);

    await configureLocalAiToolMcp({
      tool: 'cursor',
      configPath: '~/.cursor/mcp.json',
      connect: true,
    });

    const refreshed = await detectLocalAiTools();
    expect(refreshed[0].connected).toBe(true);
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });

  it('does not reopen fallback save dialog on genuine write errors from save_share_image_raw', async () => {
    invokeMock.mockRejectedValueOnce(new Error('write share image: Permission denied'));
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });

    await expect(api.saveShareImage(blob, 'report.png')).rejects.toThrow('Permission denied');
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });
});
