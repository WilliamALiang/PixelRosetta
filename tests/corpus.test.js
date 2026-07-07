import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  BENCHMARK_CORPUS_SCHEMA_VERSION,
  BENCHMARK_REPORT_SCHEMA_VERSION,
  loadBenchmarkCorpus,
  evaluateBenchmarkGates,
  runBenchmarkCorpus,
  summarizeBenchmarkResults
} from '../src/evaluation/corpus.js';

const manifestFile = new URL('../fixtures/evaluation/v11-corpus.json', import.meta.url).pathname;

test('loadBenchmarkCorpus reads the v11 local corpus manifest', async () => {
  const corpus = await loadBenchmarkCorpus({ manifestFile });

  assert.equal(corpus.schemaVersion, BENCHMARK_CORPUS_SCHEMA_VERSION);
  assert.equal(corpus.cases.length, 2);
  assert.deepEqual(corpus.cases.map((entry) => entry.id), ['normalized-home', 'normalized-home-assets']);
  assert.deepEqual(corpus.thresholds, {
    minAverageScore: 0.95,
    maxFailCount: 0,
    maxDiagnosticCount: 0
  });
});

test('loadBenchmarkCorpus rejects duplicate case ids', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-corpus-duplicates-'));
  const duplicateManifest = join(outDir, 'corpus.json');
  await writeFile(duplicateManifest, JSON.stringify({
    schemaVersion: BENCHMARK_CORPUS_SCHEMA_VERSION,
    cases: [
      { id: 'same', sourceFile: 'fixtures/normalized/home.json' },
      { id: 'same', sourceFile: 'fixtures/normalized/home.json' }
    ]
  }), 'utf8');

  await assert.rejects(
    () => loadBenchmarkCorpus({ manifestFile: duplicateManifest }),
    /Duplicate benchmark case id: same/
  );
});

test('loadBenchmarkCorpus defaults missing thresholds to permissive gates', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-corpus-threshold-default-'));
  const localManifest = join(outDir, 'corpus.json');
  await writeFile(localManifest, JSON.stringify({
    schemaVersion: BENCHMARK_CORPUS_SCHEMA_VERSION,
    cases: [
      { id: 'default-thresholds', sourceFile: 'fixtures/normalized/home.json' }
    ]
  }), 'utf8');

  const corpus = await loadBenchmarkCorpus({ manifestFile: localManifest });

  assert.deepEqual(corpus.thresholds, {
    minAverageScore: 0,
    maxFailCount: Number.MAX_SAFE_INTEGER,
    maxDiagnosticCount: Number.MAX_SAFE_INTEGER
  });
});

test('loadBenchmarkCorpus rejects invalid threshold values', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-corpus-threshold-invalid-'));
  const localManifest = join(outDir, 'corpus.json');
  await writeFile(localManifest, JSON.stringify({
    schemaVersion: BENCHMARK_CORPUS_SCHEMA_VERSION,
    thresholds: {
      minAverageScore: -0.1
    },
    cases: [
      { id: 'invalid-thresholds', sourceFile: 'fixtures/normalized/home.json' }
    ]
  }), 'utf8');

  await assert.rejects(
    () => loadBenchmarkCorpus({ manifestFile: localManifest }),
    /Benchmark threshold minAverageScore must be between 0 and 1/
  );
});

test('summarizeBenchmarkResults returns deterministic counts and score average', () => {
  const summary = summarizeBenchmarkResults([
    { id: 'b', status: 'degraded', score: 0.5, diagnostics: [{ severity: 'warning' }] },
    { id: 'a', status: 'pass', score: 1, diagnostics: [] },
    { id: 'c', status: 'fail', score: 0, diagnostics: [{ severity: 'error' }] }
  ]);

  assert.deepEqual(summary, {
    caseCount: 3,
    passCount: 1,
    degradedCount: 1,
    failCount: 1,
    averageScore: 0.5,
    caseIds: ['a', 'b', 'c'],
    diagnosticCount: 2
  });
});

test('evaluateBenchmarkGates reports pass and fail diagnostics', () => {
  const passing = evaluateBenchmarkGates({
    summary: { averageScore: 0.99, failCount: 0, diagnosticCount: 0 },
    thresholds: { minAverageScore: 0.95, maxFailCount: 0, maxDiagnosticCount: 0 }
  });
  assert.equal(passing.status, 'pass');
  assert.equal(passing.passed, true);
  assert.deepEqual(passing.diagnostics, []);

  const failing = evaluateBenchmarkGates({
    summary: { averageScore: 0.8, failCount: 1, diagnosticCount: 4 },
    thresholds: { minAverageScore: 0.95, maxFailCount: 0, maxDiagnosticCount: 2 }
  });
  assert.equal(failing.status, 'fail');
  assert.equal(failing.passed, false);
  assert.deepEqual(failing.diagnostics.map((entry) => entry.code), [
    'benchmark.gate.averageScoreLow',
    'benchmark.gate.failCountHigh',
    'benchmark.gate.diagnosticCountHigh'
  ]);
});

test('runBenchmarkCorpus writes a deterministic report with an injected runner', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-corpus-runner-'));
  const result = await runBenchmarkCorpus({
    manifestFile,
    outDir,
    runner: async ({ caseSpec, caseOutDir }) => ({
      id: caseSpec.id,
      status: caseSpec.id.endsWith('assets') ? 'degraded' : 'pass',
      score: caseSpec.id.endsWith('assets') ? 0.75 : 1,
      artifacts: [{ path: join(caseOutDir, 'page-spec.json'), role: 'page-spec' }],
      diagnostics: caseSpec.id.endsWith('assets')
        ? [{ code: 'visual.browserUnavailable', severity: 'warning', message: 'Browser unavailable' }]
        : []
    })
  });

  assert.equal(result.schemaVersion, BENCHMARK_REPORT_SCHEMA_VERSION);
  assert.equal(result.summary.caseCount, 2);
  assert.equal(result.summary.passCount, 1);
  assert.equal(result.summary.degradedCount, 1);
  assert.equal(result.cases[1].diagnostics[0].code, 'visual.browserUnavailable');
  assert.equal(result.gateStatus.status, 'fail');
  assert.equal(result.gateStatus.diagnostics[0].code, 'benchmark.gate.averageScoreLow');

  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.deepEqual(report.summary, result.summary);
  assert.deepEqual(report.gateStatus, result.gateStatus);
});

test('runBenchmarkCorpus rejects missing outDir', async () => {
  await assert.rejects(
    () => runBenchmarkCorpus({ manifestFile }),
    /runBenchmarkCorpus requires outDir/
  );
});

test('runBenchmarkCorpus default runner exports Page Spec and validates expected source ids', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-corpus-default-'));
  const result = await runBenchmarkCorpus({ manifestFile, outDir });

  assert.equal(result.summary.caseCount, 2);
  assert.equal(result.summary.failCount, 0);
  assert.equal(result.gateStatus.status, 'pass');
  assert.ok(result.cases.every((entry) => entry.artifacts.some((artifact) => artifact.role === 'page-spec')));
  assert.ok(result.cases.every((entry) => entry.score > 0));
});

test('smoke-corpus script prints a compact ok summary', () => {
  const result = spawnSync(process.execPath, ['scripts/smoke-corpus.mjs'], {
    cwd: new URL('..', import.meta.url).pathname,
    encoding: 'utf8'
  });

  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.caseCount, 2);
  assert.equal(summary.passCount, 2);
  assert.equal(summary.gateStatus, 'pass');
  assert.match(summary.reportFile, /pixelrosetta\.benchmark-report\.json$/);
});
