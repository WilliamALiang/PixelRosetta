import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { callPixelRosettaTool, isUiLibraryDependency, pixelRosettaTools, validateDeliverySource } from '../src/mcp/tools.js';
import { integrateDeliveryPages } from '../src/codegen/delivery-manifest.js';
import { scanVueProject } from '../src/codegen/binding/project-scan.js';
import { signatureForSemanticNode } from '../src/codegen/integration/component-map.js';
import { writeFakeSketchtool } from './helpers/fake-sketchtool.js';
import {
  QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
  QUALITY_REPORT_SCHEMA_VERSION
} from '../src/codegen/quality/schema.js';
import {
  SKETCH_BITMAP_PNG,
  minimalSketchArchive,
  sketchArchiveWithBitmap,
  sketchArchiveWithLargeCompositeVectorResource,
  sketchArchiveWithFivePageArtboards,
  sketchArchiveWithSliceSheetFirst
} from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

async function applyTempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

test('exports the v1 MCP tool definitions', () => {
  assert.deepEqual(
    pixelRosettaTools.map((tool) => tool.name),
    [
      'inspect_design_file',
      'parse_design_file',
      'export_page_spec',
      'render_ui_preview',
      'render_ui_screenshot',
      'compare_ui_preview',
      'analyze_ui_diff',
      'generate_ui_code',
      'create_repair_plan',
      'apply_html_repair_plan',
      'run_repair_loop',
      'convert_design_to_code',
      'convert_design_to_react',
      'apply_integration_plan',
      'evaluate_integration_quality',
      'create_agent_handoff',
      'create_guarded_repair_plan',
      'apply_guarded_repair',
      'validate_component_adapter',
      'create_design_semantic_tagging_request',
      'create_semantic_tagging_request',
      'validate_semantic_tagging_patch',
      'apply_semantic_tagging_patch',
      'validate_page_spec',
      'inspect_production_readiness',
      'deliver_ui_package',
      'resume_delivery_job',
      'generate_ui_package',
      'create_integration_plan',
      'verify_ui_package',
      'create_native_evidence_pack',
      'validate_native_evidence_pack',
      'verify_project_delivery'
    ]
  );

  for (const tool of pixelRosettaTools) {
    assert.equal(tool.inputSchema.type, 'object');
    assert.ok(tool.description.length > 20);
  }
});

test('production MCP tools use Ark-compatible JSON schemas', () => {
  const productionToolNames = [
    'inspect_production_readiness',
    'deliver_ui_package',
    'resume_delivery_job',
    'generate_ui_package',
    'create_integration_plan',
    'verify_ui_package',
    'create_native_evidence_pack',
    'validate_native_evidence_pack',
    'verify_project_delivery'
  ];

  function assertCompatibleSchema(schema, path) {
    assert.equal('const' in schema, false, `${path} must not use const`);
    assert.equal(Array.isArray(schema.type), false, `${path}.type must be a single JSON type`);
    if (schema.type === 'array') assert.ok(schema.items, `${path} must define array items`);
    if (schema.type === 'object') assert.ok(schema.properties, `${path} must define object properties`);
    if (schema.properties) {
      for (const [name, property] of Object.entries(schema.properties)) {
        assertCompatibleSchema(property, `${path}.properties.${name}`);
      }
    }
    if (schema.items) assertCompatibleSchema(schema.items, `${path}.items`);
  }

  for (const name of productionToolNames) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === name);
    assert.ok(tool);
    assertCompatibleSchema(tool.inputSchema, name);
  }
});

test('production MCP tools expose closed schemas and blocked structured content', async () => {
  for (const name of ['inspect_production_readiness', 'deliver_ui_package']) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === name); assert.ok(tool);
    assert.deepEqual(tool.inputSchema.required, ['schemaVersion', 'designFile', 'selection', 'nativeEvidence', 'target', 'fontSources', 'outDir']);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-production-'));
  const result = await callPixelRosettaTool('inspect_production_readiness', { schemaVersion: 'pixelrosetta.production-request.v1', designFile: fixturePath.pathname, selection: { artboardIds: ['artboard-home'] }, nativeEvidence: { mode: 'auto', packPath: null }, target: { framework: 'vue', language: 'typescript', outputKind: 'ui-package' }, fontSources: [], policyFile: null, outDir: join(root, 'ui-delivery') });
  assert.equal(result.structuredContent.status, 'blocked'); assert.equal('certificates' in result.structuredContent, false);
  const resume = pixelRosettaTools.find(({ name }) => name === 'resume_delivery_job'); assert.deepEqual(resume.inputSchema.required, ['jobFile']);
});

test('production MCP forwards transport cancellation outside JSON input', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-cancel-')); const controller = new AbortController(); controller.abort();
  const request = { schemaVersion: 'pixelrosetta.production-request.v1', designFile: fixturePath.pathname, selection: { artboardIds: ['artboard-home'] }, nativeEvidence: { mode: 'auto', packPath: null }, target: { framework: 'vue', language: 'typescript', outputKind: 'ui-package' }, fontSources: [], policyFile: null, outDir: join(root, 'ui-delivery') };
  const result = await callPixelRosettaTool('inspect_production_readiness', request, { signal: controller.signal });
  assert.equal(result.structuredContent.code, 'production.job.cancelled');
  assert.equal(pixelRosettaTools.find(({ name }) => name === 'inspect_production_readiness').inputSchema.properties.signal, undefined);
});

