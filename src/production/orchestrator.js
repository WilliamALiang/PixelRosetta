import { dirname, join } from 'node:path';
import { hashJson, prepareArtifactOutDir, readJsonArtifact } from '../codegen/artifacts.js';
import { parseDesignFile } from '../core/pipeline.js';
import { PRODUCTION_READINESS_SCHEMA_VERSION, PRODUCTION_REPORT_SCHEMA_VERSION } from './contracts.js';
import { createProductionDiagnostic } from './diagnostics.js';
import { createDeliveryJob } from './job.js';
import { publishTransition } from './job-store-core.js';
import { readDeliveryJob, writeDeliveryJob, writeProductionArtifact } from './job-store.js';
import { verifyProductionRequest } from './request.js';
import { verifySealedDeliveryCheckpoint } from './sealed-checkpoint.js';
import { validateNativeEvidencePack } from './evidence/validate-pack.js';
import { buildSketchFactLedger, validateSketchFactLedger } from './facts/ledger.js';

function context(value = {}) { const keys = Object.keys(value); if (keys.some((key) => key !== 'signal')) throw new TypeError(`Unsupported production execution context: ${keys.join(', ')}`); return value; }
const block = (code, owner, message) => createProductionDiagnostic({ code, severity: 'block', sourceLayerIds: [], evidenceRefs: [], owner, retryable: true, message, remediation: { action: code.includes('evidence') ? 'regenerate-native-evidence' : 'retry-delivery', requiredInputs: ['implemented verified production capability'] } });
function readinessBase({ status, code = null, inputHashSet = {}, policyHash = null, diagnostics = [], capabilities = {} }) { return { schemaVersion: PRODUCTION_READINESS_SCHEMA_VERSION, status, code, inputHashSet, policyHash, capabilities: { requestVerified: false, nativeEvidenceVerified: false, sketchCompatibilityVerified: false, factLedgerComplete: false, ...capabilities }, diagnostics, evidenceValidation: null, factLedger: null, unsupportedFacts: [] }; }
export async function inspectProductionReadiness(request, options = {}) {
  const { signal } = context(options);
  if (signal?.aborted) {
    const diagnostic = createProductionDiagnostic({ code: 'production.job.cancelled', severity: 'error', sourceLayerIds: [], evidenceRefs: [], owner: 'environment', retryable: false, message: 'Production delivery was cancelled.', remediation: { action: 'retry-delivery', requiredInputs: ['new delivery attempt'] } });
    return readinessBase({ status: 'error', code: diagnostic.code, inputHashSet: { request: hashJson(request) }, diagnostics: [diagnostic] });
  }
  const verified = await verifyProductionRequest(request);
  if (!verified.valid) return readinessBase({ status: 'blocked', code: verified.diagnostics[0]?.code ?? 'production.input.invalid', diagnostics: verified.diagnostics });
  try {
    const design = await parseDesignFile(verified.request.designFile, { artboardIds: verified.request.selection.artboardIds });
    let evidenceValidation = null;
    if (verified.request.nativeEvidence.mode === 'pack' && verified.request.nativeEvidence.packPath) evidenceValidation = await validateNativeEvidencePack({ designFile: verified.request.designFile, packDir: verified.request.nativeEvidence.packPath, selection: verified.request.selection, fontSources: verified.request.fontSources }, { signal });
    if (!design.sketchSource) {
      const diagnostics = [
        block('production.evidence.unverified', 'evidence-producer', 'Native Evidence Pack V2 has not been verified.'),
        block('production.fact.rawSourceUnavailable', 'importer', 'Production Fact Ledger requires retained raw Sketch source.')
      ];
      return readinessBase({
        status: 'blocked',
        code: diagnostics[0].code,
        inputHashSet: verified.inputHashSet,
        policyHash: hashJson(verified.policy),
        diagnostics,
        capabilities: { requestVerified: true }
      });
    }
    const factLedger = buildSketchFactLedger({ design, evidenceValidation, selection: verified.request.selection });
    const ledgerValidation = validateSketchFactLedger(factLedger, { design, selection: verified.request.selection });
    const unsupportedFacts = factLedger.facts.filter((fact) => fact.status === 'unsupported').map((fact) => ({ sourceLayerIds: fact.sourceLayerIds, sourceKind: fact.sourceKind, category: fact.category, reason: `Unsupported ledger fact ${fact.id}.`, productionImpact: fact.productionImpact, evidenceRefs: fact.evidenceRefs }));
    const evidenceDiagnostics = evidenceValidation?.status === 'pass'
      ? []
      : [
          block('production.evidence.unverified', 'evidence-producer', 'Native Evidence Pack V2 has not been verified.'),
          ...(evidenceValidation?.diagnostics ?? [])
        ];
    const diagnostics = [
      ...(design.compatibility?.diagnostics ?? []),
      ...evidenceDiagnostics,
      ...ledgerValidation.diagnostics
    ];
    if (!diagnostics.length) return { ...readinessBase({ status:'ready', code:null, inputHashSet:verified.inputHashSet, policyHash:hashJson(verified.policy), diagnostics:[], capabilities:{ requestVerified:true, nativeEvidenceVerified:true, sketchCompatibilityVerified:true, factLedgerComplete:true } }), evidenceValidation, factLedger, unsupportedFacts:[] };
    return { ...readinessBase({ status: 'blocked', code: diagnostics[0].code, inputHashSet: verified.inputHashSet, policyHash: hashJson(verified.policy), diagnostics, capabilities: { requestVerified: true, nativeEvidenceVerified:evidenceValidation?.status==='pass', sketchCompatibilityVerified:design.compatibility?.status==='supported', factLedgerComplete:factLedger.status==='complete' } }), evidenceValidation, factLedger, unsupportedFacts };
  } catch {
    const diagnostic = block('production.input.parseFailed', 'input', 'The verified design could not be parsed.');
    return readinessBase({ status: 'error', code: diagnostic.code, inputHashSet: verified.inputHashSet, policyHash: hashJson(verified.policy), diagnostics: [diagnostic], capabilities: { requestVerified: true } });
  }
}
function reportFor(readiness) { return { schemaVersion: PRODUCTION_REPORT_SCHEMA_VERSION, jobId: `job-${(readiness.inputHashSet.request ?? hashJson(readiness)).slice(7, 23)}`, status: readiness.status === 'blocked' ? 'blocked' : 'error', code: readiness.code, state: readiness.code === 'production.job.cancelled' ? 'cancelled' : (readiness.status === 'blocked' ? 'blocked' : 'error'), inputHashSet: readiness.inputHashSet, policyHash: readiness.policyHash, diagnostics: readiness.diagnostics, gates: {}, artifacts: [], certificates: { uiPackage: null, integration: null } }; }
export async function deliverUiPackage(request, options = {}) {
  context(options); const readiness = await inspectProductionReadiness(request, options); const report = reportFor(readiness);
  if (!request?.outDir || !report.inputHashSet.request) return { ...report, jobFile: null, reportFile: null };
  const failedJobsRoot = await prepareArtifactOutDir(join(dirname(request.outDir), 'failed-jobs'), 'failed production jobs');
  const root = await prepareArtifactOutDir(join(failedJobsRoot, report.jobId), 'failed production job'); const jobFile = join(root, 'delivery-job.json');
  const genesis = createDeliveryJob({ jobId: report.jobId, inputHashSet: report.inputHashSet, policyHash: report.policyHash ?? hashJson({ unresolved: true }), toolVersion: '15.0.0', timestamp: new Date().toISOString() });
  let job = await writeDeliveryJob(jobFile, genesis);
  const transition = { jobId: job.jobId, previousState: 'received', nextState: report.state, inputHashSet: job.inputHashSet, artifactHashSet: job.artifactHashSet, policyHash: job.policyHash, toolVersion: job.toolVersion, timestamp: new Date().toISOString(), diagnosticIds: report.diagnostics.map(({ id }) => id).filter(Boolean) };
  job = await publishTransition({ jobFile, currentJob: job, transition }); await writeProductionArtifact(jobFile, job);
  const persisted = { ...report, state: job.currentState }; const reportFile = join(root, 'production-report.json'); await writeProductionArtifact(reportFile, persisted);
  return { ...persisted, jobFile, reportFile };
}
export async function resumeDeliveryJob({ jobFile } = {}, options = {}) {
  context(options);
  try { const job = await readDeliveryJob(jobFile); if (job.currentState === 'sealed') { const sealed = await verifySealedDeliveryCheckpoint({ job, jobFile }); if (sealed.valid) return sealed.report; return { ...reportFor(readinessBase({ status: 'blocked', code: 'production.job.sealedArtifactDrift', inputHashSet: job.inputHashSet, policyHash: job.policyHash, diagnostics: sealed.diagnostics })), jobFile }; } if (['blocked', 'error', 'cancelled'].includes(job.currentState)) { const report = await readJsonArtifact(join(dirname(jobFile), 'production-report.json'), 'production report'); return { ...report, jobFile }; } const diagnostic = block('production.job.resumeEvidenceUnavailable', 'environment', 'Active checkpoint evidence is unavailable.'); return { ...reportFor(readinessBase({ status: 'error', code: diagnostic.code, diagnostics: [diagnostic] })), jobFile }; }
  catch { const diagnostic = block('production.job.resumeEvidenceUnavailable', 'environment', 'Delivery job could not be safely resumed.'); return { ...reportFor(readinessBase({ status: 'error', code: diagnostic.code, diagnostics: [diagnostic] })), jobFile: jobFile ?? null }; }
}
