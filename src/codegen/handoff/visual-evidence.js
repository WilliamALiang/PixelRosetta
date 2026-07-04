import { join } from 'node:path';

import {
  assertSafePath,
  hashFile,
  isPngFile,
  prepareArtifactOutDir,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import {
  VISUAL_EVIDENCE_SCHEMA_VERSION,
  handoffDiagnostic
} from './schema.js';

function visualInputs(options) {
  return {
    expectedScreenshot: options.expectedScreenshot ?? null,
    actualScreenshot: options.actualScreenshot ?? null,
    diffReportFile: options.diffReportFile ?? null,
    diffImageFile: options.diffImageFile ?? null
  };
}

async function checkedPng(filePath, label) {
  if (!filePath) return { supplied: false, valid: false, hash: null };
  await assertSafePath(filePath, label, { mustExist: true, leafType: 'file' });
  return { supplied: true, valid: await isPngFile(filePath), hash: await hashFile(filePath) };
}

function clustersFromDiff(diffReport) {
  if (Array.isArray(diffReport?.analysis?.clusters)) return diffReport.analysis.clusters;
  if (Array.isArray(diffReport?.clusters)) return diffReport.clusters;
  return [];
}

export function visualEvidenceStatus(evidence) {
  const status = evidence?.status;
  if (status === 'available' || status === 'partial' || status === 'degraded' || status === 'invalid') {
    return status;
  }
  const fallback = Boolean(evidence?.fallback?.used);
  return fallback ? 'degraded' : 'partial';
}

export async function buildVisualEvidence(options = {}) {
  const diagnostics = [];
  const inputs = visualInputs(options);

  const expected = await checkedPng(inputs.expectedScreenshot, 'expectedScreenshot').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.screenshotMissing', 'warn', error.message, { path: inputs.expectedScreenshot }));
    return { supplied: Boolean(inputs.expectedScreenshot), valid: false, hash: null };
  });
  const actual = await checkedPng(inputs.actualScreenshot, 'actualScreenshot').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.screenshotMissing', 'warn', error.message, { path: inputs.actualScreenshot }));
    return { supplied: Boolean(inputs.actualScreenshot), valid: false, hash: null };
  });
  const diffImage = await checkedPng(inputs.diffImageFile, 'diffImageFile').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.diffImageMissing', 'warn', error.message, { path: inputs.diffImageFile }));
    return { supplied: Boolean(inputs.diffImageFile), valid: false, hash: null };
  });

  let diffReport = null;
  if (inputs.diffReportFile) {
    try {
      diffReport = await readJsonArtifact(inputs.diffReportFile, 'diffReportFile', { mustExist: true });
    } catch (error) {
      diagnostics.push(handoffDiagnostic('visual.diffReportInvalid', 'warn', error.message, { path: inputs.diffReportFile }));
    }
  }

  if ((expected.supplied && !expected.valid) || (actual.supplied && !actual.valid) || (diffImage.supplied && !diffImage.valid)) {
    diagnostics.push(handoffDiagnostic('visual.screenshotInvalid', 'warn', 'Provided visual PNG evidence failed signature validation'));
  }
  if (!expected.supplied && !actual.supplied && !diffReport) {
    diagnostics.push(handoffDiagnostic('visual.evidenceMissing', 'warn', 'No screenshot or diff evidence was supplied'));
  }

  const hasValidScreenshots = expected.valid && actual.valid;
  const hasDiff = Boolean(diffReport);
  const invalid = diagnostics.some((diagnostic) => (
    diagnostic.code === 'visual.screenshotInvalid' ||
    diagnostic.code === 'visual.diffReportInvalid'
  ));
  const status = invalid ? 'invalid' : hasValidScreenshots && hasDiff ? 'available' : hasValidScreenshots || hasDiff ? 'partial' : 'degraded';
  const invalidReason = diagnostics.find((diagnostic) => (
    diagnostic.code === 'visual.screenshotInvalid' ||
    diagnostic.code === 'visual.diffReportInvalid'
  ))?.code ?? null;
  const evidence = {
    schemaVersion: VISUAL_EVIDENCE_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    degraded: status !== 'available',
    inputs,
    hashes: {
      expectedScreenshot: expected.hash,
      actualScreenshot: actual.hash,
      diffImageFile: diffImage.hash
    },
    metrics: {
      changedPixels: diffReport?.changedPixels ?? null,
      changedRatio: diffReport?.changedRatio ?? null,
      threshold: diffReport?.threshold ?? null
    },
    clusters: clustersFromDiff(diffReport),
    fallback: {
      used: status === 'degraded',
      reason: status === 'degraded' ? 'visual.evidenceMissing' : invalidReason
    },
    diagnostics
  };

  if (options.outDir) {
    const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
    evidence.evidenceFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.visual-evidence.json'), evidence);
  }
  return evidence;
}

export async function loadVisualEvidence(filePath) {
  if (!filePath) return null;
  const evidence = await readJsonArtifact(filePath, 'visualEvidenceFile', { mustExist: true });
  if (evidence.schemaVersion !== VISUAL_EVIDENCE_SCHEMA_VERSION) {
    throw new Error('visualEvidenceFile schemaVersion must be pixelrosetta.visual-evidence.v1');
  }
  return evidence;
}
