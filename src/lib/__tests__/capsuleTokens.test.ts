import { describe, expect, it } from 'vitest';
import tokensJson from '../../../shared/capsule-tokens.json';

function extractCssVar(block: string, varName: string): string | null {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`${escaped}:\\s*([^;]+);`));
  return match ? match[1].trim() : null;
}

describe('shared/capsule-tokens.json contract parity with src/styles/tokens.css', () => {
  it('defines canonical capsule widths and zero backdrop blur guard', () => {
    expect(tokensJson.capsule.widths).toEqual({ compact: 240, standard: 280, wide: 340 });
    expect(tokensJson.capsule.glassBlurPx).toBe(0);
  });

  it('matches all 3 presets × 2 theme modes verbatim in tokens.css', async () => {
    const fsModuleName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsModuleName)) as {
      readFileSync: (path: URL, encoding: string) => string;
    };
    const tokensCss = fs.readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf-8');

    const presets = ['celadon', 'mist', 'neon'] as const;
    const modes = ['light', 'dark'] as const;

    for (const preset of presets) {
      for (const mode of modes) {
        const selector =
          preset === 'celadon' && mode === 'light'
            ? /:root(?:\s*,\s*:root\[data-preset="celadon"\]\[data-theme="light"\])?\s*\{([\s\S]*?)\}/
            : new RegExp(
                `:root\\[data-preset="${preset}"\\]\\[data-theme="${mode}"\\]\\s*\\{([\\s\\S]*?)\\}`,
              );
        const match = tokensCss.match(selector);
        expect(match, `missing CSS block for ${preset}/${mode}`).not.toBeNull();
        const block = match![1];
        const palette = tokensJson.presets[preset][mode];

        expect(extractCssVar(block, '--bg-canvas')).toBe(palette.bgCanvas);
        expect(extractCssVar(block, '--bg-surface')).toBe(palette.bgSurface);
        expect(extractCssVar(block, '--text-primary')).toBe(palette.textPrimary);
        expect(extractCssVar(block, '--brand-primary')).toBe(palette.brandPrimary);
        expect(extractCssVar(block, '--glass-bg')).toBe(palette.glassBg);
        expect(extractCssVar(block, '--glass-stroke')).toBe(palette.glassStroke);
        expect(extractCssVar(block, '--prio-p0')).toBe(palette.priority.P0);
        expect(extractCssVar(block, '--prio-p1')).toBe(palette.priority.P1);
        expect(extractCssVar(block, '--prio-p2')).toBe(palette.priority.P2);
        expect(extractCssVar(block, '--prio-p3')).toBe(palette.priority.P3);
      }
    }
  });
});
