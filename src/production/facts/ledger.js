import { hashJson } from '../../codegen/artifacts.js';
import { createProductionDiagnostic } from '../diagnostics.js';
import { SKETCH_FACT_REGISTRY } from './registry.js';
import { scanSketchSourceFacts } from './scan-source.js';

export const SKETCH_FACT_LEDGER_SCHEMA_VERSION = 'pixelrosetta.sketch-fact-ledger.v1';
const STATUSES = new Set(['exact','native-asset','semantic-equivalent','out-of-scope','unsupported']);
const unique = (values = []) => [...new Set(values.filter(Boolean))].sort();
const slug = (value) => String(value ?? 'root').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'') || 'root';

export function normalizedProductionSelection(selection = {}) {
  return { artboardIds: unique(selection.artboardIds ?? []) };
}

export function hashProductionPageSpec(pageSpec) {
  const { productionBinding: _ignored, ...content } = pageSpec ?? {};
  return hashJson(content);
}
function block(code, message, fact = null) { return createProductionDiagnostic({ code, severity:'block', owner: code === 'production.fact.compilerDecisionMissing' ? 'compiler' : 'importer', retryable:false, message, sourceLayerIds: fact?.sourceLayerIds ?? [], evidenceRefs: fact?.evidenceRefs ?? [], remediation:{ action: code === 'production.fact.compilerDecisionMissing' ? 'revise-agent-decision' : 'replace-unsupported-source-fact', requiredInputs:[message] } }); }
function summary(facts) { return { required:facts.filter((item)=>item.productionImpact==='required').length, exact:facts.filter((item)=>item.status==='exact').length, nativeAsset:facts.filter((item)=>item.status==='native-asset').length, semanticEquivalent:facts.filter((item)=>item.status==='semantic-equivalent').length, outOfScope:facts.filter((item)=>item.status==='out-of-scope').length, unsupported:facts.filter((item)=>item.status==='unsupported').length }; }
function nativeAsset(observation, evidence) { if (evidence?.status !== 'pass') return null; return (evidence.assets ?? []).find((asset) => observation.sourceLayerIds.every((id) => asset.coveredSourceIds?.includes(id)) && /^sha256:[a-f0-9]{64}$/.test(asset.sha256 ?? '')) ?? null; }
function resolve(observation, evidence) { if (observation.statusHint === 'unsupported') return { status:'unsupported' }; if (observation.productionImpact === 'informational' || observation.statusHint === 'out-of-scope') return { status:'out-of-scope' }; const asset = nativeAsset(observation,evidence); if (asset && observation.nativeAssetEligibility !== 'never') return { status:'native-asset', asset }; if (observation.statusHint === 'semantic-equivalent' && observation.vueRepresentations.includes('semantic-dom')) return { status:'semantic-equivalent' }; if (observation.nativeAssetEligibility === 'required') return { status:'unsupported' }; return observation.pageSpecRepresentation ? { status:'exact' } : { status:'unsupported' }; }

export function buildSketchFactLedger({ design, registry = SKETCH_FACT_REGISTRY, evidenceValidation = null, selection = {}, scanResult = null } = {}) {
  const scanned = scanResult ?? scanSketchSourceFacts({ design, registry, selection });
  const unsupported = scanned.unsupportedFacts.map((item) => ({ registryEntryId:null, sourceLayerIds:item.sourceLayerIds, category:item.category, sourceKind:item.sourceKind, targetKind:null, productionImpact:item.productionImpact, sourcePath:item.evidenceRefs[0], evidenceRefs:item.evidenceRefs, statusHint:'unsupported', pageSpecRepresentation:null, vueRepresentations:[], nativeAssetEligibility:'never', parsed:{ reason:item.reason } }));
  const seen = new Set(); const facts = [...scanned.observations,...unsupported].sort((a,b)=>a.sourcePath.localeCompare(b.sourcePath)||a.category.localeCompare(b.category)).map((observation) => { const resolved = resolve(observation,evidenceValidation); const base = `fact-${slug(observation.sourceLayerIds[0])}-${slug(observation.category)}`; const id = seen.has(base) ? `${base}-${hashJson({ path:observation.sourcePath,category:observation.category }).slice(7,15)}` : base; seen.add(id); const nativeRef = resolved.asset ? `native-evidence://${resolved.asset.relativePath}#${resolved.asset.sha256}` : null; return { id, sourceLayerIds:unique(observation.sourceLayerIds), category:observation.category, sourceKind:observation.sourceKind, targetKind:resolved.status==='native-asset'?'native-asset':observation.targetKind, status:resolved.status, productionImpact:observation.productionImpact, sourcePath:observation.sourcePath, evidenceRefs:unique([...observation.evidenceRefs,nativeRef]), diagnosticRefs:[] }; }).sort((a,b)=>a.id.localeCompare(b.id));
  const incomplete = design.compatibility?.status !== 'supported' || facts.some((fact)=>fact.productionImpact==='required'&&fact.status==='unsupported') || (scanned.diagnostics ?? []).some((item)=>item.severity==='block'||item.severity==='error');
  return { schemaVersion:SKETCH_FACT_LEDGER_SCHEMA_VERSION, status:incomplete?'incomplete':'complete', source:{ designSha256:design.source?.digest ?? null, sketchFormat:structuredClone(design.sketchFormat), compatibilityEvidenceRefs:unique([design.compatibility?.release?.evidenceIndexHash&&`sketch-matrix-index://${design.compatibility.release.evidenceIndexHash}`,design.compatibility?.release?.corpusEvidenceHash&&`sketch-corpus-evidence://${design.compatibility.release.corpusEvidenceHash}`,design.compatibility?.release?.macosEvidenceHash&&`sketch-macos-evidence://${design.compatibility.release.macosEvidenceHash}`]), coverage:{ visibleLayerIds:unique(scanned.coverage.visibleLayerIds), enabledStyleRefs:unique(scanned.coverage.enabledStyleRefs), pageSpecSourceIds:unique(scanned.coverage.pageSpecSourceIds) } }, selection:{ artboardIds:unique(selection.artboardIds ?? []) }, facts, summary:summary(facts), diagnosticIds:unique((scanned.diagnostics ?? []).map(({id})=>id) ) };
}

