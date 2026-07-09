import { join } from 'node:path';

import { prepareArtifactOutDir, writeJsonArtifact } from '../codegen/artifacts.js';
import { generateVueUi as defaultGenerateVueUi } from '../codegen/vue.js';
import { createReviewReport as defaultCreateReviewReport } from '../codegen/review/report.js';
import { runSemanticTaggingLoop } from '../semantic/model-loop.js';

export const AGENT_WORKFLOW_REPORT_SCHEMA_VERSION = 'pixelrosetta.agent-workflow.v1';

function filePath(files = [], suffix) {
  return files.find((file) => file.path.endsWith(suffix))?.path ?? null;
}

function compactDiagnostic(entry = {}) {
  return {
    code: entry.code,
    severity: entry.severity,
    message: entry.message
  };
}

export async function runAgentWorkflow({
  pageSpec,
  outDir,
  projectRoot = null,
  componentBindingConfig = null,
  responsiveCss = false,
  responsiveBreakpoints = false,
  feedbackMemoryFile = null,
  semanticModelProvider = null,
  generateVueUi = defaultGenerateVueUi,
  createReviewReport = defaultCreateReviewReport
} = {}) {
  if (!pageSpec) {
    throw new Error('runAgentWorkflow requires pageSpec');
  }
  if (!outDir) {
    throw new Error('runAgentWorkflow requires outDir');
  }
  const workflowOutDir = await prepareArtifactOutDir(outDir, 'outDir');
  const vueOutDir = join(workflowOutDir, 'vue');
  const reviewOutDir = join(workflowOutDir, 'review');
  let workflowPageSpec = pageSpec;
  let semanticWorkflow = null;
  let semanticRequestFile = null;
  let semanticPatchFile = null;
  let semanticValidationFile = null;
  let semanticPageSpecFile = null;

  if (semanticModelProvider) {
    semanticWorkflow = await runSemanticTaggingLoop({
      pageSpec,
      modelProvider: semanticModelProvider
    });
    workflowPageSpec = semanticWorkflow.pageSpec;
    semanticRequestFile = await writeJsonArtifact(
      join(workflowOutDir, 'semantic-tagging-request.json'),
      semanticWorkflow.request
    );
    semanticPatchFile = await writeJsonArtifact(
      join(workflowOutDir, 'semantic-tagging-patch.json'),
      semanticWorkflow.patch
    );
    semanticValidationFile = await writeJsonArtifact(
      join(workflowOutDir, 'semantic-tagging-validation.json'),
      semanticWorkflow.validation
    );
    semanticPageSpecFile = await writeJsonArtifact(
      join(workflowOutDir, 'page-spec.semantic.json'),
      workflowPageSpec
    );
  }

  const vueResult = await generateVueUi(workflowPageSpec, {
    outDir: vueOutDir,
    profile: 'component',
    projectRoot,
    componentBindingConfig,
    integrationPack: Boolean(projectRoot),
    responsiveCss,
    responsiveBreakpoints,
    feedbackMemoryFile
  });
  const generationReportFile = filePath(vueResult.files, 'generation-report.json');
  const reviewResult = await createReviewReport({
    outDir: reviewOutDir,
    componentMapFile: filePath(vueResult.files, 'component-map.generated.json'),
    responsiveLayoutFile: generationReportFile,
    themeCompilerFile: filePath(vueResult.files, 'theme-compiler-report.json'),
    feedbackMemoryFile
  });
  const diagnostics = [
    ...(semanticWorkflow?.validation?.diagnostics ?? []).map(compactDiagnostic),
    ...(vueResult.diagnostics ?? []).map(compactDiagnostic),
    ...(reviewResult.diagnostics ?? []).map(compactDiagnostic)
  ];
  const report = {
    schemaVersion: AGENT_WORKFLOW_REPORT_SCHEMA_VERSION,
    status: diagnostics.some((entry) => entry.severity === 'error' || entry.severity === 'block') ? 'warn' : 'pass',
    outDir: workflowOutDir,
    summary: {
      vueFileCount: vueResult.files.length,
      reviewDiagnostics: reviewResult.diagnostics.length,
      generatedReviewReport: Boolean(reviewResult.reportFile),
      projectAware: Boolean(projectRoot),
      semanticTagging: semanticWorkflow
        ? {
            enabled: true,
            acceptedTagCount: semanticWorkflow.validation.acceptedTags.length,
            diagnosticCount: semanticWorkflow.validation.diagnostics.length,
            coverage: semanticWorkflow.summary
          }
        : { enabled: false, acceptedTagCount: 0, diagnosticCount: 0 }
    },
    artifacts: {
      vueOutDir,
      reviewOutDir,
      vueFiles: vueResult.files,
      generationReportFile,
      reviewReportFile: reviewResult.reportFile,
      semanticRequestFile,
      semanticPatchFile,
      semanticValidationFile,
      semanticPageSpecFile
    },
    diagnostics
  };
  const reportFile = await writeJsonArtifact(join(workflowOutDir, 'pixelrosetta.agent-workflow-report.json'), report);
  return { ...report, reportFile };
}
