import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertIntentLabel, assertSafeAssetPath, assertSafeCssValue, assertSafeImport } from '../src/codegen/security.js';

test('production codegen rejects active URLs traversal imports and breakouts', () => {
  for (const path of ['../secret', 'assets/../secret', 'javascript:alert(1)', 'data:text/html,x']) assert.throws(() => assertSafeAssetPath(path), /Unsafe generated asset path/);
  for (const value of ['url(javascript:alert(1))', '</style><script>x</script>', 'red;}body{']) assert.throws(() => assertSafeCssValue(value), /active URL|breakout/);
  assert.throws(() => assertSafeImport({ source: 'evil-package', name: 'x', as: 'X' }), /Unsafe generated import/);
  assert.throws(() => assertIntentLabel('evil'), /Unsupported generated event/);
});
