import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { completeProductionDelivery } from '../src/production/delivery/execute.js';
import { createGateReport } from '../src/production/gates/report.js';
const hash = (c) => `sha256:${c.repeat(64)}`;

test('internal delivery execution seals only after gates and policy pass', async () => { const packageDir = await mkdtemp(join(tmpdir(), 'pr-deliver-v154-')); await writeFile(join(packageDir, 'page.vue'), '<template/>'); const inputHashes = { candidate: hash('a'), policy: hash('b') }; const runners = Object.fromEntries(['build', 'determinism', 'visual', 'responsive', 'accessibility'].map((gate) => [gate, async () => createGateReport({ gate, status: 'pass', inputHashes })])); const result = await completeProductionDelivery({ packageDir, jobId: 'job', requestHash: hash('c'), policyHash: hash('b'), inputHashes, runners, factLedger: { status: 'complete', facts: [] }, evidenceValidation: { status: 'pass' }, compilerPlan: { status: 'pass', uncertainties: [] } }); assert.equal(result.status, 'pass'); assert.equal(result.state, 'sealed'); assert.equal(result.gateReports.length, 6); });

test('internal delivery execution never seals a failed gate', async () => { const packageDir = await mkdtemp(join(tmpdir(), 'pr-block-v154-')); const inputHashes = { candidate: hash('a'), policy: hash('b') }; const runners = Object.fromEntries(['build', 'determinism', 'visual', 'responsive', 'accessibility'].map((gate) => [gate, async () => createGateReport({ gate, status: gate === 'visual' ? 'blocked' : 'pass', inputHashes })])); const result = await completeProductionDelivery({ packageDir, jobId: 'job', requestHash: hash('c'), policyHash: hash('b'), inputHashes, runners, factLedger: { status: 'complete', facts: [] }, evidenceValidation: { status: 'pass' }, compilerPlan: { status: 'pass', uncertainties: [] } }); assert.equal(result.status, 'blocked'); });
