import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

import { pngIntrinsicSize } from './design-export-manifest.js';

const execFileAsync = promisify(execFile);
const DEFAULT_SKETCHTOOL_PATHS = [
  process.env.PIXELROSETTA_SKETCHTOOL_PATH,
  '/Applications/Sketch.app/Contents/Resources/sketchtool/bin/sketchtool',
  '/Applications/Sketch.app/Contents/MacOS/sketchtool',
  'sketchtool'
].filter(Boolean);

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

  return {
    available: true,
    optional: Boolean(optional),
    packageName: 'sketchtool',
    sketchtoolPath: resolvedSketchtoolPath,
    async exportArtboard(input = {}) {
      const itemId = artboardExportItemId(input);
      if (!itemId) {
        return null;
      }
      const artboardDir = join(rootDir, safeFileSegment(`artboard-${itemId}`));
      await mkdir(artboardDir, { recursive: true });
      await execFileAsync(resolvedSketchtoolPath, [
        'export',
        'artboards',
        designFile,
        '--formats=png',
        `--item=${itemId}`,
        `--scales=${scale}`,
        `--output=${artboardDir}`,
        '--use-id-for-name=YES',
        '--overwriting=YES',
        '--trimmed=NO',
        '--cropped=YES'
      ], {
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024
      });

      const assetPath = pickExportedPng(await listPngFiles(artboardDir), itemId);
      if (!assetPath) {
        return null;
      }
      const bytes = await readFile(assetPath);
      return {
        bytes,
        contentType: 'image/png',
        intrinsicSize: pngIntrinsicSize(bytes),
        scale,
        assetPath
      };
    },
    async exportLayer(input = {}) {
      const itemIds = fallbackLayerExportItemIds(input);
      if (itemIds.length === 0) {
        return null;
      }

      let lastError = null;
      for (const itemId of itemIds) {
        const layerDir = join(rootDir, safeFileSegment(itemId));
        await mkdir(layerDir, { recursive: true });
        try {
          await execFileAsync(resolvedSketchtoolPath, [
            'export',
            'layers',
            designFile,
            '--formats=png',
            `--item=${itemId}`,
            `--scales=${scale}`,
            `--output=${layerDir}`,
            '--use-id-for-name=YES',
            '--overwriting=YES',
            '--trimmed=NO',
            '--cropped=YES'
          ], {
            timeout: timeoutMs,
            maxBuffer: 1024 * 1024
          });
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
          scale,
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
