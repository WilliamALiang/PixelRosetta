import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  createSemanticTaggingRequestFromDesign,
  exportPageSpec,
  inspectDesignFile,
  parseDesignFile
} from '../src/core/pipeline.js';
import { validatePageSpec } from '../src/schema/validate.js';
import { minimalSketchArchive, sketchArchiveWithUnknownLayerClass } from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);
const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TRANSPARENT_RGBA_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAC0lEQVR4nGNgQAcAABIAAXfx+gAAAAAASUVORK5CYII=',
  'base64'
);

test('exportPageSpec propagates unsupported Sketch class facts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-spec-unknown-class-'));
  const sketchPath = join(outDir, 'unknown-class.sketch');
  await writeFile(sketchPath, sketchArchiveWithUnknownLayerClass());
  const spec = await exportPageSpec(sketchPath, { assetOutDir: outDir });
  assert.deepEqual(spec.unsupportedSketchFacts, [{ sourceLayerIds: ['future-widget'], sourceKind: 'futureSketchWidget', category: 'layer.class', reason: 'unknown-sketch-class', productionImpact: 'required' }]);
  assert.equal(findBySourceId(spec.layoutTree, 'future-widget') !== null, true);
});

test('production Page Spec embeds a fail-closed Sketch Fact Ledger', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-production-ledger-'));
  const designFile = join(root, 'design.sketch'); await writeFile(designFile, minimalSketchArchive({ meta: { appVersion:'100.2', version:146, compatibilityVersion:99, build:12345 } }));
  const spec = await exportPageSpec(designFile, { production:true, artboardId:'artboard-home' });
  assert.equal(spec.factLedger.schemaVersion, 'pixelrosetta.sketch-fact-ledger.v1');
  assert.equal(spec.factLedger.status, 'incomplete');
  assert.equal(spec.capabilities.factLedgerComplete, false);
  assert.ok(spec.diagnostics.some(({ code }) => code === 'production.sketch.matrixUnproven'));
});

function findBySourceId(node, sourceId) {
  if (node.sourceLayerIds?.includes(sourceId)) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findBySourceId(child, sourceId);
    if (match) {
      return match;
    }
  }
  return undefined;
}

function findByNodeId(node, nodeId) {
  if (node.id === nodeId) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findByNodeId(child, nodeId);
    if (match) {
      return match;
    }
  }
  return undefined;
}

test('inspectDesignFile summarizes a normalized design fixture', async () => {
  const summary = await inspectDesignFile(fixturePath);

  assert.deepEqual(summary, {
    importer: 'normalized-json',
    sourceFile: fixturePath.pathname,
    pages: [{ id: 'page-home', name: 'Home', width: 1440, height: 900 }],
    layerCount: 6,
    assetCount: 1,
    diagnostics: []
  });
});

test('parseDesignFile preserves source ids, geometry, text, and paint order', async () => {
  const ast = await parseDesignFile(fixturePath);

  assert.equal(ast.page.id, 'page-home');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.equal(ast.root.children[0].sourceId, 'hero-title');
  assert.deepEqual(ast.root.children[1].geometry, { x: 96, y: 196, width: 168, height: 48 });
  assert.deepEqual(
    ast.root.children[1].children.map((child) => child.sourceId),
    ['button-bg', 'button-label']
  );
  assert.equal(ast.root.children[1].children[1].text.content, 'Get started');
});

test('exportPageSpec emits a valid traceable Page Spec with deterministic component mappings', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });

  assert.equal(spec.schemaVersion, '1.0.0');
  assert.equal(spec.metadata.source.importer.name, 'normalized-json');
  assert.equal(spec.capabilities.rawGeometryComplete, true);
  assert.equal(spec.capabilities.componentMappingRun, true);
  assert.deepEqual(spec.tokens.colors.map((token) => token.value), ['#f8fafc', '#111827', '#2563eb', '#ffffff']);
  assert.equal(spec.layoutTree.sourceLayerIds[0], 'artboard-home');
  assert.deepEqual(spec.layoutTree.children[1].sourceLayerIds, ['primary-button']);
  assert.deepEqual(spec.assets[0], {
    id: 'asset-logo',
    type: 'image',
    path: 'assets/logo.png',
    width: 64,
    height: 64,
    hash: 'sha256:logo-fixture',
    sourceLayerIds: ['logo-image']
  });
  assert.equal(spec.componentTree.children[1].role, 'Button');
  assert.equal(spec.componentTree.children[1].target, 'html.button');
  assert.deepEqual(spec.diagnostics, []);

  const validation = validatePageSpec(spec);
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.diagnostics, []);
});

