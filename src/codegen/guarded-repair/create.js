import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  hashFile,
  prepareArtifactOutDir,
  writeJsonArtifact
} from '../artifacts.js';
import { loadGuardedRepairEvidence } from './evidence.js';
import {
  GUARDED_REPAIR_ALLOWED_TARGET_PATH,
  GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  guardedRepairStatus,
  isSupportedSuggestionKind,
  repairActionId,
  validateCssPatchContent
} from './schema.js';
import {
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE,
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION,
  GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE,
  applyComponentMapRepairPatch,
  buildComponentMapRepairPatch,
  isComponentMapSuggestionKind
} from './component-map.js';
import {
  buildProjectIntegrationAction,
  insertSideEffectImport,
  isProjectIntegrationSuggestionKind,
  upsertThemeCssVariables,
  upsertThemeTokens
} from './project-integration.js';

function cssDeclarationsText(declarations = {}) {
  return Object.entries(declarations)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([property, value]) => `  ${property}: ${value};`)
    .join('\n');
}

function cssPatchForSuggestion(suggestion) {
  const selector = suggestion?.proposedChange?.cssSelector;
  const declarations = suggestion?.proposedChange?.cssDeclarations;
  if (typeof selector !== 'string' || !selector.startsWith('.pixelrosetta-')) {
    return {
      content: null,
      diagnostics: [guardedRepairDiagnostic(
        'guardedRepair.css.selectorMissing',
        'warn',
        'Supported suggestion is missing a PixelRosetta CSS selector',
        { suggestionId: suggestion.id }
      )]
    };
  }
  if (!declarations || typeof declarations !== 'object' || Array.isArray(declarations) || Object.keys(declarations).length === 0) {
    return {
      content: null,
      diagnostics: [guardedRepairDiagnostic(
        'guardedRepair.css.declarationsMissing',
        'warn',
        'Supported suggestion is missing CSS declarations',
        { suggestionId: suggestion.id }
      )]
    };
  }
  const content = [
    `/* PixelRosetta guarded repair: ${suggestion.id} */`,
    `${selector} {`,
    cssDeclarationsText(declarations),
    '}',
    ''
  ].join('\n');
  return { content, diagnostics: validateCssPatchContent(content) };
}

function unsupportedAction(suggestion, index) {
  const futureVersion = suggestion.kind === 'component-remap' || suggestion.kind === 'slot-remap' ? 'v9.2' : 'v9.3';
  return {
    id: repairActionId(suggestion.kind ?? 'manual-review', index),
    sourceSuggestionId: suggestion.id ?? null,
    kind: 'unsupported',
    risk: suggestion.risk ?? 'medium',
    requiresAcceptance: true,
    supported: false,
    futureVersion,
    reason: `Suggestion kind is reserved for ${futureVersion}: ${suggestion.kind ?? 'unknown'}`
  };
}

async function supportedCssAction({ suggestion, index, patchLines, diagnostics }) {
  const id = repairActionId(suggestion.kind, index);
  const { content, diagnostics: cssDiagnostics } = cssPatchForSuggestion(suggestion);
  diagnostics.push(...cssDiagnostics);
  if (!content || cssDiagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return {
      id,
      sourceSuggestionId: suggestion.id ?? null,
      kind: 'css-patch-write',
      risk: suggestion.risk ?? 'low',
      requiresAcceptance: true,
      supported: false,
      targetPath: GUARDED_REPAIR_ALLOWED_TARGET_PATH,
      reason: 'CSS patch content is missing or unsafe'
    };
  }

  patchLines.push(content);
  const contentFile = 'patches/pixelrosetta-overrides.css';
  return {
    id,
    sourceSuggestionId: suggestion.id ?? null,
    kind: 'css-patch-write',
    risk: 'low',
    requiresAcceptance: true,
    supported: true,
    targetPath: assertAllowedRepairTargetPath(GUARDED_REPAIR_ALLOWED_TARGET_PATH),
    contentFile,
    contentHash: null,
    evidence: suggestion.evidence ?? [],
    preflight: {
      targetHash: null,
      projectFingerprint: null
    }
  };
}

function actionWithoutContent(action) {
  const { content, cssVariables, themeTokens, ...rest } = action;
  return rest;
}

