import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  REVIEW_REPORT_SCHEMA_VERSION,
  createReviewReport
} from '../src/codegen/review/report.js';

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}

test('createReviewReport writes escaped human review HTML from quality and handoff artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-review-report-'));
  const handoffFile = await writeJson(join(outDir, 'pixelrosetta.agent-handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    workflowSummary: {
      schemaVersion: 'pixelrosetta.workflow-summary.v1',
      status: 'needs-review',
      componentLibraries: {
        mode: 'multi-library',
        configField: 'componentLibraries',
        examples: ['ant-design-vue', 'vant']
      },
      safeNextSteps: [
        { id: 'safe.create-guarded-repair-plan', title: 'Review <script>alert(1)</script>' },
        { id: 'safe.apply-guarded-repair-dry-run', title: 'Dry run accepted actions' }
      ]
    }
  });
  const qualityReportFile = await writeJson(join(outDir, 'pixelrosetta.quality-report.json'), {
    schemaVersion: 'pixelrosetta.quality-report.v1',
    status: 'warn',
    score: 0.81,
    threshold: 0.9,
    diagnostics: [
      { code: 'quality.component.slotMissing', severity: 'warn', message: 'Needs <script>alert(1)</script>' }
    ]
  });
  const componentMapFile = await writeJson(join(outDir, 'component-map.generated.json'), {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [
      { binding: { library: 'ant-design-vue', component: 'AButton' }, ranking: { scoreBreakdown: { role: 0.92 } } },
      { binding: { library: 'vant', component: 'VanButton' } }
    ]
  });
  const responsiveLayoutFile = await writeJson(join(outDir, 'generation-report.json'), {
    responsiveLayout: {
      schemaVersion: 'pixelrosetta.responsive-layout.v1',
      root: { strategy: 'flex-column', confidence: 0.92, diagnostics: [], children: [] },
      summary: {
        flexRowCount: 0,
        flexColumnCount: 1,
        constrainedAbsoluteCount: 0,
        absoluteCount: 0,
        diagnosticCount: 0
      }
    }
  });
  const themeCompilerFile = await writeJson(join(outDir, 'theme-compiler-report.json'), {
    schemaVersion: 'pixelrosetta.theme-compiler.v1',
    summary: {
      totalEntries: 2,
      projectThemeCount: 1,
      officialThemeCount: 0,
      sharedOverrideCount: 1,
      componentLocalFallbackCount: 0
    },
    entries: [
      { strategy: 'project-theme', library: 'vant', property: 'primaryColor' },
      { strategy: 'shared-override', library: 'vant', component: 'VanButton', property: 'width' }
    ],
    diagnostics: []
  });
  const feedbackMemoryFile = await writeJson(join(outDir, 'feedback-memory.json'), {
    schemaVersion: 'pixelrosetta.feedback-memory.v1',
    projects: [{
      projectFingerprint: 'project-a',
      records: [
        { id: 'feedback.a', kind: 'component-mapping', status: 'approved' },
        { id: 'feedback.b', kind: 'style', status: 'pending' }
      ]
    }]
  });

  const result = await createReviewReport({
    outDir,
    handoffFile,
    qualityReportFile,
    componentMapFile,
    responsiveLayoutFile,
    themeCompilerFile,
    feedbackMemoryFile
  });
  const html = await readFile(result.reportFile, 'utf8');

  assert.equal(result.schemaVersion, REVIEW_REPORT_SCHEMA_VERSION);
  assert.equal(result.sections.quality.status, 'ready');
  assert.equal(result.sections.componentMap.status, 'ready');
  assert.equal(result.sections.responsiveLayout.status, 'ready');
  assert.equal(result.sections.themeCompiler.status, 'ready');
  assert.equal(result.sections.feedback.summary.recordCount, 2);
  assert.match(html, /Quality status/);
  assert.match(html, /Review Rows/);
  assert.match(html, /section-filter/);
  assert.match(html, /severity-filter/);
  assert.match(html, /Theme Compiler/);
  assert.match(html, /Feedback Memory/);
  assert.match(html, /warn/);
  assert.match(html, /ant-design-vue/);
  assert.match(html, /vant/);
  assert.match(html, /flex-column/);
  assert.match(html, /safe\.create-guarded-repair-plan/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/i);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(html, /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci)\b/i);
});

test('createReviewReport degrades missing optional artifacts without failing report generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-review-report-missing-'));

  const result = await createReviewReport({ outDir });
  const html = await readFile(result.reportFile, 'utf8');

  assert.equal(result.schemaVersion, REVIEW_REPORT_SCHEMA_VERSION);
  assert.equal(result.sections.quality.status, 'missing');
  assert.equal(result.sections.handoff.status, 'missing');
  assert.equal(result.sections.componentMap.status, 'missing');
  assert.equal(result.sections.responsiveLayout.status, 'missing');
  assert.equal(result.sections.themeCompiler.status, 'missing');
  assert.equal(result.sections.feedback.status, 'missing');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'review.inputMissing'));
  assert.match(html, /missing/i);
});

test('public types, README, and smoke script document v11.3 review report workflow', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');

  assert.match(types, /interface CreateReviewReportOptions/);
  assert.match(types, /interface CreateReviewReportResult/);
  assert.match(types, /createReviewReport/);
  assert.match(readme, /v11\.3 Human Review Report/);
  assert.match(readme, /pixelrosetta\.review\.html/);
  assert.match(readme, /JSON artifacts remain canonical/i);
  assert.match(smoke, /createReviewReport/);
  assert.match(smoke, /reviewReport/);
});