test('native evidence MCP tools expose closed override-free schemas and cancellation', async () => {
  const create = pixelRosettaTools.find(({ name }) => name === 'create_native_evidence_pack');
  const validate = pixelRosettaTools.find(({ name }) => name === 'validate_native_evidence_pack');
  assert.deepEqual(create.inputSchema.required, ['designFile', 'artboardIds', 'outDir']);
  assert.deepEqual(validate.inputSchema.required, ['designFile', 'packDir']);
  assert.equal(create.inputSchema.additionalProperties, false);
  assert.equal(create.inputSchema.properties.producer, undefined);
  assert.equal(create.inputSchema.properties.sketchtoolPath, undefined);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => callPixelRosettaTool('create_native_evidence_pack', { designFile: '/unused.sketch', artboardIds: ['a'], outDir: '/unused-pack' }, { signal: controller.signal }), (error) => error.code === 'production.job.cancelled');
});

test('delivery validation distinguishes UI libraries and rejects malformed Vue sources', () => {
  assert.equal(isUiLibraryDependency('ant-design-vue', ['ant-design-vue']), true);
  assert.equal(isUiLibraryDependency('dayjs', ['ant-design-vue']), false);
  assert.deepEqual(validateDeliverySource('<script setup></script>', '/tmp/Broken.vue'), [{
    code: 'vue_template_missing', path: '/tmp/Broken.vue'
  }]);
  assert.deepEqual(validateDeliverySource('<template><main /></template>', '/tmp/Good.vue'), []);
  assert.ok(validateDeliverySource('<template><main></template>', '/tmp/Malformed.vue').some((error) => (
    error.code === 'vue_template_malformed'
  )));
});

test('generate_ui_code and convert_design_to_code expose optional projectRoot schema field', () => {
  for (const toolName of ['generate_ui_code', 'convert_design_to_code']) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === toolName);
    assert.ok(tool);
    assert.equal(tool.inputSchema.properties.projectRoot.type, 'string');
    assert.match(tool.inputSchema.properties.projectRoot.description, /project root/i);
    assert.equal(tool.inputSchema.required.includes('projectRoot'), false);
    assert.equal(tool.inputSchema.properties.semanticPatch.type, 'object');
    assert.match(tool.inputSchema.properties.semanticPatch.description, /semantic tag patch/i);
    assert.equal(tool.inputSchema.properties.semanticPatchFile.type, 'string');
  }
  const generateTool = pixelRosettaTools.find((candidate) => candidate.name === 'generate_ui_code');
  assert.equal(generateTool.inputSchema.properties.targetModule.type, 'string');
  assert.equal(generateTool.inputSchema.properties.allowedUiLibraries.type, 'array');
  assert.equal(generateTool.inputSchema.properties.forbiddenDependencies.type, 'array');
  assert.equal(generateTool.inputSchema.properties.integrate.type, 'boolean');
});

test('semantic tagging tools direct transient artifacts away from plugin and design source directories', () => {
  for (const toolName of [
    'create_design_semantic_tagging_request',
    'create_semantic_tagging_request',
    'validate_semantic_tagging_patch',
    'apply_semantic_tagging_patch'
  ]) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === toolName);
    assert.ok(tool);
    const description = tool.inputSchema.properties.outDir.description;
    assert.match(description, /agent workspace/i);
    assert.match(description, /temporary directory/i);
    assert.match(description, /must not/i);
    assert.match(description, /plugin|design source/i);
  }
});

test('all artifact-producing tools keep outputs in the agent workspace, temp, or an explicit delivery directory', () => {
  const toolsWithOutDir = pixelRosettaTools.filter((tool) => tool.inputSchema.properties.outDir);
  assert.ok(toolsWithOutDir.length > 10);

  for (const tool of toolsWithOutDir) {
    const description = tool.inputSchema.properties.outDir.description;
    assert.match(description, /agent workspace/i, tool.name);
    assert.match(description, /temporary directory/i, tool.name);
    assert.match(description, /explicit.*delivery directory/i, tool.name);
    assert.match(description, /must not/i, tool.name);
    assert.match(description, /plugin source directory|design source directory/i, tool.name);
  }
});

test('MCP schemas document mixed-library config and workflow summaries', () => {
  const generateTool = pixelRosettaTools.find((candidate) => candidate.name === 'generate_ui_code');
  const convertTool = pixelRosettaTools.find((candidate) => candidate.name === 'convert_design_to_code');
  const handoffTool = pixelRosettaTools.find((candidate) => candidate.name === 'create_agent_handoff');

  assert.match(generateTool.inputSchema.properties.componentBindingConfig.description, /componentLibraries/i);
  assert.match(convertTool.inputSchema.properties.componentBindingConfig.description, /Ant Design Vue/i);
  assert.match(convertTool.inputSchema.properties.componentBindingConfig.description, /Vant/i);
  assert.match(handoffTool.description, /workflowSummary/);
  assert.match(handoffTool.inputSchema.properties.qualityRepairPlanFile.description, /safe next/i);
});

test('MCP design tools expose Sketch artboard selection fields', () => {
  for (const toolName of ['parse_design_file', 'export_page_spec', 'render_ui_preview', 'generate_ui_code', 'convert_design_to_code']) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === toolName);
    assert.ok(tool);
    assert.equal(tool.inputSchema.properties.artboardName.type, 'string');
    assert.equal(tool.inputSchema.properties.artboardSelection.type, 'string');
    assert.equal(tool.inputSchema.properties.resourceArtboardSelection.type, 'string');
  }
  for (const toolName of ['export_page_spec', 'render_ui_preview', 'generate_ui_code', 'convert_design_to_code', 'convert_design_to_react']) {
    const tool = pixelRosettaTools.find((candidate) => candidate.name === toolName);
    assert.ok(tool);
    assert.equal(tool.inputSchema.properties.designExportManifest.type, 'string');
    assert.match(tool.inputSchema.properties.designExportManifest.description, /native PNG/i);
    assert.equal(tool.inputSchema.properties.designExportProvider.type, 'string');
    assert.match(tool.inputSchema.properties.designExportProvider.description, /sketchtool/i);
    assert.equal(tool.inputSchema.properties.sketchtoolPath.type, 'string');
  }
  const previewTool = pixelRosettaTools.find((candidate) => candidate.name === 'render_ui_preview');
  assert.equal(previewTool.inputSchema.properties.includeDebugFlatPreview.type, 'boolean');
});