test('exportPageSpec keeps decorative shape leaves without mapping warnings', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-decorative-mapping-'));
  const decorativeFixture = join(outDir, 'decorative.json');
  await writeFile(decorativeFixture, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'decorative.sketch', digest: 'sha256:decorative' },
    page: { id: 'page-decorative', name: 'Decorative' },
    canvas: { width: 320, height: 240 },
    root: {
      sourceId: 'artboard-decorative',
      type: 'frame',
      name: 'Decorative',
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      children: [
        {
          sourceId: 'decorative-shape',
          type: 'shape',
          name: '形状结合',
          geometry: { x: 16, y: 16, width: 20, height: 20 },
          shape: 'shape',
          styles: { fills: ['#1677ff'] },
          children: []
        },
        {
          sourceId: 'visible-copy',
          type: 'text',
          name: 'Visible Copy',
          geometry: { x: 48, y: 16, width: 120, height: 24 },
          text: { content: 'Visible', fontSize: 14, fontWeight: 400, lineHeight: 20 },
          children: []
        }
      ]
    }
  }), 'utf8');

  const spec = await exportPageSpec(decorativeFixture);

  assert.ok(findBySourceId(spec.layoutTree, 'decorative-shape'));
  assert.equal(spec.diagnostics.some((diagnostic) => (
    diagnostic.code === 'mapping.unmapped' &&
    diagnostic.sourceLayerIds.includes('decorative-shape')
  )), false);
});

