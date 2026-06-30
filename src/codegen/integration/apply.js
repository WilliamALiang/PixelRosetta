import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

import { assertInsideProject, validateIntegrationPlan } from './validate.js';

export const APPLY_REPORT_SCHEMA_VERSION = 'pixelrosetta.apply-report.v1';

function assertInsideRoot(rootDir, relativePath, label) {
  const root = resolve(rootDir);
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error(`path escapes ${label}: ${relativePath}`);
  }
  return target;
}

function supportedWriteAction(action) {
  return action?.supported === true &&
    ['create-generated-file', 'update-generated-file', 'shared-style-override'].includes(action.kind) &&
    action.operation === 'write-file' &&
    typeof action.contentFile === 'string' &&
    action.contentFile.length > 0;
}

async function writeApplyReport(outDir, report) {
  if (!outDir) {
    return null;
  }
  await mkdir(outDir, { recursive: true });
  const reportPath = join(outDir, 'pixelrosetta.apply-report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return reportPath;
}

export async function applyIntegrationPlan({
  planFile,
  projectRoot,
  acceptedActionIds = [],
  dryRun = false,
  outDir = null
} = {}) {
  if (!planFile || !projectRoot) {
    throw new Error('applyIntegrationPlan requires planFile and projectRoot');
  }

  const resolvedPlanFile = resolve(planFile);
  const planDir = dirname(resolvedPlanFile);
  const plan = JSON.parse(await readFile(resolvedPlanFile, 'utf8'));
  const validation = await validateIntegrationPlan({
    plan,
    projectRoot,
    acceptedActionIds,
    mode: 'apply'
  });

  if (validation.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`Integration plan validation failed: ${validation.diagnostics.map((item) => item.code).join(', ')}`);
  }

  const applied = [];
  const skipped = [];

  for (const action of plan.actions ?? []) {
    if (!supportedWriteAction(action)) {
      skipped.push({ actionId: action.id, reason: 'unsupported', kind: action.kind });
      continue;
    }

    const target = assertInsideProject(projectRoot, action.targetPath);
    const contentPath = assertInsideRoot(planDir, action.contentFile, 'planDir');
    const content = await readFile(contentPath, 'utf8');
    const bytes = Buffer.byteLength(content);

    if (dryRun) {
      skipped.push({ actionId: action.id, reason: 'dry-run', path: target, bytes });
      continue;
    }

    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
    applied.push({ actionId: action.id, path: target, bytes });
  }

  const report = {
    schemaVersion: APPLY_REPORT_SCHEMA_VERSION,
    status: validation.status === 'warn' || skipped.some((item) => item.reason === 'unsupported') ? 'warn' : 'pass',
    dryRun,
    applied,
    skipped,
    diagnostics: validation.diagnostics,
    touchedFiles: applied.map((item) => item.path)
  };
  const reportPath = await writeApplyReport(outDir, report);

  return reportPath ? { ...report, reportPath } : report;
}