test('semantic tagging MCP tools write request artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-semantic-request-'));
  const pageSpecFile = join(outDir, 'page-spec.json');
  await writeFile(pageSpecFile, JSON.stringify({
    metadata: { page: { id: 'page-home', name: 'Home' } },
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Home',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-search-box',
          sourceLayerIds: ['search-box'],
          type: 'group',
          name: '搜索框',
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          children: []
        }
      ]
    }
  }), 'utf8');

  const result = await callPixelRosettaTool('create_semantic_tagging_request', {
    pageSpecFile,
    outDir
  });

  assert.equal(result.structuredContent.requestPath, join(outDir, 'semantic-tagging-request.json'));
  const request = JSON.parse(await readFile(result.structuredContent.requestPath, 'utf8'));
  assert.equal(request.schemaVersion, 'pixelrosetta.semantic-tagging.v1');
  assert.equal(request.candidates[1].nodeId, 'layout-search-box');
});

test('semantic tagging MCP tools can prepare pre-binding requests from design files', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-design-semantic-request-'));
  const designPath = join(outDir, 'semantic-design.json');
  await writeFile(designPath, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    source: { file: 'semantic-design.sketch', digest: 'sha256:semantic-design' },
    page: { id: 'page-semantic-design', name: 'Semantic Design' },
    canvas: { width: 180, height: 120 },
    root: {
      sourceId: 'artboard-semantic-design',
      type: 'frame',
      name: 'Semantic Design',
      geometry: { x: 0, y: 0, width: 180, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'search-field',
          type: 'group',
          name: '搜索输入框',
          geometry: { x: 24, y: 24, width: 132, height: 36 },
          children: [
            {
              sourceId: 'search-bg',
              type: 'shape',
              name: '搜索背景',
              shape: 'rectangle',
              geometry: { x: 24, y: 24, width: 132, height: 36 },
              styles: { fills: ['#f7f8fa'], radius: 18 },
              children: []
            },
            {
              sourceId: 'search-icon',
              type: 'shape',
              name: 'search icon',
              shape: 'ellipse',
              geometry: { x: 36, y: 34, width: 14, height: 14 },
              styles: { fills: ['#aeb7c2'] },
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
        }
      ]
    }
  }), 'utf8');

  const result = await callPixelRosettaTool('create_design_semantic_tagging_request', {
    designFile: designPath,
    outDir
  });

  assert.equal(result.structuredContent.requestPath, join(outDir, 'semantic-tagging-request.json'));
  assert.equal(result.structuredContent.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(result.structuredContent.preBinding, true);
  const request = JSON.parse(await readFile(result.structuredContent.requestPath, 'utf8'));
  const candidate = request.candidates.find((item) => item.nodeId === 'layout-search-field');
  assert.equal(candidate.immutableFacts.name, '搜索输入框');
  assert.deepEqual(candidate.ruleHints, ['has-rounded-background', 'has-leading-icon', 'has-placeholder-text']);
  assert.ok(candidate.allowedRoles.includes('search-field'));
});

test('guarded repair MCP schemas expose v9.2 component-map fields', () => {
  const createTool = pixelRosettaTools.find((candidate) => candidate.name === 'create_guarded_repair_plan');
  const applyTool = pixelRosettaTools.find((candidate) => candidate.name === 'apply_guarded_repair');
  assert.ok(createTool);
  assert.ok(applyTool);
  assert.equal(createTool.inputSchema.properties.componentMapFile.type, 'string');
  assert.equal(createTool.inputSchema.properties.adapterLockFile.type, 'string');
  assert.equal(createTool.inputSchema.properties.bindingReportFile.type, 'string');
  assert.equal(createTool.inputSchema.properties.integrationPlanFile.type, 'string');
  assert.equal(createTool.inputSchema.properties.projectContextFile.type, 'string');
  assert.equal(createTool.inputSchema.properties.themeDeltaReportFile.type, 'string');
  assert.equal(applyTool.inputSchema.properties.integrationPackDir.type, 'string');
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

test('export_page_spec writes Page Spec artifacts for binary .sketch archives', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-sketch-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBitmap());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-sketch-export-'));
  const result = await callPixelRosettaTool('export_page_spec', {
    designFile: sketchPath,
    profile: 'default',
    outDir
  });

  const spec = JSON.parse(await readFile(result.structuredContent.pageSpecPath, 'utf8'));
  assert.equal(spec.metadata.source.importer.name, 'sketch');
  assert.equal(spec.componentTree.children[1].target, 'html.button');
  assert.equal(spec.assets[0].path, 'assets/logo.png');
  assert.deepEqual(await readFile(join(outDir, 'assets/logo.png')), SKETCH_BITMAP_PNG);
  assert.deepEqual(result.structuredContent.diagnostics, []);
});

