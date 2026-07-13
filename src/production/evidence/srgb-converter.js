import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runBoundedProcess } from '../../security/bounded-process.js';

const SIPS = '/usr/bin/sips';
const SRGB_PROFILE = '/System/Library/ColorSync/Profiles/sRGB Profile.icc';

export function createMacOsSrgbConverter({ makeTemporaryDir = (prefix) => mkdtemp(prefix), write = writeFile, read = readFile, remove = (path) => rm(path, { recursive: true, force: true }), runProcess = runBoundedProcess } = {}) {
  return async function convertToSrgb(bytes, { signal } = {}) {
    if (process.platform !== 'darwin' && runProcess === runBoundedProcess) throw new Error('ColorSync PNG conversion requires macOS');
    const directory = await makeTemporaryDir(join(tmpdir(), 'pixelrosetta-srgb-')); const input = join(directory, 'input.png'); const output = join(directory, 'output.png');
    try {
      await write(input, bytes, { mode: 0o600, signal });
      const result = await runProcess(SIPS, ['--matchTo', SRGB_PROFILE, input, '--out', output], { cwd: '/', timeoutMs: 30_000, maxOutputBytes: 64 * 1024, signal, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C', LC_ALL: 'C' }, stageId: 'native-evidence-srgb-conversion' });
      if (result.status !== 0) { const error = new Error(`ColorSync PNG conversion failed with status ${result.status}`); error.code = 'production.environment.colorConversionFailed'; throw error; }
      return await read(output, { signal });
    } finally { await remove(directory); }
  };
}

export const convertMacOsPngToSrgb = createMacOsSrgbConverter();
