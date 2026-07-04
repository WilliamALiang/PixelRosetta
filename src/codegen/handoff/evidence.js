import { dirname, join, resolve } from 'node:path';

import {
  assertSafePath,
  extractSchemaVersion,
  hashFile,
  isContainedPath,
  readJsonArtifact
} from '../artifacts.js';
import { handoffDiagnostic } from './schema.js';

const REQUIRED_PACK_ARTIFACTS = [
  ['integration-plan', 'pixelrosetta.integration-plan.json', 'pixelrosetta.integration-plan.v1', true],
  ['component-map', 'component-map.generated.json', 'pixelrosetta.component-map.v1', true],
  ['adapter-lock', 'adapter-lock.generated.json', 'pixelrosetta.adapter-lock.v1', true],
  ['integration-validation-report', 'integration-validation-report.json', 'pixelrosetta.integration-validation.v1', true],
  ['usage-notes', 'usage-notes.md', null, false]
];

async function safeOptionalJson(filePath, label, diagnostics, role) {
  if (!filePath) return null;
  try {
    return await readJsonArtifact(filePath, label, { mustExist: false });
  } catch (error) {
    diagnostics.push(handoffDiagnostic(
      'handoff.artifact.optionalInvalid',
      'warn',
      error.message,
      { role, path: resolve(filePath) }
    ));
    return null;
  }
}

export async function describeArtifact({ role, path, required = false, expectedSchemaVersion = null }) {
  const diagnostics = [];
  let exists = false;
  let schemaVersion = null;
  let hash = null;
  let status = 'missing';

  try {
    const safePath = await assertSafePath(path, role, { mustExist: required, leafType: 'file' });
    exists = true;
    hash = await hashFile(safePath);
    if (expectedSchemaVersion) {
      const value = await readJsonArtifact(safePath, role, { mustExist: true });
      schemaVersion = extractSchemaVersion(value);
    }
    if (expectedSchemaVersion && schemaVersion !== expectedSchemaVersion) {
      status = 'unsupported-schema';
      diagnostics.push(handoffDiagnostic(
        'handoff.artifact.schemaUnsupported',
        required ? 'block' : 'warn',
        `${role} schemaVersion is not supported`,
        { role, path: resolve(path), expectedSchemaVersion, schemaVersion }
      ));
    } else {
      status = 'ready';
    }
  } catch (error) {
    exists = false;
    status = required ? 'missing' : 'optional-missing';
    diagnostics.push(handoffDiagnostic(
      required ? 'handoff.artifact.requiredMissing' : 'handoff.artifact.optionalMissing',
      required ? 'block' : 'warn',
      error.message,
      { role, path: resolve(path) }
    ));
  }

  return {
    artifact: { role, path: resolve(path), schemaVersion, hash, required, exists, status },
    diagnostics
  };
}

export async function loadHandoffEvidence(options = {}) {
  if (!options.planFile || !options.projectRoot) {
    throw new Error('createAgentHandoff requires planFile and projectRoot');
  }

  const planFile = await assertSafePath(options.planFile, 'planFile', { mustExist: true, leafType: 'file' });
  const projectRoot = await assertSafePath(options.projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  const packDir = dirname(planFile);
  const diagnostics = [];
  const artifacts = [];

  for (const [role, fileName, schemaVersion, required] of REQUIRED_PACK_ARTIFACTS) {
    const result = await describeArtifact({
      role,
      path: role === 'integration-plan' ? planFile : join(packDir, fileName),
      expectedSchemaVersion: schemaVersion,
      required
    });
    artifacts.push(result.artifact);
    diagnostics.push(...result.diagnostics);
  }

  const optionalArtifacts = [
    ['page-spec', options.pageSpecFile, 'pixelrosetta.page-spec.v1'],
    ['quality-report', options.qualityReportFile, 'pixelrosetta.quality-report.v1'],
    ['quality-repair-plan', options.qualityRepairPlanFile, 'pixelrosetta.quality-repair-plan.v1'],
    ['visual-evidence', options.visualEvidenceFile, 'pixelrosetta.visual-evidence.v1']
  ];

  for (const [role, filePath, schemaVersion] of optionalArtifacts) {
    if (!filePath) continue;
    const result = await describeArtifact({
      role,
      path: filePath,
      expectedSchemaVersion: schemaVersion,
      required: false
    });
    artifacts.push(result.artifact);
    diagnostics.push(...result.diagnostics);
  }

  if (!isContainedPath(projectRoot, projectRoot)) {
    diagnostics.push(handoffDiagnostic(
      'handoff.projectRoot.invalid',
      'block',
      'projectRoot failed containment self-check',
      { path: projectRoot }
    ));
  }
  const plan = await readJsonArtifact(planFile, 'planFile', { mustExist: true });
  if (plan?.project?.root && resolve(plan.project.root) !== resolve(projectRoot)) {
    diagnostics.push(handoffDiagnostic(
      'handoff.projectRoot.mismatch',
      'block',
      'Supplied projectRoot does not match integration plan project root',
      { planProjectRoot: resolve(plan.project.root), projectRoot }
    ));
  }

  return {
    planFile,
    packDir,
    projectRoot,
    plan,
    qualityReport: await safeOptionalJson(options.qualityReportFile, 'qualityReportFile', diagnostics, 'quality-report'),
    qualityRepairPlan: await safeOptionalJson(options.qualityRepairPlanFile, 'qualityRepairPlanFile', diagnostics, 'quality-repair-plan'),
    artifacts,
    diagnostics
  };
}
