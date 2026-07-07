import { readFile, realpath } from 'node:fs/promises';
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

async function safeJsonPayload(filePath, label, role) {
  try {
    const value = await readJsonArtifact(filePath, label, { mustExist: false });
    return value == null ? null : { role, value };
  } catch {
    return null;
  }
}

async function safeTextPayload(filePath, label, role) {
  try {
    const safePath = await assertSafePath(filePath, label, { mustExist: false, leafType: 'file' });
    const value = await readFile(safePath, 'utf8').catch((error) => {
      if (error?.code === 'ENOENT') return null;
      throw error;
    });
    return value == null ? null : { role, value };
  } catch {
    return null;
  }
}

async function canonicalPath(filePath) {
  if (!filePath) {
    return null;
  }
  return realpath(filePath).catch(() => resolve(filePath));
}

function expectedSchemaVersions(expectedSchemaVersion) {
  if (Array.isArray(expectedSchemaVersion)) {
    return expectedSchemaVersion;
  }
  return expectedSchemaVersion ? [expectedSchemaVersion] : [];
}

export async function describeArtifact({ role, path, required = false, expectedSchemaVersion = null }) {
  const diagnostics = [];
  const supportedSchemaVersions = expectedSchemaVersions(expectedSchemaVersion);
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
    if (supportedSchemaVersions.length > 0 && !supportedSchemaVersions.includes(schemaVersion)) {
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
  const artifactPayloads = [];

  for (const [role, fileName, schemaVersion, required] of REQUIRED_PACK_ARTIFACTS) {
    const artifactPath = role === 'integration-plan' ? planFile : join(packDir, fileName);
    const result = await describeArtifact({
      role,
      path: artifactPath,
      expectedSchemaVersion: schemaVersion,
      required
    });
    artifacts.push(result.artifact);
    diagnostics.push(...result.diagnostics);
    const payload = schemaVersion
      ? await safeJsonPayload(artifactPath, role, role)
      : await safeTextPayload(artifactPath, role, role);
    if (payload) artifactPayloads.push(payload);
  }

  const optionalArtifacts = [
    ['page-spec', options.pageSpecFile, ['pixelrosetta.page-spec.v1', '1.0.0']],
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
  if (!artifactPayloads.some((payload) => payload.role === 'integration-plan')) {
    artifactPayloads.push({ role: 'integration-plan', value: plan });
  }
  const canonicalPlanRoot = await canonicalPath(plan?.project?.root);
  const canonicalProjectRoot = await canonicalPath(projectRoot);
  if (canonicalPlanRoot && canonicalProjectRoot && canonicalPlanRoot !== canonicalProjectRoot) {
    diagnostics.push(handoffDiagnostic(
      'handoff.projectRoot.mismatch',
      'block',
      'Supplied projectRoot does not match integration plan project root',
      { planProjectRoot: resolve(plan.project.root), projectRoot }
    ));
  }

  const qualityReport = await safeOptionalJson(options.qualityReportFile, 'qualityReportFile', diagnostics, 'quality-report');
  const qualityRepairPlan = await safeOptionalJson(options.qualityRepairPlanFile, 'qualityRepairPlanFile', diagnostics, 'quality-repair-plan');
  if (qualityReport) artifactPayloads.push({ role: 'quality-report', value: qualityReport });
  if (qualityRepairPlan) artifactPayloads.push({ role: 'quality-repair-plan', value: qualityRepairPlan });

  return {
    planFile,
    packDir,
    projectRoot,
    plan,
    qualityReport,
    qualityRepairPlan,
    artifacts,
    artifactPayloads,
    diagnostics
  };
}
