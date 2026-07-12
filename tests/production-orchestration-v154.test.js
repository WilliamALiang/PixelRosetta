import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runMandatoryGates } from '../src/production/gates/run.js';
import { validateRepairPatch, runBoundedRepair } from '../src/production/repair/loop.js';
import { verifyUiPackage } from '../src/production/verification/verify-package.js';
import { createGateReport } from '../src/production/gates/report.js';
import { evaluateEvidenceGate } from '../src/production/gates/evidence.js';
import { sealUiDeliveryPackage } from '../src/production/delivery/seal.js';
const hash = (c) => `sha256:${c.repeat(64)}`;

test('mandatory gates run in canonical order and append evidence last', async () => { const calls = []; const inputHashes = { candidate: hash('a'), policy: hash('b') }; const runners = Object.fromEntries(['build', 'determinism', 'visual', 'responsive', 'accessibility'].map((gate) => [gate, async () => { calls.push(gate); return createGateReport({ gate, status: 'pass', inputHashes }); }])); const result = await runMandatoryGates({ runners, inputHashes }); assert.deepEqual(calls, ['build', 'determinism', 'visual', 'responsive', 'accessibility']); assert.deepEqual(result.gateReports.map((item) => item.gate), ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence']); assert.equal(result.status, 'pass'); });

test('typed repair rejects arbitrary Vue and stops after three iterations', async () => { assert.equal(validateRepairPatch({ category: 'generated-layout-css', path: 'styles/generated.css', operations: [{ op: 'replace-token', token: '--space', value: '8px' }] }).valid, true); assert.equal(validateRepairPatch({ category: 'vue-source', path: 'pages/Home.vue', source: '<script/>' }).valid, false); let attempts = 0; const result = await runBoundedRepair({ initialMetrics: { score: .8 }, propose: async () => ({ category: 'generated-layout-css', path: 'styles/generated.css', operations: [{ op: 'replace-token', token: '--space', value: '8px' }] }), apply: async () => {}, evaluate: async () => { attempts += 1; return { status: 'blocked', metrics: { score: .8 + attempts / 100 } }; } }); assert.equal(attempts, 3); assert.equal(result.status, 'blocked'); });

test('read-only package verification detects sealed file drift', async () => { const packageDir = await mkdtemp(join(tmpdir(), 'pr-verify-')); await writeFile(join(packageDir, 'page.vue'), '<template/>'); const inputHashes = { candidate: hash('a'), policy: hash('b') }; const base = ['build', 'determinism', 'visual', 'responsive', 'accessibility'].map((gate) => createGateReport({ gate, status: 'pass', inputHashes })); const evidence = evaluateEvidenceGate({ gateReports: base, inputHashes }); await sealUiDeliveryPackage({ packageDir, jobId: 'job', requestHash: hash('c'), policyHash: hash('b'), gateReports: [...base, evidence] }); assert.equal((await verifyUiPackage({ packageDir })).status, 'pass'); await writeFile(join(packageDir, 'page.vue'), '<template>drift</template>'); assert.equal((await verifyUiPackage({ packageDir })).status, 'blocked'); });