test('exportPageSpec does not duplicate page vector raster assets for replaced descendants', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-vector-dedupe-'));
  const fixturePath = join(outDir, 'vector-group.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'vector-group.sketch', digest: 'sha256:vector-group' },
    page: { id: 'page-vector-group', name: 'Vector Group' },
    canvas: { width: 120, height: 80 },
    root: {
      sourceId: 'artboard-vector-group',
      type: 'frame',
      name: 'Vector Group',
      geometry: { x: 0, y: 0, width: 120, height: 80 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'vector-parent',
          type: 'group',
          name: 'Custom Icon',
          geometry: { x: 16, y: 16, width: 32, height: 16 },
          children: [
            {
              sourceId: 'vector-child-path',
              type: 'shape',
              name: 'Custom Icon Path',
              shape: 'path',
              geometry: { x: 16, y: 16, width: 32, height: 16 },
              path: {
                type: 'path',
                closed: false,
                commands: [
                  { type: 'M', x: 0, y: 0.5 },
                  { type: 'L', x: 1, y: 0.5 }
                ]
              },
              styles: {
                borders: [{ color: '#2563eb', width: 2, lineCap: 'round' }]
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const calls = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        calls.push(input);
        return { bytes: PNG_BYTES, contentType: 'image/png' };
      }
    }
  });
  const parent = findBySourceId(spec.layoutTree, 'vector-parent');
  const child = findBySourceId(spec.layoutTree, 'vector-child-path');
  const generatedAssets = spec.assets.filter((asset) => asset.generated === true);

  assert.deepEqual(calls.map((call) => call.resourceLayerId), ['vector-parent']);
  assert.equal(generatedAssets.length, 1);
  assert.equal(parent.asset.path, 'assets/generated/vector-parent.png');
  assert.equal(child.asset, undefined);
  assert.deepEqual(
    spec.diagnostics.filter((diagnostic) => diagnostic.code === 'assetExport.vectorRasterFallbackUsed'),
    [{
      code: 'assetExport.vectorRasterFallbackUsed',
      severity: 'warning',
      message: '1 resource was rasterized through @resvg/resvg-js instead of native Sketch export.',
      provider: '@resvg/resvg-js',
      count: 1,
      sampleLayerIds: ['vector-parent'],
      suggestion: 'Use designExportProvider=sketchtool or provide a native design export manifest when designer-authored PNG output is expected.'
    }]
  );
  assert.deepEqual(await readFile(join(outDir, 'assets/generated/vector-parent.png')), PNG_BYTES);
});

test('exportPageSpec prefers design export provider for complex page visual groups', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-native-export-'));
  const fixturePath = join(outDir, 'native-visual.json');
  const nativeBytes = Buffer.from([...PNG_BYTES, 2]);
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'native-visual.sketch', digest: 'sha256:native-visual' },
    page: { id: 'page-native-visual', name: 'Native Visual' },
    canvas: { width: 160, height: 120 },
    root: {
      sourceId: 'artboard-native-visual',
      type: 'frame',
      name: 'Native Visual',
      geometry: { x: 0, y: 0, width: 160, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'complex-visual',
          type: 'group',
          name: 'Complex Visual',
          geometry: { x: 16, y: 16, width: 88, height: 44 },
          children: [
            {
              sourceId: 'complex-visual-bg',
              type: 'shape',
              name: 'Complex Visual Background',
              shape: 'rectangle',
              geometry: { x: 16, y: 16, width: 88, height: 44 },
              styles: {
                fills: ['linear-gradient(90deg,#1677ff 0%,#31c081 100%)'],
                shadows: [{ x: 0, y: 4, blur: 12, spread: 0, color: '#00000033' }],
                radius: 12
              },
              children: []
            },
            {
              sourceId: 'complex-visual-path',
              type: 'shape',
              name: 'Complex Visual Path',
              shape: 'path',
              geometry: { x: 28, y: 28, width: 24, height: 16 },
              path: {
                type: 'path',
                closed: false,
                commands: [
                  { type: 'M', x: 0, y: 0.5 },
                  { type: 'L', x: 1, y: 0.5 }
                ]
              },
              styles: {
                borders: [{ color: '#ffffff', width: 3, lineCap: 'round' }]
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeCalls = [];
  const vectorCalls = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: new Uint8Array(nativeBytes),
          contentType: 'image/png',
          intrinsicSize: { width: 89, height: 45 },
          scale: 1
        };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        vectorCalls.push(input);
        return {
          bytes: PNG_BYTES,
          contentType: 'image/png'
        };
      }
    }
  });
  const nativeNode = findBySourceId(spec.layoutTree, 'complex-visual');
  const child = findBySourceId(spec.layoutTree, 'complex-visual-path');

  assert.deepEqual(nativeCalls.map((call) => call.layerId), ['complex-visual']);
  assert.deepEqual(nativeCalls.map((call) => call.pageLayerId), ['complex-visual']);
  assert.equal(nativeCalls[0].resourceLayerId, undefined);
  assert.deepEqual(vectorCalls, []);
  assert.equal(nativeNode.asset.path, 'assets/native/complex-visual.png');
  assert.equal(nativeNode.asset.nativeExport, true);
  assert.equal(child.asset, undefined);
  assert.equal(spec.diagnostics.some((diagnostic) => diagnostic.code === 'designExport.dimensionMismatch'), false);
  assert.deepEqual(await readFile(join(outDir, nativeNode.asset.path)), nativeBytes);
});

