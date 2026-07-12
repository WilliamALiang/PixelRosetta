import { spawn } from 'node:child_process';

import { ProductionCancelledError, throwIfProductionCancelled } from '../production/cancellation.js';

const running = (child) => child.pid && child.exitCode === null && child.signalCode === null;
function waitForClose(child, milliseconds) {
  if (!running(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), milliseconds); const onClose = () => finish(true);
    function finish(closed) { clearTimeout(timer); child.removeListener('close', onClose); resolve(closed); }
    child.once('close', onClose);
  });
}
function signalPosixGroup(child, signal) { try { process.kill(-child.pid, signal); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
function posixGroupExists(pid) { try { process.kill(-pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } }
async function waitForPosixGroupExit(pid, milliseconds) {
  const deadline = Date.now() + milliseconds;
  while (posixGroupExists(pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  return !posixGroupExists(pid);
}
function taskkill(pid) { return new Promise((resolve, reject) => { const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); killer.once('error', reject); killer.once('close', resolve); }); }
async function terminateProcessTree(child) {
  if (!running(child)) return;
  if (process.platform === 'win32') { await taskkill(child.pid); await waitForClose(child, 2_000); return; }
  const groupId = child.pid;
  signalPosixGroup(child, 'SIGTERM');
  await waitForClose(child, 250);
  if (await waitForPosixGroupExit(groupId, 250)) return;
  signalPosixGroup(child, 'SIGKILL');
  await waitForClose(child, 2_000);
  await waitForPosixGroupExit(groupId, 2_000);
}
function processError(code, message, details) { const error = new Error(message); error.code = code; Object.assign(error, details); return error; }

export function runBoundedProcess(executable, args, { cwd, timeoutMs, maxOutputBytes, signal, cleanupScope, stageId = 'native-evidence-process', env = process.env } = {}) {
  throwIfProductionCancelled(signal);
  if (typeof executable !== 'string' || !executable || !Array.isArray(args) || args.some((item) => typeof item !== 'string')) throw new TypeError('runBoundedProcess requires an executable and string argument array');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new TypeError('timeoutMs must be a positive integer');
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes <= 0) throw new TypeError('maxOutputBytes must be a positive integer');
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = []; const stderr = []; let observedBytes = 0; let stopReason = null; let spawnError = null; let stopping = null; let settled = false;
    const stop = (reason) => { if (!stopReason) stopReason = reason; if (!stopping) stopping = terminateProcessTree(child); return stopping; };
    const unregisterCleanup = cleanupScope?.register({ stageId, resourceKind: 'child-process', cleanup: () => stop('cleanup') }) ?? (() => {});
    const capture = (target) => (chunk) => { const bytes = Buffer.from(chunk); const remaining = Math.max(0, maxOutputBytes - observedBytes); if (remaining) target.push(bytes.subarray(0, remaining)); observedBytes += bytes.length; if (observedBytes > maxOutputBytes) void stop('output-limit'); };
    child.stdout.on('data', capture(stdout)); child.stderr.on('data', capture(stderr));
    const onAbort = () => { void stop('cancelled'); }; signal?.addEventListener('abort', onAbort, { once: true }); if (signal?.aborted) onAbort();
    const timer = setTimeout(() => { void stop('timeout'); }, timeoutMs);
    child.once('error', (error) => { spawnError = error; void stop('spawn-error'); });
    child.once('close', async (status, exitSignal) => {
      if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
      try { await stopping; } catch (error) { unregisterCleanup(); reject(error); return; }
      unregisterCleanup();
      const result = { status: Number.isInteger(status) ? status : -1, signal: exitSignal ?? null, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8'), timedOut: stopReason === 'timeout' };
      if (stopReason === 'cancelled' || signal?.aborted) reject(new ProductionCancelledError());
      else if (stopReason === 'timeout') reject(processError('production.environment.processTimeout', `Process timed out after ${timeoutMs} ms`, result));
      else if (stopReason === 'output-limit') reject(processError('production.environment.processOutputLimit', `Process output exceeded ${maxOutputBytes} bytes`, result));
      else if (spawnError) reject(spawnError); else resolve(result);
    });
  });
}
