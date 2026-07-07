import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  DEFAULT_RESPONSIVE_BREAKPOINTS,
  RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION,
  inferBreakpointResponsiveLayout
} from '../src/codegen/layout/breakpoints.js';

function pageSpecWithStack(axis = 'vertical') {
  return {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 1024, height: 640 },
      layoutHints: {
        autoLayout: {
          mode: 'stack',
          axis,
          spacing: 16,
          padding: { top: 24, right: 24, bottom: 24, left: 24 }
        }
      },
      children: [
        { id: 'a', sourceLayerIds: ['a'], geometry: { x: 0, y: 0, width: 160, height: 44 }, children: [] },
        { id: 'b', sourceLayerIds: ['b'], geometry: { x: 180, y: 0, width: 160, height: 44 }, children: [] }
      ]
    }
  };
}

test('inferBreakpointResponsiveLayout reports default mobile tablet desktop entries', () => {
  const report = inferBreakpointResponsiveLayout({ pageSpec: pageSpecWithStack('vertical') });

  assert.equal(report.schemaVersion, RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION);
  assert.deepEqual(report.breakpoints.map((entry) => entry.id), DEFAULT_RESPONSIVE_BREAKPOINTS.map((entry) => entry.id));
  assert.equal(report.summary.breakpointCount, 3);
  assert.equal(report.summary.lowRiskCount, 3);
  assert.equal(report.summary.reviewCount, 0);
});

test('inferBreakpointResponsiveLayout flags narrow row layouts for review', () => {
  const report = inferBreakpointResponsiveLayout({ pageSpec: pageSpecWithStack('horizontal') });

  assert.equal(report.breakpoints.find((entry) => entry.id === 'mobile').recommendation.kind, 'stack-review');
  assert.equal(report.summary.reviewCount, 1);
});

test('public docs and types mention responsive breakpoint reports', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /inferBreakpointResponsiveLayout/);
  assert.match(readme, /pixelrosetta\.responsive-breakpoints\.v1/);
  assert.match(types, /RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION/);
  assert.match(types, /responsiveBreakpoints/);
});
