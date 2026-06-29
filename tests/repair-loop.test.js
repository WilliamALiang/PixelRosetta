import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { runHtmlRepairLoop } from '../src/repair/loop.js';

const pageSpec = {
  schemaVersion: '1.0.0',
  layoutTree: {
    id: 'layout-root',
    sourceLayerIds: ['root'],
    geometry: { x: 0, y: 0, width: 100, height: 100 },
    children: [
      {
        id: 'layout-primary-button',
        sourceLayerIds: ['primary-button'],
        geometry: { x: 10, y: 10, width: 20, height: 10 },
        children: []
      }
    ]
  },
  diagnostics: []
};

test('runHtmlRepairLoop stops after diff convergence', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-generated-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-'));
  await writeFile(join(generatedDir, 'index.html'), '<main></main>', 'utf8');
  await writeFile(join(generatedDir, 'styles.css'), '.pr-primary-button { left: 10px; }', 'utf8');

  let compareCalls = 0;
  const result = await runHtmlRepairLoop({
    generatedDir,
    pageSpec,
    expectedPath: join(outDir, 'expected.png'),
    outDir,
    maxIterations: 3,
    maxPatchesPerIteration: 2
  }, {
    capturePreviewScreenshot: async ({ outDir: screenshotDir }) => ({
      screenshotPath: join(screenshotDir, 'preview.png'),
      viewport: { width: 390, height: 844 },
      diagnostics: []
    }),
    compareScreenshots: async () => {
      compareCalls += 1;
      return compareCalls === 1
        ? {
            valid: false,
            changedRatio: 0.2,
            diffImagePath: join(outDir, `diff-${compareCalls}.png`),
            diagnostics: [],
            analysis: {
              classification: 'localized',
              clusters: [
                {
                  bounds: { x: 12, y: 10, width: 20, height: 10 },
                  changedPixels: 200,
                  changedRatio: 0.2
                }
              ]
            }
          }
        : {
            valid: true,
            changedRatio: 0,
            diffImagePath: join(outDir, `diff-${compareCalls}.png`),
            diagnostics: [],
            analysis: { classification: 'none', clusters: [] }
          };
    },
    createRepairPlan: async () => ({
      suggestions: [
        {
          id: 'repair-primary-button-0',
          sourceLayerIds: ['primary-button'],
          patchType: 'css-geometry',
          patch: { left: 12, top: 10, width: 20, height: 10 }
        }
      ],
      diagnostics: []
    }),
    applyHtmlRepairPlan: async ({ maxPatches }) => {
      assert.equal(maxPatches, 2);
      return {
      applied: [{ id: 'repair-primary-button-0' }],
      skipped: [],
      diagnostics: [],
      reportPath: join(generatedDir, 'repair-report.json')
      };
    }
  });

  assert.equal(result.status, 'repaired');
  assert.equal(result.iterations.length, 2);
  assert.equal(result.iterations[0].valid, false);
  assert.equal(result.iterations[1].valid, true);
});

test('runHtmlRepairLoop blocks deterministically when screenshot capture is unavailable', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-browserless-generated-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-browserless-'));
  await writeFile(join(generatedDir, 'index.html'), '<main></main>', 'utf8');
  await writeFile(join(generatedDir, 'styles.css'), '', 'utf8');

  const result = await runHtmlRepairLoop({
    generatedDir,
    pageSpec,
    expectedPath: join(outDir, 'expected.png'),
    outDir,
    maxIterations: 3
  }, {
    capturePreviewScreenshot: async ({ outDir: screenshotDir }) => ({
      screenshotPath: join(screenshotDir, 'preview.png'),
      viewport: { width: 390, height: 844 },
      diagnostics: [
        {
          code: 'visual.browserUnavailable',
          severity: 'warning',
          message: 'No Playwright-compatible Chromium browser is available.'
        }
      ]
    })
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.iterations.length, 1);
  assert.equal(result.diagnostics[0].code, 'visual.browserUnavailable');
});
