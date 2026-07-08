#!/usr/bin/env node
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginName = 'PixelRosettaNativePack.sketchplugin';
const sourcePluginDir = join(repoRoot, 'sketch-plugin', pluginName);
const defaultOutDir = join(repoRoot, 'dist');

function hasFlag(args, name) {
  return args.includes(name);
}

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

async function writeLocalCliConfig({ targetPluginDir, nodePath, cliPath, sketchtoolPath }) {
  const resourcesDir = join(targetPluginDir, 'Contents', 'Resources');
  const configPath = join(resourcesDir, 'pixelrosetta-cli.json');
  await mkdir(resourcesDir, { recursive: true });
  await writeFile(configPath, `${JSON.stringify({
    nodePath,
    cliPath,
    repoRoot,
    ...(sketchtoolPath ? { sketchtoolPath: resolve(sketchtoolPath) } : {})
  }, null, 2)}\n`, 'utf8');
  return configPath;
}

async function main(argv = process.argv.slice(2)) {
  const outDir = resolve(readFlag(argv, '--out', defaultOutDir));
  const portable = hasFlag(argv, '--portable');
  const nodePath = resolve(readFlag(argv, '--node-path', process.execPath));
  const cliPath = resolve(readFlag(argv, '--cli-path', join(repoRoot, 'src', 'cli.js')));
  const sketchtoolPath = readFlag(argv, '--sketchtool-path', null);
  const targetPluginDir = join(outDir, pluginName);

  await assertSourcePlugin();
  await mkdir(outDir, { recursive: true });
  await rm(targetPluginDir, { recursive: true, force: true });
  await cp(sourcePluginDir, targetPluginDir, { recursive: true });

  const configPath = portable
    ? null
    : await writeLocalCliConfig({ targetPluginDir, nodePath, cliPath, sketchtoolPath });

  process.stdout.write(`${JSON.stringify({
    pluginPath: targetPluginDir,
    mode: portable ? 'portable' : 'local',
    configPath,
    nodePath: portable ? null : nodePath,
    cliPath: portable ? null : cliPath
  }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ error: error.message }, null, 2)}\n`);
  process.exitCode = 1;
});