test('render_ui_preview writes HTML preview artifacts for binary .sketch archives', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-preview-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBitmap());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-preview-'));
  const result = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    profile: 'default',
    includeDebugFlatPreview: true,
    outDir
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(result.structuredContent.previewPath, join(outDir, 'preview.html'));
  assert.equal(result.structuredContent.previewMode, 'structured');
  assert.equal(result.structuredContent.debugFlatPreviewPath, join(outDir, 'debug-flat-preview.html'));
  assert.equal(result.structuredContent.debugFlatPreviewMode, 'debug-flat');
  assert.equal(result.structuredContent.domFidelityReportPath, join(outDir, 'dom-fidelity-report.json'));
  assert.equal(result.structuredContent.resourceBindingsReportPath, join(outDir, 'resource-bindings-report.json'));
  assert.equal(result.structuredContent.previewLayoutReportPath, join(outDir, 'preview-layout-report.json'));
  assert.equal(result.structuredContent.fidelitySummary.totalDiagnostics, 0);
  assert.deepEqual(result.structuredContent.fidelityDiagnostics, []);
  const html = await readFile(result.structuredContent.previewPath, 'utf8');
  const debugHtml = await readFile(result.structuredContent.debugFlatPreviewPath, 'utf8');
  const domFidelityReport = JSON.parse(await readFile(result.structuredContent.domFidelityReportPath, 'utf8'));
  const resourceBindingsReport = JSON.parse(await readFile(result.structuredContent.resourceBindingsReportPath, 'utf8'));
  const previewLayoutReport = JSON.parse(await readFile(result.structuredContent.previewLayoutReportPath, 'utf8'));

  assert.match(html, /PixelRosetta/);
  assert.match(html, /data-preview-mode="structured"/);
  assert.match(debugHtml, /data-preview-mode="debug-flat"/);
  assert.match(html, /Get started/);
  assert.match(html, /src="assets\/logo\.png"/);
  assert.equal(domFidelityReport.schemaVersion, 'pixelrosetta.dom-fidelity.v1');
  assert.equal(resourceBindingsReport.schemaVersion, 'pixelrosetta.resource-bindings-report.v1');
  assert.equal(previewLayoutReport.schemaVersion, 'pixelrosetta.preview-layout-report.v1');
  assert.equal(resourceBindingsReport.summary.componentLibraryMatches, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(resourceBindingsReport.summary, 'componentLibrary'), false);
  assert.deepEqual(await readFile(join(outDir, 'assets/logo.png')), SKETCH_BITMAP_PNG);
});

test('render_ui_preview uses a design export manifest for native resource assets', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-native-manifest-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-native-manifest-'));
  const nativePath = join(outDir, 'native-product-card.png');
  const manifestPath = join(outDir, 'design-export-manifest.json');
  await writeFile(nativePath, SKETCH_BITMAP_PNG);
  await writeFile(manifestPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.design-export-manifest.v1',
    provider: 'fixture-native-export',
    assets: [
      {
        pageLayerId: 'page-product-card',
        resourceLayerId: 'resource-product-card',
        path: nativePath
      }
    ]
  }), 'utf8');

  const result = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardName: 'Large Composite',
    designExportManifest: manifestPath,
    outDir
  });
  const spec = JSON.parse(await readFile(result.structuredContent.pageSpecPath, 'utf8'));
  const report = JSON.parse(await readFile(result.structuredContent.resourceBindingsReportPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'fixture-native-export');
  assert.equal(spec.diagnostics.some((diagnostic) =>
    diagnostic.code === 'designExport.dimensionMismatch' &&
    diagnostic.layerId === 'resource-product-card' &&
    diagnostic.actual?.width === 1 &&
    diagnostic.actual?.height === 1
  ), true);
  assert.equal(report.summary.nativeExports, 1);
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('render_ui_preview can use sketchtool as the native design export provider', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-sketchtool-preview-'));
  const result = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardName: 'Large Composite',
    designExportProvider: 'sketchtool',
    sketchtoolPath,
    outDir
  });
  const spec = JSON.parse(await readFile(result.structuredContent.pageSpecPath, 'utf8'));
  const manifest = JSON.parse(await readFile(result.structuredContent.designExportManifestPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.equal(result.structuredContent.designExportManifestPath, join(outDir, 'design-export-manifest.json'));
  assert.equal(manifest.schemaVersion, 'pixelrosetta.design-export-manifest.v1');
  assert.deepEqual(manifest.assets.map((asset) => asset.path), ['assets/native/resource-product-card.png']);
  assert.deepEqual(loggedArgs[0].slice(0, 3), ['export', 'layers', sketchPath]);
  assert.ok(loggedArgs[0].includes('--item=resource-product-card'));
  assert.ok(loggedArgs[0].includes('--cropped=NO'));
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('render_ui_preview can auto-select sketchtool as the native design export provider', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-auto-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-auto-sketchtool-preview-'));
  const result = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardName: 'Large Composite',
    designExportProvider: 'auto',
    sketchtoolPath,
    outDir
  });
  const spec = JSON.parse(await readFile(result.structuredContent.pageSpecPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  const artboardExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'artboards');

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.ok(loggedArgs[0].includes('--item=resource-product-card'));
  assert.equal(result.structuredContent.referenceArtboardPath, join(outDir, 'reference-artboard.png'));
  assert.ok(artboardExport.includes(`--item=${spec.metadata.page.artboardId}`));
  assert.deepEqual(await readFile(result.structuredContent.referenceArtboardPath), SKETCH_BITMAP_PNG);
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('render_ui_preview defaults .sketch files to native sketchtool export when sketchtool is available', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-default-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-default-sketchtool-preview-'));
  const result = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardName: 'Large Composite',
    sketchtoolPath,
    outDir
  });
  const spec = JSON.parse(await readFile(result.structuredContent.pageSpecPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  const artboardExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'artboards');

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.equal(result.structuredContent.referenceArtboardPath, join(outDir, 'reference-artboard.png'));
  assert.ok(artboardExport.includes(`--item=${spec.metadata.page.artboardId}`));
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('render_ui_preview selects Sketch artboards by name and export_page_spec can batch all pages', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-preview-select-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const previewDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-preview-select-'));
  const previewResult = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardName: '首页备份',
    outDir: previewDir
  });
  const spec = JSON.parse(await readFile(previewResult.structuredContent.pageSpecPath, 'utf8'));
  assert.equal(spec.metadata.page.artboardName, '首页备份');

  const batchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-export-batch-'));
  const batchResult = await callPixelRosettaTool('export_page_spec', {
    designFile: sketchPath,
    artboardSelection: 'all-pages',
    outDir: batchDir
  });
  const manifest = JSON.parse(await readFile(batchResult.structuredContent.manifestPath, 'utf8'));
  assert.deepEqual(manifest.items.map((item) => item.artboardName), ['登录备份切图', '首页备份']);

  const batchPreviewDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-preview-batch-'));
  const batchPreviewResult = await callPixelRosettaTool('render_ui_preview', {
    designFile: sketchPath,
    artboardSelection: 'all-pages',
    outDir: batchPreviewDir
  });
  assert.deepEqual(
    batchPreviewResult.structuredContent.previewPaths,
    batchPreviewResult.structuredContent.items.map((item) => item.previewPath)
  );
  assert.ok(batchPreviewResult.structuredContent.previewPaths.every((path) => /preview-[^/]+\.html$/.test(path)));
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

  assert.deepEqual(result.structuredContent, {
    valid: true,
    diagnostics: [],
    artifactSchemaVersion: 'pixelrosetta.artifacts.v1',
    artifacts: []
  });
});

