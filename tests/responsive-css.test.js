import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  RESPONSIVE_CSS_REPORT_SCHEMA_VERSION,
  buildResponsiveCss
} from '../src/codegen/layout/responsive-css.js';
import { inferPageResponsiveLayout } from '../src/codegen/layout/responsive.js';

function node(id, geometry, overrides = {}) {
  return {
    id,
    name: id,
    type: 'group',
    sourceLayerIds: [id],
    geometry,
    children: [],
    ...overrides
  };
}

function pageSpec(root) {
  return { layoutTree: root };
}

test('buildResponsiveCss renders flex column CSS from layout hints', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 320, height: 240 }, {
    layoutHints: {
      autoLayout: {
        mode: 'stack',
        axis: 'vertical',
        spacing: 12,
        padding: { top: 8, right: 16, bottom: 8, left: 16 }
      }
    },
    children: [
      node('title', { x: 16, y: 8, width: 120, height: 24 }),
      node('body', { x: 16, y: 44, width: 160, height: 72 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });

  assert.equal(result.schemaVersion, RESPONSIVE_CSS_REPORT_SCHEMA_VERSION);
  assert.match(result.cssBlocks.join('\n'), /\.pr-page \{/);
  assert.match(result.cssBlocks.join('\n'), /flex-direction: column;/);
  assert.match(result.cssBlocks.join('\n'), /gap: 12px;/);
  assert.match(result.cssBlocks.join('\n'), /padding: 8px 16px 8px 16px;/);
  assert.match(result.cssBlocks.join('\n'), /\.pr-title \{/);
  assert.deepEqual(result.diagnostics, []);
});

test('buildResponsiveCss renders flex row CSS from horizontal stack hints', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 320, height: 80 }, {
    layoutHints: { autoLayout: { mode: 'stack', axis: 'horizontal', spacing: 10 } },
    children: [
      node('left', { x: 0, y: 0, width: 80, height: 40 }),
      node('right', { x: 90, y: 0, width: 80, height: 40 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });

  assert.match(result.cssBlocks.join('\n'), /flex-direction: row;/);
  assert.match(result.cssBlocks.join('\n'), /gap: 10px;/);
});

test('buildResponsiveCss renders inferred geometry padding for freeform rows', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 220, height: 48 }, {
    children: [
      node('icon', { x: 12, y: 8, width: 32, height: 32 }),
      node('label', { x: 56, y: 10, width: 96, height: 28 }),
      node('action', { x: 172, y: 8, width: 32, height: 32 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /\.pr-page \{/);
  assert.match(css, /display: flex;/);
  assert.match(css, /flex-direction: row;/);
  assert.match(css, /padding: 8px 16px 8px 12px;/);
});

test('buildResponsiveCss does not flex ignored decorative background children', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 220, height: 48 }, {
    children: [
      node('background', { x: 0, y: 0, width: 220, height: 48 }, {
        type: 'shape',
        shape: 'rounded-rect',
        styles: { fills: ['#ffffff'], radius: 8 }
      }),
      node('icon', { x: 12, y: 8, width: 32, height: 32 }),
      node('label', { x: 56, y: 10, width: 96, height: 28 }),
      node('action', { x: 172, y: 8, width: 32, height: 32 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /\.pr-page \{/);
  assert.match(css, /display: flex;/);
  assert.match(css, /padding: 8px 16px 8px 12px;/);
  assert.doesNotMatch(css, /\.pr-background \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-icon \{[^}]*flex: 0 0 auto;/s);
});

test('buildResponsiveCss flexes a single content child over a decorative card background', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 20, y: 120, width: 220, height: 90 }, {
    layoutHints: {
      constraints: {
        fixed: { left: true, width: true, right: true, top: true, height: true, bottom: true }
      }
    },
    children: [
      node('card-background', { x: 20, y: 120, width: 220, height: 90 }, {
        type: 'shape',
        shape: 'rounded-rect',
        styles: { fills: ['#ffffff'], radius: 8 }
      }),
      node('card-content', { x: 36, y: 142, width: 156, height: 45 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /\.pr-page \{/);
  assert.match(css, /display: flex;/);
  assert.match(css, /flex-direction: column;/);
  assert.match(css, /gap: 0px;/);
  assert.match(css, /padding: 22px 48px 23px 16px;/);
  assert.doesNotMatch(css, /\.pr-card-background \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-card-content \{[^}]*flex: 0 0 auto;/s);
});

test('buildResponsiveCss does not flex hidden Sketch placeholders', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 24, height: 44 }, {
    children: [
      node('hidden-placeholder', { x: 0, y: 0, width: 24, height: 24 }, {
        type: 'shape',
        visible: false
      }),
      node('tab-icon', { x: 0, y: 0, width: 24, height: 24 }, {
        type: 'shape',
        styles: { fills: ['#2563eb'] }
      }),
      node('tab-label', { x: 1, y: 28, width: 22, height: 16 }, {
        type: 'text',
        text: { content: 'Home' }
      })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /\.pr-page \{/);
  assert.match(css, /flex-direction: column;/);
  assert.doesNotMatch(css, /\.pr-hidden-placeholder \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-tab-icon \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-tab-label \{[^}]*flex: 0 0 auto;/s);
});

test('buildResponsiveCss does not flex empty no-paint helper leaves', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 375, height: 83 }, {
    children: [
      node('empty-home-indicator-helper', { x: 0.5, y: 49, width: 375, height: 34 }, {
        type: 'group',
        styles: {},
        children: []
      }),
      node('tab-home', { x: 20, y: 10, width: 24, height: 44 }),
      node('tab-work', { x: 98, y: 10, width: 24, height: 44 }),
      node('tab-learn', { x: 176, y: 10, width: 24, height: 44 }),
      node('tab-shop', { x: 253, y: 10, width: 24, height: 44 }),
      node('tab-mine', { x: 331, y: 10, width: 24, height: 44 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /\.pr-page \{/);
  assert.match(css, /flex-direction: row;/);
  assert.match(css, /padding: 10px 20px 29px 20px;/);
  assert.doesNotMatch(css, /\.pr-empty-home-indicator-helper \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-tab-home \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.pr-tab-mine \{[^}]*flex: 0 0 auto;/s);
});

test('buildResponsiveCss renders grid CSS from complete multi-row geometry', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 96, height: 80 }, {
    children: [
      node('cell-1', { x: 0, y: 0, width: 40, height: 32 }),
      node('cell-2', { x: 56, y: 0, width: 40, height: 32 }),
      node('cell-3', { x: 0, y: 48, width: 40, height: 32 }),
      node('cell-4', { x: 56, y: 48, width: 40, height: 32 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });

  const css = result.cssBlocks.join('\n');
  assert.match(css, /display: grid;/);
  assert.match(css, /grid-template-columns: 40px 16px 40px;/);
  assert.match(css, /grid-template-rows: 32px 16px 32px;/);
  assert.doesNotMatch(css, /padding:/);
  assert.match(css, /\.pr-cell-2 \{/);
  assert.match(css, /grid-column: 3;/);
  assert.match(css, /grid-row: 1;/);
  assert.deepEqual(result.diagnostics, []);
});

test('buildResponsiveCss renders inferred geometry padding for offset grids', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 10, y: 20, width: 140, height: 120 }, {
    children: [
      node('cell-1', { x: 26, y: 32, width: 40, height: 32 }),
      node('cell-2', { x: 82, y: 32, width: 40, height: 32 }),
      node('cell-3', { x: 26, y: 80, width: 40, height: 32 }),
      node('cell-4', { x: 82, y: 80, width: 40, height: 32 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });
  const css = result.cssBlocks.join('\n');

  assert.match(css, /display: grid;/);
  assert.match(css, /grid-template-columns: 40px 16px 40px;/);
  assert.match(css, /grid-template-rows: 32px 16px 32px;/);
  assert.match(css, /padding: 12px 28px 28px 16px;/);
});

test('buildResponsiveCss renders constrained absolute CSS', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 320, height: 80 }, {
    children: [
      node('pinned', { x: 10, y: 10, width: 120, height: 40 }, {
        layoutHints: {
          constraints: {
            fixed: { left: true, width: false, right: true, top: true, height: true, bottom: false }
          }
        },
        children: [node('inner', { x: 10, y: 10, width: 40, height: 16 })]
      })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });

  assert.match(result.cssBlocks.join('\n'), /\.pr-pinned \{/);
  assert.match(result.cssBlocks.join('\n'), /width: auto;/);
  assert.match(result.cssBlocks.join('\n'), /right: 0;/);
});

test('buildResponsiveCss reports absolute fallback diagnostics', () => {
  const responsiveLayout = inferPageResponsiveLayout(pageSpec(node('root', { x: 0, y: 0, width: 320, height: 240 }, {
    children: [
      node('base', { x: 20, y: 20, width: 120, height: 80 }),
      node('overlay', { x: 80, y: 40, width: 120, height: 80 })
    ]
  })));

  const result = buildResponsiveCss({ responsiveLayout });

  assert.equal(result.cssBlocks.length, 0);
  assert.equal(result.diagnostics[0].code, 'responsive.css.absoluteFallback');
});