export async function createGuardedRepairPlan(options = {}) {
  if (!options.outDir) {
    throw new Error('createGuardedRepairPlan requires outDir');
  }
  const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
  const evidence = await loadGuardedRepairEvidence(options);
  const diagnostics = [...evidence.diagnostics];
  const patchLines = [];
  const componentMapPatches = [];
  const projectIntegrationPatches = [];
  const themeCssContents = [];
  const themeSourcePatches = new Map();
  const actions = [];
  let repairedComponentMap = evidence.componentMap ?? null;

  for (const [index, suggestion] of (evidence.qualityRepairPlan?.suggestions ?? []).entries()) {
    if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
      actions.push({ ...unsupportedAction(suggestion, index), reason: 'Input evidence is blocked' });
      continue;
    }
    if (isComponentMapSuggestionKind(suggestion.kind) && suggestion.risk === 'low') {
      const { patch, diagnostics: componentMapDiagnostics } = buildComponentMapRepairPatch({
        componentMap: repairedComponentMap,
        adapterLock: evidence.adapterLock,
        suggestion,
        index
      });
      if (!patch || componentMapDiagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
        actions.push({
          ...unsupportedAction(suggestion, index),
          reason: 'Component-map repair patch is unsafe or incomplete',
          diagnostics: componentMapDiagnostics
        });
        continue;
      }
      diagnostics.push(...componentMapDiagnostics);

      const applied = applyComponentMapRepairPatch({ componentMap: repairedComponentMap, patch });
      if (applied.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
        actions.push({
          ...unsupportedAction(suggestion, index),
          reason: 'Component-map repair patch could not be applied to the component map',
          diagnostics: applied.diagnostics
        });
        continue;
      }
      diagnostics.push(...applied.diagnostics);

      repairedComponentMap = applied.componentMap;
      componentMapPatches.push(patch);
      actions.push({
        id: patch.actionId,
        sourceSuggestionId: suggestion.id ?? null,
        kind: 'component-map-update',
        sourceKind: suggestion.kind,
        risk: 'low',
        requiresAcceptance: true,
        supported: true,
        targetArtifact: 'component-map.generated.json',
        patchFile: GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE,
        patchHash: null,
        repairedComponentMapFile: GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE,
        repairedComponentMapHash: null,
        evidence: suggestion.evidence ?? [],
        preflight: {
          projectFingerprint: evidence.handoff?.project?.fingerprint ?? null,
          componentMapHash: evidence.source.componentMapHash ?? null,
          adapterLockHash: evidence.source.adapterLockHash ?? null
        }
      });
      continue;
    }
    if (isProjectIntegrationSuggestionKind(suggestion.kind) && suggestion.risk === 'low') {
      const { action, diagnostics: projectDiagnostics } = buildProjectIntegrationAction({
        suggestion,
        index,
        projectContext: evidence.projectContext
      });
      diagnostics.push(...projectDiagnostics);
      if (!action && projectDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.projectIntegration.styleEntryImportSuperseded')) {
        continue;
      }
      if (!action || projectDiagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
        actions.push({
          ...unsupportedAction(suggestion, index),
          reason: 'Project integration repair action is unsafe or incomplete',
          diagnostics: projectDiagnostics
        });
        continue;
      }

      if (action.kind === 'theme-css-write') {
        if (action.themeSource?.strategy === 'project-theme-source') {
          let patch = themeSourcePatches.get(action.targetPath);
          if (!patch) {
            const targetFile = join(evidence.projectRoot, action.targetPath);
            try {
              patch = {
                contentFile: action.contentFile,
                content: await readFile(targetFile, 'utf8')
              };
            } catch (error) {
              actions.push({
                ...unsupportedAction(suggestion, index),
                reason: `Project theme source file cannot be read: ${error.code ?? error.message}`,
                diagnostics: projectDiagnostics
              });
              continue;
            }
          }
          const updated = action.themeTokens && Object.keys(action.themeTokens).length > 0
            ? upsertThemeTokens(patch.content, action.themeTokens, action.id)
            : upsertThemeCssVariables(patch.content, action.cssVariables, action.id);
          diagnostics.push(...updated.diagnostics);
          if (updated.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
            actions.push({
              ...unsupportedAction(suggestion, index),
              reason: 'Project theme source patch is unsafe',
              diagnostics: updated.diagnostics
            });
            continue;
          }
          patch.content = updated.content;
          themeSourcePatches.set(action.targetPath, patch);
        } else {
          themeCssContents.push(action.content);
        }
        actions.push({
          ...actionWithoutContent(action),
          contentHash: null,
          preflight: {
            projectFingerprint: evidence.handoff?.project?.fingerprint ?? null
          }
        });
        continue;
      }

      const targetFile = join(evidence.projectRoot, action.targetPath);
      let targetSource = '';
      try {
        targetSource = await readFile(targetFile, 'utf8');
      } catch (error) {
        actions.push({
          ...unsupportedAction(suggestion, index),
          reason: `Project integration target file cannot be read: ${error.code ?? error.message}`,
          diagnostics: projectDiagnostics
        });
        continue;
      }
      const inserted = insertSideEffectImport(targetSource, action.importSource);
      if (inserted.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
        actions.push({
          ...unsupportedAction(suggestion, index),
          reason: 'Project integration import patch is unsafe',
          diagnostics: inserted.diagnostics
        });
        continue;
      }
      projectIntegrationPatches.push({
        contentFile: action.contentFile,
        content: inserted.code
      });
      actions.push({
        ...actionWithoutContent(action),
        contentHash: null,
        preflight: {
          projectFingerprint: evidence.handoff?.project?.fingerprint ?? null,
          targetPath: action.targetPath
        }
      });
      continue;
    }
    if (!isSupportedSuggestionKind(suggestion.kind) || suggestion.risk !== 'low') {
      actions.push(unsupportedAction(suggestion, index));
      continue;
    }
    actions.push(await supportedCssAction({ suggestion, index, patchLines, diagnostics }));
  }

  let patchHash = null;
  if (patchLines.length > 0) {
    const patchesDir = join(outDir, 'patches');
    await mkdir(patchesDir, { recursive: true });
    const patchFile = join(patchesDir, 'pixelrosetta-overrides.css');
    await writeFile(patchFile, patchLines.join('\n'), 'utf8');
    patchHash = await hashFile(patchFile);
  }

  if (projectIntegrationPatches.length > 0) {
    const patchesDir = join(outDir, 'patches/project-integration');
    await mkdir(patchesDir, { recursive: true });
    for (const patch of projectIntegrationPatches) {
      await writeFile(join(outDir, patch.contentFile), patch.content, 'utf8');
    }
  }

  let themeCssHash = null;
  if (themeCssContents.length > 0) {
    const patchesDir = join(outDir, 'patches');
    await mkdir(patchesDir, { recursive: true });
    const themeCssFile = join(patchesDir, 'pixelrosetta-theme.css');
    await writeFile(themeCssFile, themeCssContents.join('\n'), 'utf8');
    themeCssHash = await hashFile(themeCssFile);
  }

  const themeSourceHashes = new Map();
  if (themeSourcePatches.size > 0) {
    const patchesDir = join(outDir, 'patches/project-integration');
    await mkdir(patchesDir, { recursive: true });
    for (const [targetPath, patch] of themeSourcePatches) {
      const patchFile = join(outDir, patch.contentFile);
      await writeFile(patchFile, patch.content, 'utf8');
      themeSourceHashes.set(targetPath, await hashFile(patchFile));
    }
  }

  for (const action of actions) {
    if (action.supported && action.contentFile === 'patches/pixelrosetta-overrides.css') {
      action.contentHash = patchHash;
      action.preflight.projectFingerprint = evidence.handoff?.project?.fingerprint ?? null;
    }
    if (action.supported && action.kind === 'theme-css-write') {
      action.contentHash = action.themeSource?.strategy === 'project-theme-source'
        ? themeSourceHashes.get(action.targetPath) ?? null
        : themeCssHash;
    }
    if (action.supported && (action.kind === 'style-entry-import' || action.kind === 'library-style-import')) {
      action.contentHash = await hashFile(join(outDir, action.contentFile));
    }
  }

  let componentMapPatchHash = null;
  let repairedComponentMapHash = null;
  if (componentMapPatches.length > 0) {
    const patchesDir = join(outDir, 'patches');
    await mkdir(patchesDir, { recursive: true });
    const componentMapPatch = {
      schemaVersion: GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION,
      actionId: 'repair.component-map.batch',
      operations: componentMapPatches.flatMap((patch) => patch.operations),
      patches: componentMapPatches.map((patch) => ({
        actionId: patch.actionId,
        sourceSuggestionId: patch.sourceSuggestionId,
        sourceKind: patch.sourceKind,
        risk: patch.risk,
        operations: patch.operations,
        evidence: patch.evidence ?? []
      }))
    };
    const componentMapPatchFile = await writeJsonArtifact(
      join(outDir, GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE),
      componentMapPatch
    );
    componentMapPatchHash = await hashFile(componentMapPatchFile);
    const repairedComponentMapFile = await writeJsonArtifact(
      join(outDir, GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE),
      repairedComponentMap
    );
    repairedComponentMapHash = await hashFile(repairedComponentMapFile);
  }

  for (const action of actions) {
    if (action.supported && action.kind === 'component-map-update') {
      action.patchHash = componentMapPatchHash;
      action.repairedComponentMapHash = repairedComponentMapHash;
    }
  }

  const recommendations = [{
    id: 'recommendation.style-entry-import',
    kind: 'style-entry-review',
    targetRole: 'style-entry',
    message: 'Review whether src/styles/pixelrosetta-overrides.css should be imported by the project style entry.',
    futureVersion: 'v9.3'
  }];
  const status = guardedRepairStatus({ actions, diagnostics });
  const plan = {
    schemaVersion: GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    source: evidence.source,
    project: {
      root: evidence.projectRoot,
      fingerprint: evidence.handoff?.project?.fingerprint ?? null
    },
    actions,
    recommendations,
    diagnostics
  };
  const planFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.guarded-repair-plan.json'), plan);
  return { status, planFile, actions, diagnostics, recommendations };
}
