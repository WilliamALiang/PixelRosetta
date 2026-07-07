import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import {
  assertSafePath,
  isContainedPath,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import { COMPONENT_MAP_SCHEMA_VERSION } from '../integration/component-map.js';
import {
  GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  validateCssPatchContent
} from './schema.js';
import {
  assertAllowedThemeWritePath,
  assertAllowedStyleEntryPath,
  insertSideEffectImport
} from './project-integration.js';

async function prepareAcceptedCssAction({ planDir, projectRoot, action }) {
  if (action.supported !== true) {
    throw new Error(`Accepted repair action is unsupported: ${action.id}`);
  }
  const targetPath = assertAllowedRepairTargetPath(action.targetPath);
  const target = resolve(projectRoot, targetPath);
  if (!isContainedPath(projectRoot, target)) {
    throw new Error(`repair target escapes projectRoot: ${action.targetPath}`);
  }
  await assertSafePath(dirname(target), 'target parent', {
    mustExist: true,
    leafType: 'directory'
  });

  const contentFile = resolve(planDir, action.contentFile);
  if (!isContainedPath(planDir, contentFile)) {
    throw new Error(`repair contentFile escapes plan directory: ${action.contentFile}`);
  }
  await assertSafePath(contentFile, 'contentFile', {
    mustExist: true,
    leafType: 'file'
  });

  const content = await readFile(contentFile, 'utf8');
  const diagnostics = validateCssPatchContent(content);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`repair content is unsafe: ${diagnostics.map((item) => item.code).join(', ')}`);
  }
  return {
    repairId: action.id,
    kind: action.kind,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
}

async function prepareAcceptedComponentMapAction({ planDir, integrationPackDir, action }) {
  if (action.supported !== true) {
    throw new Error(`Accepted repair action is unsupported: ${action.id}`);
  }
  if (!integrationPackDir) {
    throw new Error(`integrationPackDir is required for component-map repair action: ${action.id}`);
  }

  const resolvedIntegrationPackDir = await assertSafePath(integrationPackDir, 'integrationPackDir', {
    mustExist: true,
    leafType: 'directory'
  });
  const target = resolve(resolvedIntegrationPackDir, 'component-map.generated.json');
  if (!isContainedPath(resolvedIntegrationPackDir, target)) {
    throw new Error('component-map target escapes integrationPackDir');
  }
  await assertSafePath(target, 'component-map target', {
    mustExist: false,
    leafType: 'file'
  });

  const repairedComponentMapFile = resolve(planDir, action.repairedComponentMapFile ?? '');
  if (!isContainedPath(planDir, repairedComponentMapFile)) {
    throw new Error(`repairedComponentMapFile escapes plan directory: ${action.repairedComponentMapFile}`);
  }
  const repairedComponentMap = await readJsonArtifact(repairedComponentMapFile, 'repairedComponentMapFile', {
    mustExist: true
  });
  if (repairedComponentMap?.schemaVersion !== COMPONENT_MAP_SCHEMA_VERSION || !Array.isArray(repairedComponentMap.entries)) {
    throw new Error('repairedComponentMapFile schemaVersion must be pixelrosetta.component-map.v1 and contain entries');
  }

  const content = `${JSON.stringify(repairedComponentMap, null, 2)}\n`;
  return {
    repairId: action.id,
    kind: action.kind,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
}

async function prepareAcceptedProjectImportAction({ projectRoot, action }) {
  if (action.supported !== true) {
    throw new Error(`Accepted repair action is unsupported: ${action.id}`);
  }
  const targetPath = assertAllowedStyleEntryPath(action.targetPath);
  const target = resolve(projectRoot, targetPath);
  if (!isContainedPath(projectRoot, target)) {
    throw new Error(`project integration target escapes projectRoot: ${action.targetPath}`);
  }
  await assertSafePath(target, 'project integration target', {
    mustExist: true,
    leafType: 'file'
  });
  const current = await readFile(target, 'utf8');
  const inserted = insertSideEffectImport(current, action.importSource);
  if (inserted.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`project integration import is unsafe: ${inserted.diagnostics.map((item) => item.code).join(', ')}`);
  }
  return {
    repairId: action.id,
    kind: action.kind,
    target,
    content: inserted.code,
    bytes: Buffer.byteLength(inserted.code)
  };
}