test('exportPageSpec honors semantic DOM preference before native page export', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-native-semantic-dom-'));
  const fixturePath = join(outDir, 'semantic-dom-visual.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'semantic-dom-visual.sketch', digest: 'sha256:semantic-dom-visual' },
    page: { id: 'page-semantic-dom-visual', name: 'Semantic DOM Visual' },
    canvas: { width: 160, height: 120 },
    root: {
      sourceId: 'artboard-semantic-dom-visual',
      type: 'frame',
      name: 'Semantic DOM Visual',
      geometry: { x: 0, y: 0, width: 160, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'complex-visual',
          type: 'group',
          name: 'Complex Visual',
          geometry: { x: 16, y: 16, width: 88, height: 44 },
          semanticTag: {
            role: 'search-field',
            confidence: 0.91,
            outputPreference: 'dom',
            evidence: ['semantic-tagging.accepted']
          },
          children: [
            {
              sourceId: 'complex-visual-bg',
              type: 'shape',
              name: 'Complex Visual Background',
              shape: 'rectangle',
              geometry: { x: 16, y: 16, width: 88, height: 44 },
              styles: {
                fills: ['linear-gradient(90deg,#1677ff 0%,#31c081 100%)'],
                shadows: [{ x: 0, y: 4, blur: 12, spread: 0, color: '#00000033' }],
                radius: 12
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeCalls = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: PNG_BYTES,
          contentType: 'image/png',
          intrinsicSize: { width: 88, height: 44 },
          scale: 1
        };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize() {
        return { bytes: PNG_BYTES, contentType: 'image/png' };
      }
    }
  });
  const nativeNode = findBySourceId(spec.layoutTree, 'complex-visual');

  assert.deepEqual(nativeCalls, []);
  assert.equal(nativeNode.asset, undefined);
  assert.equal(nativeNode.semanticTag.role, 'search-field');
});

test('exportPageSpec applies semantic patches before native page export decisions', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-native-semantic-patch-'));
  const fixturePath = join(outDir, 'semantic-patch-visual.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'semantic-patch-visual.sketch', digest: 'sha256:semantic-patch-visual' },
    page: { id: 'page-semantic-patch-visual', name: 'Semantic Patch Visual' },
    canvas: { width: 160, height: 120 },
    root: {
      sourceId: 'artboard-semantic-patch-visual',
      type: 'frame',
      name: 'Semantic Patch Visual',
      geometry: { x: 0, y: 0, width: 160, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'complex-visual',
          type: 'group',
          name: 'Search Field',
          geometry: { x: 16, y: 16, width: 88, height: 44 },
          children: [
            {
              sourceId: 'complex-visual-bg',
              type: 'shape',
              name: 'Search Field Background',
              shape: 'rectangle',
              geometry: { x: 16, y: 16, width: 88, height: 44 },
              styles: {
                fills: ['linear-gradient(90deg,#1677ff 0%,#31c081 100%)'],
                shadows: [{ x: 0, y: 4, blur: 12, spread: 0, color: '#00000033' }],
                radius: 12
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeCalls = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    semanticPatch: {
      schemaVersion: 'pixelrosetta.semantic-tagging.v1',
      tags: [{
        candidateId: 'tag-candidate-layout-complex-visual',
        role: 'search-field',
        confidence: 0.91,
        outputPreference: 'dom',
        evidence: ['pipeline semantic patch fixture']
      }]
    },
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: PNG_BYTES,
          contentType: 'image/png',
          intrinsicSize: { width: 88, height: 44 },
          scale: 1
        };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize() {
        return { bytes: PNG_BYTES, contentType: 'image/png' };
      }
    }
  });
  const nativeNode = findBySourceId(spec.layoutTree, 'complex-visual');

  assert.deepEqual(nativeCalls, []);
  assert.equal(nativeNode.asset, undefined);
  assert.equal(nativeNode.semanticTag.role, 'search-field');
  assert.equal(spec.semanticTagging.acceptedTagCount, 1);
});

test('exportPageSpec runs semantic model provider before native page export decisions', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-native-semantic-provider-'));
  const fixturePath = join(outDir, 'semantic-provider-visual.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'semantic-provider-visual.sketch', digest: 'sha256:semantic-provider-visual' },
    page: { id: 'page-semantic-provider-visual', name: 'Semantic Provider Visual' },
    canvas: { width: 160, height: 120 },
    root: {
      sourceId: 'artboard-semantic-provider-visual',
      type: 'frame',
      name: 'Semantic Provider Visual',
      geometry: { x: 0, y: 0, width: 160, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'complex-visual',
          type: 'group',
          name: 'Search Field',
          geometry: { x: 16, y: 16, width: 88, height: 44 },
          children: [
            {
              sourceId: 'complex-visual-bg',
              type: 'shape',
              name: 'Search Field Background',
              shape: 'rectangle',
              geometry: { x: 16, y: 16, width: 88, height: 44 },
              styles: {
                fills: ['linear-gradient(90deg,#1677ff 0%,#31c081 100%)'],
                shadows: [{ x: 0, y: 4, blur: 12, spread: 0, color: '#00000033' }],
                radius: 12
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeCalls = [];
  const modelRequests = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    semanticModelProvider: {
      async completeJson(input) {
        modelRequests.push(input.request);
        const candidate = input.request.candidates.find((item) => item.nodeId === 'layout-complex-visual');
        return {
          schemaVersion: 'pixelrosetta.semantic-tagging.v1',
          tags: [{
            candidateId: candidate.candidateId,
            role: 'search-field',
            confidence: 0.91,
            outputPreference: 'dom',
            evidence: ['pipeline semantic provider fixture']
          }]
        };
      }
    },
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: PNG_BYTES,
          contentType: 'image/png',
          intrinsicSize: { width: 88, height: 44 },
          scale: 1
        };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize() {
        return { bytes: PNG_BYTES, contentType: 'image/png' };
      }
    }
  });
  const nativeNode = findBySourceId(spec.layoutTree, 'complex-visual');

  assert.equal(modelRequests.length, 1);
  assert.deepEqual(nativeCalls, []);
  assert.equal(nativeNode.asset, undefined);
  assert.equal(nativeNode.semanticTag.role, 'search-field');
  assert.equal(spec.semanticTagging.acceptedTagCount, 1);
});

test('createSemanticTaggingRequestFromDesign returns pre-binding design candidates', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-design-semantic-request-'));
  const fixturePath = join(outDir, 'design-semantic-request.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'design-semantic-request.sketch', digest: 'sha256:design-semantic-request' },
    page: { id: 'page-design-semantic-request', name: 'Design Semantic Request' },
    canvas: { width: 180, height: 120 },
    root: {
      sourceId: 'artboard-design-semantic-request',
      type: 'frame',
      name: 'Design Semantic Request',
      geometry: { x: 0, y: 0, width: 180, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [{
        sourceId: 'search-shell',
        type: 'group',
        name: 'Search Shell',
        geometry: { x: 24, y: 24, width: 132, height: 36 },
        children: [
          {
            sourceId: 'search-bg',
            type: 'shape',
            name: 'Search Background',
            shape: 'rectangle',
            geometry: { x: 24, y: 24, width: 132, height: 36 },
            styles: { fills: ['#f7f8fa'], radius: 18 },
            children: []
          },
          {
            sourceId: 'placeholder',
            type: 'text',
            name: '请输入内容',
            geometry: { x: 58, y: 31, width: 72, height: 20 },
            text: { content: '请输入内容', fontFamily: 'PingFang SC', fontSize: 12, fontWeight: 400, lineHeight: 20 },
            styles: { fills: ['#aeb7c2'] },
            children: []
          }
        ]
      }]
    }
  }), 'utf8');

  const result = await createSemanticTaggingRequestFromDesign(fixturePath);
  const candidate = result.request.candidates.find((item) => item.nodeId === 'layout-search-shell');

  assert.equal(result.preBinding, true);
  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.metadata.page.name, 'Design Semantic Request');
  assert.equal(candidate.immutableFacts.name, 'Search Shell');
  assert.ok(candidate.ruleHints.includes('has-rounded-background'));
  assert.ok(candidate.ruleHints.includes('has-placeholder-text'));
});

