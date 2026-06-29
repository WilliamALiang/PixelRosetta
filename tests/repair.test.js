import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateHtmlUi } from '../src/codegen/html.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { callPixelRosettaTool } from '../src/mcp/tools.js';
import { applyHtmlRepairPlan } from '../src/repair/apply-html.js';
import { createRepairPlan } from '../src/repair/plan.js';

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

function syntheticDiffReport() {
  return {
    valid: false,
    totalPixels: 1440 * 900,
    changedPixels: 168 * 48,
    changedRatio: 0.006222,
    threshold: 0.01,
    diffImagePath: '/tmp/diff.png',
    analysis: {
      classification: 'localized',
      clusters: [
        {
          bounds: { x: 96, y: 196, width: 168, height: 48 },
          changedPixels: 168 * 48,
          changedRatio: 0.006222
        }
      ]
    },
    diagnostics: []
  };
}

test('createRepairPlan emits source-traceable CSS geometry suggestions', async () => {
  const spec = await exportPageSpec(fixturePath.pathname);
  const plan = await createRepairPlan({
    pageSpec: spec,
    diffReport: syntheticDiffReport()
  });

  assert.equal(plan.suggestions[0].sourceLayerIds.includes('primary-button'), true);
  assert.equal(plan.suggestions[0].patchType, 'css-geometry');
  assert.equal(plan.suggestions[0].confidence > 0.5, true);
  assert.deepEqual(plan.diagnostics, []);
});

test('repair-plan CLI and MCP write repair plan artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-plan-'));
  const spec = await exportPageSpec(fixturePath.pathname);
  const specPath = join(outDir, 'page-spec.json');
  const diffPath = join(outDir, 'diff-report.json');
  await writeFile(specPath, JSON.stringify(spec, null, 2), 'utf8');
  await writeFile(diffPath, JSON.stringify(syntheticDiffReport(), null, 2), 'utf8');

  const cliResult = runCli(['repair-plan', specPath, diffPath, '--out', outDir]);
  assert.equal(cliResult.status, 0);
  const cliOutput = jsonStdout(cliResult);
  assert.equal(cliOutput.planPath, join(outDir, 'repair-plan.json'));
  assert.equal(cliOutput.suggestions[0].sourceLayerIds.includes('primary-button'), true);

  const mcpResult = await callPixelRosettaTool('create_repair_plan', {
    pageSpecFile: specPath,
    diffReportFile: diffPath,
    outDir
  });
  assert.equal(mcpResult.structuredContent.planPath, join(outDir, 'repair-plan.json'));
  assert.equal(mcpResult.structuredContent.suggestions[0].patchType, 'css-geometry');
});

test('applyHtmlRepairPlan applies bounded source-matched CSS repairs', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-apply-'));
  const spec = await exportPageSpec(fixturePath.pathname, { assetOutDir: outDir });
  await generateHtmlUi(spec, { outDir });
  const repairPlan = await createRepairPlan({
    pageSpec: spec,
    diffReport: {
      ...syntheticDiffReport(),
      analysis: {
        classification: 'localized',
        clusters: [
          {
            bounds: { x: 100, y: 200, width: 120, height: 40 },
            changedPixels: 120 * 40,
            changedRatio: 0.003704
          }
        ]
      }
    }
  });

  const result = await applyHtmlRepairPlan({
    generatedDir: outDir,
    repairPlan,
    maxPatches: 1
  });

  assert.equal(result.applied.length, 1);
  assert.equal(result.skipped.length > 0, true);
  const css = await readFile(join(outDir, 'styles.css'), 'utf8');
  assert.match(css, /\.pr-primary-button \{/);
  assert.match(css, /left: 100px;/);
  assert.match(css, /top: 200px;/);
  assert.match(css, /width: 120px;/);
  assert.match(css, /height: 40px;/);
});