async function prepareAcceptedThemeCssAction({ planDir, projectRoot, action }) {
  if (action.supported !== true) {
    throw new Error(`Accepted repair action is unsupported: ${action.id}`);
  }
  const targetPath = assertAllowedThemeWritePath(action.targetPath, {
    allowProjectThemeSource: action.themeSource?.strategy === 'project-theme-source'
  });
  const target = resolve(projectRoot, targetPath);
  if (!isContainedPath(projectRoot, target)) {
    throw new Error(`theme CSS target escapes projectRoot: ${action.targetPath}`);
  }
  if (action.themeSource?.strategy === 'project-theme-source') {
    await assertSafePath(target, 'theme CSS target', {
      mustExist: true,
      leafType: 'file'
    });
  } else {
    await assertSafePath(dirname(target), 'theme CSS parent', {
      mustExist: true,
      leafType: 'directory'
    });
  }

  const contentFile = resolve(planDir, action.contentFile ?? '');
  if (!isContainedPath(planDir, contentFile)) {
    throw new Error(`theme CSS contentFile escapes plan directory: ${action.contentFile}`);
  }
  await assertSafePath(contentFile, 'theme CSS contentFile', {
    mustExist: true,
    leafType: 'file'
  });
  const content = await readFile(contentFile, 'utf8');
  const diagnostics = validateCssPatchContent(content);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`theme CSS content is unsafe: ${diagnostics.map((item) => item.code).join(', ')}`);
  }
  return {
    repairId: action.id,
    kind: action.kind,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
}

async function prepareAcceptedAction({ planDir, projectRoot, integrationPackDir, action }) {
  if (action.kind === 'css-patch-write') {
    return prepareAcceptedCssAction({ planDir, projectRoot, action });
  }
  if (action.kind === 'component-map-update') {
    return prepareAcceptedComponentMapAction({ planDir, integrationPackDir, action });
  }
  if (action.kind === 'style-entry-import' || action.kind === 'library-style-import') {
    return prepareAcceptedProjectImportAction({ projectRoot, action });
  }
  if (action.kind === 'theme-css-write') {
    return prepareAcceptedThemeCssAction({ planDir, projectRoot, action });
  }
  throw new Error(`Accepted repair action kind is unsupported for apply: ${action.kind}`);
}

export async function applyGuardedRepair({
  guardedRepairPlanFile,
  projectRoot,
  acceptedRepairIds = [],
  dryRun = false,
  outDir = null,
  integrationPackDir = null
} = {}) {
  if (!guardedRepairPlanFile || !projectRoot) {
    throw new Error('applyGuardedRepair requires guardedRepairPlanFile and projectRoot');
  }

  const planFile = await assertSafePath(guardedRepairPlanFile, 'guardedRepairPlanFile', {
    mustExist: true,
    leafType: 'file'
  });
  const planDir = dirname(planFile);
  const resolvedProjectRoot = await assertSafePath(projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  const plan = await readJsonArtifact(planFile, 'guardedRepairPlanFile', { mustExist: true });
  if (plan.schemaVersion !== 'pixelrosetta.guarded-repair-plan.v1') {
    throw new Error('guardedRepairPlanFile schemaVersion must be pixelrosetta.guarded-repair-plan.v1');
  }
  if (resolve(plan.project?.root ?? '') !== resolve(resolvedProjectRoot)) {
    throw new Error('guarded repair plan project root must match requested projectRoot');
  }

  const accepted = new Set(acceptedRepairIds);
  const actions = plan.actions ?? [];
  const actionIds = new Set(actions.map((action) => action.id));
  for (const repairId of accepted) {
    if (!actionIds.has(repairId)) {
      throw new Error(`Accepted repair action is unknown: ${repairId}`);
    }
  }
  for (const action of actions.filter((candidate) => candidate.supported === true)) {
    if (!accepted.has(action.id)) {
      throw new Error(`Repair action requires explicit acceptance: ${action.id}`);
    }
  }

  const prepared = [];
  for (const action of actions) {
    if (!accepted.has(action.id)) continue;
    prepared.push(await prepareAcceptedAction({
      planDir,
      projectRoot: resolvedProjectRoot,
      integrationPackDir,
      action
    }));
  }

  const applied = [];
  const skipped = [];
  for (const item of prepared) {
    if (dryRun) {
      skipped.push({
        repairId: item.repairId,
        kind: item.kind,
        reason: 'dry-run',
        path: item.target,
        bytes: item.bytes
      });
      continue;
    }
    await mkdir(dirname(item.target), { recursive: true });
    await writeFile(item.target, item.content, 'utf8');
    applied.push({ repairId: item.repairId, kind: item.kind, path: item.target, bytes: item.bytes });
  }

  const report = {
    schemaVersion: GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
    status: 'pass',
    dryRun,
    applied,
    skipped,
    diagnostics: [],
    touchedFiles: applied.map((item) => item.path)
  };
  if (!outDir) return report;

  const reportDir = await assertSafePath(outDir, 'outDir', {
    mustExist: false,
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(reportDir, { recursive: true });
  const reportPath = await writeJsonArtifact(
    join(reportDir, 'pixelrosetta.guarded-repair-apply-report.json'),
    report
  );
  return { ...report, reportPath };
}
