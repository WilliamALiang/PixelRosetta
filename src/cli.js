#!/usr/bin/env node

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { validateComponentAdapter } from './codegen/adapters/validate.js';
import { applyGuardedRepair } from './codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from './codegen/guarded-repair/create.js';
import { createAgentHandoff } from './codegen/handoff/create.js';
import { generateHtmlUi } from './codegen/html.js';
import { evaluateIntegrationQuality } from './codegen/quality/evaluate.js';
import { normalizeQualityThreshold } from './codegen/quality/schema.js';
import { applyIntegrationPlan } from './codegen/integration/apply.js';
import { generateReactUi } from './codegen/react.js';
import { generateVueUi } from './codegen/vue.js';
import {
  createSemanticTaggingRequestFromDesign,
  exportPageSpec,
  exportPageSpecBatch,
  inspectDesignFile,
  loadDesignExportProvider,
  parseDesignFile
} from './core/pipeline.js';
import { applyHtmlRepairPlan } from './repair/apply-html.js';
import { runHtmlRepairLoop } from './repair/loop.js';
import { createRepairPlan } from './repair/plan.js';
import { writePreviewArtifacts } from './render/preview-artifacts.js';
import { validatePageSpec } from './schema/validate.js';
import { deliverUiPackage, inspectProductionReadiness, resumeDeliveryJob } from './production/index.js';
import { verifyUiPackage } from './production/verification/verify-package.js';
import { createNativeEvidencePack, validateNativeEvidencePack } from './agent-api.js';
import {
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from './semantic/tagging.js';
import { writeSemanticTaggingArtifacts } from './semantic/artifacts.js';
import { compareScreenshots } from './visual/diff.js';
import { capturePreviewScreenshot } from './visual/screenshot.js';

// v1/v2/v3 EN: CLI commands mirror MCP capabilities for local debugging and agent smoke tests.
// v1/v2/v3 中文：CLI 命令与 MCP 能力保持一致，便于本地调试和 agent 冒烟测试。
function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function readFlag(args, flagName, fallback = null) {
  const index = args.indexOf(flagName);
  return index === -1 ? fallback : args[index + 1];
}

function hasFlag(args, flagName) {
  return args.includes(flagName);
}

function readRepeatedFlag(args, flagName) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === flagName && index + 1 < args.length) {
      values.push(args[index + 1]);
      index += 1;
    }
  }
  return values;
}

function optionalFlag(args, flagName, optionName = flagName.slice(2)) {
  const value = readFlag(args, flagName);
  return value ? { [optionName]: value } : {};
}

function optionalRepeatedFlag(args, flagName, optionName = `${flagName.slice(2)}s`) {
  const values = readRepeatedFlag(args, flagName);
  return values.length > 0 ? { [optionName]: values } : {};
}

function designSelectionOptions(args) {
  return {
    ...optionalFlag(args, '--page-id', 'pageId'),
    ...optionalFlag(args, '--page-name', 'pageName'),
    ...optionalFlag(args, '--artboard-selection', 'artboardSelection'),
    ...optionalFlag(args, '--artboard-id', 'artboardId'),
    ...optionalFlag(args, '--artboard-name', 'artboardName'),
    ...optionalRepeatedFlag(args, '--artboard-id', 'artboardIds'),
    ...optionalRepeatedFlag(args, '--artboard-name', 'artboardNames'),
    ...optionalFlag(args, '--page-artboard-id', 'pageArtboardId'),
    ...optionalFlag(args, '--page-artboard-name', 'pageArtboardName'),
    ...optionalFlag(args, '--resource-artboard-selection', 'resourceArtboardSelection'),
    ...optionalFlag(args, '--resource-artboard-id', 'resourceArtboardId'),
    ...optionalFlag(args, '--resource-artboard-name', 'resourceArtboardName'),
    ...optionalRepeatedFlag(args, '--resource-artboard-id', 'resourceArtboardIds'),
    ...optionalRepeatedFlag(args, '--resource-artboard-name', 'resourceArtboardNames')
  };
}

