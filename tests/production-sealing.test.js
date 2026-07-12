import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGateReport } from '../src/production/gates/report.js';
import { evaluateEvidenceGate } from '../src/production/gates/evidence.js';
import { sealUiDeliveryPackage } from '../src/production/delivery/seal.js';

const hash = (c) => `sha256:${c.repeat(64)}`; const gates = ['build', 'determinism', 'visual', 'responsive', 'accessibility'];
const reports = () => gates.map((gate) => createGateReport({ gate, status: 'pass', inputHashes: { candidate: hash('a'), policy: hash('b') } }));

test('evidence gate blocks missing or failed mandatory report', () => { assert.equal(evaluateEvidenceGate({ gateReports: reports().slice(0, 4), inputHashes: { candidate: hash('a'), policy: hash('b') } }).status, 'blocked'); const failed = reports(); failed[0] = createGateReport({ gate: 'build', status: 'blocked', inputHashes: { candidate: hash('a'), policy: hash('b') } }); assert.equal(evaluateEvidenceGate({ gateReports: failed, inputHashes: { candidate: hash('a'), policy: hash('b') } }).status, 'blocked'); assert.equal(evaluateEvidenceGate({ gateReports: reports(), inputHashes: { candidate: hash('a'), policy: hash('b') } }).status, 'pass'); });

test('sealer writes delivery manifest last only for six passing canonical reports', async () => { const packageDir = await mkdtemp(join(tmpdir(), 'pr-seal-')); await writeFile(join(packageDir, 'page.vue'), '<template/>'); const evidence = evaluateEvidenceGate({ gateReports: reports(), inputHashes: { candidate: hash('a'), policy: hash('b') } }); const all = [...reports(), evidence]; const result = await sealUiDeliveryPackage({ packageDir, jobId: 'job-a', requestHash: hash('c'), policyHash: hash('b'), gateReports: all }); assert.equal(result.status, 'pass'); const manifest = JSON.parse(await readFile(join(packageDir, 'delivery-manifest.json'), 'utf8')); assert.equal(manifest.state, 'sealed'); assert.equal(manifest.gateReports.length, 6); });

test('sealer leaves no manifest when a gate is absent', async () => { const packageDir = await mkdtemp(join(tmpdir(), 'pr-no-seal-')); await assert.rejects(() => sealUiDeliveryPackage({ packageDir, jobId: 'job-a', requestHash: hash('c'), policyHash: hash('b'), gateReports: reports() })); await assert.rejects(access(join(packageDir, 'delivery-manifest.json'))); });
