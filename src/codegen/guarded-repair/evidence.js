import { resolve } from 'node:path';

import { assertSafePath, hashFile, readJsonArtifact } from '../artifacts.js';
import { COMPONENT_MAP_SCHEMA_VERSION } from '../integration/component-map.js';
import { guardedRepairDiagnostic } from './schema.js';

const ADAPTER_LOCK_SCHEMA_VERSION = 'pixelrosetta.adapter-lock.v1';

async function loadOptionalArtifact(filePath, label) {
  if (!filePath) {
    return { file: null, hash: null, value: null };
  }
  return {
    file: resolve(filePath),
    hash: await hashFile(filePath),
    value: await readJsonArtifact(filePath, label, { mustExist: true })
  };
}

function validateOptionalComponentMapEvidence({ componentMap, adapterLock, bindingReport }, diagnostics) {
  if (componentMap && (componentMap.schemaVersion !== COMPONENT_MAP_SCHEMA_VERSION || !Array.isArray(componentMap.entries))) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.componentMap.schemaInvalid',
      'warn',
      'componentMapFile schemaVersion must be pixelrosetta.component-map.v1 and contain entries'
    ));
  }
  if (adapterLock && (adapterLock.schemaVersion !== ADAPTER_LOCK_SCHEMA_VERSION || !Array.isArray(adapterLock.adapters))) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.adapterLock.schemaInvalid',
      'warn',
      'adapterLockFile schemaVersion must be pixelrosetta.adapter-lock.v1 and contain adapters'
    ));
  }
  if (bindingReport && typeof bindingReport !== 'object') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.bindingReport.invalid',
      'warn',
      'bindingReportFile must contain a JSON object'
    ));
  }
}

function validateOptionalProjectIntegrationEvidence({ integrationPlan, projectContext, themeDeltaReport }, diagnostics) {
  if (integrationPlan && integrationPlan.schemaVersion !== 'pixelrosetta.integration-plan.v1') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.integrationPlan.schemaInvalid',
      'warn',
      'integrationPlanFile schemaVersion must be pixelrosetta.integration-plan.v1'
    ));
  }
  if (projectContext && typeof projectContext !== 'object') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.projectContext.invalid',
      'warn',
      'projectContextFile must contain a JSON object'
    ));
  }
  if (themeDeltaReport && typeof themeDeltaReport !== 'object') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.themeDeltaReport.invalid',
      'warn',
      'themeDeltaReportFile must contain a JSON object'
    ));
  }
}

