import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

import { writeFakeSketchtool } from './helpers/fake-sketchtool.js';
import {
  SKETCH_BITMAP_PNG,
  minimalSketchArchive,
  sketchArchiveWithBitmap,
  sketchArchiveWithLargeCompositeVectorResource,
  sketchArchiveWithSliceSheetFirst
} from './helpers/sketch-archive.js';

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

test('production CLI inspect, deliver, and resume preserve blocked domain results', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-production-')); const designFile = join(root, 'design.sketch'); const packPath = join(root, 'native-pack'); const outDir = join(root, 'ui-delivery');
  await writeFile(designFile, minimalSketchArchive()); await mkdir(packPath);
  const args = [designFile, '--artboard-id', 'artboard-home', '--pack', packPath, '--out', outDir];
  const inspection = runCli(['production-inspect', ...args]); assert.equal(inspection.status, 2, inspection.stderr); assert.equal(jsonStdout(inspection).status, 'blocked');
  const delivery = runCli(['production-deliver', ...args]); assert.equal(delivery.status, 2, delivery.stderr); const delivered = jsonStdout(delivery); assert.equal(delivered.status, 'blocked');
  await assert.rejects(() => readFile(join(outDir, 'delivery-manifest.json')), /ENOENT/);
  const resume = runCli(['production-resume', '--job-file', delivered.jobFile]); assert.equal(resume.status, 2, resume.stderr); assert.equal(jsonStdout(resume).state, 'blocked');
});

test('production CLI maps termination signals to an AbortSignal and removes listeners', async () => {
  const { EventEmitter } = await import('node:events'); const { createCliAbortController } = await import('../src/cli.js');
  for (const event of ['SIGINT', 'SIGTERM']) { const processLike = new EventEmitter(); const cancellation = createCliAbortController(processLike); processLike.emit(event); assert.equal(cancellation.signal.aborted, true); cancellation.dispose(); assert.equal(processLike.listenerCount('SIGINT'), 0); assert.equal(processLike.listenerCount('SIGTERM'), 0); }
});

test('inspect prints a source summary as JSON', () => {
  const result = runCli(['inspect', fixturePath.pathname]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.importer, 'normalized-json');
  assert.equal(output.pages[0].id, 'page-home');
  assert.equal(output.layerCount, 6);
});

test('parse writes the normalized AST artifact and returns its path', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-parse-'));
  const result = runCli(['parse', fixturePath.pathname, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.artifactPath, join(outDir, 'design-ast.json'));

  const artifact = JSON.parse(await readFile(output.artifactPath, 'utf8'));
  assert.equal(artifact.root.sourceId, 'artboard-home');
});

test('export writes Page Spec and diagnostics artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-export-'));
  const result = runCli(['export', fixturePath.pathname, '--profile', 'default', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(output.assetCount, 1);

  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  assert.equal(spec.componentTree.children[1].target, 'html.button');
});

test('semantic-request writes a semantic tagging request artifact', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-semantic-request-'));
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

  const result = runCli(['semantic-request', pageSpecFile, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.requestPath, join(outDir, 'semantic-tagging-request.json'));
  const request = JSON.parse(await readFile(output.requestPath, 'utf8'));
  assert.equal(request.schemaVersion, 'pixelrosetta.semantic-tagging.v1');
  assert.equal(request.candidates[1].nodeId, 'layout-search-box');
});

test('semantic-request-design writes a pre-binding semantic tagging request from a design file', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-design-semantic-request-'));
  const result = runCli(['semantic-request-design', fixturePath.pathname, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.requestPath, join(outDir, 'semantic-tagging-request.json'));
  assert.equal(output.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(output.preBinding, true);
  assert.ok(output.candidateCount > 0);
  const request = JSON.parse(await readFile(output.requestPath, 'utf8'));
  assert.equal(request.schemaVersion, 'pixelrosetta.semantic-tagging.v1');
  assert.equal(request.candidates[0].nodeId, 'layout-artboard-home');
});

test('convert accepts a semantic patch before Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-convert-semantic-patch-'));
  const patchFile = join(outDir, 'semantic-tags.json');
  await mkdir(outDir, { recursive: true });
  await writeFile(patchFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.semantic-tagging.v1',
    tags: [{
      candidateId: 'tag-candidate-layout-primary-button',
      role: 'button',
      confidence: 0.94,
      outputPreference: 'component',
      evidence: ['cli semantic patch fixture']
    }]
  }), 'utf8');

  const result = runCli([
    'convert',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--semantic-patch',
    patchFile,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.semanticRequestPath, join(outDir, 'semantic-tagging-request.json'));
  assert.equal(output.semanticValidationPath, join(outDir, 'semantic-tagging-validation.json'));
  assert.equal(output.semanticPageSpecPath, join(outDir, 'page-spec.semantic.json'));
  assert.equal(output.semanticTagging.acceptedTagCount, 1);
  const semanticSpec = JSON.parse(await readFile(output.semanticPageSpecPath, 'utf8'));
  assert.equal(semanticSpec.layoutTree.children[1].semanticTag.role, 'button');
  assert.equal(semanticSpec.layoutTree.children[1].semanticTag.outputPreference, 'component');
  assert.equal(output.codegen.target, 'vue');
});

