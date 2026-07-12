#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { derivePublishedCompatibilityMatrix, deriveRuntimeCompatibilityMatrix } from '../src/production/ga/compatibility.js';
const flag = (name) => { const index = process.argv.indexOf(name); return index < 0 ? null : process.argv[index + 1]; };
const input = flag('--input'); const out = flag('--out'); const runtimeOut = flag('--runtime-out'); if (!input || !out || !runtimeOut) throw new Error('requires --input, --out and --runtime-out');
const evidence = JSON.parse(await readFile(input, 'utf8')); const published = derivePublishedCompatibilityMatrix(evidence); await writeFile(out, `${JSON.stringify(published, null, 2)}\n`, { flag: 'wx' }); await writeFile(runtimeOut, `${JSON.stringify(deriveRuntimeCompatibilityMatrix(published), null, 2)}\n`, { flag: 'wx' });
