#!/usr/bin/env node

import { constants } from 'node:fs';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createCompositionPlan } from '../src/codegen/binding/composition-planner.js';
import { exportPageSpec, inspectDesignFile } from '../src/core/pipeline.js';
import { writePreviewArtifacts } from '../src/render/preview-artifacts.js';

const sketchPath = new URL('../docs/公司app.sketch', import.meta.url);
const preferredArtboardName = '首页备份';

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

try {
  await access(sketchPath, constants.R_OK);
} catch {
  console.log('SKIP docs/公司app.sketch is not present');
  process.exit(0);
}

const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-real-sketch-smoke-'));
const summary = await inspectDesignFile(sketchPath);
const pageArtboards = (summary.pages ?? [])
  .flatMap((page) => page.artboards ?? [])
  .filter((artboard) => artboard.role !== 'resource');
const selectedArtboardName = pageArtboards.find((artboard) => artboard.name === preferredArtboardName)?.name
  ?? pageArtboards[0]?.name;
const spec = await exportPageSpec(sketchPath, {
  adapter: 'html',
  artboardName: selectedArtboardName,
  assetOutDir: outDir
});
const pageSpecPath = join(outDir, 'page-spec.json');
const diagnosticsPath = join(outDir, 'diagnostics.json');
const compositionPlanPath = join(outDir, 'composition-plan-report.json');
const preview = await writePreviewArtifacts(spec, outDir, {
  includeDebugFlatPreview: true
});
const compositionPlan = createCompositionPlan(spec, {
  componentLibraries: ['ant-design-vue', 'vant']
});
const html = await readFile(preview.previewPath, 'utf8');
const debugHtml = await readFile(preview.debugFlatPreviewPath, 'utf8');
const resourceBindingsReport = JSON.parse(await readFile(preview.resourceBindingsReportPath, 'utf8'));
const resourceBindingsSummary = resourceBindingsReport.summary ?? {};

if (!html.includes('<main class="pr-canvas"')) {
  throw new Error('preview.html did not contain a PixelRosetta canvas');
}

if (!html.includes('data-preview-mode="structured"')) {
  throw new Error('preview.html is not marked as the structured main preview');
}

if (!debugHtml.includes('data-preview-mode="debug-flat"')) {
  throw new Error('debug-flat-preview.html is not marked as the debug flat preview');
}

if ((spec.assets ?? []).length === 0) {
  throw new Error('real Sketch smoke expected at least one asset');
}

if (preview.fidelitySummary.unsupportedDiagnostics !== 0) {
  throw new Error(`real Sketch smoke found unsupported fidelity diagnostics: ${preview.fidelitySummary.unsupportedDiagnostics}`);
}

if (preview.fidelitySummary.approximateDiagnostics !== 0) {
  throw new Error(`real Sketch smoke found approximate fidelity diagnostics: ${preview.fidelitySummary.approximateDiagnostics}`);
}

if ((resourceBindingsSummary.unavailable ?? 0) !== 0) {
  throw new Error(`real Sketch smoke found unavailable resource bindings: ${resourceBindingsSummary.unavailable}`);
}

if (!Array.isArray(compositionPlan.agentGuidance?.decisionBoundary?.immutableFacts)) {
  throw new Error('real Sketch smoke expected composition plan immutable fact boundary');
}

if (!Array.isArray(compositionPlan.agentGuidance?.decisionBoundary?.reviewableDecisions)) {
  throw new Error('real Sketch smoke expected composition plan reviewable decision boundary');
}

if ((compositionPlan.agentReviewItems?.length ?? 0) === 0) {
  throw new Error('real Sketch smoke expected at least one agent review item for the selected page');
}

if (!compositionPlan.agentReviewItems?.[0]?.immutableFacts) {
  throw new Error('real Sketch smoke expected review items to expose immutable facts');
}

if (!compositionPlan.agentReviewItems?.[0]?.reviewableDecisions) {
  throw new Error('real Sketch smoke expected review items to expose reviewable decisions');
}

await writeJsonArtifact(pageSpecPath, spec);
await writeJsonArtifact(diagnosticsPath, spec.diagnostics ?? []);
await writeJsonArtifact(compositionPlanPath, compositionPlan);

console.log(JSON.stringify({
  status: 'pass',
  outDir,
  pageSpecPath,
  diagnosticsPath,
  compositionPlanPath,
  selectedArtboardName,
  preview,
  compositionPlanSummary: compositionPlan.summary,
  assetCount: spec.assets.length,
  resourceBindingCount: spec.resourceBindings?.length ?? 0,
  resourceBindingsSummary
}, null, 2));
