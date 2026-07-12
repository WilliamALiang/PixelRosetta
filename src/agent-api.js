export const AGENT_API_SCHEMA_VERSION = 'pixelrosetta.agent-api.v1';

export {
  createSemanticTaggingRequestFromDesign,
  exportPageSpec,
  exportPageSpecBatch,
  inspectDesignFile,
  parseDesignFile
} from './core/pipeline.js';

export {
  BENCHMARK_CORPUS_SCHEMA_VERSION,
  BENCHMARK_REPORT_SCHEMA_VERSION,
  loadBenchmarkCorpus,
  summarizeBenchmarkResults,
  evaluateBenchmarkGates,
  runBenchmarkCorpus
} from './evaluation/corpus.js';

export {
  PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION,
  runVueProjectCompatibilityMatrix
} from './evaluation/project-compatibility.js';

export {
  ADAPTER_SDK_V3_SCHEMA_VERSION,
  ADAPTER_REGISTRY_SUMMARY_SCHEMA_VERSION,
  normalizeAdapterToV3,
  validateAdapterV3,
  adapterRegistrySummary
} from './codegen/binding/adapter-sdk-v3.js';

export {
  ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION,
  runAdapterConformance
} from './codegen/binding/conformance.js';

export {
  ADAPTER_AUTHORING_KIT_SCHEMA_VERSION,
  createAdapterAuthoringKit
} from './codegen/binding/adapter-authoring.js';

export {
  AGENT_DECISION_CONTRACT_VERSION,
  COMPOSITION_PLAN_SCHEMA_VERSION,
  createCompositionPlan,
  validateCompositionAgentDecisionPatch
} from './codegen/binding/composition-planner.js';

export {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from './semantic/tagging.js';

export {
  runSemanticTaggingLoop,
  summarizeSemanticTaggingCoverage
} from './semantic/model-loop.js';

export {
  RESPONSIVE_LAYOUT_SCHEMA_VERSION,
  inferResponsiveLayout,
  inferPageResponsiveLayout
} from './codegen/layout/responsive.js';

export {
  RESPONSIVE_CSS_REPORT_SCHEMA_VERSION,
  buildResponsiveCss
} from './codegen/layout/responsive-css.js';

export {
  RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION,
  DEFAULT_RESPONSIVE_BREAKPOINTS,
  inferBreakpointResponsiveLayout
} from './codegen/layout/breakpoints.js';

export {
  REVIEW_REPORT_SCHEMA_VERSION,
  createReviewReport
} from './codegen/review/report.js';

export {
  REVIEW_ACTIONS_SCHEMA_VERSION,
  reviewActionsToFeedbackMemory
} from './codegen/review/actions.js';

export {
  THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION,
  createThemeGuardedRepairPlan
} from './codegen/guarded-repair/theme-suggestions.js';

export {
  FEEDBACK_MEMORY_SCHEMA_VERSION,
  normalizeFeedbackMemory,
  memoryForProject,
  mergeFeedbackMemory,
  componentMapFromFeedback,
  summarizeFeedbackMemory,
  pruneFeedbackMemory,
  mergeFeedbackMemories
} from './codegen/memory/feedback.js';

export {
  THEME_COMPILER_REPORT_SCHEMA_VERSION,
  compileThemeStrategy
} from './codegen/binding/theme-compiler.js';

export {
  AGENT_WORKFLOW_REPORT_SCHEMA_VERSION,
  runAgentWorkflow
} from './workflow/agent-workflow.js';

export {
  DELIVERY_JOB_SCHEMA_VERSION,
  DELIVERY_MANIFEST_SCHEMA_VERSION,
  PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION,
  PRODUCTION_POLICY_SCHEMA_VERSION,
  PRODUCTION_READINESS_SCHEMA_VERSION,
  PRODUCTION_REPORT_SCHEMA_VERSION,
  PRODUCTION_REQUEST_SCHEMA_VERSION,
  appendProductionJobLog,
  createProductionCleanupScope,
  deliverUiPackage,
  emitAnonymousAggregateTelemetry,
  inspectProductionReadiness,
  resumeDeliveryJob,
  validateProductionArtifact,
  validateProductionReadiness,
  verifyProductionRequest
} from './production/index.js';

export { produceNativeEvidencePack as createNativeEvidencePack } from './production/evidence/produce-pack.js';
export { validateNativeEvidencePack } from './production/evidence/validate-pack.js';
export { SKETCH_FACT_REGISTRY, SKETCH_FACT_REGISTRY_VERSION, buildSketchFactLedger, capabilitiesFromFactLedger, validateSketchFactLedger, verifyCompilerDecisionCoverage } from './production/index.js';
export { generateUiPackage } from './codegen/vue/package-compiler.js';
export { createIntegrationPlan } from './codegen/vue/integration-plan.js';
export { verifyUiPackage } from './production/verification/verify-package.js';
