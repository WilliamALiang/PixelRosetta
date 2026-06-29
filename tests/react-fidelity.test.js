import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateReactUi } from '../src/codegen/react.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);
const cliPath = new URL('../src/cli.js', import.meta.url);

test('component React profile emits source-traceable component functions', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-fidelity-'));
  const spec = await exportPageSpec(fixturePath.pathname, { assetOutDir: outDir });
  const result = await generateReactUi(spec, { outDir, profile: 'component' });
  const appPath = result.files.find((file) => file.path.endsWith('App.jsx')).path;
  const appCode = await readFile(appPath, 'utf8');

  assert.equal(result.profile, 'component');
  assert.match(appCode, /function PrimaryButton/);
  assert.match(appCode, /data-source-id="primary-button"/);
  assert.match(appCode, /className="pr-node pr-primary-button"/);
});

test('convert CLI exports Page Spec and React component profile in one command', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-convert-react-'));
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'react',
    '--react-profile',
    'component',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.codegen.profile, 'component');
  assert.ok(output.codegen.files.some((file) => file.path.endsWith('App.jsx')));
});
