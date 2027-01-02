#!/usr/bin/env node
/**
 * Build the single-file Web Demo bundle from the exact current commit and sync
 * it into docs/index.html with version + short commit hash stamps (#92 P0).
 *
 * Usage:
 *   npm run build:demo
 *   node scripts/sync-web-demo.mjs --check   # CI drift check (exits non-zero if build fails)
 */

import { build } from 'vite';
import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const rootDir = resolve(process.cwd());
const docsPath = join(rootDir, 'docs', 'index.html');
const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf-8'));
const version = pkg.version || '0.2.0';

function resolveCommit() {
  const envSha = process.env.GITHUB_SHA || process.env.FP_GIT_COMMIT;
  if (envSha && envSha.trim()) return envSha.trim().slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

const commit = resolveCommit();
const buildStamp = `v${version} (${commit})`;
const checkOnly = process.argv.includes('--check');
const tmpOutDir = mkdtempSync(join(tmpdir(), 'fp-web-demo-'));

try {
  await build({
    configFile: join(rootDir, 'vite.config.ts'),
    build: {
      outDir: tmpOutDir,
      emptyOutDir: true,
      cssCodeSplit: false,
      assetsInlineLimit: 102400,
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  const assetsDir = join(tmpOutDir, 'assets');
  const assetFiles = readdirSync(assetsDir);
  const cssFile = assetFiles.find((f) => f.endsWith('.css'));
  const jsFile = assetFiles.find((f) => f.endsWith('.js'));
  if (!cssFile || !jsFile) {
    throw new Error(`Expected 1 CSS and 1 JS bundle in ${assetsDir}, found: ${assetFiles.join(', ')}`);
  }

  const appCss = readFileSync(join(assetsDir, cssFile), 'utf-8');
  const appJs = readFileSync(join(assetsDir, jsFile), 'utf-8');

  let html = readFileSync(docsPath, 'utf-8');

  // 1. Replace first <style>...</style> (app CSS before <style id="lp-styles">)
  const styleStart = html.indexOf('<style>');
  const lpStyleIdx = html.indexOf('<style id="lp-styles">');
  const styleEnd = html.lastIndexOf('</style>', lpStyleIdx) + '</style>'.length;
  if (styleStart === -1 || lpStyleIdx === -1 || styleEnd <= styleStart) {
    throw new Error('Could not locate app <style> slot in docs/index.html');
  }
  html = html.slice(0, styleStart) + `<style>${appCss}\n</style>` + html.slice(styleEnd);

  // 2. Replace <script type="module">...</script>
  const modStart = html.indexOf('<script type="module">');
  const modEnd = html.indexOf('</script>', modStart) + '</script>'.length;
  if (modStart === -1 || modEnd <= modStart) {
    throw new Error('Could not locate <script type="module"> slot in docs/index.html');
  }
  html = html.slice(0, modStart) + `<script type="module">${appJs}\n</script>` + html.slice(modEnd);

  // 3. Stamp build version + short commit hash visibly in docs/index.html (#92 P0)
  html = html.replace(
    /(<span id="lp-build-stamp"[^>]*>)[^<]*(<\/span>)/,
    `$1${buildStamp}$2`,
  );
  html = html.replace(
    /(<html[^>]*?)(\s+data-build-version="[^"]*")?(\s+data-build-commit="[^"]*")?>/,
    `$1 data-build-version="${version}" data-build-commit="${commit}">`,
  );

  if (checkOnly) {
    const committedHtml = readFileSync(docsPath, 'utf-8');
    const cStyleStart = committedHtml.indexOf('<style>');
    const cLpIdx = committedHtml.indexOf('<style id="lp-styles">');
    const cStyleEnd = committedHtml.lastIndexOf('</style>', cLpIdx);
    const committedCss = committedHtml.slice(cStyleStart + '<style>'.length, cStyleEnd).trim();
    if (committedCss !== appCss.trim()) {
      throw new Error(
        `Web Demo CSS drift detected in docs/index.html (committed=${committedCss.length}B vs fresh=${appCss.trim().length}B). Run "npm run build:demo" and commit docs/index.html.`,
      );
    }
    const commitMatch = committedHtml.match(/data-build-commit="([0-9a-f]{4,40}|dev)"/i);
    if (!commitMatch) {
      throw new Error('Web Demo commit stamp missing in docs/index.html (expected data-build-commit="..."). Run "npm run build:demo".');
    }
    const committedCommit = commitMatch[1];
    const cModStart = committedHtml.indexOf('<script type="module">');
    const cModEnd = committedHtml.indexOf('</script>', cModStart);
    if (cModStart === -1 || cModEnd <= cModStart) {
      throw new Error('Could not locate committed <script type="module"> slot in docs/index.html');
    }
    const committedJs = committedHtml.slice(cModStart + '<script type="module">'.length, cModEnd).trim();
    const normCommittedJs = committedJs.replaceAll(JSON.stringify(committedCommit), '"__FP_GIT_COMMIT__"');
    const normFreshJs = appJs.trim().replaceAll(JSON.stringify(commit), '"__FP_GIT_COMMIT__"');
    if (normCommittedJs !== normFreshJs) {
      throw new Error(
        `Web Demo JS drift detected in docs/index.html (committed=${committedJs.length}B vs fresh=${appJs.trim().length}B). Run "npm run build:demo" and commit docs/index.html.`,
      );
    }
    if (!committedHtml.includes(`data-build-version="${version}"`)) {
      throw new Error(
        `Web Demo version drift detected in docs/index.html (expected data-build-version="${version}"). Run "npm run build:demo".`,
      );
    }
    if (/backdrop-filter\s*:\s*blur\(/i.test(appCss)) {
      throw new Error('Cross-WebView parity violation: backdrop-filter: blur(...) found in app CSS bundle.');
    }

    // Anti-divergence checks on landing chrome (between <style id="lp-styles"> and <script type="module">)
    const landingSlice = committedHtml.slice(cLpIdx, cModStart);
    if (/\.theme-terminal\b/.test(landingSlice) || /class="[^"]*\btheme-terminal\b/.test(landingSlice)) {
      throw new Error('Demo parity violation: .theme-terminal override found in docs/index.html. Use semantic tokens.css variables.');
    }
    if (/(?:#|\.)lp-edge-capsule\b/.test(landingSlice)) {
      throw new Error('Demo parity violation: legacy fake lp-edge-capsule found in docs/index.html. Reuse real EarTab.');
    }
    if (/data-shortcut-action="spotlightCapture"/.test(landingSlice)) {
      throw new Error('Demo parity violation: duplicate spotlightCapture chip found in docs/index.html. Keep a single quickCapture entry.');
    }
    if (/Alt\s*\+\s*Space/i.test(landingSlice)) {
      throw new Error('Demo parity violation: stale "Alt + Space" copy found in docs/index.html. Use Alt + N / Alt + M.');
    }
    const aiPeekBlockMatch = landingSlice.match(/\.lp-ai-peek-card\s*\{[^}]*\}/);
    if (!aiPeekBlockMatch) {
      throw new Error('Demo parity violation: .lp-ai-peek-card CSS block missing in docs/index.html.');
    }
    if (!aiPeekBlockMatch[0].includes('var(--bg-surface') || /#(?:d97706|fcd34d)/i.test(aiPeekBlockMatch[0])) {
      throw new Error('Demo parity violation: .lp-ai-peek-card must use semantic var(--bg-surface...) tokens without hardcoded amber.');
    }
    if (/#(?:d97706|fcd34d)/i.test(landingSlice)) {
      throw new Error('Demo parity violation: hardcoded amber override (#d97706 / #fcd34d) found in docs/index.html.');
    }
    for (const sel of ['.lp-ai-hud-card', '.lp-ai-peek-card', '.lp-poster-overlay']) {
      const re = new RegExp(`${sel.replace('.', '\\.')}\\s*\\{[^}]*\\}`, 'g');
      const blocks = landingSlice.match(re) || [];
      for (const block of blocks) {
        if (/backdrop-filter\s*:\s*blur\(/i.test(block)) {
          throw new Error(`Demo parity violation: backdrop-filter: blur(...) found inside ${sel} in docs/index.html.`);
        }
      }
    }

    console.log(`[sync-web-demo] --check OK: build=${buildStamp}, css=${appCss.length}B, js=${appJs.length}B, parity=OK`);
  } else {
    writeFileSync(docsPath, html, 'utf-8');
    console.log(`[sync-web-demo] Synced docs/index.html (${buildStamp}): css=${appCss.length}B, js=${appJs.length}B`);
  }
} finally {
  rmSync(tmpOutDir, { recursive: true, force: true });
}
