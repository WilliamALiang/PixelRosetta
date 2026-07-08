import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportPageSpec } from '../src/core/pipeline.js';
import { generateReactUi } from '../src/codegen/react.js';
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

function nestedSpec() {
  return {
    metadata: { page: { name: 'Nested React Codegen' } },
    assets: [],
    diagnostics: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [{
        id: 'card',
        sourceLayerIds: ['card'],
        type: 'group',
        geometry: { x: 24, y: 80, width: 327, height: 120 },
        styles: { fills: ['#ffffff'], radius: 12 },
        children: [{
          id: 'card-title',
          sourceLayerIds: ['card-title'],
          type: 'text',
          geometry: { x: 40, y: 104, width: 160, height: 24 },
          styles: { fills: ['#111827'] },
          text: { content: 'Account', fontSize: 16 },
          children: []
        }]
      }]
    }
  };
}

test('generateReactUi writes source-traceable React artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-helper-'));
  const spec = await exportPageSpec(fixturePath.pathname, { assetOutDir: outDir });

  const result = await generateReactUi(spec, { outDir });
  const appPath = filePath(result, 'App.jsx');
  const cssPath = filePath(result, 'styles.css');

  assert.ok(appPath);
  assert.ok(cssPath);
  const appCode = await readFile(appPath, 'utf8');
  const css = await readFile(cssPath, 'utf8');
  assert.match(appCode, /data-source-id=/);
  assert.match(appCode, /PixelRosetta/);
  assert.match(css, /position: absolute/);
});

test('generateReactUi preserves nested DOM and parent-relative CSS', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-structured-'));

  const result = await generateReactUi(nestedSpec(), { outDir });
  const appCode = await readFile(filePath(result, 'App.jsx'), 'utf8');
  const css = await readFile(filePath(result, 'styles.css'), 'utf8');

  assert.match(appCode, /data-source-id="card"[\s\S]*data-source-id="card-title"[\s\S]*<\/div>\s*<\/div>/);
  assert.match(css, /\.pr-card-title \{[\s\S]*left: 16px;[\s\S]*top: 24px;/);
});

test('CLI generate supports React target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-cli-'));
  const result = runCli(['generate', fixturePath.pathname, '--target', 'react', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(filePath(output, 'App.jsx'), join(outDir, 'App.jsx'));
  assert.equal(filePath(output, 'styles.css'), join(outDir, 'styles.css'));
});

test('generate_ui_code MCP tool supports React target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-mcp-'));
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'react',
    outDir
  });

  assert.equal(filePath(result.structuredContent, 'App.jsx'), join(outDir, 'App.jsx'));
  assert.equal(filePath(result.structuredContent, 'styles.css'), join(outDir, 'styles.css'));
});
