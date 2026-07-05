import { dirname, join } from 'node:path';

import { evaluateComponentMapping } from './component-mapping.js';
import { loadQualityEvidence } from './evidence.js';
import { evaluateHighFidelity } from './high-fidelity.js';
import { evaluateProjectIntegration } from './project-integration.js';
import { buildQualityRepairPlan } from './repair-plan.js';
import {
  QUALITY_REPORT_SCHEMA_VERSION,
  aggregateQualityDimensions,
  normalizeQualityThreshold,
  prepareQualityOutDir,
  writeJsonArtifact
} from './schema.js';
import { evaluateVisualQuality } from './visual.js';

export async function evaluateIntegrationQuality(options = {}) {
  const threshold = normalizeQualityThreshold(options.threshold);
  const evidence = await loadQualityEvidence({
    planFile: options.planFile,
    projectRoot: options.projectRoot,
    pageSpecFile: options.pageSpecFile ?? null,
    visualEvidenceFile: options.visualEvidenceFile ?? null,
    expectedScreenshot: options.expectedScreenshot ?? null,
    actualScreenshot: options.actualScreenshot ?? null,
    outDir: options.planFile ? dirname(options.planFile) : null
  });
  const dimensions = {
    visual: await evaluateVisualQuality(evidence),
    componentMapping: evaluateComponentMapping(evidence),
    projectIntegration: await evaluateProjectIntegration(evidence),
    highFidelity: evaluateHighFidelity(evidence)
  };
  const aggregate = aggregateQualityDimensions(dimensions, { threshold });
  const report = {
    schemaVersion: QUALITY_REPORT_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status: aggregate.status,
    score: aggregate.score,
    threshold,
    weights: aggregate.weights,
    inputs: {
      planFile: options.planFile,
      projectRoot: options.projectRoot,
      pageSpecFile: options.pageSpecFile ?? null,
      visualEvidenceFile: options.visualEvidenceFile ?? null
    },
    dimensions,
    diagnostics: aggregate.diagnostics
  };
  const repairPlan = buildQualityRepairPlan(report);

  let reportFile = null;
  let repairPlanFile = null;
  if (options.outDir) {
    const outDir = await prepareQualityOutDir(options.outDir);
    reportFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.quality-report.json'), report);
    repairPlanFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.quality-repair-plan.json'), repairPlan);
  }

  return {
    status: report.status,
    score: report.score,
    threshold,
    dimensions,
    reportFile,
    repairPlanFile
  };
}