export function validateSketchFactLedger(ledger, { design } = {}) {
  const diagnostics = [];
  if (!ledger || ledger.schemaVersion !== SKETCH_FACT_LEDGER_SCHEMA_VERSION || !Array.isArray(ledger.facts)) return { valid:false, diagnostics:[block('production.fact.ledgerInvalid','Sketch Fact Ledger is malformed.')] };
  if (ledger.status !== 'complete') diagnostics.push(block('production.fact.ledgerIncomplete','Fact Ledger coverage is incomplete.'));
  const ids = new Set(); for (const fact of ledger.facts) { if (!fact.id || ids.has(fact.id) || !STATUSES.has(fact.status) || !Array.isArray(fact.evidenceRefs) || new Set(fact.evidenceRefs).size !== fact.evidenceRefs.length) diagnostics.push(block('production.fact.factInvalid',`Fact ${fact.id ?? '<missing>'} is malformed.`,fact)); ids.add(fact.id); if (fact.status==='native-asset'&&!fact.evidenceRefs.some((ref)=>/#sha256:[a-f0-9]{64}$/.test(ref))) diagnostics.push(block('production.fact.assetChecksumMissing',`Native fact ${fact.id} lacks checksum evidence.`,fact)); }
  if (JSON.stringify(ledger.summary)!==JSON.stringify(summary(ledger.facts))) diagnostics.push(block('production.fact.summaryMismatch','Ledger summary does not match facts.'));
  if (design?.source?.digest && ledger.source?.designSha256 !== design.source.digest) diagnostics.push(block('production.fact.designHashMismatch','Ledger design hash differs from parsed design.'));
  diagnostics.sort((a,b)=>a.code.localeCompare(b.code)||a.id.localeCompare(b.id)); return { valid:diagnostics.length===0, diagnostics };
}

export function verifyCompilerDecisionCoverage({ ledger, decisions = [] } = {}) {
  const required = (ledger?.facts ?? []).filter((fact)=>fact.productionImpact==='required'); const uncovered = required.filter((fact)=>!decisions.some((decision)=>decision.factIds?.includes(fact.id)&&((decision.evidenceRefs?.length??0)>0||(decision.diagnosticRefs?.length??0)>0)));
  return { status:uncovered.length?'blocked':'pass', uncoveredFactIds:uncovered.map(({id})=>id).sort(), diagnostics:uncovered.map((fact)=>block('production.fact.compilerDecisionMissing',`Required fact ${fact.id} has no source-linked compiler decision.`,fact)) };
}

export function capabilitiesFromFactLedger(ledger, { adapter = 'html', profile = 'default' } = {}) {
  const required = (ledger?.facts ?? []).filter((fact) => fact.productionImpact === 'required');
  const complete = (prefix) => { const family = required.filter((fact) => fact.category.startsWith(prefix)); return family.length > 0 && family.every((fact) => fact.status !== 'unsupported'); };
  return { rawGeometryComplete: complete('shape.') && complete('layer.') && complete('mask.'), textStylesComplete: complete('typography.'), assetsExported: complete('asset.'), layoutFactsComplete: complete('layout.'), factLedgerComplete: ledger?.status === 'complete' && (ledger.source?.compatibilityEvidenceRefs?.length ?? 0) > 0 && (ledger.diagnosticIds?.length ?? 0) === 0 && required.length > 0 && required.every((fact) => fact.status !== 'unsupported'), componentMappingRun: true, adapter, profile };
}