function productionRequestFromArgs(args, commandName) {
  const designFile = args[0]; const outDir = readFlag(args, '--out'); const artboardIds = readRepeatedFlag(args, '--artboard-id'); const packPath = readFlag(args, '--pack');
  if (!designFile || !outDir || artboardIds.length === 0) throw new Error(`${commandName} requires <design-file> --artboard-id <id> --out <dir>`);
  return { schemaVersion: 'pixelrosetta.production-request.v1', designFile, selection: { artboardIds }, nativeEvidence: { mode: packPath ? 'pack' : 'auto', packPath }, target: { framework: 'vue', language: 'typescript', outputKind: 'ui-package' }, fontSources: readRepeatedFlag(args, '--font-source'), policyFile: readFlag(args, '--policy-file'), outDir };
}
function productionExitCode(status) { if (status === 'ready' || status === 'pass') return 0; if (status === 'blocked') return 2; return 1; }
function printProductionResult(result) { printJson(result); process.exitCode = productionExitCode(result.status); }
export function createCliAbortController(processLike = process) {
  const controller = new AbortController(); const abort = () => controller.abort(new Error('CLI termination requested'));
  processLike.once('SIGINT', abort); processLike.once('SIGTERM', abort);
  return { signal: controller.signal, dispose() { processLike.removeListener('SIGINT', abort); processLike.removeListener('SIGTERM', abort); } };
}

async function designExportOptions(args, designFile, outDir) {
  const manifestPath = readFlag(args, '--design-export-manifest');
  const provider = readFlag(args, '--design-export-provider');
  const sketchtoolPath = readFlag(args, '--sketchtool-path');
  const designExportProvider = await loadDesignExportProvider({
    designFile,
    manifestPath,
    provider,
    sketchtoolPath,
    exportRootDir: outDir ? join(outDir, '.pixelrosetta-sketchtool-export') : undefined
  });
  return designExportProvider ? { designExportProvider } : {};
}

async function semanticPatchOptions(args) {
  const semanticPatchFile = readFlag(args, '--semantic-patch');
  return semanticPatchFile ? { semanticPatch: await readJsonArtifact(semanticPatchFile) } : {};
}

function needsBatchExport(selectionOptions) {
  return ['all-pages', 'all-artboards'].includes(selectionOptions.artboardSelection) ||
    (selectionOptions.artboardIds?.length ?? 0) > 1 ||
    (selectionOptions.artboardNames?.length ?? 0) > 1;
}

