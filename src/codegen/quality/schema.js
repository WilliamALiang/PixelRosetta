import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

export const QUALITY_REPORT_SCHEMA_VERSION = 'pixelrosetta.quality-report.v1';
export const QUALITY_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.quality-repair-plan.v1';
export const QUALITY_DEFAULT_THRESHOLD = 0.85;
export const QUALITY_DEFAULT_WEIGHTS = {
  visual: 0.35,
  componentMapping: 0.4,
  projectIntegration: 0.25
};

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

async function assertNoSymlinkInSuppliedPath(
  filePath,
  label,
  { mustExist = true, leafType = null, allowMissingLeaf = false } = {}
) {
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;
  let missingLeaf = false;

  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (!allowMissingLeaf) {
        throw new Error(`${label} does not exist: ${filePath}`);
      }
      missingLeaf = index === segments.length - 1;
      break;
    }
    if (info.isSymbolicLink()) {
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

  if (!allowMissingLeaf && mustExist && missingLeaf) {
    throw new Error(`${label} does not exist: ${filePath}`);
  }

  return absolutePath;
}

export async function prepareQualityOutDir(outDir) {
  const resolvedOutDir = await assertNoSymlinkInSuppliedPath(outDir, 'outDir', {
    mustExist: false,
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertNoSymlinkInSuppliedPath(resolvedOutDir, 'outDir', {
    mustExist: true,
    leafType: 'directory'
  });
  return resolvedOutDir;
}

export async function writeJsonArtifact(filePath, value) {
  await assertNoSymlinkInSuppliedPath(dirname(filePath), 'artifact parent', {
    mustExist: true,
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
