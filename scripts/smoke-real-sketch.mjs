#!/usr/bin/env node

import { constants } from 'node:fs';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  AGENT_DECISION_CONTRACT_VERSION,
  createCompositionPlan,
  validateCompositionAgentDecisionPatch
} from '../src/codegen/binding/composition-planner.js';
import { generateVueUi } from '../src/codegen/vue.js';
import { exportPageSpec, inspectDesignFile } from '../src/core/pipeline.js';
import { writePreviewArtifacts } from '../src/render/preview-artifacts.js';

const sketchPath = new URL('../docs/公司app.sketch', import.meta.url);
const preferredArtboardName = '首页备份';

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function reviewItemCount(items, predicate) {
  return items.filter(predicate).length;
}

function resultFile(result, suffix) {
  return result.files.find((file) => file.path.endsWith(suffix))?.path;
}

function firstSlotAssignments(item) {
  return Object.fromEntries(Object.entries(item.reviewableDecisions?.slotCandidates ?? {})
    .map(([slot, candidates]) => [
      slot,
      (candidates ?? []).flatMap((candidate) => candidate.sourceLayerIds ?? []).slice(0, 1)
    ])
    .filter(([, sourceLayerIds]) => sourceLayerIds.length > 0));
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
const vueOutDir = join(outDir, 'vue');
const vueGeneration = await generateVueUi(spec, {
  outDir: vueOutDir,
  profile: 'component',
  componentBindingConfig: {
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.82
  }
});
const vueAppPath = resultFile(vueGeneration, 'App.vue');
const vueGenerationReportPath = resultFile(vueGeneration, 'generation-report.json');
const vueComponentBindingsPath = resultFile(vueGeneration, 'component-bindings-report.json');
const agentReviewItems = compositionPlan.agentReviewItems ?? [];
const compositionPlanFactSummary = {
  designAssetCount: compositionPlan.summary?.designAssetCount ?? 0,
  slotCount: compositionPlan.summary?.slotCount ?? 0,
  agentReviewCount: compositionPlan.summary?.agentReviewCount ?? 0,
  reviewItemsWithTextFacts: reviewItemCount(agentReviewItems, (item) => (
    (item.immutableFacts?.textContent ?? []).length > 0
  )),
  reviewItemsWithChildOrder: reviewItemCount(agentReviewItems, (item) => (
    (item.immutableFacts?.childOrder ?? []).length > 0
  )),
  reviewItemsWithAssetBindings: reviewItemCount(agentReviewItems, (item) => (
    (item.immutableFacts?.assetBindings ?? []).length > 0
  )),
  reviewItemsWithSlotCandidates: reviewItemCount(agentReviewItems, (item) => (
    Object.values(item.reviewableDecisions?.slotCandidates ?? {}).some((candidates) => candidates.length > 0)
  ))
};
const agentDecisionPatch = {
  schemaVersion: AGENT_DECISION_CONTRACT_VERSION,
  outputKind: 'structured-decision-patch',
  decisions: agentReviewItems.slice(0, 1).map((item) => ({
    nodeId: item.nodeId,
    action: 'remap-slots',
    confidence: 0.82,
    reasons: ['real-sketch-smoke-validates-agent-decision-contract'],
    evidenceRefs: [
      'agentReviewItems[0].immutableFacts.childOrder',
      'agentReviewItems[0].reviewableDecisions.slotCandidates'
    ],
    slotAssignments: firstSlotAssignments(item)
  }))
};
const agentDecisionPatchDiagnostics = validateCompositionAgentDecisionPatch(compositionPlan, agentDecisionPatch);
const agentDecisionPatchValidationSummary = {
  decisionCount: agentDecisionPatch.decisions.length,
  diagnosticCount: agentDecisionPatchDiagnostics.length,
  blockCount: agentDecisionPatchDiagnostics.filter((diagnostic) => diagnostic.severity === 'block').length
};
const vueApp = vueAppPath ? await readFile(vueAppPath, 'utf8') : '';
const vueGenerationReport = vueGenerationReportPath
  ? JSON.parse(await readFile(vueGenerationReportPath, 'utf8'))
  : null;
const vueComponentBindings = vueComponentBindingsPath
  ? JSON.parse(await readFile(vueComponentBindingsPath, 'utf8'))
  : null;
const vueBindingDecisions = vueComponentBindings?.decisions ?? [];
const vueGenerationSummary = {
  outDir: vueOutDir,
  appPath: vueAppPath ?? null,
  generationReportPath: vueGenerationReportPath ?? null,
  componentBindingsPath: vueComponentBindingsPath ?? null,
  target: vueGeneration.target,
  profile: vueGeneration.profile,
  appAssetImageCount: (vueApp.match(/<img class=\"pr-node pr-asset/g) ?? []).length,
  bindingDecisionCount: vueBindingDecisions.length,
  designAssetBindingCount: vueBindingDecisions.filter((decision) => (
    decision.semanticNode?.intent === 'design-asset' || decision.binding?.element === 'img'
  )).length,
  diagnosticsCount: (vueGenerationReport?.diagnostics ?? []).length
};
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

if (compositionPlan.agentDecisionContract?.schemaVersion !== 'pixelrosetta.composition-agent-decision.v1') {
  throw new Error('real Sketch smoke expected composition plan agent decision contract schema');
}

if (compositionPlan.agentDecisionContract?.outputKind !== 'structured-decision-patch') {
  throw new Error('real Sketch smoke expected agent decisions to be structured-decision-patch output');
}

if (compositionPlan.agentDecisionContract?.rendererAuthority !== 'rule-compiler-only') {
  throw new Error('real Sketch smoke expected rule compiler to remain rendererAuthority');
}

if (!compositionPlan.agentDecisionContract?.prohibitedWrites?.includes('vue-code')) {
  throw new Error('real Sketch smoke expected agent decision contract to prohibit direct Vue code writes');
}

if ((compositionPlan.agentReviewItems?.length ?? 0) === 0) {
  throw new Error('real Sketch smoke expected at least one agent review item for the selected page');
}

if (agentDecisionPatchValidationSummary.blockCount !== 0) {
  throw new Error(`real Sketch smoke expected valid agent decision patch diagnostics to be empty: ${JSON.stringify(agentDecisionPatchDiagnostics)}`);
}

if (!compositionPlan.agentReviewItems?.[0]?.immutableFacts) {
  throw new Error('real Sketch smoke expected review items to expose immutable facts');
}

if (!compositionPlan.agentReviewItems?.[0]?.reviewableDecisions) {
  throw new Error('real Sketch smoke expected review items to expose reviewable decisions');
}

if (compositionPlanFactSummary.designAssetCount === 0) {
  throw new Error('real Sketch smoke expected composition plan to preserve at least one design asset');
}

if (compositionPlanFactSummary.slotCount === 0) {
  throw new Error('real Sketch smoke expected composition plan to expose structured slots');
}

if (compositionPlanFactSummary.reviewItemsWithTextFacts === 0) {
  throw new Error('real Sketch smoke expected review items to include text immutable facts');
}

if (compositionPlanFactSummary.reviewItemsWithChildOrder === 0) {
  throw new Error('real Sketch smoke expected review items to include child-order immutable facts');
}

if (compositionPlanFactSummary.reviewItemsWithAssetBindings === 0) {
  throw new Error('real Sketch smoke expected review items to include asset-binding immutable facts');
}

if (compositionPlanFactSummary.reviewItemsWithSlotCandidates === 0) {
  throw new Error('real Sketch smoke expected review items to include non-empty slot candidates');
}

if (vueGeneration.target !== 'vue' || vueGeneration.profile !== 'component') {
  throw new Error(`real Sketch smoke expected Vue component generation, got ${vueGeneration.target}/${vueGeneration.profile}`);
}

if (!vueAppPath || !vueGenerationReportPath || !vueComponentBindingsPath) {
  throw new Error('real Sketch smoke expected Vue App.vue, generation-report.json, and component-bindings-report.json');
}

if (vueGenerationSummary.appAssetImageCount === 0) {
  throw new Error('real Sketch smoke expected Vue App.vue to preserve replacement design assets as image leaves');
}

if (vueGenerationSummary.bindingDecisionCount === 0) {
  throw new Error('real Sketch smoke expected Vue component binding decisions');
}

if (vueGenerationSummary.designAssetBindingCount === 0) {
  throw new Error('real Sketch smoke expected Vue binding report to preserve design-asset decisions');
}

if (vueGenerationReport.diagnostics?.length) {
  throw new Error(`real Sketch smoke found Vue generation diagnostics: ${vueGenerationReport.diagnostics.length}`);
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
  agentDecisionContract: compositionPlan.agentDecisionContract,
  agentDecisionPatchValidationSummary,
  compositionPlanFactSummary,
  vueGenerationSummary,
  assetCount: spec.assets.length,
  resourceBindingCount: spec.resourceBindings?.length ?? 0,
  resourceBindingsSummary
}, null, 2));
