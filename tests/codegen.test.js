import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateHtmlUi } from '../src/codegen/html.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { callPixelRosettaTool } from '../src/mcp/tools.js';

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

function filePath(result, suffix) {
  return result.files.find((file) => file.path.endsWith(suffix))?.path;
}

test('generateHtmlUi writes source-traceable static HTML and CSS files', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-codegen-helper-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateHtmlUi(spec, { outDir });
  const htmlPath = filePath(result, 'index.html');
  const cssPath = filePath(result, 'styles.css');
  const reportPath = filePath(result, 'generation-report.json');

  assert.ok(htmlPath);
  assert.ok(cssPath);
  assert.ok(reportPath);
  assert.deepEqual(result.diagnostics, []);

  const html = await readFile(htmlPath, 'utf8');
  const css = await readFile(cssPath, 'utf8');
  const report = JSON.parse(await readFile(reportPath, 'utf8'));

  assert.match(html, /data-source-id="hero-title"/);
  assert.match(html, /PixelRosetta/);
  assert.match(css, /position: absolute/);
  assert.match(css, /left: 96px/);
  assert.deepEqual(report.diagnostics, []);
});

test('CLI generate command writes source-traceable static HTML and CSS files', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-codegen-cli-'));
  const result = runCli(['generate', fixturePath.pathname, '--target', 'html', '--profile', 'default', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const htmlPath = filePath(output, 'index.html');
  const cssPath = filePath(output, 'styles.css');
  assert.equal(htmlPath, join(outDir, 'index.html'));
  assert.equal(cssPath, join(outDir, 'styles.css'));

  const html = await readFile(htmlPath, 'utf8');
  const css = await readFile(cssPath, 'utf8');
  assert.match(html, /data-source-id="primary-button"/);
  assert.match(css, /position: absolute/);
});

test('generate_ui_code MCP tool writes source-traceable static HTML and CSS files', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-codegen-mcp-'));
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    profile: 'default',
    target: 'html',
    outDir
  });

  const htmlPath = filePath(result.structuredContent, 'index.html');
  const cssPath = filePath(result.structuredContent, 'styles.css');
  assert.equal(htmlPath, join(outDir, 'index.html'));
  assert.equal(cssPath, join(outDir, 'styles.css'));
  assert.deepEqual(result.structuredContent.diagnostics, []);
});
