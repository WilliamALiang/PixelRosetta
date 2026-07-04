import { lstat, readFile, realpath } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

import { scanVueProject } from '../binding/project-scan.js';
import { loadVisualEvidence } from '../handoff/visual-evidence.js';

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

async function allowedDarwinRootAlias(current, root, segment, index) {
  if (index !== 0 || !['tmp', 'var'].includes(segment)) {
    return null;
  }
  const aliasTarget = await realpath(current).catch(() => null);
  const expectedTarget = join(root, 'private', segment);
  return aliasTarget === expectedTarget ? aliasTarget : null;
}

async function assertPathDoesNotUseSymlink(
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
      const aliasTarget = await allowedDarwinRootAlias(current, root, segments[index], index);
      if (aliasTarget) {
        current = aliasTarget;
        continue;
      }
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

  return current;
}

async function readJsonIfExists(filePath) {
  if (!filePath) {
    return null;
  }
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function readPackArtifactJsonIfExists(packDir, fileName, label) {
  const artifactPath = await assertPathDoesNotUseSymlink(join(packDir, fileName), label, {
    mustExist: false,
    leafType: 'file',
    allowMissingTail: true
  });
  return readJsonIfExists(artifactPath);
}

function isContainedPath(parentPath, childPath) {
  return childPath === parentPath || childPath.startsWith(`${parentPath}${sep}`);
}

export async function loadQualityEvidence({
  planFile,
  projectRoot,
  pageSpecFile = null,
  visualEvidenceFile = null,
  expectedScreenshot = null,
  actualScreenshot = null,
  outDir = null
} = {}) {
  if (!planFile || !projectRoot) {
    throw new Error('loadQualityEvidence requires planFile and projectRoot');
  }

  const resolvedPlanFile = await assertPathDoesNotUseSymlink(planFile, 'planFile', {
    mustExist: true,
    leafType: 'file'
  });
  const resolvedProjectRoot = await assertPathDoesNotUseSymlink(projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  const resolvedOutDir = outDir
    ? await assertPathDoesNotUseSymlink(outDir, 'outDir', {
        mustExist: true,
        leafType: 'directory'
      })
    : null;
  const resolvedPageSpecFile = pageSpecFile
    ? await assertPathDoesNotUseSymlink(pageSpecFile, 'pageSpecFile', {
        mustExist: true,
        leafType: 'file'
      })
    : null;
  const resolvedVisualEvidenceFile = visualEvidenceFile
    ? await assertPathDoesNotUseSymlink(visualEvidenceFile, 'visualEvidenceFile', {
        mustExist: true,
        leafType: 'file'
      })
    : null;

  const packDir = dirname(resolvedPlanFile);
  if (resolvedOutDir && !isContainedPath(resolvedOutDir, resolvedPlanFile)) {
    throw new Error('planFile must be inside outDir');
  }
  if (resolvedOutDir && !isContainedPath(resolvedOutDir, packDir)) {
    throw new Error('packDir must be inside outDir');
  }
  const plan = await readJsonIfExists(resolvedPlanFile);
  const validationReport = await readPackArtifactJsonIfExists(
    packDir,
    'integration-validation-report.json',
    'integrationValidationReport'
  );
  const componentBindingsReport = await readPackArtifactJsonIfExists(
    packDir,
    'component-bindings-report.json',
    'componentBindingsReport'
  );
  const componentMap = await readPackArtifactJsonIfExists(
    packDir,
    'component-map.generated.json',
    'componentMap'
  );
  const adapterLock = await readPackArtifactJsonIfExists(
    packDir,
    'adapter-lock.generated.json',
    'adapterLock'
  );
  const themeDeltaReport = await readPackArtifactJsonIfExists(
    packDir,
    'theme-delta-report.json',
    'themeDeltaReport'
  );
  const projectContextReport = await readPackArtifactJsonIfExists(
    packDir,
    'project-context-report.json',
    'projectContextReport'
  );
  const generationReport = await readPackArtifactJsonIfExists(
    packDir,
    'generation-report.json',
    'generationReport'
  );
  const pageSpec = await readJsonIfExists(resolvedPageSpecFile);
  const visualEvidence = resolvedVisualEvidenceFile
    ? await loadVisualEvidence(resolvedVisualEvidenceFile)
    : null;
  const currentProject = await scanVueProject({ projectRoot: resolvedProjectRoot });

  return {
    planFile: resolvedPlanFile,
    packDir,
    projectRoot: resolvedProjectRoot,
    outDir: resolvedOutDir,
    pageSpecFile: resolvedPageSpecFile,
    visualEvidenceFile: resolvedVisualEvidenceFile,
    expectedScreenshot,
    actualScreenshot,
    plan,
    validationReport,
    componentBindingsReport,
    componentMap,
    adapterLock,
    themeDeltaReport,
    projectContextReport,
    generationReport,
    pageSpec,
    visualEvidence,
    currentProject
  };
}