test('public types and README document exportPageSpec semantic model provider', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const exportOptionsBlock = types.match(/export interface ExportPageSpecOptions[\s\S]*?\n}/)?.[0] ?? '';

  assert.match(exportOptionsBlock, /semanticModelProvider\?: SemanticModelProvider/);
  assert.match(readme, /`exportPageSpec\(\)` accepts both `semanticPatch`\s+and `semanticModelProvider`[\s\S]*before resource binding/);
});

test('exportPageSpec ignores fully transparent native design exports', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-native-transparent-export-'));
  const fixturePath = join(outDir, 'transparent-native-visual.json');
  await writeFile(fixturePath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'transparent-native-visual.sketch', digest: 'sha256:transparent-native-visual' },
    page: { id: 'page-transparent-native-visual', name: 'Transparent Native Visual' },
    canvas: { width: 160, height: 120 },
    root: {
      sourceId: 'artboard-transparent-native-visual',
      type: 'frame',
      name: 'Transparent Native Visual',
      geometry: { x: 0, y: 0, width: 160, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'complex-visual',
          type: 'group',
          name: 'Complex Visual',
          geometry: { x: 16, y: 16, width: 88, height: 44 },
          children: [
            {
              sourceId: 'complex-visual-bg',
              type: 'shape',
              name: 'Complex Visual Background',
              shape: 'rectangle',
              geometry: { x: 16, y: 16, width: 88, height: 44 },
              styles: {
                fills: ['linear-gradient(90deg,#1677ff 0%,#31c081 100%)'],
                shadows: [{ x: 0, y: 4, blur: 12, spread: 0, color: '#00000033' }],
                radius: 12
              },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeCalls = [];

  const spec = await exportPageSpec(fixturePath, {
    assetOutDir: outDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: TRANSPARENT_RGBA_PNG,
          contentType: 'image/png',
          intrinsicSize: { width: 2, height: 2 },
          scale: 1
        };
      }
    },
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' }
  });
  const nativeNode = findBySourceId(spec.layoutTree, 'complex-visual');
  const child = findBySourceId(spec.layoutTree, 'complex-visual-bg');
  const nativeAssets = spec.assets.filter((asset) => asset.nativeExport === true);

  assert.ok(nativeCalls.some((call) => call.layerId === 'complex-visual'));
  assert.equal(nativeNode.asset, undefined);
  assert.equal(child.asset, undefined);
  assert.deepEqual(nativeAssets, []);
  assert.equal(spec.diagnostics.some((diagnostic) => diagnostic.code === 'designExport.emptyRaster'), true);
});

