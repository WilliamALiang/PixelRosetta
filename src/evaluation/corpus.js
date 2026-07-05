import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exportPageSpec } from '../core/pipeline.js';

export const BENCHMARK_CORPUS_SCHEMA_VERSION = 'pixelrosetta.benchmark-corpus.v1';
export const BENCHMARK_REPORT_SCHEMA_VERSION = 'pixelrosetta.benchmark-report.v1';

const repoRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const defaultManifestFile = join(repoRoot, 'fixtures/evaluation/v11-corpus.json');
const defaultThresholds = {
  minAverageScore: 0,
  maxFailCount: Number.MAX_SAFE_INTEGER,
  maxDiagnosticCount: Number.MAX_SAFE_INTEGER
};

function resolveRepoPath(filePath) {
  if (!filePath) {
    return null;
  }
  return resolve(repoRoot, filePath);
}

function safeCaseId(id) {
  const value = String(id ?? '').trim();
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value)) {
    throw new Error(`Invalid benchmark case id: ${value}`);
  }
  return value;
}

function writeJson(filePath, value) {
  return writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function collectSourceLayerIds(node, ids = new Set()) {
  for (const id of node?.sourceLayerIds ?? []) {
    ids.add(id);
  }
  for (const child of node?.children ?? []) {
    collectSourceLayerIds(child, ids);
  }
  return ids;
}

function countLayoutRegions(node) {
  if (!node || typeof node !== 'object') {
    return 0;
  }
  return 1 + (node.children ?? []).reduce((sum, child) => sum + countLayoutRegions(child), 0);
}

function normalizeCase(entry) {
  const id = safeCaseId(entry.id);
  if (!entry.sourceFile) {
    throw new Error(`Benchmark case ${id} requires sourceFile`);
  }
  return {
    id,
    name: String(entry.name ?? id),
    sourceFile: entry.sourceFile,
    expected: {
      sourceLayerIds: Array.isArray(entry.expected?.sourceLayerIds) ? [...entry.expected.sourceLayerIds] : [],
      minLayoutRegions: Number(entry.expected?.minLayoutRegions ?? 0)
    }
  };
}

function normalizeThresholdNumber(value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = value == null ? defaultThresholds[name] : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`Benchmark threshold ${name} must be between ${min} and ${max}`);
  }
  if (name.startsWith('max') && !Number.isInteger(number)) {
    throw new Error(`Benchmark threshold ${name} must be an integer`);
  }
  return number;
}

function normalizeThresholds(thresholds = {}) {
  return {
    minAverageScore: normalizeThresholdNumber(thresholds.minAverageScore, 'minAverageScore', { min: 0, max: 1 }),
    maxFailCount: normalizeThresholdNumber(thresholds.maxFailCount, 'maxFailCount'),
    maxDiagnosticCount: normalizeThresholdNumber(thresholds.maxDiagnosticCount, 'maxDiagnosticCount')
  };
}

