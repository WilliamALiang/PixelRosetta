import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGateReport, validateGateReport } from '../src/production/gates/report.js';
import { evaluateBuildGate } from '../src/production/gates/build.js';
import { evaluateDeterminismGate } from '../src/production/gates/determinism.js';
import { evaluateVisualGate } from '../src/production/gates/visual.js';
import { evaluateResponsiveGate } from '../src/production/gates/responsive.js';
import { evaluateAccessibilityGate } from '../src/production/gates/accessibility.js';

const hash = (c) => `sha256:${c.repeat(64)}`;
test('common gate report is canonical and self-validating', () => { const report = createGateReport({ gate: 'build', status: 'pass', inputHashes: { candidate: hash('a'), policy: hash('b') }, toolVersions: { node: '22.22.1' }, thresholds: {}, metrics: { errors: 0 }, evidence: [] }); assert.equal(validateGateReport(report).valid, true); assert.match(report.reportHash, /^sha256:/); assert.equal(validateGateReport({ ...report, metrics: { errors: 1 } }).valid, false); });

test('build and determinism gates require zero failures and identical trees', () => { assert.equal(evaluateBuildGate({ compileErrors: 0, typeErrors: 0, buildErrors: 0, testFailures: 0, testSkips: 0, consoleErrors: 0, unresolvedImports: 0, missingAssets: 0 }).status, 'pass'); assert.equal(evaluateBuildGate({ compileErrors: 1 }).status, 'blocked'); assert.equal(evaluateDeterminismGate({ firstTreeHash: hash('a'), secondTreeHash: hash('a') }).status, 'pass'); assert.equal(evaluateDeterminismGate({ firstTreeHash: hash('a'), secondTreeHash: hash('b') }).status, 'blocked'); });

test('visual gate enforces every native-reference threshold', () => { const passing = { fullPageSsim: .995, criticalRegionSsim: [.99], nonAaChangedPixelRatio: .004, maxBoundaryDriftCssPx: 1, missingRegions: 0, wrongAssets: 0, emptyRasters: 0, colorProfileMismatches: 0 }; assert.equal(evaluateVisualGate(passing).status, 'pass'); assert.equal(evaluateVisualGate({ ...passing, fullPageSsim: .98 }).status, 'blocked'); assert.equal(evaluateVisualGate({ ...passing, criticalRegionSsim: [.98] }).status, 'blocked'); });

test('responsive gate requires all five viewports and clean geometry', () => { const clean = (width) => ({ width, horizontalOverflow: 0, overlaps: 0, clippedText: 0, outsideContent: 0, collapsedContainers: 0, distortedAssets: 0 }); assert.equal(evaluateResponsiveGate({ originalWidth: 390, observations: [320, 390, 768, 1024, 1440].map(clean) }).status, 'pass'); assert.equal(evaluateResponsiveGate({ originalWidth: 390, observations: [320, 390, 768, 1024].map(clean) }).status, 'blocked'); });

test('accessibility gate rejects axe, keyboard, focus, contrast, target and alt failures', () => { const clean = { axe: { critical: 0, serious: 0, moderate: 0 }, unnamedActions: 0, keyboardOrderMismatches: 0, focusVisibilityFailures: 0, focusTraps: 0, contrastFailures: 0, touchTargetFailures: 0, imageAltFailures: 0, headingLandmarkFailures: 0 }; assert.equal(evaluateAccessibilityGate(clean).status, 'pass'); assert.equal(evaluateAccessibilityGate({ ...clean, touchTargetFailures: 1 }).status, 'blocked'); });
