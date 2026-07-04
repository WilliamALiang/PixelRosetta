import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { assertSafePath, readJsonArtifact } from '../artifacts.js';

export async function loadAdapterFixtures(fixturesDir = null) {
  if (!fixturesDir) return [];
  const safeDir = await assertSafePath(fixturesDir, 'fixturesDir', { mustExist: true, leafType: 'directory' });
  const entries = await readdir(safeDir, { withFileTypes: true });
  const fixtures = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const filePath = join(safeDir, entry.name);
    const value = await readJsonArtifact(filePath, 'adapterFixture', { mustExist: true });
    fixtures.push({ filePath, ...value });
  }
  return fixtures;
}
