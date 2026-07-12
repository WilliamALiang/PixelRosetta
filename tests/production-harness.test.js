import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { prepareVueHarness } from '../src/production/harness/prepare.js';
import { runHarnessCommand } from '../src/production/harness/process.js';

test('harness copies only allowlisted candidate files and installs offline', async () => {
  const packageDir = await mkdtemp(join(tmpdir(), 'pr-harness-candidate-')); await mkdir(join(packageDir, 'pages')); await mkdir(join(packageDir, 'styles'));
  await writeFile(join(packageDir, 'pages/HomePage.vue'), '<template><main>Home</main></template>\n'); await writeFile(join(packageDir, 'styles/generated.css'), '.x{}\n'); await writeFile(join(packageDir, 'verification-cases.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.verification-cases.v1', cases: [{ id: 'home', kind: 'page', importPath: 'pages/HomePage.vue', props: {}, slots: {} }] })); await writeFile(join(packageDir, 'evil.js'), 'throw 1');
  const jobRoot = await mkdtemp(join(tmpdir(), 'pr-harness-job-')); const calls = [];
  const result = await prepareVueHarness({ packageDir, jobRoot, storeDir: join(jobRoot, 'store'), runCommand: async (input) => { calls.push(input); return { exitCode: 0, stdout: '', stderr: '' }; } });
  assert.match(await readFile(join(result.root, 'src/generated-mounts.ts'), 'utf8'), /HomePage/); await assert.rejects(readFile(join(result.root, 'evil.js'))); assert.deepEqual(calls[0].args.slice(0, 3), ['install', '--offline', '--frozen-lockfile']); assert.notEqual(result.evidenceDir, packageDir);
});

test('harness process fails closed on timeout and output limit', async () => {
  await assert.rejects(() => runHarnessCommand({ cwd: process.cwd(), command: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], timeoutMs: 30 }), (error) => error.code === 'production.environment.processTimeout');
  await assert.rejects(() => runHarnessCommand({ cwd: process.cwd(), command: process.execPath, args: ['-e', 'process.stdout.write("x".repeat(4096))'], timeoutMs: 10000, maxOutputBytes: 1024 }), (error) => error.code === 'production.environment.processOutputLimit');
});
