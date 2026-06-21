#!/usr/bin/env node

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { exportPageSpec, inspectDesignFile, parseDesignFile } from './core/pipeline.js';
import { writeHtmlPreview } from './render/html-preview.js';
import { validatePageSpec } from './schema/validate.js';

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function readFlag(args, flagName, fallback = null) {
  const index = args.indexOf(flagName);
  return index === -1 ? fallback : args[index + 1];
}

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function usage() {
  return {
    commands: [
      'pixelrosetta inspect <design-file>',
      'pixelrosetta parse <design-file> --out <dir>',
      'pixelrosetta export <design-file> --profile <profile> --out <dir>',
      'pixelrosetta preview <design-file> --profile <profile> --out <dir>',
      'pixelrosetta validate <page-spec-file>'
    ]
  };
}

async function inspectCommand(args) {
  const designFile = args[0];
  if (!designFile) {
    throw new Error('inspect requires <design-file>');
  }

  printJson(await inspectDesignFile(designFile));
}

async function parseCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  if (!designFile || !outDir) {
    throw new Error('parse requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const ast = await parseDesignFile(designFile);
  const artifactPath = join(outDir, 'design-ast.json');
  await writeJsonArtifact(artifactPath, ast);
  printJson({ artifactPath, diagnostics: ast.diagnostics ?? [] });
}

async function exportCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const profile = readFlag(args, '--profile', 'default');
  if (!designFile || !outDir) {
    throw new Error('export requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  printJson({
    pageSpecPath,
    diagnosticsPath,
    assetCount: spec.assets.length,
    diagnostics: spec.diagnostics
  });
}

async function previewCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const profile = readFlag(args, '--profile', 'default');
  if (!designFile || !outDir) {
    throw new Error('preview requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  const preview = await writeHtmlPreview(spec, outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  printJson({
    pageSpecPath,
    diagnosticsPath,
    previewPath: preview.previewPath,
    diagnostics: spec.diagnostics
  });
}

async function validateCommand(args) {
  const pageSpecFile = args[0];
  if (!pageSpecFile) {
    throw new Error('validate requires <page-spec-file>');
  }

  const spec = JSON.parse(await readFile(pageSpecFile, 'utf8'));
  const result = validatePageSpec(spec);
  printJson(result);
  if (!result.valid) {
    process.exitCode = 1;
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const [command, ...args] = argv;

  if (command === 'inspect') {
    await inspectCommand(args);
    return;
  }

  if (command === 'parse') {
    await parseCommand(args);
    return;
  }

  if (command === 'export') {
    await exportCommand(args);
    return;
  }

  if (command === 'preview') {
    await previewCommand(args);
    return;
  }

  if (command === 'validate') {
    await validateCommand(args);
    return;
  }

  printJson(usage());
  process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((error) => {
    process.stderr.write(`${JSON.stringify({ error: error.message }, null, 2)}\n`);
    process.exitCode = 1;
  });
}