export async function loadGuardedRepairEvidence({
  handoffFile,
  qualityRepairPlanFile,
  projectRoot,
  componentMapFile = null,
  adapterLockFile = null,
  bindingReportFile = null,
  integrationPlanFile = null,
  projectContextFile = null,
  themeDeltaReportFile = null
} = {}) {
  if (!handoffFile || !qualityRepairPlanFile || !projectRoot) {
    throw new Error('loadGuardedRepairEvidence requires handoffFile, qualityRepairPlanFile, and projectRoot');
  }

  const diagnostics = [];
  const resolvedProjectRoot = await assertSafePath(projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  const handoff = await readJsonArtifact(handoffFile, 'handoffFile', { mustExist: true });
  const qualityRepairPlan = await readJsonArtifact(qualityRepairPlanFile, 'qualityRepairPlanFile', { mustExist: true });
  const componentMapArtifact = await loadOptionalArtifact(componentMapFile, 'componentMapFile');
  const adapterLockArtifact = await loadOptionalArtifact(adapterLockFile, 'adapterLockFile');
  const bindingReportArtifact = await loadOptionalArtifact(bindingReportFile, 'bindingReportFile');
  const integrationPlanArtifact = await loadOptionalArtifact(integrationPlanFile, 'integrationPlanFile');
  const projectContextArtifact = await loadOptionalArtifact(projectContextFile, 'projectContextFile');
  const themeDeltaReportArtifact = await loadOptionalArtifact(themeDeltaReportFile, 'themeDeltaReportFile');
  validateOptionalComponentMapEvidence({
    componentMap: componentMapArtifact.value,
    adapterLock: adapterLockArtifact.value,
    bindingReport: bindingReportArtifact.value
  }, diagnostics);
  validateOptionalProjectIntegrationEvidence({
    integrationPlan: integrationPlanArtifact.value,
    projectContext: projectContextArtifact.value,
    themeDeltaReport: themeDeltaReportArtifact.value
  }, diagnostics);

  if (handoff?.schemaVersion !== 'pixelrosetta.agent-handoff.v1') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.handoff.schemaInvalid',
      'block',
      'handoffFile schemaVersion must be pixelrosetta.agent-handoff.v1'
    ));
  }
  if (qualityRepairPlan?.schemaVersion !== 'pixelrosetta.quality-repair-plan.v1') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.qualityRepairPlan.schemaInvalid',
      'block',
      'qualityRepairPlanFile schemaVersion must be pixelrosetta.quality-repair-plan.v1'
    ));
  }
  if (handoff?.project?.root) {
    let handoffProjectRoot = null;
    try {
      handoffProjectRoot = await assertSafePath(handoff.project.root, 'handoff projectRoot', {
        mustExist: true,
        leafType: 'directory'
      });
    } catch (error) {
      diagnostics.push(guardedRepairDiagnostic(
        'guardedRepair.handoff.projectRootInvalid',
        'block',
        error.message,
        { handoffProjectRoot: resolve(handoff.project.root) }
      ));
    }
    if (handoffProjectRoot && resolve(handoffProjectRoot) !== resolve(resolvedProjectRoot)) {
      diagnostics.push(guardedRepairDiagnostic(
        'guardedRepair.projectRoot.mismatch',
        'block',
        'Supplied projectRoot does not match handoff project root',
        { handoffProjectRoot: resolve(handoffProjectRoot), projectRoot: resolve(resolvedProjectRoot) }
      ));
    }
  }
  if (handoff?.status === 'blocked') {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.handoff.blocked',
      'block',
      'Blocked handoff cannot produce supported v9.1 repair actions'
    ));
  }

  return {
    handoffFile: resolve(handoffFile),
    qualityRepairPlanFile: resolve(qualityRepairPlanFile),
    projectRoot: resolve(resolvedProjectRoot),
    handoff,
    qualityRepairPlan,
    componentMap: componentMapArtifact.value,
    adapterLock: adapterLockArtifact.value,
    bindingReport: bindingReportArtifact.value,
    integrationPlan: integrationPlanArtifact.value,
    projectContext: projectContextArtifact.value,
    themeDeltaReport: themeDeltaReportArtifact.value,
    source: {
      handoffFile: resolve(handoffFile),
      qualityRepairPlanFile: resolve(qualityRepairPlanFile),
      handoffHash: await hashFile(handoffFile),
      qualityRepairPlanHash: await hashFile(qualityRepairPlanFile),
      ...(componentMapArtifact.file ? {
        componentMapFile: componentMapArtifact.file,
        componentMapHash: componentMapArtifact.hash
      } : {}),
      ...(adapterLockArtifact.file ? {
        adapterLockFile: adapterLockArtifact.file,
        adapterLockHash: adapterLockArtifact.hash
      } : {}),
      ...(bindingReportArtifact.file ? {
        bindingReportFile: bindingReportArtifact.file,
        bindingReportHash: bindingReportArtifact.hash
      } : {}),
      ...(integrationPlanArtifact.file ? {
        integrationPlanFile: integrationPlanArtifact.file,
        integrationPlanHash: integrationPlanArtifact.hash
      } : {}),
      ...(projectContextArtifact.file ? {
        projectContextFile: projectContextArtifact.file,
        projectContextHash: projectContextArtifact.hash
      } : {}),
      ...(themeDeltaReportArtifact.file ? {
        themeDeltaReportFile: themeDeltaReportArtifact.file,
        themeDeltaReportHash: themeDeltaReportArtifact.hash
      } : {})
    },
    diagnostics
  };
}