test('exportPageSpec compacts low-value layout nodes only when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-compact-layout-'));
  const compactFixture = join(outDir, 'compact.json');
  await writeFile(compactFixture, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'compact.sketch', digest: 'sha256:compact' },
    page: { id: 'page-compact', name: 'Compact' },
    canvas: { width: 320, height: 240 },
    root: {
      sourceId: 'artboard-compact',
      type: 'frame',
      name: 'Compact',
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      children: [
        {
          sourceId: 'hidden-panel',
          type: 'group',
          name: 'Hidden Panel',
          visible: false,
          geometry: { x: 0, y: 0, width: 100, height: 100 },
          children: [
            {
              sourceId: 'hidden-label',
              type: 'text',
              name: 'Hidden Label',
              geometry: { x: 8, y: 8, width: 80, height: 20 },
              text: { content: 'Hidden', fontSize: 12 },
              children: []
            }
          ]
        },
        {
          sourceId: 'empty-wrapper',
          type: 'group',
          name: 'Empty Wrapper',
          geometry: { x: 4, y: 4, width: 10, height: 10 },
          children: []
        },
        {
          sourceId: 'pass-through-wrapper',
          type: 'group',
          name: 'Pass Through Wrapper',
          geometry: { x: 40, y: 40, width: 100, height: 24 },
          children: [
            {
              sourceId: 'visible-label',
              type: 'text',
              name: 'Visible Label',
              geometry: { x: 40, y: 40, width: 100, height: 24 },
              text: { content: 'Visible', fontSize: 14 },
              styles: { fills: ['#111827'] },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');

  const defaultSpec = await exportPageSpec(compactFixture);
  const compactSpec = await exportPageSpec(compactFixture, { compactLayoutTree: true });

  assert.ok(findBySourceId(defaultSpec.layoutTree, 'hidden-panel'));
  assert.ok(findBySourceId(defaultSpec.layoutTree, 'empty-wrapper'));
  assert.ok(findBySourceId(defaultSpec.layoutTree, 'pass-through-wrapper'));
  assert.equal(findBySourceId(compactSpec.layoutTree, 'hidden-panel'), undefined);
  assert.equal(findBySourceId(compactSpec.layoutTree, 'empty-wrapper'), undefined);
  assert.equal(findByNodeId(compactSpec.layoutTree, 'layout-pass-through-wrapper'), undefined);

  const visibleLabel = findBySourceId(compactSpec.layoutTree, 'visible-label');
  assert.ok(visibleLabel);
  assert.deepEqual(visibleLabel.sourceLayerIds, ['pass-through-wrapper', 'visible-label']);
});
