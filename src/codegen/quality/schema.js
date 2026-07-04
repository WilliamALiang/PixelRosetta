import {
  prepareArtifactOutDir,
  writeJsonArtifact as writeSharedJsonArtifact
} from '../artifacts.js';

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

export async function prepareQualityOutDir(outDir) {
  return prepareArtifactOutDir(outDir, 'outDir');
}

export async function writeJsonArtifact(filePath, value) {
  return writeSharedJsonArtifact(filePath, value);
}
