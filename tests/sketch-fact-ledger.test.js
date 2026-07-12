import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSketchFactLedger, hashProductionPageSpec, normalizedProductionSelection, validateSketchFactLedger, verifyCompilerDecisionCoverage } from '../src/production/facts/ledger.js';

const digest = `sha256:${'a'.repeat(64)}`;
const design = { source: { digest }, sketchFormat: { appVersion: '100.2', documentVersion: 146, compatibilityVersion: 99 }, compatibility: { status: 'supported', release: { evidenceIndexHash: digest, corpusEvidenceHash: digest, macosEvidenceHash: digest } } };
const observation = { registryEntryId: 'shape.geometry', sourceLayerIds: ['shape'], category: 'shape.geometry', sourceKind: 'shapeGroup', targetKind: 'facts.shape.geometry', productionImpact: 'required', sourcePath: '/shape/frame', evidenceRefs: ['sketch://page/shape#/frame'], statusHint: null, pageSpecRepresentation: 'layoutTree.geometry', vueRepresentations: [], nativeAssetEligibility: 'never', parsed: { value: 1 } };
const scanResult = { observations: [observation], unsupportedFacts: [], diagnostics: [], sourceIds: ['shape'], coverage: { visibleLayerIds: [], enabledStyleRefs: [], pageSpecSourceIds: [] } };

test('ledger deterministically resolves exact facts and validates closure', () => {
  const ledger = buildSketchFactLedger({ design, selection: { artboardIds: ['artboard'] }, scanResult });
  assert.equal(ledger.status, 'complete'); assert.equal(ledger.facts[0].status, 'exact'); assert.equal(validateSketchFactLedger(ledger, { design }).valid, true);
});

test('unsupported required facts make the ledger incomplete', () => {
  const ledger = buildSketchFactLedger({ design, selection: { artboardIds: ['artboard'] }, scanResult: { ...scanResult, observations: [], unsupportedFacts: [{ sourceLayerIds: ['shape'], sourceKind: 'future', category: 'unknown.class', reason: 'unsupported', productionImpact: 'required', evidenceRefs: ['sketch://page/shape#/_class'] }] } });
  assert.equal(ledger.status, 'incomplete'); assert.equal(validateSketchFactLedger(ledger).valid, false);
});

test('compiler coverage requires a source-linked decision for every required fact', () => {
  const ledger = buildSketchFactLedger({ design, selection: { artboardIds: ['artboard'] }, scanResult }); const blocked = verifyCompilerDecisionCoverage({ ledger, decisions: [] }); assert.equal(blocked.status, 'blocked');
  assert.equal(verifyCompilerDecisionCoverage({ ledger, decisions: [{ factIds: [ledger.facts[0].id], evidenceRefs: ledger.facts[0].evidenceRefs }] }).status, 'pass');
});

test('production binding hashes normalized selection and Page Spec content without self-reference', () => {
  assert.deepEqual(normalizedProductionSelection({ artboardIds: ['b', 'a', 'b'] }), { artboardIds: ['a', 'b'] });
  const pageSpec = { schemaVersion: '1.0.0', metadata: { page: { id: 'a' } } };
  const first = hashProductionPageSpec(pageSpec);
  assert.match(first, /^sha256:[a-f0-9]{64}$/);
  assert.equal(hashProductionPageSpec({ ...pageSpec, productionBinding: { pageSpecSha256: first } }), first);
});
