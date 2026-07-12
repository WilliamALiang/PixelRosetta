import { runBoundedProcess } from '../../security/bounded-process.js';

export async function runHarnessCommand({ cwd, command, args = [], env = process.env, timeoutMs = 120000, maxOutputBytes = 1024 * 1024, signal, cleanupScope } = {}) {
  const result = await runBoundedProcess(command, args, { cwd, env, timeoutMs, maxOutputBytes, signal, cleanupScope, stageId: 'production-harness' });
  return { exitCode: result.status, stdout: result.stdout, stderr: result.stderr, timedOut: result.timedOut };
}
