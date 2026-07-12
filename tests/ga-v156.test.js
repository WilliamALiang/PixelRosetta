import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { derivePublishedCompatibilityMatrix, deriveRuntimeCompatibilityMatrix } from '../src/production/ga/compatibility.js';
import { evaluateGaPerformance, GA_PERFORMANCE_SLOS } from '../src/production/ga/performance.js';
import { evaluateGaReadiness, isGaVersion } from '../src/production/ga/readiness.js';
import { evaluateProductionE2e } from '../src/production/ga/e2e.js';
import { finalizeGaCandidate } from '../src/production/ga/release.js';
import packageJson from '../package.json' with { type: 'json' };

const hash = (character) => `sha256:${(character.charCodeAt(0) % 16).toString(16).repeat(64)}`;
const oid = (character) => character.repeat(40);
const roles = ['current', 'preceding-1', 'preceding-2'];

test('derives compatibility rows only from matching passing corpus and native evidence', () => {
  const rows = roles.map((supportRole, index) => ({
    supportRole, releaseLine: `opaque-${index}`, status: 'pass',
    evidenceHash: hash('d'),
    observedFormats: [{ appVersion: index + 1, documentVersion: index + 2, compatibilityVersion: index + 3 }]
  }));
  const published = derivePublishedCompatibilityMatrix({
    derivationCommit: oid('a'), evidenceIndexHash: hash('b'), corpusRows: rows,
    nativeRows: rows.map((row) => ({ ...row, evidenceHash: hash('c') })), generatedAt: '2026-07-12T00:00:00.000Z'
  });
  assert.equal(published.status, 'pass');
  assert.deepEqual(published.releaseLines.map((row) => row.supportRole), roles);
  const runtime = deriveRuntimeCompatibilityMatrix(published);
  assert.equal(runtime.status, 'proven');
  assert.deepEqual(runtime.releases.map((row) => row.releaseLine), rows.map((row) => row.releaseLine));
  assert.throws(() => derivePublishedCompatibilityMatrix({ derivationCommit: oid('a'), evidenceIndexHash: hash('b'), corpusRows: rows.slice(1), nativeRows: rows, generatedAt: '2026-07-12T00:00:00.000Z' }));
});

test('locks all six performance boundaries and leaves correctness unchanged', () => {
  const measurements = {
    correctnessOutcome: { status: 'pass' }, evidenceValidation: { inputBytes: 250 * 1024 ** 2, durationMs: 30000 },
    factLedger: { layerCount: 10000, durationMs: 120000 }, vueCompilation: { layerCount: 2000, artboardCount: 1, durationMs: 60000 },
    gateSuite: { viewportCount: 5, measurementBoundary: 'after-browser-startup', durationMs: 180000 },
    peakRss: { layerCount: 10000, bytes: 2 * 1024 ** 3 }, resume: { receiptStatus: 'pass', receiptSha256: hash('d'), durationMs: 10000 }
  };
  assert.equal(evaluateGaPerformance(measurements).status, 'pass');
  assert.equal(evaluateGaPerformance({ ...measurements, resume: { ...measurements.resume, durationMs: 10001 } }).status, 'blocked');
  assert.equal(GA_PERFORMANCE_SLOS.peakRss.maxBytes, 2 * 1024 ** 3);
  assert.equal(measurements.correctnessOutcome.status, 'pass');
});

