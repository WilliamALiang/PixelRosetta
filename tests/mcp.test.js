import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { callPixelRosettaTool, pixelRosettaTools } from '../src/mcp/tools.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('exports the v1 MCP tool definitions', () => {
  assert.deepEqual(
    pixelRosettaTools.map((tool) => tool.name),
    ['inspect_design_file', 'parse_design_file', 'export_page_spec', 'validate_page_spec']
  );

  for (const tool of pixelRosettaTools) {
    assert.equal(tool.inputSchema.type, 'object');
    assert.ok(tool.description.length > 20);
  }
});

test('inspect_design_file returns structured source data', async () => {
  const result = await callPixelRosettaTool('inspect_design_file', {
    designFile: fixturePath.pathname
  });

  assert.equal(result.structuredContent.importer, 'normalized-json');
  assert.equal(result.structuredContent.pages[0].id, 'page-home');
});

test('parse_design_file writes an AST artifact path', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-parse-'));
  const result = await callPixelRosettaTool('parse_design_file', {
    designFile: fixturePath.pathname,
    outDir
  });

  assert.equal(result.structuredContent.artifactPath, join(outDir, 'design-ast.json'));
  const artifact = JSON.parse(await readFile(result.structuredContent.artifactPath, 'utf8'));
  assert.equal(artifact.root.sourceId, 'artboard-home');
});

test('export_page_spec writes Page Spec artifacts and returns references', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-export-'));
  const result = await callPixelRosettaTool('export_page_spec', {
    designFile: fixturePath.pathname,
    profile: 'default',
    outDir
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(result.structuredContent.assetCount, 1);
});

test('validate_page_spec returns validation diagnostics for artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-validate-'));
  const exportResult = await callPixelRosettaTool('export_page_spec', {
    designFile: fixturePath.pathname,
    outDir
  });

  const result = await callPixelRosettaTool('validate_page_spec', {
    pageSpecFile: exportResult.structuredContent.pageSpecPath
  });

  assert.deepEqual(result.structuredContent, { valid: true, diagnostics: [] });
});
