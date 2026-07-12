import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { createProductionCleanupScope } from '../src/production/cancellation.js';
import { runBoundedProcess } from '../src/security/bounded-process.js';

const fixturePath = fileURLToPath(new URL('./helpers/process-tree-child.js', import.meta.url));
function alive(pid) { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } }

test('runBoundedProcess kills a timed-out process group including its grandchild', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-process-timeout-')); const pidFile = join(root, 'pids.json');
  await assert.rejects(() => runBoundedProcess(process.execPath, [fixturePath, pidFile], { timeoutMs: 500, maxOutputBytes: 1024 }), (error) => error.code === 'production.environment.processTimeout' && error.timedOut === true);
  const pids = JSON.parse(await readFile(pidFile, 'utf8')); assert.equal(alive(pids.parentPid), false); assert.equal(alive(pids.grandchildPid), false);
});

test('runBoundedProcess treats AbortSignal as cancellation and deregisters cleanup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-process-cancel-')); const controller = new AbortController(); const cleanupScope = createProductionCleanupScope(); setTimeout(() => controller.abort(), 100);
  await assert.rejects(() => runBoundedProcess(process.execPath, [fixturePath, join(root, 'pids.json')], { timeoutMs: 10_000, maxOutputBytes: 1024, signal: controller.signal, cleanupScope, stageId: 'native-evidence-test' }), (error) => error.code === 'production.job.cancelled');
  assert.deepEqual(await cleanupScope.cleanupAll(), []);
});

test('runBoundedProcess caps combined stdout and stderr and kills the tree', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-process-output-'));
  await assert.rejects(() => runBoundedProcess(process.execPath, [fixturePath, join(root, 'pids.json'), 'overflow'], { timeoutMs: 10_000, maxOutputBytes: 1024 }), (error) => error.code === 'production.environment.processOutputLimit' && Buffer.byteLength(error.stdout) <= 1024);
});
