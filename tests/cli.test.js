import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const cliPath = new URL('../src/cli.js', import.meta.url);
const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

function runCli(args) {
  return spawnSync(process.execPath, [cliPath.pathname, ...args], {
    encoding: 'utf8'
  });
}

function jsonStdout(result) {
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

test('inspect prints a source summary as JSON', () => {
  const result = runCli(['inspect', fixturePath.pathname]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.importer, 'normalized-json');
  assert.equal(output.pages[0].id, 'page-home');
  assert.equal(output.layerCount, 6);
});

test('parse writes the normalized AST artifact and returns its path', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-parse-'));
  const result = runCli(['parse', fixturePath.pathname, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.artifactPath, join(outDir, 'design-ast.json'));

  const artifact = JSON.parse(await readFile(output.artifactPath, 'utf8'));
  assert.equal(artifact.root.sourceId, 'artboard-home');
});

test('export writes Page Spec and diagnostics artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-export-'));
  const result = runCli(['export', fixturePath.pathname, '--profile', 'default', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(output.assetCount, 1);

  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  assert.equal(spec.componentTree.children[1].target, 'html.button');
});

test('validate returns status 0 for valid specs and status 1 for invalid specs', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-'));
  const exportResult = runCli(['export', fixturePath.pathname, '--out', outDir]);
  assert.equal(exportResult.status, 0);

  const validResult = runCli(['validate', join(outDir, 'page-spec.json')]);
  assert.equal(validResult.status, 0);
  assert.equal(jsonStdout(validResult).valid, true);

  const invalidPath = join(outDir, 'invalid-page-spec.json');
  await writeFile(invalidPath, JSON.stringify({ metadata: {} }), 'utf8');

  const invalidResult = runCli(['validate', invalidPath]);
  assert.equal(invalidResult.status, 1);
  const output = jsonStdout(invalidResult);
  assert.equal(output.valid, false);
  assert.equal(output.diagnostics[0].code, 'schema.required');
});
