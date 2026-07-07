import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  THEME_COMPILER_REPORT_SCHEMA_VERSION,
  compileThemeStrategy
} from '../src/codegen/binding/theme-compiler.js';

test('compileThemeStrategy classifies project theme entries before overrides', () => {
  const report = compileThemeStrategy({
    themeResults: {
      vant: {
        themeSource: { projectConfig: 'src/styles/vant.css' },
        themeDelta: {
          primaryColor: {
            current: '#1989fa',
            target: '#2563eb',
            strategy: 'css-var',
            variable: '--van-primary-color'
          }
        },
        remainingDeltas: []
      }
    },
    sharedOverridesPlan: {
      patches: [{
        id: 'override-van-button',
        library: 'vant',
        component: 'VanButton',
        selector: '.pr-bind-van-button',
        properties: { width: '168px' },
        reasons: ['stylePolicy.allowSharedOverride']
      }],
      rejected: []
    }
  });

  assert.equal(report.schemaVersion, THEME_COMPILER_REPORT_SCHEMA_VERSION);
  assert.deepEqual(report.entries.map((entry) => entry.strategy), ['project-theme', 'shared-override']);
  assert.equal(report.entries[0].path, '--van-primary-color');
  assert.equal(report.summary.projectThemeCount, 1);
  assert.equal(report.summary.sharedOverrideCount, 1);
});

test('compileThemeStrategy classifies official theme entries without project theme', () => {
  const report = compileThemeStrategy({
    themeResults: {
      'ant-design-vue': {
        themeSource: { projectConfig: null },
        themeDelta: {
          controlHeight: {
            current: 32,
            target: 28,
            strategy: 'theme-token',
            path: 'theme.token.controlHeight'
          }
        },
        remainingDeltas: []
      }
    }
  });

  assert.equal(report.entries[0].strategy, 'official-theme');
  assert.equal(report.entries[0].operation, 'theme-token');
  assert.equal(report.summary.officialThemeCount, 1);
});

test('compileThemeStrategy classifies unsupported and rejected styles as component fallback', () => {
  const report = compileThemeStrategy({
    themeResults: {
      vant: {
        themeSource: { projectConfig: 'src/styles/vant.css' },
        themeDelta: {},
        remainingDeltas: [{
          property: 'unsupportedPaddingInline',
          current: undefined,
          target: 12,
          reason: 'No theme capability configured in adapter v1'
        }]
      }
    },
    sharedOverridesPlan: {
      patches: [],
      rejected: [{
        component: 'VanButton',
        property: 'internal-padding',
        reason: 'Deep selectors are disabled by default'
      }]
    }
  });

  assert.equal(report.summary.componentLocalFallbackCount, 2);
  assert.ok(report.entries.every((entry) => entry.strategy === 'component-local-fallback'));
});

