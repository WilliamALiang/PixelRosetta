import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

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

async function assertSuppliedAbsolutePathDoesNotUseSymlink(
  filePath,
  label,
  { mustExist = true, leafType = null, allowMissingTail = false } = {}
) {
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;
  let missingLeaf = false;

  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (!allowMissingTail) {
        throw new Error(`${label} does not exist: ${filePath}`);
      }
      missingLeaf = index === segments.length - 1;
      break;
    }
    if (info.isSymbolicLink()) {
      throw new Error(`${label} uses symlink: ${filePath}`);
    }
    if (index < segments.length - 1 && !info.isDirectory()) {
      throw new Error(`${label} parent is not a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'directory' && !info.isDirectory()) {
      throw new Error(`${label} must be a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'file' && !info.isFile()) {
      throw new Error(`${label} must be a file: ${filePath}`);
    }
  }

  if (!allowMissingTail && mustExist && missingLeaf) {
    throw new Error(`${label} does not exist: ${filePath}`);
  }

  return absolutePath;
}

async function assertRelativePathDoesNotUseSymlink(rootDir, relativePath, label, { mustExistLeaf, leafType, allowMissingTail } = {}) {
  const lexicalRoot = resolve(rootDir);
  const target = assertInsideRoot(lexicalRoot, relativePath, label);
  return assertSuppliedAbsolutePathDoesNotUseSymlink(target, label, {
    mustExist: mustExistLeaf !== false,
    leafType,
    allowMissingTail: Boolean(allowMissingTail)
  });
}

async function prepareApplyableAction(planDir, projectRoot, action) {
  const target = await assertRelativePathDoesNotUseSymlink(projectRoot, action.targetPath, 'target', {
    mustExistLeaf: false,
    allowMissingTail: true
  });
  const contentPath = await assertRelativePathDoesNotUseSymlink(planDir, action.contentFile, 'contentFile', {
    mustExistLeaf: true,
    leafType: 'file',
    allowMissingTail: false
  });
  const content = await readFile(contentPath, 'utf8');
  return {
    actionId: action.id,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
}

async function prepareApplyReportPath(outDir) {
  const resolvedOutDir = resolve(outDir);
  await assertSuppliedAbsolutePathDoesNotUseSymlink(resolvedOutDir, 'outDir', {
    mustExist: false,
    leafType: 'directory',
    allowMissingTail: true
  });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertSuppliedAbsolutePathDoesNotUseSymlink(resolvedOutDir, 'outDir', {
    mustExist: true,
    leafType: 'directory'
  });

  const reportPath = join(resolvedOutDir, 'pixelrosetta.apply-report.json');
  const info = await pathInfo(reportPath);
  if (info?.isSymbolicLink()) {
    throw new Error(`apply report uses symlink: ${reportPath}`);
  }
  if (info && !info.isFile()) {
    throw new Error(`apply report path is not a file: ${reportPath}`);
  }

  return reportPath;
}

async function writeApplyReport(reportPath, report) {
  if (!reportPath) {
    return null;
  }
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
  await assertSuppliedAbsolutePathDoesNotUseSymlink(resolvedPlanFile, 'planFile', {
    mustExist: true,
    leafType: 'file',
  });
  const planDir = dirname(resolvedPlanFile);
  await assertSuppliedAbsolutePathDoesNotUseSymlink(planDir, 'planDir', {
    mustExist: true,
    leafType: 'directory'
  });
  await assertSuppliedAbsolutePathDoesNotUseSymlink(projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory',
  });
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
  const accepted = new Set(acceptedActionIds);

  for (const action of plan.actions ?? []) {
    if (!supportedWriteAction(action)) {
      skipped.push({ actionId: action.id, reason: 'unsupported', kind: action.kind });
      continue;
    }
    if (!accepted.has(action.id)) {
      throw new Error(`Integration plan validation failed: integration.actionNotAccepted (${action.id})`);
    }
    try {
      prepared.push(await prepareApplyableAction(planDir, projectRoot, action));
    } catch (error) {
      throw new Error(`Integration plan apply preflight failed: ${error.message}`);
    }
  }
  let reportPath = null;
  if (outDir) {
    try {
      reportPath = await prepareApplyReportPath(outDir);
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
  const writtenReportPath = await writeApplyReport(reportPath, report);

  return writtenReportPath ? { ...report, reportPath: writtenReportPath } : report;
}