test('export writes Page Spec artifacts for binary .sketch archives', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-sketch-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBitmap());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-sketch-export-'));
  const result = runCli(['export', sketchPath, '--profile', 'default', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));

  assert.equal(spec.metadata.source.importer.name, 'sketch');
  assert.equal(spec.componentTree.children[1].target, 'html.button');
  assert.equal(spec.assets[0].path, 'assets/logo.png');
  assert.deepEqual(await readFile(join(outDir, 'assets/logo.png')), SKETCH_BITMAP_PNG);
  assert.deepEqual(output.diagnostics, []);
});

test('preview writes HTML preview artifacts for binary .sketch archives', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-preview-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBitmap());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-preview-'));
  const result = runCli(['preview', sketchPath, '--profile', 'default', '--debug-flat-preview', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.diagnosticsPath, join(outDir, 'diagnostics.json'));
  assert.equal(output.previewPath, join(outDir, 'preview.html'));
  assert.equal(output.previewMode, 'structured');
  assert.equal(output.debugFlatPreviewPath, join(outDir, 'debug-flat-preview.html'));
  assert.equal(output.debugFlatPreviewMode, 'debug-flat');
  assert.equal(output.domFidelityReportPath, join(outDir, 'dom-fidelity-report.json'));
  assert.equal(output.resourceBindingsReportPath, join(outDir, 'resource-bindings-report.json'));
  assert.equal(output.previewLayoutReportPath, join(outDir, 'preview-layout-report.json'));
  assert.equal(output.fidelitySummary.totalDiagnostics, 0);
  assert.deepEqual(output.fidelityDiagnostics, []);

  const html = await readFile(output.previewPath, 'utf8');
  const debugHtml = await readFile(output.debugFlatPreviewPath, 'utf8');
  const domFidelityReport = JSON.parse(await readFile(output.domFidelityReportPath, 'utf8'));
  const resourceBindingsReport = JSON.parse(await readFile(output.resourceBindingsReportPath, 'utf8'));
  const previewLayoutReport = JSON.parse(await readFile(output.previewLayoutReportPath, 'utf8'));

  assert.match(html, /PixelRosetta/);
  assert.match(html, /data-preview-mode="structured"/);
  assert.match(debugHtml, /data-preview-mode="debug-flat"/);
  assert.match(html, /Get started/);
  assert.match(html, /src="assets\/logo\.png"/);
  assert.equal(domFidelityReport.schemaVersion, 'pixelrosetta.dom-fidelity.v1');
  assert.equal(resourceBindingsReport.schemaVersion, 'pixelrosetta.resource-bindings-report.v1');
  assert.equal(previewLayoutReport.schemaVersion, 'pixelrosetta.preview-layout-report.v1');
  assert.equal(resourceBindingsReport.summary.total, 0);
  assert.equal(resourceBindingsReport.summary.componentLibraryMatches, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(resourceBindingsReport.summary, 'componentLibrary'), false);
  assert.deepEqual(await readFile(join(outDir, 'assets/logo.png')), SKETCH_BITMAP_PNG);
});

