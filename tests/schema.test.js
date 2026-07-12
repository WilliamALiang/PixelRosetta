import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validatePageSpec } from '../src/schema/validate.js';

function validSpec(overrides = {}) {
  return {
    schemaVersion: '1.0.0',
    metadata: {
      source: {
        file: 'fixtures/normalized/home.json',
        digest: 'sha256:test-digest',
        importer: { name: 'normalized-json', version: '1.0.0' }
      },
      page: { id: 'page-home', name: 'Home' },
      canvas: { width: 1440, height: 900 },
      coordinateSystem: { origin: 'top-left', units: 'px' },
      exportedAt: '2026-06-15T00:00:00.000Z'
    },
    capabilities: {
      rawGeometryComplete: true,
      textStylesComplete: true,
      assetsExported: true,
      componentMappingRun: true,
      adapter: 'html',
      profile: 'default'
    },
    tokens: {
      colors: [
        { id: 'color-primary', value: '#2563eb', sourceLayerIds: ['button-bg'] }
      ],
      typography: [],
      spacing: [],
      radii: [],
      shadows: [],
      borders: [],
      opacity: []
    },
    layoutTree: {
      id: 'layout-root',
      sourceLayerIds: ['artboard-home'],
      type: 'frame',
      name: 'Home',
      geometry: { x: 0, y: 0, width: 1440, height: 900 },
      children: [
        {
          id: 'layout-button',
          sourceLayerIds: ['button-bg', 'button-label'],
          type: 'group',
          name: 'Primary Button',
          geometry: { x: 100, y: 120, width: 160, height: 48 },
          children: []
        }
      ]
    },
    componentTree: {
      id: 'component-root',
      role: 'Page',
      target: 'html.main',
      confidence: 1,
      selectedRuleId: 'root',
      sourceLayerIds: ['artboard-home'],
      props: {},
      children: [
        {
          id: 'component-button',
          role: 'Button',
          target: 'html.button',
          confidence: 0.92,
          selectedRuleId: 'html.default.button',
          sourceLayerIds: ['button-bg', 'button-label'],
          props: { label: 'Get started' },
          children: [],
          candidates: [
            { target: 'html.button', confidence: 0.92, ruleId: 'html.default.button' }
          ]
        }
      ],
      candidates: []
    },
    assets: [
      {
        id: 'asset-logo',
        type: 'image',
        path: 'assets/logo.png',
        width: 64,
        height: 64,
        hash: 'sha256:asset-hash',
        sourceLayerIds: ['logo-layer']
      }
    ],
    diagnostics: [],
    ...overrides
  };
}

test('accepts a valid Agent Page Spec v1 document', () => {
  const result = validatePageSpec(validSpec());

  assert.equal(result.valid, true);
  assert.deepEqual(result.diagnostics, []);
});

test('production validation requires a complete valid Fact Ledger', () => {
  const missing = validatePageSpec(validSpec(), { production: true });
  assert.equal(missing.valid, false);
  assert.equal(missing.diagnostics.some((item) => item.code === 'production.fact.ledgerMissing'), true);

  const malformed = validatePageSpec(validSpec({
    factLedger: { schemaVersion: 'pixelrosetta.sketch-fact-ledger.v1' },
    unsupportedSketchFacts: []
  }));
  assert.equal(malformed.valid, false);
  assert.equal(malformed.diagnostics.some((item) => item.code === 'production.fact.ledgerInvalid'), true);
});

test('rejects a spec without schemaVersion', () => {
  const spec = validSpec();
  delete spec.schemaVersion;

  const result = validatePageSpec(spec);

  assert.equal(result.valid, false);
  assert.deepEqual(result.diagnostics, [
    {
      code: 'schema.required',
      severity: 'error',
      message: 'Missing required top-level field: schemaVersion',
      path: 'schemaVersion'
    }
  ]);
});

test('requires layout and component nodes to preserve source traceability', () => {
  const spec = validSpec({
    layoutTree: {
      ...validSpec().layoutTree,
      sourceLayerIds: []
    },
    componentTree: {
      ...validSpec().componentTree,
      children: [
        {
          ...validSpec().componentTree.children[0],
          sourceLayerIds: []
        }
      ]
    }
  });

  const result = validatePageSpec(spec);

  assert.equal(result.valid, false);
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.code),
    ['traceability.missingSourceLayerIds', 'traceability.missingSourceLayerIds']
  );
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.path),
    ['layoutTree', 'componentTree.children[0]']
  );
});

test('requires every v1 token group to be present', () => {
  const spec = validSpec({
    tokens: {
      colors: [],
      spacing: [],
      radii: [],
      shadows: [],
      borders: [],
      opacity: []
    }
  });

  const result = validatePageSpec(spec);

  assert.equal(result.valid, false);
  assert.deepEqual(result.diagnostics, [
    {
      code: 'schema.required',
      severity: 'error',
      message: 'Missing required token group: typography',
      path: 'tokens.typography'
    }
  ]);
});

test('rejects asset references without path, dimensions, hash, or layer usage', () => {
  const spec = validSpec({
    assets: [
      {
        id: 'asset-broken',
        type: 'image',
        path: '',
        width: 0,
        height: 0,
        hash: '',
        sourceLayerIds: []
      }
    ]
  });

  const result = validatePageSpec(spec);

  assert.equal(result.valid, false);
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.code),
    [
      'asset.pathMissing',
      'asset.dimensionsInvalid',
      'asset.hashMissing',
      'traceability.missingSourceLayerIds'
    ]
  );
});

test('reports mapped components below confidence threshold', () => {
  const spec = validSpec({
    componentTree: {
      ...validSpec().componentTree,
      children: [
        {
          ...validSpec().componentTree.children[0],
          confidence: 0.49
        }
      ]
    }
  });

  const result = validatePageSpec(spec, { confidenceThreshold: 0.5 });

  assert.equal(result.valid, false);
  assert.deepEqual(result.diagnostics, [
    {
      code: 'mapping.lowConfidence',
      severity: 'warning',
      message: 'Mapped component confidence 0.49 is below threshold 0.5',
      path: 'componentTree.children[0]',
      sourceLayerIds: ['button-bg', 'button-label']
    }
  ]);
});
