import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { applyHtmlRepairPlan as defaultApplyHtmlRepairPlan } from './apply-html.js';
import { createRepairPlan as defaultCreateRepairPlan } from './plan.js';
import { compareScreenshots as defaultCompareScreenshots } from '../visual/diff.js';
import { capturePreviewScreenshot as defaultCapturePreviewScreenshot } from '../visual/screenshot.js';

const defaultViewport = { width: 390, height: 844 };

function compactDiagnostics(diagnostics = []) {
  return diagnostics.map((diagnostic) => ({
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message
  }));
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function statusForFinal(iterations, blockedDiagnostics) {
  if (blockedDiagnostics.length > 0) {
    return 'blocked';
  }
  if (iterations.at(-1)?.valid && iterations.length === 1) {
    return 'passed';
  }
  if (iterations.at(-1)?.valid) {
    return 'repaired';
  }
  return 'failed';
}

export async function runHtmlRepairLoop(input, dependencies = {}) {
  // v4 EN: The production loop is bounded and evidence-driven; every iteration writes artifacts.
  // v4 中文：生产修复循环有明确上限，并以证据为驱动；每一轮都会写出产物。
  const capturePreviewScreenshot = dependencies.capturePreviewScreenshot ?? defaultCapturePreviewScreenshot;
  const compareScreenshots = dependencies.compareScreenshots ?? defaultCompareScreenshots;
  const createRepairPlan = dependencies.createRepairPlan ?? defaultCreateRepairPlan;
  const applyHtmlRepairPlan = dependencies.applyHtmlRepairPlan ?? defaultApplyHtmlRepairPlan;
  const maxIterations = Number(input.maxIterations ?? 3);
  const maxPatchesPerIteration = Number(input.maxPatchesPerIteration ?? 5);
  const viewport = input.viewport ?? defaultViewport;
  const threshold = Number(input.threshold ?? 0.01);
  const iterations = [];
  const diagnostics = [];

  await mkdir(input.outDir, { recursive: true });

  for (let index = 1; index <= maxIterations; index += 1) {
    const iterationDir = join(input.outDir, `iteration-${index}`);
    const screenshotDir = join(iterationDir, 'screenshot');
    const diffDir = join(iterationDir, 'diff');
    const repairDir = join(iterationDir, 'repair');
    await Promise.all([screenshotDir, diffDir, repairDir].map((dir) => mkdir(dir, { recursive: true })));

    const screenshot = await capturePreviewScreenshot({
      previewPath: join(input.generatedDir, 'index.html'),
      outDir: screenshotDir,
      viewport
    });
    const screenshotDiagnostics = compactDiagnostics(screenshot.diagnostics);
    if (screenshotDiagnostics.length > 0) {
      diagnostics.push(...screenshotDiagnostics);
      iterations.push({
        index,
        screenshotPath: screenshot.screenshotPath,
        valid: false,
        changedRatio: null,
        diagnostics: screenshotDiagnostics
      });
      break;
    }

    const diffReport = await compareScreenshots({
      actualPath: screenshot.screenshotPath,
      expectedPath: input.expectedPath,
      outDir: diffDir,
      threshold
    });
    const diffReportPath = join(diffDir, 'report.json');
    await writeJson(diffReportPath, diffReport);

    const iteration = {
      index,
      screenshotPath: screenshot.screenshotPath,
      diffReportPath,
      valid: diffReport.valid,
      changedRatio: diffReport.changedRatio,
      diagnostics: compactDiagnostics(diffReport.diagnostics)
    };
    iterations.push(iteration);

    if (diffReport.valid) {
      break;
    }

    const repairPlan = await createRepairPlan({
      pageSpec: input.pageSpec,
      diffReport,
      outDir: repairDir
    });
    iteration.repairPlanPath = repairPlan.planPath ?? join(repairDir, 'repair-plan.json');
    const repairReport = await applyHtmlRepairPlan({
      generatedDir: input.generatedDir,
      repairPlan,
      maxPatches: maxPatchesPerIteration
    });
    iteration.repairReportPath = repairReport.reportPath;
    if ((repairReport.applied ?? []).length === 0) {
      diagnostics.push({
        code: 'repairLoop.noPatchesApplied',
        severity: 'warning',
        message: 'Repair loop stopped because no patches were applied.'
      });
      break;
    }
  }

  const result = {
    status: statusForFinal(iterations, diagnostics.filter((diagnostic) => diagnostic.code.startsWith('visual.'))),
    iterations,
    diagnostics
  };
  await writeJson(join(input.outDir, 'repair-loop-report.json'), result);
  return result;
}