test('preview selects a Sketch artboard by name through CLI flags', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-preview-select-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-preview-select-'));
  const result = runCli(['preview', sketchPath, '--artboard-name', '首页备份', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  const html = await readFile(output.previewPath, 'utf8');

  assert.equal(spec.layoutTree.name, '首页备份');
  assert.equal(spec.metadata.page.artboardId, 'artboard-home-backup');
  assert.match(html, /首页/);
});

test('preview uses a design export manifest for native resource assets', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-native-manifest-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-native-manifest-'));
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

  const result = runCli([
    'preview',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--design-export-manifest',
    manifestPath,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  const report = JSON.parse(await readFile(output.resourceBindingsReportPath, 'utf8'));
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

test('preview can use sketchtool as the native design export provider', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-sketchtool-preview-'));
  const result = runCli([
    'preview',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--design-export-provider',
    'sketchtool',
    '--sketchtool-path',
    sketchtoolPath,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  const manifest = JSON.parse(await readFile(output.designExportManifestPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.equal(output.designExportManifestPath, join(outDir, 'design-export-manifest.json'));
  assert.equal(manifest.schemaVersion, 'pixelrosetta.design-export-manifest.v1');
  assert.equal(manifest.provider, 'sketchtool');
  assert.deepEqual(manifest.assets, [
    {
      pageLayerId: 'page-product-card',
      resourceLayerId: 'resource-product-card',
      layerId: 'resource-product-card',
      sourceLayerIds: ['page-product-card', 'resource-product-card'],
      path: 'assets/native/resource-product-card.png',
      contentType: 'image/png',
      scale: 2
    }
  ]);
  assert.deepEqual(loggedArgs[0].slice(0, 3), ['export', 'layers', sketchPath]);
  assert.ok(loggedArgs[0].includes('--item=resource-product-card'));
  assert.ok(loggedArgs[0].includes('--formats=png'));
  assert.ok(loggedArgs[0].includes('--cropped=YES'));
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);

  const replayDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-native-manifest-replay-'));
  const replay = runCli([
    'preview',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--design-export-manifest',
    output.designExportManifestPath,
    '--out',
    replayDir
  ]);
  assert.equal(replay.status, 0);
  const replayOutput = jsonStdout(replay);
  const replaySpec = JSON.parse(await readFile(replayOutput.pageSpecPath, 'utf8'));
  const replayBinding = replaySpec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  assert.equal(replayBinding.nativeExport, true);
  assert.equal(replayBinding.designExportProvider, 'sketchtool');
  assert.deepEqual(await readFile(join(replayDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('preview can auto-select sketchtool as the native design export provider', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-auto-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-auto-sketchtool-preview-'));
  const result = runCli([
    'preview',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--design-export-provider',
    'auto',
    '--sketchtool-path',
    sketchtoolPath,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  const artboardExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'artboards');

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.ok(loggedArgs[0].includes('--item=resource-product-card'));
  assert.equal(output.referenceArtboardPath, join(outDir, 'reference-artboard.png'));
  assert.ok(artboardExport.includes(`--item=${spec.metadata.page.artboardId}`));
  assert.deepEqual(await readFile(output.referenceArtboardPath), SKETCH_BITMAP_PNG);
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('preview defaults .sketch files to native sketchtool export when sketchtool is available', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-default-sketchtool-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-default-sketchtool-preview-'));
  const result = runCli([
    'preview',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--sketchtool-path',
    sketchtoolPath,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const spec = JSON.parse(await readFile(output.pageSpecPath, 'utf8'));
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  const artboardExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'artboards');

  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketchtool');
  assert.equal(output.referenceArtboardPath, join(outDir, 'reference-artboard.png'));
  assert.ok(artboardExport.includes(`--item=${spec.metadata.page.artboardId}`));
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
});

test('native-pack command writes a reusable Sketch native export package', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-native-pack-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(sketchDir);

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-native-pack-'));
  const result = runCli([
    'native-pack',
    sketchPath,
    '--artboard-name',
    'Large Composite',
    '--sketchtool-path',
    sketchtoolPath,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const manifest = JSON.parse(await readFile(output.designExportManifestPath, 'utf8'));
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  const layerExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'layers');
  const artboardExport = loggedArgs.find((args) => args[0] === 'export' && args[1] === 'artboards');

  assert.equal(output.designExportManifestPath, join(outDir, 'design-export-manifest.json'));
  assert.equal(output.referenceArtboardPath, join(outDir, 'reference-artboard.png'));
  assert.equal(manifest.provider, 'sketchtool');
  assert.deepEqual(manifest.assets.map((asset) => asset.path), ['assets/native/resource-product-card.png']);
  assert.ok(layerExport.includes('--item=resource-product-card'));
  assert.ok(artboardExport.includes('--formats=png'));
  assert.deepEqual(await readFile(join(outDir, 'assets/native/resource-product-card.png')), SKETCH_BITMAP_PNG);
  assert.deepEqual(await readFile(output.referenceArtboardPath), SKETCH_BITMAP_PNG);
});

test('export writes a batch manifest for all Sketch page artboards', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-export-batch-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-export-batch-'));
  const result = runCli(['export', sketchPath, '--artboard-selection', 'all-pages', '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  const manifest = JSON.parse(await readFile(output.manifestPath, 'utf8'));

  assert.equal(output.pageCount, 2);
  assert.deepEqual(manifest.items.map((item) => item.artboardName), ['登录备份切图', '首页备份']);
  assert.ok(manifest.items.every((item) => item.pageSpecPath.endsWith('.json')));
});

test('validate returns status 0 for valid specs and status 1 for invalid specs', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-'));
  const exportResult = runCli(['export', fixturePath.pathname, '--out', outDir]);
  assert.equal(exportResult.status, 0);

  const validResult = runCli(['validate', join(outDir, 'page-spec.json')]);
  assert.equal(validResult.status, 0);
  assert.equal(jsonStdout(validResult).valid, true);

  const invalidPath = join(outDir, 'invalid-page-spec.json');
  await writeFile(invalidPath, JSON.stringify({ metadata: {} }), 'utf8');

  const invalidResult = runCli(['validate', invalidPath]);
  assert.equal(invalidResult.status, 1);
  const output = jsonStdout(invalidResult);
  assert.equal(output.valid, false);
  assert.equal(output.diagnostics[0].code, 'schema.required');
});

test('handoff CLI writes v8 agent handoff artifact', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-handoff-'));
  const projectRoot = join(base, 'project');
  const packDir = join(base, 'pack');
  const qualityDir = join(base, 'quality');
  const handoffDir = join(base, 'handoff');
  await Promise.all([
    mkdir(projectRoot, { recursive: true }),
    mkdir(packDir, { recursive: true }),
    mkdir(qualityDir, { recursive: true })
  ]);
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(packDir, 'pixelrosetta.integration-plan.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    createdAt: new Date(0).toISOString(),
    source: { designFile: 'fixture.sketch' },
    project: { root: projectRoot, detectedVueVersion: '^3.5.0' },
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

  const result = runCli([
    'handoff',
    join(packDir, 'pixelrosetta.integration-plan.json'),
    '--project-root',
    projectRoot,
    '--quality-report',
    join(qualityDir, 'pixelrosetta.quality-report.json'),
    '--quality-repair-plan',
    join(qualityDir, 'pixelrosetta.quality-repair-plan.json'),
    '--out',
    handoffDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.match(output.handoffFile, /pixelrosetta\.agent-handoff\.json$/);
});

test('validate-adapter CLI writes adapter validation report', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-adapter-'));
  const adapterFile = join(base, 'adapter.json');
  const outDir = join(base, 'out');
  await writeFile(adapterFile, JSON.stringify({
    protocolVersion: 'pixelrosetta.component-binding.v1',
    id: 'test-lib',
    runtime: 'vue3',
    components: [{ name: 'TestButton', roles: ['button'], props: {} }]
  }), 'utf8');

  const result = runCli(['validate-adapter', adapterFile, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.match(output.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
});

async function writeCliGuardedRepairFixture(base) {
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
        cssSelector: '.pixelrosetta-repair-cli',
        cssDeclarations: { 'margin-top': '8px' }
      }
    }],
    diagnostics: []
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile };
}

async function writeCliComponentMapGuardedRepairFixture(base) {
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

async function writeCliProjectIntegrationGuardedRepairFixture(base) {
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  const packDir = join(base, 'pack');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await mkdir(packDir, { recursive: true });
  await writeFile(join(projectRoot, 'src/main.ts'), "import { createApp } from 'vue';\ncreateApp({}).mount('#app');\n", 'utf8');
  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  const integrationPlanFile = join(packDir, 'pixelrosetta.integration-plan.json');
  const projectContextFile = join(packDir, 'project-context-report.json');
  const themeDeltaReportFile = join(packDir, 'theme-delta-report.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    readiness: { blocking: [], warnings: [], nextActions: [] },
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [
      {
        id: 'suggestion.style-entry.1',
        kind: 'style-entry-import',
        risk: 'low',
        proposedChange: { targetPath: 'src/main.ts', importSource: './styles/pixelrosetta-overrides.css' }
      },
      {
        id: 'suggestion.theme.1',
        kind: 'theme-token-adjustment',
        risk: 'low',
        proposedChange: { cssVariables: { '--van-primary-color': '#1677ff' } }
      }
    ],
    diagnostics: []
  }), 'utf8');
  await writeFile(integrationPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    policy: { allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(projectContextFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.project-context.v1',
    projectRoot,
    dependencies: { vue: '^3.5.0', vant: '^4.9.0' }
  }), 'utf8');
  await writeFile(themeDeltaReportFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.theme-delta.v1',
    remainingDeltas: []
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile, integrationPlanFile, projectContextFile, themeDeltaReportFile };
}

test('guarded-repair-plan CLI writes v9.1 guarded repair artifacts', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-guarded-repair-'));
  const fixture = await writeCliGuardedRepairFixture(base);
  const outDir = join(base, 'v9');

  const result = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.match(output.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
  assert.equal(output.status, 'needs-review');
});

test('guarded-repair-plan CLI writes v9.2 component-map repair artifacts', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-component-map-repair-'));
  const fixture = await writeCliComponentMapGuardedRepairFixture(base);
  const outDir = join(base, 'v9');

  const result = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--component-map',
    fixture.componentMapFile,
    '--adapter-lock',
    fixture.adapterLockFile,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.actions[0].kind, 'component-map-update');
  const repaired = JSON.parse(await readFile(join(outDir, 'component-map.repaired.json'), 'utf8'));
  assert.equal(repaired.entries[0].binding.component, 'VanButton');
});

test('guarded-repair-plan CLI writes v9.3 project integration repair artifacts', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-project-integration-repair-'));
  const fixture = await writeCliProjectIntegrationGuardedRepairFixture(base);
  const outDir = join(base, 'v9');

  const result = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--integration-plan',
    fixture.integrationPlanFile,
    '--project-context',
    fixture.projectContextFile,
    '--theme-delta-report',
    fixture.themeDeltaReportFile,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(output.actions.map((action) => action.kind), ['style-entry-import', 'theme-css-write']);
  const importPatch = await readFile(join(outDir, 'patches/project-integration/repair.project-integration.style-entry-import.1.txt'), 'utf8');
  assert.match(importPatch, /pixelrosetta-overrides/);
});

test('apply-guarded-repair CLI dry-runs accepted v9.1 repair actions', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-guarded-apply-'));
  const fixture = await writeCliGuardedRepairFixture(base);
  const outDir = join(base, 'v9');
  const createResult = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir
  ]);
  const created = JSON.parse(createResult.stdout);

  const applyResult = runCli([
    'apply-guarded-repair',
    created.planFile,
    '--project-root',
    fixture.projectRoot,
    '--accept',
    'repair.shared-override-adjustment.1',
    '--dry-run',
    '--out',
    join(base, 'apply-report')
  ]);

  assert.equal(applyResult.status, 0, applyResult.stderr);
  const output = JSON.parse(applyResult.stdout);
  assert.equal(output.dryRun, true);
  assert.equal(output.skipped[0].reason, 'dry-run');
});

test('apply-guarded-repair CLI dry-runs accepted v9.2 component-map repair actions', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-component-map-apply-'));
  const fixture = await writeCliComponentMapGuardedRepairFixture(base);
  const outDir = join(base, 'v9');
  const createResult = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--component-map',
    fixture.componentMapFile,
    '--adapter-lock',
    fixture.adapterLockFile,
    '--out',
    outDir
  ]);
  const created = JSON.parse(createResult.stdout);

  const applyResult = runCli([
    'apply-guarded-repair',
    created.planFile,
    '--project-root',
    fixture.projectRoot,
    '--accept',
    created.actions[0].id,
    '--integration-pack-dir',
    fixture.integrationPackDir,
    '--dry-run',
    '--out',
    join(base, 'apply-report')
  ]);

  assert.equal(applyResult.status, 0, applyResult.stderr);
  const output = JSON.parse(applyResult.stdout);
  assert.equal(output.dryRun, true);
  assert.equal(output.skipped[0].kind, 'component-map-update');
});
