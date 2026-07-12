#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { runGaReleaseCheck } from '../src/production/ga/release-check.js';

const ALLOWED = new Set(['--input', '--replay-receipt', '--candidate-root', '--evidence-root', '--compatibility-matrix', '--out']);
const values = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  const name = process.argv[index]; const value = process.argv[index + 1];
  if (!ALLOWED.has(name) || !value || values.has(name)) throw new Error(`unknown, repeated, or valueless GA release flag: ${name}`);
  values.set(name, value);
}
for (const name of ALLOWED) if (!values.has(name)) throw new Error(`GA release check requires exactly one ${name}`);
const readinessInput = JSON.parse(await readFile(resolve(values.get('--input')), 'utf8'));
const replayReceipt = JSON.parse(await readFile(resolve(values.get('--replay-receipt')), 'utf8'));
const compatibilityBytes = await readFile(resolve(values.get('--compatibility-matrix')));
const compatibilityMatrixHash = `sha256:${createHash('sha256').update(compatibilityBytes).digest('hex')}`;
const report = await runGaReleaseCheck({
  readinessInput,
  replayReceipt,
  candidateRoot: resolve(values.get('--candidate-root')),
  evidenceRoot: resolve(values.get('--evidence-root')),
  compatibilityMatrixHash,
  generatedAt: new Date().toISOString()
});
const out = resolve(values.get('--out'));
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
process.stdout.write(`${JSON.stringify({ status: report.status, releaseEligible: report.releaseEligible })}\n`);
if (!report.releaseEligible) process.exitCode = 1;
