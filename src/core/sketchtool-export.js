import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, open, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { pngIntrinsicSize } from './design-export-manifest.js';
import { runBoundedProcess } from '../security/bounded-process.js';

const DEFAULT_SKETCHTOOL_PATHS = [
  process.env.PIXELROSETTA_SKETCHTOOL_PATH,
  '/Applications/Sketch.app/Contents/Resources/sketchtool/bin/sketchtool',
  '/Applications/Sketch.app/Contents/MacOS/sketchtool',
  'sketchtool'
].filter(Boolean);
const EXACT_VERSION = /^(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*))*$/;

async function stableRegularFile(path, maxBytes) {
  const before = await lstat(path); if (before.isSymbolicLink() || !before.isFile() || before.size > maxBytes || !constants.O_NOFOLLOW) throw new Error(`Untrusted file identity: ${path}`);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat(); if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size || opened.mtimeMs !== before.mtimeMs) throw new Error(`File changed while opening: ${path}`);
    const bytes = await handle.readFile(); const after = await handle.stat(); const current = await lstat(path);
    if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || current.dev !== after.dev || current.ino !== after.ino) throw new Error(`File changed while reading: ${path}`);
    return bytes;
  } finally { await handle.close(); }
}

export async function inspectTrustedSketchtoolExecutable(toolPath) {
  const before = await stableRegularFile(toolPath, 512 * 1024 * 1024);
  const result = await runBoundedProcess(toolPath, ['--version'], { cwd: '/', timeoutMs: 10_000, maxOutputBytes: 64 * 1024, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C', LC_ALL: 'C' } });
  if (result.status !== 0) throw new Error('Trusted sketchtool version command failed');
  const match = `${result.stdout}\n${result.stderr}`.match(/(?:^|\s)([0-9]+(?:\.[0-9]+)+)(?:\s|$)/); const version = match?.[1];
  if (!version || !EXACT_VERSION.test(version)) throw new Error('Trusted sketchtool returned a noncanonical version');
  const after = await stableRegularFile(toolPath, 512 * 1024 * 1024); if (!before.equals(after)) throw new Error('Trusted sketchtool changed during inspection');
  return Object.freeze({ version, byteLength: after.length, sha256: `sha256:${createHash('sha256').update(after).digest('hex')}` });
}

function plistString(text, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(`<key>\\s*${escaped}\\s*</key>\\s*<string>\\s*([^<]+?)\\s*</string>`))?.[1]?.trim() ?? '';
}

export async function readTrustedSketchBundleMetadata(bundlePath) {
  const bytes = await stableRegularFile(join(bundlePath, 'Contents', 'Info.plist'), 4 * 1024 * 1024); const text = bytes.toString('utf8');
  const bundleIdentifier = plistString(text, 'CFBundleIdentifier'); const sketchAppVersion = plistString(text, 'CFBundleShortVersionString'); const sketchBuild = plistString(text, 'CFBundleVersion');
  if (!bundleIdentifier || !EXACT_VERSION.test(sketchAppVersion) || !EXACT_VERSION.test(sketchBuild)) throw new Error('Sketch bundle metadata is incomplete or noncanonical');
  return Object.freeze({ bundleIdentifier, sketchAppVersion, sketchBuild, infoPlistSha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}` });
}

function safeFileSegment(value) {
  return String(value ?? 'layer')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'layer';
}

function layerExportItemId(input = {}) {
  return input.resourceLayerId ?? input.layerId ?? input.pageLayerId ?? input.sourceLayerIds?.[0] ?? null;
}

function uniqueValues(values = []) {
  return [...new Set(values.filter(Boolean))];
}

function fallbackLayerExportItemIds(input = {}) {
  const itemId = layerExportItemId(input);
  if (!itemId) {
    return [];
  }
  const segments = String(itemId).split(':').filter(Boolean);
  return uniqueValues([
    itemId,
    segments.length > 1 ? segments.at(-1) : null
  ]);
}

function artboardExportItemId(input = {}) {
  return input.artboardId ?? input.pageArtboardId ?? input.layerId ?? input.sourceLayerIds?.[0] ?? null;
}

async function canExecute(path) {
  if (path === 'sketchtool') {
    return true;
  }
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function resolveSketchtoolPath(explicitPath, { allowBareCommand = true } = {}) {
  for (const candidate of explicitPath ? [explicitPath] : DEFAULT_SKETCHTOOL_PATHS) {
    if (candidate === 'sketchtool' && !allowBareCommand) {
      continue;
    }
    if (await canExecute(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function listPngFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listPngFiles(path));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
      files.push(path);
    }
  }
  return files;
}

function pickExportedPng(files, itemId) {
  if (files.length === 0) {
    return null;
  }
  const expectedName = `${itemId}.png`;
  return files.find((file) => basename(file) === expectedName) ??
    files.find((file) => basename(file).startsWith(itemId)) ??
    files.sort()[0];
}

export async function loadSketchtoolDesignExportProvider({
  designFile,
  sketchtoolPath,
  exportRootDir,
  scale = 2,
  timeoutMs = 30000,
  maxOutputBytes = 1024 * 1024,
  signal,
  cleanupScope,
  optional = false,
  allowBareCommand = true
} = {}) {
  if (!designFile) {
    return null;
  }
  const resolvedSketchtoolPath = await resolveSketchtoolPath(sketchtoolPath, { allowBareCommand });
  if (!resolvedSketchtoolPath) {
    if (optional) {
      return null;
    }
    throw new Error('Sketchtool design export requested, but sketchtool was not found. Pass --sketchtool-path or set PIXELROSETTA_SKETCHTOOL_PATH.');
  }
  const rootDir = exportRootDir ?? await mkdtemp(join(tmpdir(), 'pixelrosetta-sketchtool-export-'));
  await mkdir(rootDir, { recursive: true });

  async function runSketchtool(args, stageId) {
    const result = await runBoundedProcess(resolvedSketchtoolPath, args, { timeoutMs, maxOutputBytes, signal, cleanupScope, stageId });
    if (result.status !== 0) {
      const error = new Error(`sketchtool exited with status ${result.status}`);
      error.code = 'production.environment.sketchtoolFailed';
      Object.assign(error, result);
      throw error;
    }
    return result;
  }

  return {
    available: true,
    optional: Boolean(optional),
    packageName: 'sketchtool',
    sketchtoolPath: resolvedSketchtoolPath,
    async exportArtboard(input = {}) {
      const itemId = artboardExportItemId(input);
      const exportScale = input.scale ?? scale;
      if (!itemId) {
        return null;
      }
      const artboardDir = join(rootDir, safeFileSegment(`artboard-${itemId}-${exportScale}x`));
      await mkdir(artboardDir, { recursive: true });
      await runSketchtool([
        'export',
        'artboards',
        designFile,
        '--formats=png',
        `--item=${itemId}`,
        `--scales=${exportScale}`,
        `--output=${artboardDir}`,
        '--use-id-for-name=YES',
        '--overwriting=YES',
        '--trimmed=NO',
        '--cropped=YES'
      ], `sketchtool-artboard-${safeFileSegment(itemId)}`);

      const assetPath = pickExportedPng(await listPngFiles(artboardDir), itemId);
      if (!assetPath) {
        return null;
      }
      const bytes = await readFile(assetPath);
      return {
        bytes,
        contentType: 'image/png',
        intrinsicSize: pngIntrinsicSize(bytes),
        scale: exportScale,
        assetPath
      };
    },
    async exportLayer(input = {}) {
      const itemIds = fallbackLayerExportItemIds(input);
      const exportScale = input.scale ?? scale;
      if (itemIds.length === 0) {
        return null;
      }

      let lastError = null;
      for (const itemId of itemIds) {
        const layerDir = join(rootDir, safeFileSegment(itemId));
        await mkdir(layerDir, { recursive: true });
        try {
          await runSketchtool([
            'export',
            'layers',
            designFile,
            '--formats=png',
            `--item=${itemId}`,
            `--scales=${exportScale}`,
            `--output=${layerDir}`,
            '--use-id-for-name=YES',
            '--overwriting=YES',
            '--trimmed=NO',
            '--cropped=YES'
          ], `sketchtool-layer-${safeFileSegment(itemId)}`);
        } catch (error) {
          lastError = error;
          if (itemId === itemIds.at(-1)) {
            throw error;
          }
          continue;
        }

        const assetPath = pickExportedPng(await listPngFiles(layerDir), itemId);
        if (!assetPath) {
          continue;
        }
        const bytes = await readFile(assetPath);
        return {
          bytes,
          contentType: 'image/png',
          intrinsicSize: pngIntrinsicSize(bytes),
          scale: exportScale,
          assetPath
        };
      }

      if (lastError) {
        throw lastError;
      }
      return null;
    }
  };
}