test('evaluate_integration_quality MCP tool evaluates v6 integration pack quality', async () => {
  const outDir = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-mcp-quality-'));
  const projectRoot = join(outDir, 'project');
  const packDir = join(outDir, 'pack');
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await mkdir(packDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), 'import { createApp } from "vue";\n', 'utf8');
  const planFile = join(packDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'pass',
    diagnostics: []
  }), 'utf8');

  const result = await callPixelRosettaTool('evaluate_integration_quality', {
    planFile,
    projectRoot,
    outDir: join(outDir, 'quality')
  });

  assert.equal(typeof result.structuredContent.score, 'number');
  assert.match(result.structuredContent.reportFile, /quality-report\.json$/);
  assert.match(result.structuredContent.repairPlanFile, /quality-repair-plan\.json$/);
  const report = JSON.parse(await readFile(result.structuredContent.reportFile, 'utf8'));
  const repairPlan = JSON.parse(await readFile(result.structuredContent.repairPlanFile, 'utf8'));
  assert.equal(report.schemaVersion, QUALITY_REPORT_SCHEMA_VERSION);
  assert.equal(repairPlan.schemaVersion, QUALITY_REPAIR_PLAN_SCHEMA_VERSION);
});

test('create_agent_handoff MCP tool writes handoff artifact', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-handoff-');
  const projectRoot = join(base, 'project');
  const packDir = join(base, 'pack');
  const qualityDir = join(base, 'quality');
  await mkdir(projectRoot, { recursive: true });
  await mkdir(packDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(packDir, 'pixelrosetta.integration-plan.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    createdAt: new Date(0).toISOString(),
    source: { designFile: 'fixture.sketch' },
    project: { root: projectRoot },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(packDir, 'component-map.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.component-map.v1', entries: [] }), 'utf8');
  await writeFile(join(packDir, 'adapter-lock.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.adapter-lock.v1', runtime: 'vue3', adapters: [] }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.integration-validation.v1', status: 'pass', diagnostics: [] }), 'utf8');
  await writeFile(join(packDir, 'usage-notes.md'), '# usage\n', 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-report.v1', status: 'pass', score: 0.9, threshold: 0.85, diagnostics: [] }), 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-repair-plan.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-repair-plan.v1', suggestions: [] }), 'utf8');

  const result = await callPixelRosettaTool('create_agent_handoff', {
    planFile: join(packDir, 'pixelrosetta.integration-plan.json'),
    projectRoot,
    qualityReportFile: join(qualityDir, 'pixelrosetta.quality-report.json'),
    qualityRepairPlanFile: join(qualityDir, 'pixelrosetta.quality-repair-plan.json'),
    outDir: join(base, 'handoff')
  });

  assert.match(result.structuredContent.handoffFile, /pixelrosetta\.agent-handoff\.json$/);
});

async function writeMcpGuardedRepairFixture(base) {
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    readiness: { blocking: [], warnings: [], nextActions: [] },
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [{
      id: 'repair.shared-override-adjustment.1',
      kind: 'shared-override-adjustment',
      risk: 'low',
      requiresAcceptance: true,
      evidence: ['fixture'],
      proposedChange: {
        cssSelector: '.pixelrosetta-repair-mcp',
        cssDeclarations: { 'margin-top': '8px' }
      }
    }],
    diagnostics: []
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile };
}

async function writeMcpComponentMapGuardedRepairFixture(base) {
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  const integrationPackDir = join(base, 'pack');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await mkdir(integrationPackDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0', vant: '^4.9.0' } }), 'utf8');
  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  const componentMapFile = join(integrationPackDir, 'component-map.generated.json');
  const adapterLockFile = join(integrationPackDir, 'adapter-lock.generated.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    readiness: { blocking: [], warnings: [], nextActions: [] },
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [{
      id: 'suggestion.component.1',
      kind: 'component-remap',
      risk: 'low',
      requiresAcceptance: true,
      proposedChange: {
        match: { role: 'button', intent: 'primary-action' },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        }
      }
    }],
    diagnostics: []
  }), 'utf8');
  await writeFile(componentMapFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'project:fingerprint-a',
    entries: [{
      signature: {
        role: 'button',
        intent: 'primary-action',
        visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
      },
      binding: {
        library: 'ant-design-vue',
        component: 'AButton',
        props: { type: 'primary' },
        slots: { default: 'text' },
        stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
      },
      evidence: ['fixture'],
      confidence: 0.7,
      sourceRefs: []
    }]
  }), 'utf8');
  await writeFile(adapterLockFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.adapter-lock.v1',
    runtime: 'vue3',
    adapters: [{
      id: 'vant',
      adapterSdkVersion: 2,
      libraryVersionRange: '^4',
      detectedLibraryVersion: '^4.9.0',
      catalogHash: 'sha256:vant'
    }]
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile, componentMapFile, adapterLockFile, integrationPackDir };
}

