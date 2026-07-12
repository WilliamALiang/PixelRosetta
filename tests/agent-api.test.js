import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import * as agentApi from 'pixelrosetta/agent-api';

test('agent API package export exposes stable schema versions and helpers', () => {
  assert.equal(agentApi.AGENT_API_SCHEMA_VERSION, 'pixelrosetta.agent-api.v1');
  assert.equal(agentApi.BENCHMARK_REPORT_SCHEMA_VERSION, 'pixelrosetta.benchmark-report.v1');
  assert.equal(agentApi.ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION, 'pixelrosetta.adapter-conformance.v1');
  assert.equal(agentApi.RESPONSIVE_LAYOUT_SCHEMA_VERSION, 'pixelrosetta.responsive-layout.v1');
  assert.equal(agentApi.RESPONSIVE_CSS_REPORT_SCHEMA_VERSION, 'pixelrosetta.responsive-css.v1');
  assert.equal(agentApi.REVIEW_REPORT_SCHEMA_VERSION, 'pixelrosetta.review-report.v1');
  assert.equal(agentApi.FEEDBACK_MEMORY_SCHEMA_VERSION, 'pixelrosetta.feedback-memory.v1');
  assert.equal(agentApi.THEME_COMPILER_REPORT_SCHEMA_VERSION, 'pixelrosetta.theme-compiler.v1');
  assert.equal(agentApi.AGENT_DECISION_CONTRACT_VERSION, 'pixelrosetta.composition-agent-decision.v1');
  assert.equal(agentApi.SEMANTIC_TAGGING_SCHEMA_VERSION, 'pixelrosetta.semantic-tagging.v1');
  assert.equal(typeof agentApi.evaluateBenchmarkGates, 'function');
  assert.equal(typeof agentApi.runAdapterConformance, 'function');
  assert.equal(typeof agentApi.inferPageResponsiveLayout, 'function');
  assert.equal(typeof agentApi.createReviewReport, 'function');
  assert.equal(typeof agentApi.summarizeFeedbackMemory, 'function');
  assert.equal(typeof agentApi.compileThemeStrategy, 'function');
  assert.equal(typeof agentApi.validateCompositionAgentDecisionPatch, 'function');
  assert.equal(typeof agentApi.createSemanticTaggingRequest, 'function');
  assert.equal(typeof agentApi.createNativeEvidencePack, 'function');
  assert.equal(typeof agentApi.validateNativeEvidencePack, 'function');
  assert.equal(typeof agentApi.createSemanticTaggingRequestFromDesign, 'function');
  assert.equal(typeof agentApi.validateSemanticTaggingPatch, 'function');
  assert.equal(typeof agentApi.applySemanticTagsToPageSpec, 'function');
  assert.equal(typeof agentApi.runSemanticTaggingLoop, 'function');
  assert.equal(typeof agentApi.summarizeSemanticTaggingCoverage, 'function');
  assert.equal(agentApi.PRODUCTION_REQUEST_SCHEMA_VERSION, 'pixelrosetta.production-request.v1');
  assert.equal(typeof agentApi.verifyProductionRequest, 'function');
  assert.equal(typeof agentApi.inspectProductionReadiness, 'function');
  assert.equal(typeof agentApi.deliverUiPackage, 'function');
  assert.equal(typeof agentApi.resumeDeliveryJob, 'function');
  assert.equal(typeof agentApi.generateUiPackage, 'function');
  assert.equal(typeof agentApi.createIntegrationPlan, 'function');
  assert.equal(typeof agentApi.verifyUiPackage, 'function');
  assert.equal('assembleDeliveryManifest' in agentApi, false);
  assert.equal('sealUiDeliveryPackage' in agentApi, false);
});

test('agent API helpers return JSON-serializable local reports', () => {
  const gateReport = agentApi.evaluateBenchmarkGates({
    summary: { averageScore: 0.9, failCount: 0, diagnosticCount: 0 },
    thresholds: { minAverageScore: 0.8, maxFailCount: 0, maxDiagnosticCount: 2 }
  });
  assert.equal(gateReport.status, 'pass');

  const conformanceReport = agentApi.runAdapterConformance({ adapters: [] });
  assert.equal(conformanceReport.schemaVersion, agentApi.ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION);
  assert.equal(conformanceReport.summary.adapterCount, 0);

  const responsiveReport = agentApi.inferPageResponsiveLayout({
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      children: []
    }
  });
  const cssReport = agentApi.buildResponsiveCss({ responsiveLayout: responsiveReport });
  assert.equal(responsiveReport.schemaVersion, agentApi.RESPONSIVE_LAYOUT_SCHEMA_VERSION);
  assert.equal(cssReport.schemaVersion, agentApi.RESPONSIVE_CSS_REPORT_SCHEMA_VERSION);

  const feedbackSummary = agentApi.summarizeFeedbackMemory({
    projects: [{ projectFingerprint: 'project-a', records: [{ id: 'feedback.a', status: 'approved' }] }]
  });
  assert.equal(feedbackSummary.recordCount, 1);

  const themeReport = agentApi.compileThemeStrategy({
    themeResults: {
      vant: {
        themeSource: { projectConfig: true },
        themeDelta: { primaryColor: { strategy: 'css-variable', target: '#1677ff' } }
      }
    }
  });
  assert.equal(themeReport.schemaVersion, agentApi.THEME_COMPILER_REPORT_SCHEMA_VERSION);

  const semanticRequest = agentApi.createSemanticTaggingRequest({
    metadata: { page: { id: 'page-a', name: 'Page A' } },
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Page A',
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      children: []
    }
  });
  assert.equal(semanticRequest.schemaVersion, agentApi.SEMANTIC_TAGGING_SCHEMA_VERSION);

  assert.doesNotThrow(() => JSON.stringify({
    gateReport,
    conformanceReport,
    responsiveReport,
    cssReport,
    feedbackSummary,
    themeReport,
    semanticRequest
  }));
});

test('README and public types document the v12.7 agent API export', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /pixelrosetta\/agent-api/);
  assert.match(readme, /createSemanticTaggingRequestFromDesign/);
  assert.match(readme, /semantic-request-design/);
  assert.match(readme, /AGENT_API_SCHEMA_VERSION/);
  assert.match(readme, /validateCompositionAgentDecisionPatch/);
  assert.match(types, /AGENT_API_SCHEMA_VERSION/);
  assert.match(types, /AGENT_DECISION_CONTRACT_VERSION/);
  assert.match(types, /runAdapterConformance/);
  assert.match(types, /validateCompositionAgentDecisionPatch/);
  assert.match(types, /compileThemeStrategy/);
  assert.match(types, /SEMANTIC_TAGGING_SCHEMA_VERSION/);
  assert.match(types, /createSemanticTaggingRequest/);
  assert.match(types, /createSemanticTaggingRequestFromDesign/);
  assert.match(types, /CreateSemanticTaggingRequestFromDesignResult/);
  assert.match(types, /validateSemanticTaggingPatch/);
  assert.match(types, /applySemanticTagsToPageSpec/);
  assert.match(types, /runSemanticTaggingLoop/);
  assert.match(types, /summarizeSemanticTaggingCoverage/);
});
