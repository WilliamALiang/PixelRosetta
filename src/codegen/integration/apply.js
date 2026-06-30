import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { validateIntegrationPlan } from './validate.js';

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

async function pathInfo(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function assertExistingPathDoesNotUseSymlink(rootDir, relativePath, label) {
  const lexicalRoot = resolve(rootDir);
  const target = assertInsideRoot(lexicalRoot, relativePath, label);
  await realpath(lexicalRoot);

  const segments = relative(lexicalRoot, target).split(sep).filter(Boolean);
  let current = lexicalRoot;
  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      break;
    }
    if (info.isSymbolicLink()) {
      throw new Error(`${label} uses symlink: ${relativePath}`);
    }
    if (index < segments.length - 1 && !info.isDirectory()) {
      throw new Error(`${label} parent is not a directory: ${relativePath}`);
    }
  }

  return target;
}

async function prepareApplyableAction(planDir, projectRoot, action) {
  const target = await assertExistingPathDoesNotUseSymlink(projectRoot, action.targetPath, 'target');
  const contentPath = await assertExistingPathDoesNotUseSymlink(planDir, action.contentFile, 'contentFile');
  const content = await readFile(contentPath, 'utf8');
  return {
    actionId: action.id,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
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
  const prepared = [];

  for (const action of plan.actions ?? []) {
    if (!supportedWriteAction(action)) {
      skipped.push({ actionId: action.id, reason: 'unsupported', kind: action.kind });
      continue;
    }
    try {
      prepared.push(await prepareApplyableAction(planDir, projectRoot, action));
    } catch (error) {
      throw new Error(`Integration plan apply preflight failed: ${error.message}`);
    }
  }

  for (const item of prepared) {
    if (dryRun) {
      skipped.push({ actionId: item.actionId, reason: 'dry-run', path: item.target, bytes: item.bytes });
      continue;
    }

    await mkdir(dirname(item.target), { recursive: true });
    await writeFile(item.target, item.content, 'utf8');
    applied.push({ actionId: item.actionId, path: item.target, bytes: item.bytes });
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