function artifactSegment(value, index) {
  return String(value ?? `item-${index + 1}`)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${index + 1}`;
}

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function writePageSpecBatchArtifacts(batch, outDir, {
  includePreview = false,
  includeDebugFlatPreview = false,
  designReferenceProvider = null
} = {}) {
  await mkdir(outDir, { recursive: true });
  const items = [];

  for (const [index, item] of batch.items.entries()) {
    const segment = artifactSegment(item.artboardId, index);
    const pageSpecPath = join(outDir, `page-spec-${segment}.json`);
    const diagnosticsPath = join(outDir, `diagnostics-${segment}.json`);
    await writeJsonArtifact(pageSpecPath, item.spec);
    await writeJsonArtifact(diagnosticsPath, item.spec.diagnostics);

    const previewArtifacts = includePreview
      ? await writePreviewArtifacts(item.spec, outDir, {
        includeDebugFlatPreview,
        designReferenceProvider,
        names: {
          preview: `preview-${segment}.html`,
          debugFlatPreview: `debug-flat-preview-${segment}.html`,
          domFidelityReport: `dom-fidelity-report-${segment}.json`,
          resourceBindingsReport: `resource-bindings-report-${segment}.json`,
          designExportManifest: `design-export-manifest-${segment}.json`,
          referenceArtboard: `reference-artboard-${segment}.png`
        }
      })
      : null;

    items.push({
      pageId: item.pageId,
      pageName: item.pageName,
      artboardId: item.artboardId,
      artboardName: item.artboardName,
      artboardRole: item.artboardRole,
      pageSpecPath,
      diagnosticsPath,
      ...(previewArtifacts ?? {})
    });
  }

  const manifest = {
    schemaVersion: batch.schemaVersion,
    sourceFile: batch.sourceFile,
    selection: batch.selection,
    items
  };
  const manifestPath = join(outDir, 'page-spec.manifest.json');
  await writeJsonArtifact(manifestPath, manifest);
  return { manifestPath, pageCount: items.length, items };
}

function usage() {
  return {
    commands: [
      'pixelrosetta inspect <design-file>',
      'pixelrosetta parse <design-file> --artboard-name <name> --out <dir>',
      'pixelrosetta export <design-file> --profile <profile> --artboard-name <name> --artboard-selection all-pages|all-artboards --design-export-manifest <file> --design-export-provider auto|sketchtool --sketchtool-path <path> --out <dir>',
      'pixelrosetta preview <design-file> --profile <profile> --artboard-name <name> --artboard-selection all-pages|all-artboards --design-export-manifest <file> --design-export-provider auto|sketchtool --sketchtool-path <path> --semantic-patch <file> --debug-flat-preview --out <dir>',
      'pixelrosetta native-pack <design-file.sketch> --artboard-name <name> --artboard-selection all-pages|all-artboards --sketchtool-path <path> --out <dir>',
      'pixelrosetta native-pack-v2 <design.sketch> --artboard-id <id> --out <dir> [--font-source <dir>] [--redistribute-font <grant.json>]',
      'pixelrosetta validate-native-pack <design.sketch> --pack <dir> [--artboard-id <id>] [--font-source <dir>]',
      'pixelrosetta screenshot <preview-html> --out <dir> --width <px> --height <px>',
      'pixelrosetta diff <actual-png> <expected-png> --out <dir> --threshold <ratio>',
      'pixelrosetta analyze-diff <actual-png> <expected-png> --out <dir> --threshold <ratio>',
      'pixelrosetta repair-plan <page-spec-json> <diff-report-json> --out <dir>',
      'pixelrosetta repair-html <generated-dir> <repair-plan-json> --max-patches <n>',
      'pixelrosetta repair-loop <generated-dir> <page-spec-json> <expected-png> --out <dir> --max-iterations <n> --threshold <ratio>',
      'pixelrosetta generate <design-file> --target html|react|vue --artboard-name <name> --profile <profile> --design-export-manifest <file> --design-export-provider auto|sketchtool --sketchtool-path <path> --semantic-patch <file> --vue-profile absolute|component --project-root <dir> --integration-pack --binding-memory-file <file> --out <dir>',
      'pixelrosetta convert <design-file> --target react|vue --artboard-name <name> --react-profile absolute|component --vue-profile absolute|component --design-export-manifest <file> --design-export-provider auto|sketchtool --sketchtool-path <path> --semantic-patch <file> --component-binding-config <file> --project-root <dir> --integration-pack --binding-memory-file <file> --out <dir>',
      'pixelrosetta apply-plan <integration-plan-json> --project-root <dir> --accept <action-id> [--accept <action-id>] [--dry-run] [--out <dir>]',
      'pixelrosetta quality-check <integration-plan-json> --project-root <dir> --out <dir> [--page-spec <file>] [--expected-screenshot <png>] [--actual-screenshot <png>] [--threshold <score>]',
      'pixelrosetta handoff <integration-plan-json> --project-root <dir> --quality-report <file> --quality-repair-plan <file> --visual-evidence <file> --out <dir>',
      'pixelrosetta guarded-repair-plan <agent-handoff-json> --quality-repair-plan <file> --project-root <dir> [--component-map <file>] [--adapter-lock <file>] [--binding-report <file>] [--integration-plan <file>] [--project-context <file>] [--theme-delta-report <file>] --out <dir>',
      'pixelrosetta apply-guarded-repair <guarded-repair-plan-json> --project-root <dir> --accept <repair-id> [--integration-pack-dir <dir>] [--dry-run] [--out <dir>]',
      'pixelrosetta validate-adapter <adapter-json> --fixtures <dir> --out <dir>',
      'pixelrosetta semantic-request <page-spec-json> --out <dir>',
      'pixelrosetta semantic-request-design <design-file> --artboard-name <name> --out <dir>',
      'pixelrosetta semantic-validate <semantic-tagging-request-json> <semantic-tags-json> --out <dir>',
      'pixelrosetta semantic-apply <page-spec-json> --patch <semantic-tags-json> --out <dir>',
      'pixelrosetta validate <page-spec-file>',
      'pixelrosetta production-inspect <design.sketch> --artboard-id <id> --pack <dir> --font-source <dir> --policy-file <file> --out <dir>',
      'pixelrosetta production-deliver <design.sketch> --artboard-id <id> --pack <dir> --font-source <dir> --policy-file <file> --out <dir>',
      'pixelrosetta production-resume --job-file <delivery-job.json>',
      'pixelrosetta verify-ui-package --request <verify-ui-package-request.json>'
    ]
  };
}

async function readOptionalJson(filePath) {
  return filePath ? JSON.parse(await readFile(filePath, 'utf8')) : null;
}

async function readJsonArtifact(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function generatorForTarget(target) {
  if (target === 'html') {
    return generateHtmlUi;
  }
  if (target === 'react') {
    return generateReactUi;
  }
  if (target === 'vue') {
    return generateVueUi;
  }
  throw new Error(`Unsupported generate target: ${target}`);
}

async function inspectCommand(args) {
  const designFile = args[0];
  if (!designFile) {
    throw new Error('inspect requires <design-file>');
  }

  printJson(await inspectDesignFile(designFile));
}

async function parseCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  if (!designFile || !outDir) {
    throw new Error('parse requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const ast = await parseDesignFile(designFile, designSelectionOptions(args));
  const artifactPath = join(outDir, 'design-ast.json');
  await writeJsonArtifact(artifactPath, ast);
  printJson({ artifactPath, diagnostics: ast.diagnostics ?? [] });
}

async function exportCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const profile = readFlag(args, '--profile', 'default');
  const selectionOptions = designSelectionOptions(args);
  if (!designFile || !outDir) {
    throw new Error('export requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const exportOptions = await designExportOptions(args, designFile, outDir);
  const semanticOptions = await semanticPatchOptions(args);
  if (needsBatchExport(selectionOptions)) {
    const batch = await exportPageSpecBatch(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
    printJson(await writePageSpecBatchArtifacts(batch, outDir));
    return;
  }

  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  printJson({
    pageSpecPath,
    diagnosticsPath,
    ...semanticArtifacts,
    assetCount: spec.assets.length,
    diagnostics: spec.diagnostics
  });
}

async function previewCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const profile = readFlag(args, '--profile', 'default');
  const selectionOptions = designSelectionOptions(args);
  const includeDebugFlatPreview = hasFlag(args, '--debug-flat-preview');
  if (!designFile || !outDir) {
    throw new Error('preview requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const exportOptions = await designExportOptions(args, designFile, outDir);
  const semanticOptions = await semanticPatchOptions(args);
  if (needsBatchExport(selectionOptions)) {
    const batch = await exportPageSpecBatch(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
    printJson(await writePageSpecBatchArtifacts(batch, outDir, {
      includePreview: true,
      includeDebugFlatPreview,
      designReferenceProvider: exportOptions.designExportProvider
    }));
    return;
  }

  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  const preview = await writePreviewArtifacts(spec, outDir, {
    includeDebugFlatPreview,
    designReferenceProvider: exportOptions.designExportProvider
  });
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  printJson({
    pageSpecPath,
    diagnosticsPath,
    ...preview,
    ...semanticArtifacts,
    diagnostics: spec.diagnostics
  });
}

async function nativePackCommand(args) {
  const provider = readFlag(args, '--design-export-provider');
  const manifest = readFlag(args, '--design-export-manifest');
  const nativeArgs = provider || manifest
    ? args
    : [...args, '--design-export-provider', 'sketchtool'];
  await previewCommand(nativeArgs);
}

async function validateCommand(args) {
  const pageSpecFile = args[0];
  if (!pageSpecFile) {
    throw new Error('validate requires <page-spec-file>');
  }

  const spec = JSON.parse(await readFile(pageSpecFile, 'utf8'));
  const result = validatePageSpec(spec);
  printJson(result);
  if (!result.valid) {
    process.exitCode = 1;
  }
}

async function semanticRequestCommand(args) {
  const pageSpecFile = args[0];
  const outDir = readFlag(args, '--out');
  if (!pageSpecFile || !outDir) {
    throw new Error('semantic-request requires <page-spec-json> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const pageSpec = await readJsonArtifact(pageSpecFile);
  const request = createSemanticTaggingRequest(pageSpec);
  const requestPath = join(outDir, 'semantic-tagging-request.json');
  await writeJsonArtifact(requestPath, request);
  printJson({ requestPath, candidateCount: request.candidates.length });
}

async function semanticRequestDesignCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  if (!designFile || !outDir) {
    throw new Error('semantic-request-design requires <design-file> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const result = await createSemanticTaggingRequestFromDesign(designFile, designSelectionOptions(args));
  const requestPath = join(outDir, 'semantic-tagging-request.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  await writeJsonArtifact(requestPath, result.request);
  await writeJsonArtifact(diagnosticsPath, result.diagnostics);
  printJson({
    requestPath,
    diagnosticsPath,
    preBinding: true,
    candidateCount: result.request.candidates.length,
    diagnostics: result.diagnostics
  });
}

async function semanticValidateCommand(args) {
  const requestFile = args[0];
  const patchFile = args[1];
  const outDir = readFlag(args, '--out');
  if (!requestFile || !patchFile || !outDir) {
    throw new Error('semantic-validate requires <semantic-tagging-request-json> <semantic-tags-json> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const request = await readJsonArtifact(requestFile);
  const patch = await readJsonArtifact(patchFile);
  const validation = validateSemanticTaggingPatch(request, patch);
  const validationPath = join(outDir, 'semantic-tagging-validation.json');
  await writeJsonArtifact(validationPath, validation);
  printJson({
    validationPath,
    acceptedTagCount: validation.acceptedTags.length,
    diagnostics: validation.diagnostics
  });
}

async function semanticApplyCommand(args) {
  const pageSpecFile = args[0];
  const patchFile = readFlag(args, '--patch');
  const outDir = readFlag(args, '--out');
  if (!pageSpecFile || !patchFile || !outDir) {
    throw new Error('semantic-apply requires <page-spec-json> --patch <semantic-tags-json> --out <dir>');
  }

  await mkdir(outDir, { recursive: true });
  const pageSpec = await readJsonArtifact(pageSpecFile);
  const patch = await readJsonArtifact(patchFile);
  const request = createSemanticTaggingRequest(pageSpec);
  const validation = validateSemanticTaggingPatch(request, patch);
  const nextSpec = applySemanticTagsToPageSpec(pageSpec, validation.acceptedTags);
  const requestPath = join(outDir, 'semantic-tagging-request.json');
  const validationPath = join(outDir, 'semantic-tagging-validation.json');
  const pageSpecPath = join(outDir, 'page-spec.semantic.json');
  await writeJsonArtifact(requestPath, request);
  await writeJsonArtifact(validationPath, validation);
  await writeJsonArtifact(pageSpecPath, nextSpec);
  printJson({
    pageSpecPath,
    requestPath,
    validationPath,
    acceptedTagCount: validation.acceptedTags.length,
    diagnostics: validation.diagnostics
  });
}

async function applyPlanCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const acceptedActionIds = readRepeatedFlag(args, '--accept');
  const dryRun = hasFlag(args, '--dry-run');
  const outDir = readFlag(args, '--out');
  if (!planFile || !projectRoot) {
    throw new Error('apply-plan requires <integration-plan-json> --project-root <dir>');
  }

  printJson(await applyIntegrationPlan({
    planFile,
    projectRoot,
    acceptedActionIds,
    dryRun,
    outDir
  }));
}

async function qualityCheckCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  const pageSpecFile = readFlag(args, '--page-spec');
  const visualEvidenceFile = readFlag(args, '--visual-evidence');
  const expectedScreenshot = readFlag(args, '--expected-screenshot');
  const actualScreenshot = readFlag(args, '--actual-screenshot');
  const thresholdValue = readFlag(args, '--threshold', '0.85');
  if (!planFile || !projectRoot || !outDir) {
    throw new Error('quality-check requires <integration-plan-json> --project-root <dir> --out <dir>');
  }

  const threshold = normalizeQualityThreshold(thresholdValue);

  printJson(await evaluateIntegrationQuality({
    planFile,
    projectRoot,
    outDir,
    pageSpecFile,
    visualEvidenceFile,
    expectedScreenshot,
    actualScreenshot,
    threshold
  }));
}

async function handoffCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  if (!planFile || !projectRoot || !outDir) {
    throw new Error('handoff requires <integration-plan-json> --project-root <dir> --out <dir>');
  }
  printJson(await createAgentHandoff({
    planFile,
    projectRoot,
    outDir,
    qualityReportFile: readFlag(args, '--quality-report'),
    qualityRepairPlanFile: readFlag(args, '--quality-repair-plan'),
    visualEvidenceFile: readFlag(args, '--visual-evidence'),
    pageSpecFile: readFlag(args, '--page-spec'),
    expectedScreenshot: readFlag(args, '--expected-screenshot'),
    actualScreenshot: readFlag(args, '--actual-screenshot'),
    diffReportFile: readFlag(args, '--diff-report'),
    diffImageFile: readFlag(args, '--diff-image')
  }));
}

async function guardedRepairPlanCommand(args) {
  const handoffFile = args[0];
  const qualityRepairPlanFile = readFlag(args, '--quality-repair-plan');
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  if (!handoffFile || !qualityRepairPlanFile || !projectRoot || !outDir) {
    throw new Error('guarded-repair-plan requires <agent-handoff-json> --quality-repair-plan <file> --project-root <dir> --out <dir>');
  }
  printJson(await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot,
    outDir,
    componentMapFile: readFlag(args, '--component-map'),
    adapterLockFile: readFlag(args, '--adapter-lock'),
    bindingReportFile: readFlag(args, '--binding-report'),
    integrationPlanFile: readFlag(args, '--integration-plan'),
    projectContextFile: readFlag(args, '--project-context'),
    themeDeltaReportFile: readFlag(args, '--theme-delta-report')
  }));
}

async function applyGuardedRepairCommand(args) {
  const guardedRepairPlanFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const acceptedRepairIds = readRepeatedFlag(args, '--accept');
  const outDir = readFlag(args, '--out');
  if (!guardedRepairPlanFile || !projectRoot) {
    throw new Error('apply-guarded-repair requires <guarded-repair-plan-json> --project-root <dir>');
  }
  printJson(await applyGuardedRepair({
    guardedRepairPlanFile,
    projectRoot,
    acceptedRepairIds,
    dryRun: hasFlag(args, '--dry-run'),
    outDir,
    integrationPackDir: readFlag(args, '--integration-pack-dir')
  }));
}

async function validateAdapterCommand(args) {
  const adapterFile = args[0];
  if (!adapterFile) {
    throw new Error('validate-adapter requires <adapter-json>');
  }
  printJson(await validateComponentAdapter({
    adapterFile,
    fixturesDir: readFlag(args, '--fixtures'),
    outDir: readFlag(args, '--out')
  }));
}

async function screenshotCommand(args) {
  const previewPath = args[0];
  const outDir = readFlag(args, '--out');
  const width = readFlag(args, '--width');
  const height = readFlag(args, '--height');
  if (!previewPath || !outDir) {
    throw new Error('screenshot requires <preview-html> --out <dir>');
  }

  printJson(await capturePreviewScreenshot({
    previewPath,
    outDir,
    viewport: {
      width: width ? Number(width) : undefined,
      height: height ? Number(height) : undefined
    }
  }));
}

async function diffCommand(args) {
  const actualPath = args[0];
  const expectedPath = args[1];
  const outDir = readFlag(args, '--out');
  const threshold = readFlag(args, '--threshold', '0.01');
  if (!actualPath || !expectedPath || !outDir) {
    throw new Error('diff requires <actual-png> <expected-png> --out <dir>');
  }

  const result = await compareScreenshots({
    actualPath,
    expectedPath,
    outDir,
    threshold: Number(threshold)
  });
  printJson(result);
  if (!result.valid) {
    process.exitCode = 1;
  }
}

async function analyzeDiffCommand(args) {
  const actualPath = args[0];
  const expectedPath = args[1];
  const outDir = readFlag(args, '--out');
  const threshold = readFlag(args, '--threshold', '0.01');
  if (!actualPath || !expectedPath || !outDir) {
    throw new Error('analyze-diff requires <actual-png> <expected-png> --out <dir>');
  }

  printJson(await compareScreenshots({
    actualPath,
    expectedPath,
    outDir,
    threshold: Number(threshold)
  }));
}

async function generateCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const target = readFlag(args, '--target', 'html');
  const profile = readFlag(args, '--profile', 'default');
  const projectRoot = readFlag(args, '--project-root');
  const vueProfile = readFlag(args, '--vue-profile', projectRoot ? 'component' : 'absolute');
  const integrationPack = hasFlag(args, '--integration-pack');
  const bindingMemoryFile = readFlag(args, '--binding-memory-file');
  const selectionOptions = designSelectionOptions(args);
  if (!designFile || !outDir) {
    throw new Error('generate requires <design-file> --out <dir>');
  }

  const exportOptions = await designExportOptions(args, designFile, outDir);
  const semanticOptions = await semanticPatchOptions(args);
  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
  // v2/v3 EN: The CLI exports Page Spec first, then dispatches target-specific generators.
  // v2/v3 中文：CLI 先导出 Page Spec，再分发到具体目标代码生成器。
  const generator = generatorForTarget(target);
  const codegen = await generator(spec, target === 'vue'
    ? { outDir, profile: vueProfile, projectRoot, integrationPack, bindingMemoryFile }
    : { outDir });
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, outDir);
  printJson({ ...codegen, ...semanticArtifacts });
}

async function convertCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const target = readFlag(args, '--target', 'react');
  const profile = readFlag(args, '--profile', 'default');
  const reactProfile = readFlag(args, '--react-profile', 'absolute');
  const vueProfile = readFlag(args, '--vue-profile', 'absolute');
  const componentBindingConfigPath = readFlag(args, '--component-binding-config');
  const projectRoot = readFlag(args, '--project-root');
  const integrationPack = hasFlag(args, '--integration-pack');
  const bindingMemoryFile = readFlag(args, '--binding-memory-file');
  const selectionOptions = designSelectionOptions(args);
  if (!designFile || !outDir) {
    throw new Error('convert requires <design-file> --out <dir>');
  }
  if (!['react', 'vue'].includes(target)) {
    throw new Error(`Unsupported convert target: ${target}`);
  }

  await mkdir(outDir, { recursive: true });
  const exportOptions = await designExportOptions(args, designFile, outDir);
  const semanticOptions = await semanticPatchOptions(args);
  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir, ...selectionOptions, ...exportOptions, ...semanticOptions });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, outDir);
  // v4/v5 EN: One-shot conversion preserves the Page Spec artifact boundary before target codegen.
  // v4/v5 中文：一键转换会先保留 Page Spec 产物边界，再执行目标代码生成。
  const componentBindingConfig = await readOptionalJson(componentBindingConfigPath);
  const codegen = target === 'vue'
    ? await generateVueUi(spec, {
      outDir,
      profile: vueProfile,
      componentBindingConfig,
      projectRoot,
      integrationPack,
      bindingMemoryFile
    })
    : await generateReactUi(spec, { outDir, profile: reactProfile });
  printJson({ pageSpecPath, diagnosticsPath, ...semanticArtifacts, codegen });
}

async function repairPlanCommand(args) {
  const pageSpecFile = args[0];
  const diffReportFile = args[1];
  const outDir = readFlag(args, '--out');
  if (!pageSpecFile || !diffReportFile || !outDir) {
    throw new Error('repair-plan requires <page-spec-json> <diff-report-json> --out <dir>');
  }

  const pageSpec = JSON.parse(await readFile(pageSpecFile, 'utf8'));
  const diffReport = JSON.parse(await readFile(diffReportFile, 'utf8'));
  printJson(await createRepairPlan({ pageSpec, diffReport, outDir }));
}

async function repairHtmlCommand(args) {
  const generatedDir = args[0];
  const repairPlanFile = args[1];
  const maxPatches = Number(readFlag(args, '--max-patches', '5'));
  if (!generatedDir || !repairPlanFile) {
    throw new Error('repair-html requires <generated-dir> <repair-plan-json>');
  }

  const repairPlan = JSON.parse(await readFile(repairPlanFile, 'utf8'));
  printJson(await applyHtmlRepairPlan({ generatedDir, repairPlan, maxPatches }));
}

async function repairLoopCommand(args) {
  const generatedDir = args[0];
  const pageSpecFile = args[1];
  const expectedPath = args[2];
  const outDir = readFlag(args, '--out');
  const maxIterations = Number(readFlag(args, '--max-iterations', '3'));
  const maxPatchesPerIteration = Number(readFlag(args, '--max-patches-per-iteration', '5'));
  const threshold = Number(readFlag(args, '--threshold', '0.01'));
  if (!generatedDir || !pageSpecFile || !expectedPath || !outDir) {
    throw new Error('repair-loop requires <generated-dir> <page-spec-json> <expected-png> --out <dir>');
  }

  const pageSpec = JSON.parse(await readFile(pageSpecFile, 'utf8'));
  printJson(await runHtmlRepairLoop({
    generatedDir,
    pageSpec,
    expectedPath,
    outDir,
    maxIterations,
    maxPatchesPerIteration,
    threshold
  }));
}

export async function runCli(argv = process.argv.slice(2)) {
  const [command, ...args] = argv;

  if (command === 'native-pack-v2') {
    const forbidden = ['--producer-commit', '--pixelrosetta-version', '--sketch-app-version', '--sketch-build', '--sketchtool-version', '--sketchtool-sha256', '--sketchtool-path', '--sketch-bundle-path', '--renderer-policy', '--trusted-install-root', '--team-identifier', '--designated-requirement'];
    if (args.some((arg) => forbidden.some((flag) => arg === flag || arg.startsWith(`${flag}=`)))) throw new Error('native-pack-v2 producer identity flags are forbidden; provenance is measured.');
    const designFile = args[0]; const outDir = readFlag(args, '--out'); const artboardIds = readRepeatedFlag(args, '--artboard-id');
    if (!designFile || !outDir || !artboardIds.length) throw new Error('native-pack-v2 requires <design.sketch>, --artboard-id <id>, and --out <dir>');
    const grants = []; for (const path of readRepeatedFlag(args, '--redistribute-font')) grants.push(await readJsonArtifact(path));
    const cancellation = createCliAbortController();
    try { printJson(await createNativeEvidencePack({ designFile, outDir, selection: { artboardIds }, fontSources: readRepeatedFlag(args, '--font-source'), redistributeFonts: grants }, { signal: cancellation.signal })); }
    finally { cancellation.dispose(); }
    return;
  }

  if (command === 'validate-native-pack') {
    const designFile = args[0]; const packDir = readFlag(args, '--pack'); const artboardIds = readRepeatedFlag(args, '--artboard-id');
    if (!designFile || !packDir) throw new Error('validate-native-pack requires <design.sketch> and --pack <dir>');
    const cancellation = createCliAbortController();
    try { printJson(await validateNativeEvidencePack({ designFile, packDir, ...(artboardIds.length ? { selection: { artboardIds } } : {}), fontSources: readRepeatedFlag(args, '--font-source') }, { signal: cancellation.signal })); }
    finally { cancellation.dispose(); }
    return;
  }

  if (command === 'production-inspect') {
    const cancellation = createCliAbortController();
    try { printProductionResult(await inspectProductionReadiness(productionRequestFromArgs(args, command), { signal: cancellation.signal })); }
    finally { cancellation.dispose(); }
    return;
  }

  if (command === 'production-deliver') {
    const cancellation = createCliAbortController();
    try { printProductionResult(await deliverUiPackage(productionRequestFromArgs(args, command), { signal: cancellation.signal })); }
    finally { cancellation.dispose(); }
    return;
  }

  if (command === 'production-resume') {
    const jobFile = readFlag(args, '--job-file'); if (!jobFile) throw new Error('production-resume requires --job-file <delivery-job.json>');
    const cancellation = createCliAbortController();
    try { printProductionResult(await resumeDeliveryJob({ jobFile }, { signal: cancellation.signal })); }
    finally { cancellation.dispose(); }
    return;
  }

  if (command === 'verify-ui-package') {
    const requestFile = readFlag(args, '--request'); if (!requestFile) throw new Error('verify-ui-package requires --request <file>');
    const request = JSON.parse(await readFile(requestFile, 'utf8')); printProductionResult(await verifyUiPackage({ packageDir: request.packageDir ?? request.packageRoot })); return;
  }

  if (command === 'inspect') {
    await inspectCommand(args);
    return;
  }

  if (command === 'parse') {
    await parseCommand(args);
    return;
  }

  if (command === 'export') {
    await exportCommand(args);
    return;
  }

  if (command === 'preview') {
    await previewCommand(args);
    return;
  }

  if (command === 'native-pack') {
    await nativePackCommand(args);
    return;
  }

  if (command === 'screenshot') {
    await screenshotCommand(args);
    return;
  }

  if (command === 'diff') {
    await diffCommand(args);
    return;
  }

  if (command === 'analyze-diff') {
    await analyzeDiffCommand(args);
    return;
  }

  if (command === 'generate') {
    await generateCommand(args);
    return;
  }

  if (command === 'convert') {
    await convertCommand(args);
    return;
  }

  if (command === 'repair-plan') {
    await repairPlanCommand(args);
    return;
  }

  if (command === 'repair-html') {
    await repairHtmlCommand(args);
    return;
  }

  if (command === 'repair-loop') {
    await repairLoopCommand(args);
    return;
  }

  if (command === 'apply-plan') {
    await applyPlanCommand(args);
    return;
  }

  if (command === 'quality-check') {
    await qualityCheckCommand(args);
    return;
  }

  if (command === 'handoff') {
    await handoffCommand(args);
    return;
  }

  if (command === 'guarded-repair-plan') {
    await guardedRepairPlanCommand(args);
    return;
  }

  if (command === 'apply-guarded-repair') {
    await applyGuardedRepairCommand(args);
    return;
  }

  if (command === 'validate-adapter') {
    await validateAdapterCommand(args);
    return;
  }

  if (command === 'semantic-request') {
    await semanticRequestCommand(args);
    return;
  }

  if (command === 'semantic-request-design') {
    await semanticRequestDesignCommand(args);
    return;
  }

  if (command === 'semantic-validate') {
    await semanticValidateCommand(args);
    return;
  }

  if (command === 'semantic-apply') {
    await semanticApplyCommand(args);
    return;
  }

  if (command === 'validate') {
    await validateCommand(args);
    return;
  }

  printJson(usage());
  process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((error) => {
    process.stderr.write(`${JSON.stringify({ error: error.message }, null, 2)}\n`);
    process.exitCode = 1;
  });
}
