#!/usr/bin/env node
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginName = 'PixelRosettaNativePack.sketchplugin';
const sourcePluginDir = join(repoRoot, 'sketch-plugin', pluginName);
const defaultPluginsDir = join(homedir(), 'Library', 'Application Support', 'com.bohemiancoding.sketch3', 'Plugins');

function readFlag(args, name, fallback = null) {
  const inline = args.find((arg) => arg.startsWith(`${name}=`));
  if (inline) {
    return inline.slice(name.length + 1);
  }
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

async function assertSourcePlugin() {
  await readFile(join(sourcePluginDir, 'Contents', 'Sketch', 'manifest.json'), 'utf8');
  await readFile(join(sourcePluginDir, 'Contents', 'Sketch', 'export-native-pack.js'), 'utf8');
}

async function main(argv = process.argv.slice(2)) {
  const pluginsDir = resolve(readFlag(argv, '--plugins-dir', defaultPluginsDir));
  const nodePath = resolve(readFlag(argv, '--node-path', process.execPath));
  const cliPath = resolve(readFlag(argv, '--cli-path', join(repoRoot, 'src', 'cli.js')));
  const sketchtoolPath = readFlag(argv, '--sketchtool-path', null);
  const targetPluginDir = join(pluginsDir, pluginName);
  const resourcesDir = join(targetPluginDir, 'Contents', 'Resources');
  const configPath = join(resourcesDir, 'pixelrosetta-cli.json');

  await assertSourcePlugin();
  await mkdir(pluginsDir, { recursive: true });
  await rm(targetPluginDir, { recursive: true, force: true });
  await cp(sourcePluginDir, targetPluginDir, { recursive: true });
  await mkdir(resourcesDir, { recursive: true });
  await writeFile(configPath, `${JSON.stringify({
    nodePath,
    cliPath,
    repoRoot,
    ...(sketchtoolPath ? { sketchtoolPath: resolve(sketchtoolPath) } : {})
  }, null, 2)}\n`, 'utf8');

  process.stdout.write(`${JSON.stringify({
    pluginPath: targetPluginDir,
    configPath,
    nodePath,
    cliPath
  }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ error: error.message }, null, 2)}\n`);
  process.exitCode = 1;
});