test('create_guarded_repair_plan MCP tool writes v9.1 guarded repair artifact', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-guarded-repair-');
  const fixture = await writeMcpGuardedRepairFixture(base);

  const result = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(base, 'v9')
  });

  assert.equal(result.structuredContent.status, 'needs-review');
  assert.match(result.structuredContent.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
});

test('create_guarded_repair_plan MCP tool writes v9.2 component-map repair artifacts', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-component-map-repair-');
  const fixture = await writeMcpComponentMapGuardedRepairFixture(base);
  const outDir = join(base, 'v9');

  const result = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    componentMapFile: fixture.componentMapFile,
    adapterLockFile: fixture.adapterLockFile,
    outDir
  });

  assert.equal(result.structuredContent.actions[0].kind, 'component-map-update');
  const repaired = JSON.parse(await readFile(join(outDir, 'component-map.repaired.json'), 'utf8'));
  assert.equal(repaired.entries[0].binding.component, 'VanButton');
});

test('apply_guarded_repair MCP tool dry-runs accepted v9.1 repair action', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-guarded-apply-');
  const fixture = await writeMcpGuardedRepairFixture(base);
  const created = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(base, 'v9')
  });

  const result = await callPixelRosettaTool('apply_guarded_repair', {
    guardedRepairPlanFile: created.structuredContent.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: true,
    outDir: join(base, 'apply-report')
  });

  assert.equal(result.structuredContent.dryRun, true);
  assert.equal(result.structuredContent.skipped[0].reason, 'dry-run');
});

test('apply_guarded_repair MCP tool dry-runs accepted v9.2 component-map repair action', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-component-map-apply-');
  const fixture = await writeMcpComponentMapGuardedRepairFixture(base);
  const created = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    componentMapFile: fixture.componentMapFile,
    adapterLockFile: fixture.adapterLockFile,
    outDir: join(base, 'v9')
  });

  const result = await callPixelRosettaTool('apply_guarded_repair', {
    guardedRepairPlanFile: created.structuredContent.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: [created.structuredContent.actions[0].id],
    integrationPackDir: fixture.integrationPackDir,
    dryRun: true,
    outDir: join(base, 'apply-report')
  });

  assert.equal(result.structuredContent.dryRun, true);
  assert.equal(result.structuredContent.skipped[0].kind, 'component-map-update');
});

test('validate_component_adapter MCP tool writes validation report', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-adapter-');
  const adapterFile = join(base, 'adapter.json');
  await writeFile(adapterFile, JSON.stringify({
    protocolVersion: 'pixelrosetta.component-binding.v1',
    id: 'test-lib',
    runtime: 'vue3',
    components: [{ name: 'TestButton', roles: ['button'], props: {} }]
  }), 'utf8');

  const result = await callPixelRosettaTool('validate_component_adapter', {
    adapterFile,
    outDir: join(base, 'adapter-validation')
  });

  assert.match(result.structuredContent.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
});

test('apply_integration_plan MCP tool applies accepted supported integration action', async () => {
  const outDir = await applyTempDir('pixelrosetta-mcp-apply-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-mcp-apply-project-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.mcp { height: 28px; }\n', 'utf8');
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = await callPixelRosettaTool('apply_integration_plan', {
    planFile,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    outDir
  });

  assert.equal(result.structuredContent.status, 'pass');
  assert.ok(result.structuredContent.applied.some((item) => item.actionId === 'action.styles.shared-overrides'));
});

test('apply_integration_plan MCP tool rejects symlinked contentFile escapes before writes', async () => {
  const outDir = await applyTempDir('pixelrosetta-mcp-apply-symlink-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-mcp-apply-symlink-project-');
  const externalRoot = await applyTempDir('pixelrosetta-mcp-apply-symlink-external-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  const externalFile = join(externalRoot, 'outside.css');
  await writeFile(externalFile, '.outside { color: purple; }\n', 'utf8');
  await symlink(externalFile, join(outDir, 'patches/shared-overrides.generated.css'));
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  await assert.rejects(
    () => callPixelRosettaTool('apply_integration_plan', {
      planFile,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides'],
      outDir
    }),
    /symlink|preflight|content/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('apply_integration_plan MCP tool rejects autoSafe supported writes without acceptedActionIds', async () => {
  const outDir = await applyTempDir('pixelrosetta-mcp-apply-autosafe-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-mcp-apply-autosafe-project-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.auto { color: teal; }\n', 'utf8');
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.auto-safe',
        kind: 'shared-style-override',
        targetPath: 'src/styles/auto-safe.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        supported: true,
        autoSafe: true
      }
    ]
  }), 'utf8');

  await assert.rejects(
    () => callPixelRosettaTool('apply_integration_plan', {
      planFile,
      projectRoot,
      acceptedActionIds: [],
      outDir
    }),
    /actionNotAccepted|accepted|validation failed/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/auto-safe.css'), 'utf8'), /ENOENT/);
});

test('convert_design_to_react exports Page Spec and React artifacts for agents', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-convert-react-'));
  const result = await callPixelRosettaTool('convert_design_to_react', {
    designFile: fixturePath.pathname,
    outDir,
    reactProfile: 'component'
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.codegen.target, 'react');
  assert.equal(result.structuredContent.codegen.profile, 'component');
});

test('generate_ui_code MCP tool supports Vue target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-vue-'));
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'vue',
    outDir
  });

  assert.equal(result.structuredContent.target, 'vue');
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('App.vue')));
});