test('repair-html CLI and MCP enforce max patch limits', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-cli-'));
  const spec = await exportPageSpec(fixturePath.pathname, { assetOutDir: outDir });
  await generateHtmlUi(spec, { outDir });
  const repairPlan = {
    suggestions: [
      {
        id: 'repair-primary-button-0',
        sourceLayerIds: ['primary-button'],
        patchType: 'css-geometry',
        confidence: 0.9,
        patch: { left: 100, top: 200, width: 120, height: 40 }
      },
      {
        id: 'repair-hero-title-1',
        sourceLayerIds: ['hero-title'],
        patchType: 'css-opacity',
        confidence: 0.9,
        patch: { opacity: 0.5 }
      }
    ],
    diagnostics: []
  };
  const planPath = join(outDir, 'repair-plan.json');
  await writeFile(planPath, JSON.stringify(repairPlan, null, 2), 'utf8');

  const cliResult = runCli(['repair-html', outDir, planPath, '--max-patches', '1']);
  assert.equal(cliResult.status, 0);
  const cliOutput = jsonStdout(cliResult);
  assert.equal(cliOutput.applied.length, 1);
  assert.equal(cliOutput.skipped.length, 1);

  const mcpResult = await callPixelRosettaTool('apply_html_repair_plan', {
    generatedDir: outDir,
    repairPlanFile: planPath,
    maxPatches: 1
  });
  assert.equal(mcpResult.structuredContent.applied.length, 1);
  assert.equal(mcpResult.structuredContent.skipped.length, 1);
});

test('createRepairPlan classifies visual style drift from Page Spec facts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-style-'));
  const pageSpec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 100, height: 100 },
      children: [
        {
          id: 'button',
          sourceLayerIds: ['primary-button'],
          geometry: { x: 10, y: 10, width: 40, height: 20 },
          styles: {
            fills: ['#123456'],
            radius: 8,
            borders: [{ width: 1, color: '#000000', style: 'solid' }],
            shadows: [{ x: 0, y: 2, blur: 4, spread: 0, color: '#00000033' }]
          },
          opacity: 0.8,
          zIndex: 3,
          text: { content: 'Start', fontSize: 16, lineHeight: 20, fontWeight: 600 },
          children: []
        }
      ]
    },
    diagnostics: []
  };
  const diffReport = {
    analysis: {
      classification: 'localized',
      clusters: [
        {
          bounds: { x: 10, y: 10, width: 40, height: 20 },
          changedPixels: 20,
          changedRatio: 0.01,
          channels: { color: 0.8, alpha: 0.1, geometry: 0.1 }
        }
      ]
    }
  };

  const plan = await createRepairPlan({ pageSpec, diffReport, outDir });
  assert.ok(plan.suggestions.some((suggestion) => suggestion.patchType === 'css-fill'));
  assert.ok(plan.suggestions.some((suggestion) => suggestion.patchType === 'css-radius'));
  assert.ok(plan.suggestions.every((suggestion) => suggestion.sourceLayerIds.includes('primary-button')));
});

test('applyHtmlRepairPlan applies expanded CSS patch types by source selector', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-expanded-'));
  await writeFile(join(generatedDir, 'styles.css'), [
    '.pr-primary-button {',
    '  background: #111111;',
    '  opacity: 1;',
    '  border-radius: 4px;',
    '  border: 1px solid #000000;',
    '  box-shadow: none;',
    '  z-index: 1;',
    '  font-size: 14px;',
    '}',
    ''
  ].join('\n'), 'utf8');

  const report = await applyHtmlRepairPlan({
    generatedDir,
    maxPatches: 7,
    repairPlan: {
      suggestions: [
        { id: 'fill', sourceLayerIds: ['primary-button'], patchType: 'css-fill', patch: { background: '#123456' } },
        { id: 'opacity', sourceLayerIds: ['primary-button'], patchType: 'css-opacity', patch: { opacity: 0.8 } },
        { id: 'radius', sourceLayerIds: ['primary-button'], patchType: 'css-radius', patch: { radius: 8 } },
        { id: 'border', sourceLayerIds: ['primary-button'], patchType: 'css-border', patch: { width: 2, style: 'solid', color: '#ff0000' } },
        { id: 'shadow', sourceLayerIds: ['primary-button'], patchType: 'css-shadow', patch: { value: '0px 2px 4px 0px #00000033' } },
        { id: 'z', sourceLayerIds: ['primary-button'], patchType: 'css-z-index', patch: { zIndex: 3 } },
        { id: 'text', sourceLayerIds: ['primary-button'], patchType: 'css-text', patch: { fontSize: 16, lineHeight: 20, fontWeight: 600 } }
      ]
    }
  });

  const css = await readFile(join(generatedDir, 'styles.css'), 'utf8');
  assert.equal(report.applied.length, 7);
  assert.match(css, /background: #123456;/);
  assert.match(css, /opacity: 0.8;/);
  assert.match(css, /border-radius: 8px;/);
  assert.match(css, /border: 2px solid #ff0000;/);
  assert.match(css, /box-shadow: 0px 2px 4px 0px #00000033;/);
  assert.match(css, /z-index: 3;/);
  assert.match(css, /font-size: 16px;/);
  assert.match(css, /line-height: 20px;/);
  assert.match(css, /font-weight: 600;/);
});
