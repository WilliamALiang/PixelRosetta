import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

export const QUALITY_REPORT_SCHEMA_VERSION = 'pixelrosetta.quality-report.v1';
export const QUALITY_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.quality-repair-plan.v1';
export const QUALITY_DEFAULT_THRESHOLD = 0.85;
export const QUALITY_DEFAULT_WEIGHTS = {
  visual: 0.35,
  componentMapping: 0.4,
  projectIntegration: 0.25
};

export function normalizeQualityThreshold(value = QUALITY_DEFAULT_THRESHOLD) {
  const threshold = Number(value ?? QUALITY_DEFAULT_THRESHOLD);
  if (!Number.isFinite(threshold)) {
    throw new Error('quality threshold must be a valid number');
  }
  if (threshold < 0 || threshold > 1) {
    throw new Error('quality threshold must be between 0 and 1');
  }
  return threshold;
}

export function qualityDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function clampScore(score) {
  if (!Number.isFinite(score)) {
    return 0;
  }
  return Math.max(0, Math.min(1, score));
}

export function qualityStatus(score, threshold = QUALITY_DEFAULT_THRESHOLD, diagnostics = []) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return 'fail';
  }
  if (score < threshold || diagnostics.some((diagnostic) => diagnostic.severity === 'warn')) {
    return 'warn';
  }
  return 'pass';
}

function effectiveWeights(dimensions, weights = QUALITY_DEFAULT_WEIGHTS) {
  if (!dimensions.visual?.degraded) {
    return { ...weights };
  }
  return {
    visual: 0.15,
    componentMapping: 0.5,
    projectIntegration: 0.35
  };
}

export function aggregateQualityDimensions(dimensions, options = {}) {
  const threshold = options.threshold ?? QUALITY_DEFAULT_THRESHOLD;
  const weights = effectiveWeights(dimensions, options.weights ?? QUALITY_DEFAULT_WEIGHTS);
  const diagnostics = [
    ...(dimensions.visual?.diagnostics ?? []),
    ...(dimensions.componentMapping?.diagnostics ?? []),
    ...(dimensions.projectIntegration?.diagnostics ?? [])
  ];
  const score = clampScore(
    clampScore(dimensions.visual?.score ?? 0) * weights.visual +
    clampScore(dimensions.componentMapping?.score ?? 0) * weights.componentMapping +
    clampScore(dimensions.projectIntegration?.score ?? 0) * weights.projectIntegration
  );
  return {
    score,
    status: qualityStatus(score, threshold, diagnostics),
    weights,
    diagnostics
  };
}

async function pathInfo(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function allowedDarwinRootAlias(current, root, segment, index) {
  if (index !== 0 || !['tmp', 'var'].includes(segment)) {
    return null;
  }
  const aliasTarget = await realpath(current).catch(() => null);
  const expectedTarget = join(root, 'private', segment);
  return aliasTarget === expectedTarget ? aliasTarget : null;
}

async function assertNoSymlinkInSuppliedPath(
  filePath,
  label,
  { leafType = null, allowMissingLeaf = false } = {}
) {
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;

  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (allowMissingLeaf && index === segments.length - 1) {
        return current;
      }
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

export async function prepareQualityOutDir(outDir) {
  const resolvedOutDir = await assertNoSymlinkInSuppliedPath(outDir, 'outDir', {
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertNoSymlinkInSuppliedPath(resolvedOutDir, 'outDir', {
    leafType: 'directory'
  });
  return resolvedOutDir;
}

export async function writeJsonArtifact(filePath, value) {
  await assertNoSymlinkInSuppliedPath(dirname(filePath), 'artifact parent', {
    leafType: 'directory'
  });
  const info = await pathInfo(filePath);
  if (info?.isSymbolicLink()) {
    throw new Error(`artifact uses symlink: ${filePath}`);
  }
  if (info && !info.isFile()) {
    throw new Error(`artifact path is not a file: ${filePath}`);
  }
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}
