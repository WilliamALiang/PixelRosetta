import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  RESPONSIVE_LAYOUT_SCHEMA_VERSION,
  inferPageResponsiveLayout,
  inferResponsiveLayout
} from '../src/codegen/layout/responsive.js';

function layoutNode(overrides = {}) {
  return {
    id: 'layout-root',
    name: 'Root',
    type: 'frame',
    sourceLayerIds: ['root'],
    geometry: { x: 0, y: 0, width: 320, height: 240 },
    children: [],
    ...overrides
  };
}

function child(id, x, y, width, height) {
  return {
    id,
    name: id,
    type: 'group',
    sourceLayerIds: [id],
    geometry: { x, y, width, height },
    children: []
  };
}

test('inferResponsiveLayout converts Sketch horizontal stack hints into flex-row', () => {
  const result = inferResponsiveLayout(layoutNode({
    layoutHints: {
      autoLayout: {
        mode: 'stack',
        axis: 'horizontal',
        spacing: 12,
        padding: { top: 8, right: 16, bottom: 8, left: 16 },
        alignment: 'center'
      }
    },
    children: [
      child('left', 16, 8, 80, 32),
      child('right', 108, 8, 80, 32)
    ]
  }));

  assert.equal(result.schemaVersion, RESPONSIVE_LAYOUT_SCHEMA_VERSION);
  assert.equal(result.strategy, 'flex-row');
  assert.equal(result.confidence, 0.92);
  assert.equal(result.gap, 12);
  assert.deepEqual(result.padding, { top: 8, right: 16, bottom: 8, left: 16 });
  assert.ok(result.reasons.includes('layoutHints.autoLayout.stack.horizontal'));
});

test('inferResponsiveLayout infers flex-column from non-overlapping vertical geometry', () => {
  const result = inferResponsiveLayout(layoutNode({
    children: [
      child('title', 24, 20, 220, 32),
      child('body', 24, 68, 220, 80),
      child('cta', 24, 164, 120, 36)
    ]
  }));

  assert.equal(result.strategy, 'flex-column');
  assert.equal(result.gap, 16);
  assert.deepEqual(result.padding, { top: 20, right: 76, bottom: 40, left: 24 });
  assert.ok(result.reasons.includes('geometry.vertical-stack'));
});

test('inferResponsiveLayout infers flex-row from non-overlapping horizontal geometry', () => {
  const result = inferResponsiveLayout(layoutNode({
    children: [
      child('icon', 16, 20, 32, 32),
      child('label', 60, 22, 96, 28),
      child('action', 168, 20, 40, 32)
    ]
  }));

  assert.equal(result.strategy, 'flex-row');
  assert.equal(result.gap, 12);
  assert.deepEqual(result.padding, { top: 20, right: 112, bottom: 188, left: 16 });
  assert.ok(result.reasons.includes('geometry.horizontal-stack'));
});

test('inferResponsiveLayout ignores full-cover decorative background children for row inference', () => {
  const result = inferResponsiveLayout(layoutNode({
    geometry: { x: 0, y: 0, width: 220, height: 48 },
    children: [
      {
        ...child('background', 0, 0, 220, 48),
        type: 'shape',
        shape: 'rounded-rect',
        styles: { fills: ['#ffffff'], radius: 8 }
      },
      child('icon', 12, 8, 32, 32),
      child('label', 56, 10, 96, 28),
      child('action', 172, 8, 32, 32)
    ]
  }));

  assert.equal(result.strategy, 'flex-row');
  assert.deepEqual(result.ignoredChildNodeIds, ['background']);
  assert.equal(result.gap, 16);
  assert.deepEqual(result.padding, { top: 8, right: 16, bottom: 8, left: 12 });
  assert.ok(result.reasons.includes('geometry.decorative-background'));
  assert.ok(result.reasons.includes('geometry.horizontal-stack'));
});

test('inferResponsiveLayout promotes a decorative card with one content child', () => {
  const result = inferResponsiveLayout(layoutNode({
    geometry: { x: 20, y: 120, width: 220, height: 90 },
    layoutHints: {
      constraints: {
        fixed: { left: true, width: true, right: true, top: true, height: true, bottom: true }
      }
    },
    children: [
      {
        ...child('card-background', 20, 120, 220, 90),
        type: 'shape',
        shape: 'rounded-rect',
        styles: { fills: ['#ffffff'], radius: 8 }
      },
      child('card-content', 36, 142, 156, 45)
    ]
  }));

  assert.equal(result.strategy, 'flex-column');
  assert.equal(result.gap, 0);
  assert.deepEqual(result.padding, { top: 22, right: 48, bottom: 23, left: 16 });
  assert.deepEqual(result.ignoredChildNodeIds, ['card-background']);
  assert.ok(result.reasons.includes('geometry.decorative-background'));
  assert.ok(result.reasons.includes('geometry.single-content'));
});

test('inferResponsiveLayout ignores hidden Sketch placeholders for stack inference', () => {
  const result = inferResponsiveLayout(layoutNode({
    geometry: { x: 0, y: 0, width: 24, height: 44 },
    children: [
      {
        ...child('hidden-placeholder', 0, 0, 24, 24),
        type: 'shape',
        visible: false,
        shape: 'rounded-rect'
      },
      {
        ...child('tab-icon', 0, 0, 24, 24),
        type: 'shape',
        shape: 'rounded-rect',
        styles: { fills: ['#2563eb'] }
      },
      {
        ...child('tab-label', 1, 28, 22, 16),
        type: 'text',
        text: { content: 'Home' }
      }
    ]
  }));

  assert.equal(result.strategy, 'flex-column');
  assert.deepEqual(result.ignoredChildNodeIds, ['hidden-placeholder']);
  assert.equal(result.gap, 4);
  assert.deepEqual(result.padding, { top: 0, right: 0, bottom: 0, left: 0 });
  assert.ok(result.reasons.includes('geometry.hidden-layer'));
  assert.ok(result.reasons.includes('geometry.vertical-stack'));
});

