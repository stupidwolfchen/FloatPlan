#!/usr/bin/env node
/**
 * Zero-dependency PNG Visual Regression Comparator for FloatPlan Real Desktop Verify.
 *
 * Compares captured real-device window screenshots against committed per-OS baselines
 * (`tests/visual-baselines/<platform>/`) using perceptual YIQ color delta.
 *
 * Usage:
 *   node scripts/verify-visual-regression.mjs \
 *     --platform macos \
 *     --captures-dir artifacts/screenshots \
 *     --baselines-dir tests/visual-baselines/macos \
 *     --out-dir artifacts/visual-regression \
 *     --threshold 0.1 \
 *     --max-diff-ratio 0.015 \
 *     [--update-baselines]
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute CRC32 table for PNG chunk encoding
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode an 8-bit non-interlaced PNG Buffer into { width, height, data: Uint8Array (RGBA) }.
 */
export function decodePng(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  let transparency = null;
  const idatChunks = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) {
      throw new Error(`Truncated PNG chunk: ${type}`);
    }
    const chunkData = buf.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === 'PLTE') {
      palette = chunkData;
    } else if (type === 'tRNS') {
      transparency = chunkData;
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width === 0 || height === 0) {
    throw new Error('PNG missing valid IHDR dimensions');
  }
  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth} (only 8-bit supported)`);
  }
  if (interlace !== 0) {
    throw new Error('Interlaced PNG is not supported');
  }

  const channelsByColorType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = channelsByColorType[colorType];
  if (!bpp) {
    throw new Error(`Unsupported PNG color type: ${colorType}`);
  }

  const inflated = inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const expectedLength = height * (stride + 1);
  if (inflated.length < expectedLength) {
    throw new Error(`Decompressed PNG data too short: ${inflated.length} < ${expectedLength}`);
  }

  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filterType = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;

    for (let x = 0; x < stride; x += 1) {
      const filt = inflated[srcRow + x];
      const a = x >= bpp ? raw[dstRow + x - bpp] : 0;
      const b = y > 0 ? raw[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[dstRow - stride + x - bpp] : 0;

      let recon;
      if (filterType === 0) {
        recon = filt;
      } else if (filterType === 1) {
        recon = (filt + a) & 0xff;
      } else if (filterType === 2) {
        recon = (filt + b) & 0xff;
      } else if (filterType === 3) {
        recon = (filt + ((a + b) >>> 1)) & 0xff;
      } else if (filterType === 4) {
        recon = (filt + paethPredictor(a, b, c)) & 0xff;
      } else {
        throw new Error(`Unsupported PNG filter type: ${filterType}`);
      }
      raw[dstRow + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  const pixelCount = width * height;
  if (colorType === 6) {
    rgba.set(raw);
  } else if (colorType === 2) {
    for (let i = 0; i < pixelCount; i += 1) {
      rgba[i * 4] = raw[i * 3];
      rgba[i * 4 + 1] = raw[i * 3 + 1];
      rgba[i * 4 + 2] = raw[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else if (colorType === 0) {
    for (let i = 0; i < pixelCount; i += 1) {
      const v = raw[i];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
  } else if (colorType === 4) {
    for (let i = 0; i < pixelCount; i += 1) {
      const v = raw[i * 2];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = raw[i * 2 + 1];
    }
  } else if (colorType === 3) {
    if (!palette) throw new Error('Indexed PNG missing PLTE chunk');
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = raw[i];
      rgba[i * 4] = palette[idx * 3] ?? 0;
      rgba[i * 4 + 1] = palette[idx * 3 + 1] ?? 0;
      rgba[i * 4 + 2] = palette[idx * 3 + 2] ?? 0;
      rgba[i * 4 + 3] = transparency && idx < transparency.length ? transparency[idx] : 255;
    }
  }

  return { width, height, data: rgba };
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encode an RGBA Uint8Array into a valid 8-bit RGBA PNG Buffer.
 */
export function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // Filter type: None
    const src = y * stride;
    raw.set(rgba.subarray(src, src + stride), dst + 1);
  }

  const compressed = deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Perceptual YIQ squared color delta (same perceptual model as pixelmatch).
 */
function colorDeltaYiq(img1, img2, idx) {
  let r1 = img1[idx];
  let g1 = img1[idx + 1];
  let b1 = img1[idx + 2];
  let a1 = img1[idx + 3];

  let r2 = img2[idx];
  let g2 = img2[idx + 1];
  let b2 = img2[idx + 2];
  let a2 = img2[idx + 3];

  if (a1 === a2 && r1 === r2 && g1 === g2 && b1 === b2) return 0;

  if (a1 < 255) {
    const alpha = a1 / 255;
    r1 = r1 * alpha + 128 * (1 - alpha);
    g1 = g1 * alpha + 128 * (1 - alpha);
    b1 = b1 * alpha + 128 * (1 - alpha);
  }
  if (a2 < 255) {
    const alpha = a2 / 255;
    r2 = r2 * alpha + 128 * (1 - alpha);
    g2 = g2 * alpha + 128 * (1 - alpha);
    b2 = b2 * alpha + 128 * (1 - alpha);
  }

  const y1 = r1 * 0.29889531 + g1 * 0.58662247 + b1 * 0.11448223;
  const i1 = r1 * 0.59597799 - g1 * 0.2741761 - b1 * 0.32180189;
  const q1 = r1 * 0.21147017 - g1 * 0.52261711 + b1 * 0.31114694;

  const y2 = r2 * 0.29889531 + g2 * 0.58662247 + b2 * 0.11448223;
  const i2 = r2 * 0.59597799 - g2 * 0.2741761 - b2 * 0.32180189;
  const q2 = r2 * 0.21147017 - g2 * 0.52261711 + b2 * 0.31114694;

  const dy = y1 - y2;
  const di = i1 - i2;
  const dq = q1 - q2;

  return 0.5053 * dy * dy + 0.299 * di * di + 0.1957 * dq * dq;
}

/**
 * Compare two PNG buffers and produce metrics + optional diff highlight PNG buffer.
 */
export function diffPngBuffers(actualBuf, baselineBuf, options = {}) {
  const threshold = options.threshold ?? 0.1;
  const maxDelta = 35215 * threshold * threshold;

  const actual = decodePng(actualBuf);
  const baseline = decodePng(baselineBuf);

  if (actual.width !== baseline.width || actual.height !== baseline.height) {
    return {
      dimensionMismatch: true,
      actualWidth: actual.width,
      actualHeight: actual.height,
      baselineWidth: baseline.width,
      baselineHeight: baseline.height,
      totalPixels: Math.max(actual.width * actual.height, baseline.width * baseline.height),
      diffPixels: Math.max(actual.width * actual.height, baseline.width * baseline.height),
      diffRatio: 1,
      diffPng: null,
    };
  }

  const totalPixels = actual.width * actual.height;
  const diffRgba = new Uint8Array(totalPixels * 4);
  let diffPixels = 0;

  for (let p = 0; p < totalPixels; p += 1) {
    const idx = p * 4;
    const delta = colorDeltaYiq(actual.data, baseline.data, idx);
    if (delta > maxDelta) {
      diffPixels += 1;
      // Bright magenta highlight for differing pixels
      diffRgba[idx] = 255;
      diffRgba[idx + 1] = 32;
      diffRgba[idx + 2] = 148;
      diffRgba[idx + 3] = 255;
    } else {
      // Softened grayscale backdrop of actual image for spatial orientation
      const lum = Math.round(
        actual.data[idx] * 0.299 + actual.data[idx + 1] * 0.587 + actual.data[idx + 2] * 0.114,
      );
      const dimmed = Math.round(lum * 0.35 + 165);
      diffRgba[idx] = dimmed;
      diffRgba[idx + 1] = dimmed;
      diffRgba[idx + 2] = dimmed;
      diffRgba[idx + 3] = 255;
    }
  }

  return {
    dimensionMismatch: false,
    actualWidth: actual.width,
    actualHeight: actual.height,
    baselineWidth: baseline.width,
    baselineHeight: baseline.height,
    totalPixels,
    diffPixels,
    diffRatio: totalPixels > 0 ? diffPixels / totalPixels : 0,
    diffPng: diffPixels > 0 ? encodePng(actual.width, actual.height, diffRgba) : null,
  };
}

export function runVisualRegression({
  platform,
  capturesDir,
  baselinesDir,
  outDir,
  threshold = 0.1,
  maxDiffRatio = 0.015,
  updateBaselines = false,
}) {
  mkdirSync(outDir, { recursive: true });
  const diffsDir = join(outDir, 'diffs');
  const updatedDir = join(outDir, 'updated-baselines', platform);
  mkdirSync(diffsDir, { recursive: true });
  mkdirSync(updatedDir, { recursive: true });

  if (!existsSync(capturesDir)) {
    throw new Error(`Captures directory not found: ${capturesDir}`);
  }

  const capturedFiles = readdirSync(capturesDir)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .sort();

  if (capturedFiles.length === 0) {
    throw new Error(`No captured PNG files found in ${capturesDir}`);
  }

  const results = [];
  let failCount = 0;
  let missingCount = 0;
  let passCount = 0;

  for (const file of capturedFiles) {
    const sceneId = basename(file, '.png');
    const actualPath = join(capturesDir, file);
    const baselinePath = join(baselinesDir, file);

    if (updateBaselines) {
      copyFileSync(actualPath, join(updatedDir, file));
      passCount += 1;
      results.push({
        sceneId,
        file,
        status: 'baseline_updated',
        diffPixels: 0,
        totalPixels: 0,
        diffRatio: 0,
      });
      continue;
    }

    if (!existsSync(baselinePath)) {
      copyFileSync(actualPath, join(updatedDir, file));
      missingCount += 1;
      results.push({
        sceneId,
        file,
        status: 'missing_baseline',
        diffPixels: 0,
        totalPixels: 0,
        diffRatio: 0,
        note: `No committed baseline at ${baselinePath}; exported candidate to updated-baselines/${platform}/${file}`,
      });
      continue;
    }

    const actualBuf = readFileSync(actualPath);
    const baselineBuf = readFileSync(baselinePath);
    const diff = diffPngBuffers(actualBuf, baselineBuf, { threshold });
    const passed = !diff.dimensionMismatch && diff.diffRatio <= maxDiffRatio;

    let diffFile = null;
    if (!passed && diff.diffPng) {
      diffFile = `diffs/${sceneId}.diff.png`;
      writeFileSync(join(outDir, diffFile), diff.diffPng);
    }

    if (passed) {
      passCount += 1;
    } else {
      failCount += 1;
    }

    results.push({
      sceneId,
      file,
      status: passed ? 'pass' : diff.dimensionMismatch ? 'dimension_mismatch' : 'fail',
      actualDimensions: `${diff.actualWidth}x${diff.actualHeight}`,
      baselineDimensions: `${diff.baselineWidth}x${diff.baselineHeight}`,
      diffPixels: diff.diffPixels,
      totalPixels: diff.totalPixels,
      diffRatio: Number(diff.diffRatio.toFixed(6)),
      maxDiffRatio,
      diffFile,
    });
  }

  const report = {
    platform,
    threshold,
    maxDiffRatio,
    updateBaselines,
    totalScenes: capturedFiles.length,
    passCount,
    missingCount,
    failCount,
    passed: failCount === 0,
    results,
  };

  writeFileSync(join(outDir, 'visual-regression-report.json'), JSON.stringify(report, null, 2), 'utf-8');
  return report;
}

function parseArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return fallback;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const platform = parseArg('--platform', process.platform === 'darwin' ? 'macos' : 'windows');
  const capturesDir = resolve(process.cwd(), parseArg('--captures-dir', 'artifacts/screenshots'));
  const baselinesDir = resolve(
    process.cwd(),
    parseArg('--baselines-dir', join('tests', 'visual-baselines', platform)),
  );
  const outDir = resolve(process.cwd(), parseArg('--out-dir', 'artifacts/visual-regression'));
  const threshold = Number(parseArg('--threshold', '0.1'));
  const maxDiffRatio = Number(parseArg('--max-diff-ratio', '0.015'));
  const updateBaselines = process.argv.includes('--update-baselines');

  const report = runVisualRegression({
    platform,
    capturesDir,
    baselinesDir,
    outDir,
    threshold,
    maxDiffRatio,
    updateBaselines,
  });

  console.log(
    `[visual-regression] platform=${report.platform} total=${report.totalScenes} pass=${report.passCount} missing=${report.missingCount} fail=${report.failCount}`,
  );
  for (const r of report.results) {
    const pct = (r.diffRatio * 100).toFixed(3);
    console.log(`  - ${r.sceneId}: ${r.status} (diff=${pct}%, pixels=${r.diffPixels}/${r.totalPixels})`);
  }

  if (!report.passed) {
    console.error(`[visual-regression] FAILED: ${report.failCount} scene(s) exceeded maxDiffRatio=${maxDiffRatio}`);
    process.exit(1);
  }
}
