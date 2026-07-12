import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const fingerprint = (value) => createHash('sha256').update(String(value).trim()).digest('hex');

async function linuxIdentity(pid) {
  const [bootId, stat] = await Promise.all([readFile('/proc/sys/kernel/random/boot_id', 'utf8'), readFile(`/proc/${pid}/stat`, 'utf8')]);
  const close = stat.lastIndexOf(')');
  const fields = stat.slice(close + 2).trim().split(/\s+/);
  const startTicks = fields[19];
  if (!startTicks) throw new Error('Linux process start identity is unavailable');
  return { bootFingerprint: fingerprint(bootId), processStartFingerprint: fingerprint(startTicks) };
}

async function darwinIdentity(pid) {
  const { stdout: boot } = await execFileAsync('/usr/sbin/sysctl', ['-n', 'kern.boottime'], { encoding: 'utf8', timeout: 5000 });
  const { stdout: start } = await execFileAsync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 });
  if (!boot.trim() || !start.trim()) throw new Error('macOS process identity is unavailable');
  return { bootFingerprint: fingerprint(boot), processStartFingerprint: fingerprint(start) };
}

export async function readProcessIdentity(pid) {
  if (!Number.isInteger(pid) || pid <= 0) throw new TypeError('pid must be a positive integer');
  const measured = process.platform === 'linux' ? await linuxIdentity(pid) : process.platform === 'darwin' ? await darwinIdentity(pid) : null;
  if (!measured) throw new Error(`Process identity is unsupported on ${process.platform}`);
  return { pid, ...measured };
}
export function readCurrentProcessIdentity() { return readProcessIdentity(process.pid); }
export async function observeProcessIdentity(pid) {
  try {
    return { status: 'measured', identity: await readProcessIdentity(pid) };
  } catch (error) {
    if (['ENOENT', 'ESRCH'].includes(error?.code) || (process.platform === 'darwin' && error?.code === 1)) return { status: 'absent' };
    return { status: 'unavailable' };
  }
}