test('inferResponsiveLayout ignores empty no-paint helper leaves for stack inference', () => {
  const result = inferResponsiveLayout(layoutNode({
    geometry: { x: 0, y: 0, width: 375, height: 83 },
    children: [
      {
        ...child('empty-home-indicator-helper', 0.5, 49, 375, 34),
        type: 'group',
        styles: {},
        children: []
      },
      child('tab-home', 20, 10, 24, 44),
      child('tab-work', 98, 10, 24, 44),
      child('tab-learn', 176, 10, 24, 44),
      child('tab-shop', 253, 10, 24, 44),
      child('tab-mine', 331, 10, 24, 44)
    ]
  }));

  assert.equal(result.strategy, 'flex-row');
  assert.deepEqual(result.ignoredChildNodeIds, ['empty-home-indicator-helper']);
  assert.equal(result.gap, 53.75);
  assert.deepEqual(result.padding, { top: 10, right: 20, bottom: 29, left: 20 });
  assert.ok(result.reasons.includes('geometry.empty-helper-layer'));
  assert.ok(result.reasons.includes('geometry.horizontal-stack'));
});

test('inferResponsiveLayout infers grid from complete multi-row geometry', () => {
  const result = inferResponsiveLayout(layoutNode({
    children: [
      child('cell-1', 0, 0, 40, 32),
      child('cell-2', 56, 0, 40, 32),
      child('cell-3', 0, 48, 40, 32),
      child('cell-4', 56, 48, 40, 32)
    ]
  }));

  assert.equal(result.strategy, 'grid');
  assert.deepEqual(result.padding, { top: 0, right: 224, bottom: 160, left: 0 });
  assert.equal(result.grid.rowCount, 2);
  assert.equal(result.grid.columnCount, 2);
  assert.deepEqual(result.grid.columnTracks, [40, 16, 40]);
  assert.deepEqual(result.grid.rowTracks, [32, 16, 32]);
  assert.deepEqual(result.grid.items.map((item) => ({
    nodeId: item.nodeId,
    gridRow: item.gridRow,
    gridColumn: item.gridColumn,
    marginLeft: item.marginLeft,
    marginTop: item.marginTop
  })), [
    { nodeId: 'cell-1', gridRow: 1, gridColumn: 1, marginLeft: 0, marginTop: 0 },
    { nodeId: 'cell-2', gridRow: 1, gridColumn: 3, marginLeft: 0, marginTop: 0 },
    { nodeId: 'cell-3', gridRow: 3, gridColumn: 1, marginLeft: 0, marginTop: 0 },
    { nodeId: 'cell-4', gridRow: 3, gridColumn: 3, marginLeft: 0, marginTop: 0 }
  ]);
  assert.ok(result.reasons.includes('geometry.grid'));
});

test('inferResponsiveLayout prefers safe geometry stacks over generic fixed constraints', () => {
  const result = inferResponsiveLayout(layoutNode({
    layoutHints: {
      constraints: {
        fixed: { left: true, width: true, right: true, top: true, height: true, bottom: true }
      }
    },
    children: [
      child('icon', 16, 20, 32, 32),
      child('label', 60, 22, 96, 28)
    ]
  }));

  assert.equal(result.strategy, 'flex-row');
  assert.ok(result.reasons.includes('geometry.horizontal-stack'));
});

test('inferResponsiveLayout preserves pinned constraints as constrained-absolute', () => {
  const result = inferResponsiveLayout(layoutNode({
    layoutHints: {
      constraints: {
        fixed: { left: true, width: false, right: true, top: true, height: false, bottom: false }
      }
    },
    children: [child('pinned', 12, 12, 120, 40)]
  }));

  assert.equal(result.strategy, 'constrained-absolute');
  assert.equal(result.constraints.fixed.right, true);
  assert.ok(result.reasons.includes('layoutHints.constraints.fixed'));
});

test('inferResponsiveLayout falls back to absolute for overlapping geometry', () => {
  const result = inferResponsiveLayout(layoutNode({
    children: [
      child('base', 20, 20, 120, 80),
      child('overlay', 80, 40, 120, 80)
    ]
  }));

  assert.equal(result.strategy, 'absolute');
  assert.equal(result.diagnostics[0].code, 'layout.responsive.overlap');
});

test('inferPageResponsiveLayout returns a page-level report tree', () => {
  const result = inferPageResponsiveLayout({
    layoutTree: layoutNode({
      children: [child('title', 24, 20, 220, 32), child('body', 24, 68, 220, 80)]
    })
  });

  assert.equal(result.schemaVersion, RESPONSIVE_LAYOUT_SCHEMA_VERSION);
  assert.equal(result.root.strategy, 'flex-column');
  assert.equal(result.summary.flexColumnCount, 1);
  assert.equal(result.summary.absoluteCount, 0);
});

test('public types and README document v11.2 responsive layout inference', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(types, /ResponsiveLayoutReport/);
  assert.match(types, /responsiveLayout: ResponsiveLayoutReport/);
  assert.match(readme, /v11\.2 Responsive Layout Inference/);
  assert.match(readme, /responsiveLayout/);
  assert.match(readme, /constrained-absolute/);
});
