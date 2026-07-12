#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { evaluateGaPerformance } from '../src/production/ga/performance.js';
const flag = (name) => { const index = process.argv.indexOf(name); return index < 0 ? null : process.argv[index + 1]; };
const input = flag('--input'); const out = flag('--out'); if (!input || !out) throw new Error('requires --input and --out');
const report = evaluateGaPerformance(JSON.parse(await readFile(input, 'utf8'))); await writeFile(out, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' }); if (report.status !== 'pass') process.exitCode = 1;
