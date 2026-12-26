import { describe, expect, it } from 'vitest';

interface DecodedPng {
  width: number;
  height: number;
  data: Uint8Array;
}

interface DiffResult {
  dimensionMismatch: boolean;
  actualWidth: number;
  actualHeight: number;
  baselineWidth: number;
  baselineHeight: number;
  totalPixels: number;
  diffPixels: number;
  diffRatio: number;
  diffPng: Uint8Array | null;
}

interface VisualRegressionReport {
  passed: boolean;
  missingCount: number;
  failCount: number;
  passCount: number;
}

interface VisualRegressionModule {
  decodePng: (buf: Uint8Array) => DecodedPng;
  encodePng: (w: number, h: number, rgba: Uint8Array) => Uint8Array;
  diffPngBuffers: (a: Uint8Array, b: Uint8Array, opts?: { threshold?: number }) => DiffResult;
  runVisualRegression: (opts: {
    platform: string;
    capturesDir: string;
    baselinesDir: string;
    outDir: string;
    threshold?: number;
    maxDiffRatio?: number;
    updateBaselines?: boolean;
  }) => VisualRegressionReport;
}

async function loadVisualModule(): Promise<VisualRegressionModule> {
  const modUrl = new URL('../../../scripts/verify-visual-regression.mjs', import.meta.url).href;
  return (await import(/* @vite-ignore */ modUrl)) as VisualRegressionModule;
}

function makeSolidRgba(width: number, height: number, r: number, g: number, b: number, a = 255): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = a;
  }
  return data;
}

describe('verify-visual-regression PNG engine', () => {
  it('round-trips RGBA images cleanly via encodePng/decodePng', async () => {
    const { encodePng, decodePng } = await loadVisualModule();
    const src = makeSolidRgba(12, 8, 23, 105, 105, 255);
    src[0] = 250;
    src[1] = 40;
    src[2] = 90;
    const buf = encodePng(12, 8, src);
    const decoded = decodePng(buf);
    expect(decoded.width).toBe(12);
    expect(decoded.height).toBe(8);
    expect(Array.from(decoded.data)).toEqual(Array.from(src));
  });

  it('reports 0 diff for identical PNGs and flags changes exceeding threshold', async () => {
    const { encodePng, diffPngBuffers } = await loadVisualModule();
    const baseData = makeSolidRgba(20, 20, 244, 249, 249, 255);
    const basePng = encodePng(20, 20, baseData);

    const same = diffPngBuffers(basePng, basePng, { threshold: 0.1 });
    expect(same.diffPixels).toBe(0);
    expect(same.diffRatio).toBe(0);
    expect(same.diffPng).toBeNull();

    // Mutate 20 pixels out of 400 (5% diff > 1.5%)
    const mutated = new Uint8Array(baseData);
    for (let i = 0; i < 20; i += 1) {
      mutated[i * 4] = 15;
      mutated[i * 4 + 1] = 18;
      mutated[i * 4 + 2] = 22;
    }
    const mutatedPng = encodePng(20, 20, mutated);
    const diff = diffPngBuffers(mutatedPng, basePng, { threshold: 0.1 });
    expect(diff.dimensionMismatch).toBe(false);
    expect(diff.diffPixels).toBe(20);
    expect(diff.diffRatio).toBeCloseTo(0.05, 4);
    expect(diff.diffPng).not.toBeNull();
  });

  it('exports candidate baseline when missing and fails when diff ratio exceeds 1.5%', async () => {
    const { encodePng, runVisualRegression } = await loadVisualModule();
    const fsName = 'node:fs';
    const pathName = 'node:path';
    const osName = 'node:os';
    const fs = (await import(/* @vite-ignore */ fsName)) as {
      existsSync: (p: string) => boolean;
      mkdirSync: (p: string, opts?: { recursive?: boolean }) => void;
      mkdtempSync: (prefix: string) => string;
      rmSync: (p: string, opts?: { recursive?: boolean; force?: boolean }) => void;
      writeFileSync: (p: string, data: Uint8Array) => void;
    };
    const path = (await import(/* @vite-ignore */ pathName)) as {
      join: (...parts: string[]) => string;
    };
    const os = (await import(/* @vite-ignore */ osName)) as {
      tmpdir: () => string;
    };

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-vis-test-'));
    try {
      const capturesDir = path.join(tmp, 'captures');
      const baselinesDir = path.join(tmp, 'baselines');
      const outDir = path.join(tmp, 'out');
      const basePng = encodePng(20, 20, makeSolidRgba(20, 20, 240, 245, 245));

      fs.mkdirSync(capturesDir, { recursive: true });
      fs.mkdirSync(baselinesDir, { recursive: true });
      const cap1 = path.join(capturesDir, '01-panel-tasks-light.png');
      fs.writeFileSync(cap1, basePng);

      const firstRun = runVisualRegression({
        platform: 'macos',
        capturesDir,
        baselinesDir,
        outDir,
        threshold: 0.1,
        maxDiffRatio: 0.015,
      });
      expect(firstRun.passed).toBe(true);
      expect(firstRun.missingCount).toBe(1);
      expect(fs.existsSync(path.join(outDir, 'updated-baselines', 'macos', '01-panel-tasks-light.png'))).toBe(true);

      // Commit baseline, then introduce 10% visual regression -> must fail & emit diff PNG
      fs.writeFileSync(path.join(baselinesDir, '01-panel-tasks-light.png'), basePng);
      const changed = makeSolidRgba(20, 20, 240, 245, 245);
      for (let i = 0; i < 40; i += 1) {
        changed[i * 4] = 20;
        changed[i * 4 + 1] = 20;
        changed[i * 4 + 2] = 20;
      }
      fs.writeFileSync(cap1, encodePng(20, 20, changed));

      const secondRun = runVisualRegression({
        platform: 'macos',
        capturesDir,
        baselinesDir,
        outDir,
        threshold: 0.1,
        maxDiffRatio: 0.015,
      });
      expect(secondRun.passed).toBe(false);
      expect(secondRun.failCount).toBe(1);
      expect(fs.existsSync(path.join(outDir, 'diffs', '01-panel-tasks-light.diff.png'))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
