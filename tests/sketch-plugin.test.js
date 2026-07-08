import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const pluginRoot = new URL('../sketch-plugin/PixelRosettaNativePack.sketchplugin/', import.meta.url);
const manifestPath = new URL('Contents/Sketch/manifest.json', pluginRoot);
const commandPath = new URL('Contents/Sketch/export-native-pack.js', pluginRoot);
const installScriptPath = new URL('../scripts/install-sketch-plugin.mjs', import.meta.url);
const packageScriptPath = new URL('../scripts/package-sketch-plugin.mjs', import.meta.url);
const packageJsonPath = new URL('../package.json', import.meta.url);

async function readJson(url) {
  return JSON.parse(await readFile(url, 'utf8'));
}

test('Sketch plugin manifest exposes a native pack export command', async () => {
  const manifest = await readJson(manifestPath);

  assert.equal(manifest.identifier, 'com.pixelrosetta.native-pack');
  assert.equal(manifest.compatibleVersion, 3);
  assert.equal(manifest.menu.title, 'PixelRosetta');
  assert.deepEqual(manifest.menu.items, ['com.pixelrosetta.native-pack.export']);
  assert.deepEqual(manifest.commands, [
    {
      name: 'Export Native Pack',
      identifier: 'com.pixelrosetta.native-pack.export',
      script: 'export-native-pack.js',
      handler: 'onRun'
    }
  ]);
});

test('Sketch plugin command delegates to pixelrosetta native-pack', async () => {
  const script = await readFile(commandPath, 'utf8');
  const check = spawnSync(process.execPath, ['--check', commandPath.pathname], { encoding: 'utf8' });

  assert.equal(check.status, 0, check.stderr);
  assert.match(script, /native-pack/);
  assert.match(script, /design-export-manifest\.json/);
  assert.match(script, /assets\/native/);
  assert.match(script, /reference-artboard\.png/);
  assert.match(script, /pixelrosetta-cli\.json/);
});

test('Sketch plugin installer writes repo-local CLI config', async () => {
  const pluginsDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-plugins-'));
  const result = spawnSync(process.execPath, [
    installScriptPath.pathname,
    '--plugins-dir',
    pluginsDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  const config = await readJson(new URL(`file://${output.configPath}`));
  const installedManifest = await readJson(new URL(`file://${join(output.pluginPath, 'Contents', 'Sketch', 'manifest.json')}`));

  assert.equal(output.pluginPath, join(pluginsDir, 'PixelRosettaNativePack.sketchplugin'));
  assert.equal(config.nodePath, process.execPath);
  assert.equal(config.cliPath, join(repoRoot, 'src', 'cli.js'));
  assert.equal(config.repoRoot, repoRoot);
  assert.equal(installedManifest.identifier, 'com.pixelrosetta.native-pack');
});

test('Sketch plugin packager creates a local installable .sketchplugin bundle', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-package-'));
  const result = spawnSync(process.execPath, [
    packageScriptPath.pathname,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  const expectedPluginPath = join(outDir, 'PixelRosettaNativePack.sketchplugin');
  const config = await readJson(new URL(`file://${output.configPath}`));
  const packagedManifest = await readJson(new URL(`file://${join(output.pluginPath, 'Contents', 'Sketch', 'manifest.json')}`));

  assert.equal(output.pluginPath, expectedPluginPath);
  assert.equal(output.mode, 'local');
  assert.equal(config.nodePath, process.execPath);
  assert.equal(config.cliPath, join(repoRoot, 'src', 'cli.js'));
  assert.equal(config.repoRoot, repoRoot);
  assert.equal(packagedManifest.identifier, 'com.pixelrosetta.native-pack');
});

test('Sketch plugin packager can create a portable PATH-based bundle', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-portable-package-'));
  const result = spawnSync(process.execPath, [
    packageScriptPath.pathname,
    '--out',
    outDir,
    '--portable'
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  const configPath = join(output.pluginPath, 'Contents', 'Resources', 'pixelrosetta-cli.json');

  assert.equal(output.pluginPath, join(outDir, 'PixelRosettaNativePack.sketchplugin'));
  assert.equal(output.mode, 'portable');
  assert.equal(output.configPath, null);
  await assert.rejects(readFile(configPath, 'utf8'), /ENOENT/);
});

test('package scripts expose the local Sketch plugin installer and packager', async () => {
  const packageJson = await readJson(packageJsonPath);

  assert.equal(packageJson.scripts['install:sketch-plugin'], 'node scripts/install-sketch-plugin.mjs');
  assert.equal(packageJson.scripts['package:sketch-plugin'], 'node scripts/package-sketch-plugin.mjs');
});