export async function loadBenchmarkCorpus({ manifestFile = defaultManifestFile } = {}) {
  const resolvedManifest = resolveRepoPath(manifestFile);
  const parsed = JSON.parse(await readFile(resolvedManifest, 'utf8'));
  if (parsed.schemaVersion !== BENCHMARK_CORPUS_SCHEMA_VERSION) {
    throw new Error(`Benchmark corpus schemaVersion must be ${BENCHMARK_CORPUS_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(parsed.cases) || parsed.cases.length === 0) {
    throw new Error('Benchmark corpus requires a non-empty cases array');
  }

  const cases = parsed.cases.map(normalizeCase);
  const seen = new Set();
  for (const entry of cases) {
    if (seen.has(entry.id)) {
      throw new Error(`Duplicate benchmark case id: ${entry.id}`);
    }
    seen.add(entry.id);
  }

  return {
    schemaVersion: BENCHMARK_CORPUS_SCHEMA_VERSION,
    manifestFile: resolvedManifest,
    thresholds: normalizeThresholds(parsed.thresholds),
    cases
  };
}

export function summarizeBenchmarkResults(results = []) {
  const scores = results.map((entry) => Number(entry.score ?? 0)).filter(Number.isFinite);
  return {
    caseCount: results.length,
    passCount: results.filter((entry) => entry.status === 'pass').length,
    degradedCount: results.filter((entry) => entry.status === 'degraded').length,
    failCount: results.filter((entry) => entry.status === 'fail').length,
    averageScore: scores.length
      ? Number((scores.reduce((sum, value) => sum + value, 0) / scores.length).toFixed(6))
      : 0,
    caseIds: results.map((entry) => entry.id).sort(),
    diagnosticCount: results.reduce((sum, entry) => sum + (entry.diagnostics?.length ?? 0), 0)
  };
}

export function evaluateBenchmarkGates({ summary = {}, thresholds = defaultThresholds } = {}) {
  const normalizedThresholds = normalizeThresholds(thresholds);
  const diagnostics = [];
  const averageScore = Number(summary.averageScore ?? 0);
  const failCount = Number(summary.failCount ?? 0);
  const diagnosticCount = Number(summary.diagnosticCount ?? 0);

  if (averageScore < normalizedThresholds.minAverageScore) {
    diagnostics.push({
      code: 'benchmark.gate.averageScoreLow',
      severity: 'error',
      message: `Average score ${averageScore} is below threshold ${normalizedThresholds.minAverageScore}`,
      metric: 'averageScore',
      actual: averageScore,
      threshold: normalizedThresholds.minAverageScore
    });
  }
  if (failCount > normalizedThresholds.maxFailCount) {
    diagnostics.push({
      code: 'benchmark.gate.failCountHigh',
      severity: 'error',
      message: `Fail count ${failCount} exceeds threshold ${normalizedThresholds.maxFailCount}`,
      metric: 'failCount',
      actual: failCount,
      threshold: normalizedThresholds.maxFailCount
    });
  }
  if (diagnosticCount > normalizedThresholds.maxDiagnosticCount) {
    diagnostics.push({
      code: 'benchmark.gate.diagnosticCountHigh',
      severity: 'error',
      message: `Diagnostic count ${diagnosticCount} exceeds threshold ${normalizedThresholds.maxDiagnosticCount}`,
      metric: 'diagnosticCount',
      actual: diagnosticCount,
      threshold: normalizedThresholds.maxDiagnosticCount
    });
  }

  return {
    status: diagnostics.length ? 'fail' : 'pass',
    passed: diagnostics.length === 0,
    thresholds: normalizedThresholds,
    diagnostics
  };
}

async function defaultCaseRunner({ caseSpec, caseOutDir }) {
  await mkdir(caseOutDir, { recursive: true });
  const pageSpec = await exportPageSpec(resolveRepoPath(caseSpec.sourceFile), { assetOutDir: join(caseOutDir, 'assets') });
  const pageSpecFile = join(caseOutDir, 'page-spec.json');
  await writeJson(pageSpecFile, pageSpec);

  const sourceLayerIds = collectSourceLayerIds(pageSpec.layoutTree);
  const expectedIds = caseSpec.expected?.sourceLayerIds ?? [];
  const missingSourceLayerIds = expectedIds.filter((id) => !sourceLayerIds.has(id));
  const layoutRegionCount = countLayoutRegions(pageSpec.layoutTree);
  const minLayoutRegions = Number(caseSpec.expected?.minLayoutRegions ?? 0);
  const diagnostics = [
    ...missingSourceLayerIds.map((id) => ({
      code: 'benchmark.sourceLayerMissing',
      severity: 'error',
      message: `Expected source layer id is missing from Page Spec: ${id}`,
      sourceLayerIds: [id]
    })),
    ...(layoutRegionCount < minLayoutRegions
      ? [{
          code: 'benchmark.layoutRegionCountLow',
          severity: 'error',
          message: `Expected at least ${minLayoutRegions} layout regions, found ${layoutRegionCount}`
        }]
      : [])
  ];
  const status = diagnostics.some((diagnostic) => diagnostic.severity === 'error') ? 'fail' : 'pass';
  const expectedCount = Math.max(1, expectedIds.length + (minLayoutRegions > 0 ? 1 : 0));
  const penaltyCount = missingSourceLayerIds.length + (layoutRegionCount < minLayoutRegions ? 1 : 0);

  return {
    id: caseSpec.id,
    status,
    score: Number(Math.max(0, 1 - penaltyCount / expectedCount).toFixed(6)),
    artifacts: [{ path: pageSpecFile, role: 'page-spec' }],
    diagnostics,
    metrics: {
      layoutRegionCount,
      expectedSourceLayerIds: expectedIds.length,
      missingSourceLayerIds
    }
  };
}

export async function runBenchmarkCorpus({
  manifestFile = defaultManifestFile,
  outDir,
  runner = defaultCaseRunner
} = {}) {
  if (!outDir) {
    throw new Error('runBenchmarkCorpus requires outDir');
  }

  const corpus = await loadBenchmarkCorpus({ manifestFile });
  const resolvedOutDir = resolve(outDir);
  await mkdir(resolvedOutDir, { recursive: true });

  const results = [];
  for (const caseSpec of corpus.cases) {
    const caseOutDir = join(resolvedOutDir, 'cases', caseSpec.id);
    await mkdir(caseOutDir, { recursive: true });
    const result = await runner({ caseSpec, caseOutDir });
    results.push({
      id: caseSpec.id,
      name: caseSpec.name,
      status: result.status ?? 'fail',
      score: Number(result.score ?? 0),
      artifacts: result.artifacts ?? [],
      diagnostics: result.diagnostics ?? [],
      ...(result.metrics ? { metrics: result.metrics } : {})
    });
  }

  results.sort((left, right) => left.id.localeCompare(right.id));
  const report = {
    schemaVersion: BENCHMARK_REPORT_SCHEMA_VERSION,
    corpus: {
      schemaVersion: corpus.schemaVersion,
      manifestFile: corpus.manifestFile,
      thresholds: corpus.thresholds
    },
    summary: summarizeBenchmarkResults(results),
    cases: results
  };
  report.gateStatus = evaluateBenchmarkGates({
    summary: report.summary,
    thresholds: corpus.thresholds
  });
  const reportFile = join(resolvedOutDir, 'pixelrosetta.benchmark-report.json');
  await writeJson(reportFile, report);
  return { ...report, reportFile };
}
