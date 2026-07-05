#!/usr/bin/env node

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runBenchmarkCorpus } from '../src/evaluation/corpus.js';

const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-benchmark-corpus-'));
const report = await runBenchmarkCorpus({ outDir });

console.log(JSON.stringify({
  ok: report.summary.failCount === 0 && report.gateStatus?.passed === true,
  reportFile: report.reportFile,
  gateStatus: report.gateStatus?.status ?? 'missing',
  caseCount: report.summary.caseCount,
  passCount: report.summary.passCount,
  degradedCount: report.summary.degradedCount,
  failCount: report.summary.failCount,
  averageScore: report.summary.averageScore
}, null, 2));
