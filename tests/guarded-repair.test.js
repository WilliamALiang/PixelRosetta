import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GUARDED_REPAIR_ALLOWED_TARGET_PATH,
  GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
  GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  guardedRepairStatus,
  isSupportedSuggestionKind,
  repairActionId,
  validateCssPatchContent
} from '../src/codegen/guarded-repair/schema.js';

test('guarded repair schema exposes v9.1 constants and status helpers', () => {
  assert.equal(GUARDED_REPAIR_PLAN_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-plan.v1');
  assert.equal(GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-apply-report.v1');
  assert.equal(GUARDED_REPAIR_ALLOWED_TARGET_PATH, 'src/styles/pixelrosetta-overrides.css');
  assert.equal(repairActionId('shared-override-adjustment', 0), 'repair.shared-override-adjustment.1');
  assert.equal(isSupportedSuggestionKind('shared-override-adjustment'), true);
  assert.equal(isSupportedSuggestionKind('component-remap'), false);

  assert.deepEqual(
    guardedRepairDiagnostic('guardedRepair.example', 'warn', 'Example warning', { role: 'test' }),
    { code: 'guardedRepair.example', severity: 'warn', message: 'Example warning', role: 'test' }
  );
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [] }), 'clean');
  assert.equal(guardedRepairStatus({ actions: [{ supported: true }], diagnostics: [] }), 'needs-review');
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [{ severity: 'block' }] }), 'blocked');
});

test('guarded repair schema rejects unsafe target paths and CSS content', () => {
  assert.equal(
    assertAllowedRepairTargetPath('src/styles/pixelrosetta-overrides.css'),
    'src/styles/pixelrosetta-overrides.css'
  );
  assert.throws(() => assertAllowedRepairTargetPath('../src/styles/pixelrosetta-overrides.css'), /path traversal/i);
  assert.throws(() => assertAllowedRepairTargetPath('src/main.ts'), /not allowlisted/i);

  const safeDiagnostics = validateCssPatchContent([
    '.pixelrosetta-repair-button {',
    '  margin-top: 8px;',
    '  border-radius: 6px;',
    '}'
  ].join('\n'));
  assert.equal(safeDiagnostics.length, 0);

  const unsafeDiagnostics = validateCssPatchContent([
    ':deep(.ant-btn) { color: red; }',
    '@import url("https://example.com/style.css");',
    '* { box-sizing: border-box; }',
    '.x { background: url(javascript:alert(1)); }',
    '.x { content: "npm install"; }'
  ].join('\n'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.deepSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.remoteImportRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.globalSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.javascriptUrlRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.unsafeCommandTextRejected'));
});