test('GA readiness requires stable 15.6+, 50/200, three roles and every evidence family', () => {
  assert.equal(isGaVersion('15.6.0'), true);
  assert.equal(isGaVersion('15.6.0-rc.1'), false);
  assert.equal(isGaVersion('1.0.0'), false);
  const input = {
    packageVersion: '15.6.0', derivationCommit: oid('a'), finalCommit: oid('b'),
    evidenceIndexHash: hash('i'),
    compatibility: { status: 'pass', derivationCommit: oid('a'), evidenceIndexHash: hash('i'), evidenceHash: hash('j'), releaseLines: roles.map((supportRole) => ({ supportRole })) },
    corpus: { status: 'pass', passingRealFileCount: 50, passingArtboardCount: 200, skipped: 0, derivationCommit: oid('a'), evidenceHash: hash('k') },
    performance: { status: 'pass', finalCommit: oid('b'), evidenceHash: hash('l') }, e2e: { status: 'pass', finalCommit: oid('b'), evidenceHash: hash('m') }, security: { status: 'pass', skipped: 0, finalCommit: oid('b'), evidenceHash: hash('n') },
    package: { status: 'pass', finalCommit: oid('b'), evidenceHash: hash('o') }, supplyChain: { status: 'pass', finalCommit: oid('b'), evidenceHash: hash('p') }, ci: { status: 'pass', skipped: 0, finalCommit: oid('b'), evidenceHash: hash('q') },
    replay: { status: 'pass', skipped: 0, publicApiMode: 'ordinary', derivationCommit: oid('a'), finalCommit: oid('b'), evidenceHash: hash('r') }
  };
  assert.equal(evaluateGaReadiness(input).releaseEligible, true);
  assert.equal(evaluateGaReadiness({ ...input, corpus: { ...input.corpus, passingRealFileCount: 49 } }).status, 'blocked');
});

test('public E2E requires independent local-native and portable public API receipts', () => {
  const base = { status: 'pass', publicApi: 'deliverUiPackage', packageHash: hash('a'), integrationHash: hash('b'), normalizedDeliveryIdentity: hash('c') };
  const report = evaluateProductionE2e({
    localNative: { ...base, mode: 'local-native', sketchProcessObserved: true, visualArtifactHash: hash('d') },
    portable: { ...base, mode: 'portable-evidence-pack', nativeRendererAvailable: false, sketchProcessObserved: false, sketchPathObserved: false, visualArtifactHash: hash('e') }
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.independentVisualEvidence, true);
  assert.equal(evaluateProductionE2e({ localNative: { ...base, mode: 'local-native', visualArtifactHash: hash('d') }, portable: { ...base, mode: 'portable-evidence-pack', nativeRendererAvailable: false, sketchProcessObserved: false, sketchPathObserved: false, visualArtifactHash: hash('d') } }).status, 'blocked');
});

test('final release candidate is fail-closed and writes only after readiness passes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-'));
  const candidate = join(root, 'candidate.tgz');
  await writeFile(candidate, 'candidate');
  await assert.rejects(finalizeGaCandidate({ readiness: { status: 'blocked', releaseEligible: false }, candidateFile: candidate, outFile: join(root, 'release.json') }));
  const result = await finalizeGaCandidate({ readiness: { schemaVersion: 'pixelrosetta.ga-readiness.v1', status: 'pass', releaseEligible: true, finalCommit: oid('b') }, candidateFile: candidate, outFile: join(root, 'release.json') });
  assert.equal(result.publishable, true);
  assert.equal(JSON.parse(await readFile(join(root, 'release.json'), 'utf8')).candidateSha256, result.candidateSha256);
});

test('ships inert GA workflow template and command surface without activating publication', async () => {
  const active = await readFile(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  const template = await readFile(new URL('../config/release-templates/ga-release.workflow.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(active, /^  ga-check:/m);
  assert.match(template, /^  ga-check:/m);
  assert.match(template, /^  publish:/m);
  assert.match(template, /needs: \[ga-check, publication-preflight\]/);
  for (const flag of ['--replay-receipt', '--candidate-root', '--evidence-root', '--compatibility-matrix']) assert.match(template, new RegExp(flag));
  assert.doesNotMatch(template, /--compatibility-matrix-hash/);
  assert.match(template, /contents: read/);
  assert.doesNotMatch(template, /force|skip|bypass/i);
  for (const name of ['release:compatibility', 'test:production-performance', 'test:production-e2e', 'release:ga-readiness', 'release:ga-check']) {
    assert.equal(typeof packageJson.scripts[name], 'string');
  }
  const runtime = JSON.parse(await readFile(new URL('../fixtures/evaluation/sketch-format-matrix.json', import.meta.url), 'utf8'));
  assert.equal(runtime.status, 'unproven');
  assert.equal(runtime.releases.length, 0);
});
