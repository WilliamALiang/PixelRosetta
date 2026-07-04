import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function pathInfo(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function allowedDarwinRootAlias(current, root, segment, index) {
  if (index !== 0 || !['tmp', 'var'].includes(segment)) return null;
  const aliasTarget = await realpath(current).catch(() => null);
  const expectedTarget = join(root, 'private', segment);
  return aliasTarget === expectedTarget ? aliasTarget : null;
}

function assertNoRawTraversal(filePath, label) {
  const segments = String(filePath).split(/[\\/]+/);
  if (segments.includes('..')) {
    throw new Error(`${label} path traversal is not allowed: ${filePath}`);
  }
}

export async function assertSafePath(
  filePath,
  label,
  { mustExist = true, leafType = null, allowMissingLeaf = false } = {}
) {
  assertNoRawTraversal(filePath, label);
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;

  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (allowMissingLeaf && index === segments.length - 1) return current;
      if (!mustExist && index === segments.length - 1) return current;
      throw new Error(`${label} does not exist: ${filePath}`);
    }
    if (info.isSymbolicLink()) {
      const aliasTarget = await allowedDarwinRootAlias(current, root, segments[index], index);
      if (aliasTarget) {
        current = aliasTarget;
        continue;
      }
      throw new Error(`${label} uses symlink: ${filePath}`);
    }
    if (index < segments.length - 1 && !info.isDirectory()) {
      throw new Error(`${label} parent is not a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'directory' && !info.isDirectory()) {
      throw new Error(`${label} must be a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'file' && !info.isFile()) {
      throw new Error(`${label} must be a file: ${filePath}`);
    }
  }
  return current;
}

export async function prepareArtifactOutDir(outDir, label = 'outDir') {
  const resolvedOutDir = await assertSafePath(outDir, label, {
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertSafePath(resolvedOutDir, label, { leafType: 'directory' });
  return resolvedOutDir;
}

export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashJson(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
}

export async function hashFile(filePath) {
  const safePath = await assertSafePath(filePath, 'artifact', {
    mustExist: false,
    leafType: 'file'
  }).catch(() => null);
  if (!safePath) return null;
  try {
    return `sha256:${createHash('sha256').update(await readFile(safePath)).digest('hex')}`;
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function writeJsonArtifact(filePath, value) {
  await assertSafePath(dirname(filePath), 'artifact parent', { leafType: 'directory' });
  const info = await pathInfo(filePath);
  if (info?.isSymbolicLink()) throw new Error(`artifact uses symlink: ${filePath}`);
  if (info && !info.isFile()) throw new Error(`artifact path is not a file: ${filePath}`);
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}

export async function readJsonArtifact(filePath, label, { mustExist = true } = {}) {
  if (!filePath) return null;
  const safePath = await assertSafePath(filePath, label, { mustExist, leafType: 'file' });
  try {
    return JSON.parse(await readFile(safePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT' && !mustExist) return null;
    throw error;
  }
}

export function extractSchemaVersion(value) {
  return typeof value?.schemaVersion === 'string' ? value.schemaVersion : null;
}

export function isContainedPath(parentPath, childPath) {
  const parent = resolve(parentPath);
  const child = resolve(childPath);
  return child === parent || child.startsWith(`${parent}${sep}`);
}

export async function isPngFile(filePath) {
  if (!filePath) return false;
  try {
    const safePath = await assertSafePath(filePath, 'png', { mustExist: true, leafType: 'file' });
    const content = await readFile(safePath);
    return (
      content.length >= PNG_SIGNATURE.length &&
      PNG_SIGNATURE.every((byte, index) => content[index] === byte)
    );
  } catch {
    return false;
  }
}
