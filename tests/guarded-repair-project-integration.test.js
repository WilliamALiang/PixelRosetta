import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS,
  GUARDED_REPAIR_STYLE_ENTRY_IMPORTS,
  GUARDED_REPAIR_THEME_TARGET_PATH,
  assertAllowedSideEffectImport,
  assertAllowedStyleEntryPath,
  buildThemeCss,
  insertSideEffectImport,
  isProjectIntegrationSuggestionKind
} from '../src/codegen/guarded-repair/project-integration.js';

test('project integration helper exposes v9.3 allowlists', () => {
  assert.equal(GUARDED_REPAIR_THEME_TARGET_PATH, 'src/styles/pixelrosetta-theme.css');
  assert.deepEqual(GUARDED_REPAIR_STYLE_ENTRY_IMPORTS, ['./styles/pixelrosetta-overrides.css', './styles/pixelrosetta-theme.css']);
  assert.deepEqual(GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS, ['ant-design-vue/dist/reset.css', 'vant/lib/index.css']);
  assert.equal(isProjectIntegrationSuggestionKind('style-entry-import'), true);
  assert.equal(isProjectIntegrationSuggestionKind('theme-token-adjustment'), true);
  assert.equal(isProjectIntegrationSuggestionKind('library-style-import'), true);
  assert.equal(isProjectIntegrationSuggestionKind('component-remap'), false);
  assert.equal(assertAllowedStyleEntryPath('src/main.ts'), 'src/main.ts');
  assert.throws(() => assertAllowedStyleEntryPath('src/App.vue'), /not allowlisted/i);
  assert.equal(assertAllowedSideEffectImport('vant/lib/index.css'), 'vant/lib/index.css');
  assert.throws(() => assertAllowedSideEffectImport('https://example.com/style.css'), /not allowlisted/i);
});

test('project integration helper inserts side-effect imports once', () => {
  const source = [
    "import { createApp } from 'vue';",
    "import App from './App.vue';",
    '',
    'createApp(App).mount("#app");',
    ''
  ].join('\n');
  const first = insertSideEffectImport(source, './styles/pixelrosetta-theme.css');
  assert.equal(first.changed, true);
  assert.equal(first.diagnostics.length, 0);
  assert.match(first.code, /import '\.\/styles\/pixelrosetta-theme\.css';/);

  const second = insertSideEffectImport(first.code, './styles/pixelrosetta-theme.css');
  assert.equal(second.changed, false);
  assert.equal(second.code, first.code);
});

test('project integration helper builds safe theme css variables', () => {
  const result = buildThemeCss({
    '--van-primary-color': '#1677ff',
    '--van-button-default-height': '32px'
  });
  assert.equal(result.diagnostics.length, 0);
  assert.match(result.content, /:root \{/);
  assert.match(result.content, /--van-primary-color: #1677ff;/);

  const unsafe = buildThemeCss({ '--x': 'url(javascript:alert(1))' });
  assert.ok(unsafe.diagnostics.some((diagnostic) => diagnostic.severity === 'block'));
});
