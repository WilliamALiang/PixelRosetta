import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { prepareArtifactOutDir, writeJsonArtifact } from '../codegen/artifacts.js';
import { generateVueUi as defaultGenerateVueUi } from '../codegen/vue.js';

export const PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION = 'pixelrosetta.project-compatibility.v1';

const requiredIntegrationArtifacts = [
  'App.vue',
  'generation-report.json',
  'component-bindings-report.json',
  'theme-compiler-report.json',
  'pixelrosetta.integration-plan.json',
  'component-map.generated.json',
  'adapter-lock.generated.json',
  'integration-validation-report.json'
];

function safeCaseId(id) {
  const value = String(id ?? '').trim();
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value)) {
    throw new Error(`Invalid project compatibility case id: ${value}`);
  }
  return value;
}

async function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function compactDiagnostics(...sources) {
  return sources
    .flatMap((source) => source?.diagnostics ?? [])
    .map((entry) => ({
      code: entry.code,
      severity: entry.severity,
      message: entry.message
    }));
}

function selectedLibraries(bindingReport) {
  return [...new Set((bindingReport?.decisions ?? [])
    .map((decision) => decision.selected?.library)
    .filter(Boolean))]
    .sort();
}

function artifactSummary(files = []) {
  const paths = files.map((file) => file.path);
  const missing = requiredIntegrationArtifacts.filter((artifact) => (
    !paths.some((filePath) => filePath.endsWith(artifact))
  ));
  return {
    required: requiredIntegrationArtifacts,
    missing,
    presentCount: requiredIntegrationArtifacts.length - missing.length,
    totalCount: files.length
  };
}

async function runCase({ pageSpec, matrixOutDir, entry, generateVueUi }) {
  const id = safeCaseId(entry.id);
  const caseOutDir = join(matrixOutDir, id);
  await mkdir(caseOutDir, { recursive: true });
  const result = await generateVueUi(pageSpec, {
    outDir: caseOutDir,
    profile: 'component',
    projectRoot: entry.projectRoot,
    componentBindingConfig: entry.componentBindingConfig,
    integrationPack: entry.integrationPack ?? true,
    responsiveCss: entry.responsiveCss ?? true
  });
  const generationReport = await readJsonIfPresent(join(caseOutDir, 'generation-report.json'));
  const bindingReport = await readJsonIfPresent(join(caseOutDir, 'component-bindings-report.json'));
  const themeCompilerReport = await readJsonIfPresent(join(caseOutDir, 'theme-compiler-report.json'));
  const integrationValidationReport = await readJsonIfPresent(join(caseOutDir, 'integration-validation-report.json'));
  const artifacts = artifactSummary(result.files);
  const diagnostics = compactDiagnostics(generationReport, bindingReport, themeCompilerReport, integrationValidationReport);
  const validationStatus = integrationValidationReport?.status ?? 'missing';
  const status = artifacts.missing.length === 0 && validationStatus === 'pass' ? 'pass' : 'fail';
  return {
    id,
    name: entry.name ?? id,
    status,
    outDir: caseOutDir,
    projectRoot: entry.projectRoot,
    validationStatus,
    artifacts,
    selectedLibraries: selectedLibraries(bindingReport),
    bindingDecisionCount: bindingReport?.decisions?.length ?? 0,
    themeCompilerEntryCount: themeCompilerReport?.summary?.totalEntries ?? 0,
    diagnosticCount: diagnostics.length,
    diagnostics
  };
}

export async function runVueProjectCompatibilityMatrix({
  pageSpec,
  cases = [],
  outDir,
  generateVueUi = defaultGenerateVueUi
} = {}) {
  if (!pageSpec) {
    throw new Error('runVueProjectCompatibilityMatrix requires pageSpec');
  }
  if (!outDir) {
    throw new Error('runVueProjectCompatibilityMatrix requires outDir');
  }
  if (!Array.isArray(cases) || cases.length === 0) {
    throw new Error('runVueProjectCompatibilityMatrix requires non-empty cases');
  }
  const matrixOutDir = await prepareArtifactOutDir(outDir, 'outDir');
  const caseReports = [];
  for (const entry of cases) {
    caseReports.push(await runCase({ pageSpec, matrixOutDir, entry, generateVueUi }));
  }
  const diagnostics = caseReports.flatMap((entry) => entry.diagnostics.map((diagnostic) => ({
    ...diagnostic,
    caseId: entry.id
  })));
  const report = {
    schemaVersion: PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION,
    status: caseReports.every((entry) => entry.status === 'pass') ? 'pass' : 'fail',
    summary: {
      caseCount: caseReports.length,
      passCount: caseReports.filter((entry) => entry.status === 'pass').length,
      failCount: caseReports.filter((entry) => entry.status === 'fail').length,
      diagnosticCount: diagnostics.length
    },
    cases: caseReports,
    diagnostics
  };
  const reportFile = await writeJsonArtifact(join(matrixOutDir, 'pixelrosetta.project-compatibility-report.json'), report);
  return { ...report, reportFile };
}
