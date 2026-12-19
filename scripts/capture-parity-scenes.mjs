#!/usr/bin/env node
/**
 * 5-Scene Visual Parity Screenshot Capture Runner (#92 P2).
 *
 * Captures fixed scenes with the shared deterministic `?demo=1` seed dataset:
 *   1. main-panel    — Main panel with tasks, focus well, and top-edge pet
 *   2. capsule       — Floating focus capsule with 3px day timeline & AI light array
 *   3. pets-trio     — Companion pet settings preview (Dewdrop / Mochi Cat / Pip Otter)
 *   4. settings      — Settings drawer showing version + commit stamp & platform badges
 *   5. quick-capture — Quick capture modal overlay
 *
 * Usage:
 *   node scripts/capture-parity-scenes.mjs --url http://127.0.0.1:1420/?demo=1 --out artifacts/parity/web
 *
 * Requires Playwright (`npx playwright install chromium`) when executed in CI or locally.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function parseArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const targetUrl = parseArg('--url', 'http://127.0.0.1:1420/?demo=1');
const outDir = resolve(process.cwd(), parseArg('--out', 'artifacts/parity/web'));
const viewportWidth = Number(parseArg('--width', '1280'));
const viewportHeight = Number(parseArg('--height', '800'));

mkdirSync(outDir, { recursive: true });

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error('[capture-parity] Playwright is not installed. Run `npm i -D playwright && npx playwright install chromium` or run in CI.');
  process.exit(1);
}

const browser = await playwright.chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: viewportWidth, height: viewportHeight },
  deviceScaleFactor: 2,
});
const page = await context.newPage();

const manifest = {
  capturedAt: new Date().toISOString(),
  url: targetUrl,
  viewport: { width: viewportWidth, height: viewportHeight, deviceScaleFactor: 2 },
  scenes: [],
};

try {
  await page.goto(targetUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  // Scene 1: Main Panel
  const mainShot = join(outDir, '01-main-panel.png');
  await page.screenshot({ path: mainShot, fullPage: false });
  manifest.scenes.push({ id: 'main-panel', file: '01-main-panel.png' });

  // Scene 2: Quick Capture Modal (if button present)
  const captureBtn = page.locator('button[aria-label*="快速记录"], button[aria-label*="Quick capture"], .fp-fab').first();
  if (await captureBtn.count()) {
    await captureBtn.click();
    await page.waitForTimeout(250);
    const shot = join(outDir, '02-quick-capture.png');
    await page.screenshot({ path: shot, fullPage: false });
    manifest.scenes.push({ id: 'quick-capture', file: '02-quick-capture.png' });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }

  // Scene 3: Settings Drawer & Build Stamp
  const settingsBtn = page.locator('button[aria-label*="设置"], button[aria-label*="Settings"]').first();
  if (await settingsBtn.count()) {
    await settingsBtn.click();
    await page.waitForTimeout(300);
    const shot = join(outDir, '03-settings.png');
    await page.screenshot({ path: shot, fullPage: false });
    manifest.scenes.push({ id: 'settings', file: '03-settings.png' });

    // Scene 4: Companion Pet Trio Preview inside Settings
    const petTab = page.locator('button:has-text("萌宠"), button:has-text("Pet")').first();
    if (await petTab.count()) {
      await petTab.click();
      await page.waitForTimeout(300);
      const petShot = join(outDir, '04-pets-trio.png');
      await page.screenshot({ path: petShot, fullPage: false });
      manifest.scenes.push({ id: 'pets-trio', file: '04-pets-trio.png' });
    }

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }

  // Scene 5: Focus Capsule Mode
  const capsuleBtn = page.locator('button[aria-label*="胶囊"], button[aria-label*="Capsule"]').first();
  if (await capsuleBtn.count()) {
    await capsuleBtn.click();
    await page.waitForTimeout(350);
    const shot = join(outDir, '05-capsule.png');
    await page.screenshot({ path: shot, fullPage: false });
    manifest.scenes.push({ id: 'capsule', file: '05-capsule.png' });
  }

  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
  console.log(`[capture-parity] Captured ${manifest.scenes.length} scenes to ${outDir}`);
} finally {
  await browser.close();
}