test('generate_ui_code emits one Vue package per page artboard in batch mode', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-codegen-batch-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithFivePageArtboards());
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-codegen-batch-'));

  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: sketchPath,
    target: 'vue',
    vueProfile: 'component',
    artboardSelection: 'all-pages',
    pageMode: 'one-file-per-artboard',
    outDir
  });

  assert.equal(result.structuredContent.pageCount, 5);
  assert.equal(result.structuredContent.deliveryStatus, 'generated');
  assert.deepEqual(
    result.structuredContent.items.map((item) => item.artboardName),
    ['Launch', 'Login', 'Home', 'Profile', 'AllPages']
  );
  for (const item of result.structuredContent.items) {
    assert.ok(item.files.some((file) => file.path.endsWith('App.vue')));
  }
  const manifest = JSON.parse(await readFile(result.structuredContent.deliveryManifestPath, 'utf8'));
  assert.equal(manifest.schemaVersion, 'pixelrosetta.delivery.v1');
  assert.equal(manifest.pages.length, 5);
});

test('multiple explicit artboard ids automatically use batch generation across MCP entry points', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-explicit-batch-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithFivePageArtboards());

  for (const toolName of ['generate_ui_code', 'convert_design_to_code']) {
    const outDir = await mkdtemp(join(tmpdir(), `pixelrosetta-mcp-explicit-batch-${toolName}-`));
    const result = await callPixelRosettaTool(toolName, {
      designFile: sketchPath,
      target: 'vue',
      artboardIds: ['artboard-home', 'artboard-profile'],
      outDir
    });

    assert.equal(result.structuredContent.pageCount, 2);
    assert.deepEqual(
      result.structuredContent.items.map((item) => item.artboardId),
      ['artboard-home', 'artboard-profile']
    );
    assert.equal(result.structuredContent.pageSpecItems.length, 2);
  }
});

test('batch delivery applies UI library policy before generation', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-codegen-policy-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-codegen-policy-'));

  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: sketchPath,
    target: 'vue',
    vueProfile: 'component',
    artboardSelection: 'all-pages',
    pageMode: 'one-file-per-artboard',
    componentBindingConfig: {
      componentLibraries: [{ id: 'ant-design-vue', priority: 100 }],
      threshold: 0.5
    },
    semanticPatch: {
      schemaVersion: 'pixelrosetta.semantic-tagging.v1',
      tags: [{
        candidateId: 'tag-candidate-layout-home-title',
        role: 'button',
        confidence: 0.99,
        outputPreference: 'component',
        evidence: ['forbidden dependency policy fixture']
      }]
    },
    allowedUiLibraries: ['ultron-ui'],
    forbiddenDependencies: ['ant-design-vue'],
    outDir
  });

  assert.equal(result.structuredContent.deliveryStatus, 'generated');
  assert.deepEqual(result.structuredContent.validation.errors, []);
  for (const item of result.structuredContent.items) {
    const sourcePath = item.files.find((file) => file.path.endsWith('App.vue')).path;
    assert.equal((await readFile(sourcePath, 'utf8')).includes('ant-design-vue'), false);
  }
  const manifest = JSON.parse(await readFile(result.structuredContent.deliveryManifestPath, 'utf8'));
  assert.equal(manifest.deliveryStatus, 'generated');
  assert.equal(manifest.dependencies.includes('ant-design-vue'), false);
  assert.equal(manifest.assets.length, 1);
  assert.equal(manifest.assets[0].targetPath, null);
});

test('batch delivery integrates pages only inside the requested target module', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-integrate-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-integrate-project-'));
  const outDir = join(projectRoot, '.pixelrosetta-output');

  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: sketchPath,
    target: 'vue',
    vueProfile: 'component',
    artboardSelection: 'all-pages',
    pageMode: 'one-file-per-artboard',
    projectRoot,
    targetModule: 'modules/companyApp',
    integrate: true,
    outDir
  });

  assert.equal(result.structuredContent.deliveryStatus, 'integrated');
  assert.equal(result.structuredContent.manifest.pages.length, 2);
  assert.equal(result.structuredContent.manifest.assets.length, 1);
  assert.equal(result.structuredContent.manifest.assets[0].relativePath, 'assets/slice-logo.png');
  assert.equal(
    (await readFile(join(projectRoot, 'modules/companyApp/views/assets/slice-logo.png'))).equals(SKETCH_BITMAP_PNG),
    true
  );
  for (const page of result.structuredContent.manifest.pages) {
    assert.match(page.targetPath, /modules\/companyApp\/views\/.*\.vue$/);
    const source = await readFile(page.targetPath, 'utf8');
    assert.equal(source.includes('<template>'), true);
  }
  const routeManifest = JSON.parse(await readFile(join(projectRoot, 'modules/companyApp/pixelrosetta.routes.json'), 'utf8'));
  assert.equal(routeManifest.routes.length, 2);
  const routeModule = await readFile(join(projectRoot, 'modules/companyApp/routes/pixelrosetta.generated.ts'), 'utf8');
  assert.match(routeModule, /export const pixelRosettaRoutes/);
  assert.match(routeModule, /import\("\.\.\/views\//);

  const rejected = await callPixelRosettaTool('generate_ui_code', {
    designFile: sketchPath,
    target: 'vue',
    vueProfile: 'component',
    artboardSelection: 'all-pages',
    pageMode: 'one-file-per-artboard',
    projectRoot,
    targetModule: '../demo',
    integrate: true,
    outDir: join(projectRoot, '.pixelrosetta-rejected')
  });
  assert.equal(rejected.structuredContent.deliveryStatus, 'failed');
  assert.ok(rejected.structuredContent.validation.errors.some((error) => error.code === 'invalid_target_module'));
});

