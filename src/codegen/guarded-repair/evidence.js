import { resolve } from 'node:path';

import { assertSafePath, hashFile, readJsonArtifact } from '../artifacts.js';
import { guardedRepairDiagnostic } from './schema.js';

export async function loadGuardedRepairEvidence({
  handoffFile,
  qualityRepairPlanFile,
  projectRoot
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
    source: {
      handoffFile: resolve(handoffFile),
      qualityRepairPlanFile: resolve(qualityRepairPlanFile),
      handoffHash: await hashFile(handoffFile),
      qualityRepairPlanHash: await hashFile(qualityRepairPlanFile)
    },
    diagnostics
  };
}