test('delivery integration rejects symlink targets and rolls back partial commits', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-delivery-safe-project-'));
  const external = await mkdtemp(join(tmpdir(), 'pixelrosetta-delivery-external-'));
  await mkdir(join(projectRoot, 'modules'), { recursive: true });
  await symlink(external, join(projectRoot, 'modules/linked'));
  const sourceDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-delivery-sources-'));
  const firstSource = join(sourceDir, 'First.vue');
  const secondSource = join(sourceDir, 'Second.vue');
  await writeFile(firstSource, '<template>first</template>');
  await writeFile(secondSource, '<template>second</template>');
  await assert.rejects(() => integrateDeliveryPages({
    projectRoot,
    targetModule: 'modules/linked',
    pages: [{ sourcePath: firstSource, targetPath: join(projectRoot, 'modules/linked/views/First.vue') }],
    routes: [],
    assets: []
  }), /symbolic link/i);

  const targetViews = join(projectRoot, 'modules/companyApp/views');
  await mkdir(join(targetViews, 'Second.vue'), { recursive: true });
  await assert.rejects(() => integrateDeliveryPages({
    projectRoot,
    targetModule: 'modules/companyApp',
    pages: [
      { sourcePath: firstSource, targetPath: join(targetViews, 'First.vue') },
      { sourcePath: secondSource, targetPath: join(targetViews, 'Second.vue') }
    ],
    routes: [],
    assets: []
  }));
  await assert.rejects(() => readFile(join(targetViews, 'First.vue'), 'utf8'));
});

test('generate_ui_code MCP tool passes projectRoot to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-generate-project-root-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'vue',
    vueProfile: 'component',
    projectRoot,
    outDir
  });

  assert.equal(result.structuredContent.target, 'vue');
  assert.equal(result.structuredContent.profile, 'component');
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('project-context-report.json')));
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('project-component-adapter.json')));
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('theme-patch-plan.json')));
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('shared-overrides-plan.json')));
});

test('generate_ui_code MCP tool writes integration pack artifacts when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-generate-v6-pack-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'vue',
    vueProfile: 'component',
    projectRoot,
    outDir,
    integrationPack: true
  });

  assert.equal(result.structuredContent.target, 'vue');
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('pixelrosetta.integration-plan.json')));
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('component-map.generated.json')));
});

test('generate_ui_code MCP tool accepts bindingMemoryFile for integration-pack dry run', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-generate-v6-memory-'));
  const projectRoot = await createMcpVueProject();
  const projectContext = await scanVueProject({ projectRoot });
  const memoryPath = join(outDir, 'memory.json');
  await writeFile(memoryPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: projectContext.projectFingerprint,
    entries: [{
      signature: signatureForSemanticNode({
        role: 'button',
        intent: 'primary-action',
        visual: { height: 48, radius: 8, fill: '#2563eb' }
      }),
      binding: {
        library: 'ant-design-vue',
        component: 'AButton',
        props: { type: 'primary' },
        slots: { default: 'text' },
        stylePolicy: {
          themeFirst: true,
          allowSharedOverride: true,
          allowComponentOverride: false
        }
      },
      evidence: ['mcp-binding-memory'],
      confidence: 0.99,
      sourceRefs: []
    }]
  }), 'utf8');

  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'vue',
    vueProfile: 'component',
    projectRoot,
    outDir,
    integrationPack: true,
    bindingMemoryFile: memoryPath
  });

  assert.equal(result.structuredContent.target, 'vue');
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('pixelrosetta.integration-plan.json')));
  const bindings = JSON.parse(await readFile(join(outDir, 'component-bindings-report.json'), 'utf8'));
  const buttonDecision = bindings.decisions.find((decision) => decision.semanticNode?.role === 'button');
  const memoryCandidate = buttonDecision.candidates.find((candidate) => candidate.library === 'ant-design-vue' && candidate.component === 'AButton');
  assert.equal(memoryCandidate?.memoryMatched, true);
  assert.ok((memoryCandidate?.reasons ?? []).includes('binding-memory.match'));
});

test('convert_design_to_code exports Page Spec and Vue artifacts for agents', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-convert-vue-'));
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component'
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.equal(result.structuredContent.codegen.profile, 'component');
});

test('convert_design_to_code applies semantic patches before Vue generation for agents', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-convert-semantic-patch-'));
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component',
    semanticPatch: {
      schemaVersion: 'pixelrosetta.semantic-tagging.v1',
      tags: [{
        candidateId: 'tag-candidate-layout-primary-button',
        role: 'button',
        confidence: 0.94,
        outputPreference: 'component',
        evidence: ['mcp semantic patch fixture']
      }]
    }
  });

  assert.equal(result.structuredContent.semanticRequestPath, join(outDir, 'semantic-tagging-request.json'));
  assert.equal(result.structuredContent.semanticValidationPath, join(outDir, 'semantic-tagging-validation.json'));
  assert.equal(result.structuredContent.semanticPageSpecPath, join(outDir, 'page-spec.semantic.json'));
  assert.equal(result.structuredContent.semanticTagging.acceptedTagCount, 1);
  const semanticSpec = JSON.parse(await readFile(result.structuredContent.semanticPageSpecPath, 'utf8'));
  assert.equal(semanticSpec.layoutTree.children[1].semanticTag.role, 'button');
  assert.equal(semanticSpec.layoutTree.children[1].semanticTag.outputPreference, 'component');
  assert.equal(result.structuredContent.codegen.target, 'vue');
});

async function createMcpVueProject() {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-vue-target-'));
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ disabled?: boolean }>();',
    '</script>',
    '<template><button><slot /></button></template>'
  ].join('\n'), 'utf8');
  return projectRoot;
}

test('convert_design_to_code MCP tool passes projectRoot to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-project-root-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component',
    projectRoot
  });

  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('project-context-report.json')));
});

test('convert_design_to_code MCP tool writes integration pack artifacts when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-v6-pack-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component',
    projectRoot,
    integrationPack: true
  });

  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('pixelrosetta.integration-plan.json')));
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('component-map.generated.json')));
});
