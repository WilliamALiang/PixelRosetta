import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  AGENT_WORKFLOW_REPORT_SCHEMA_VERSION,
  runAgentWorkflow
} from '../src/workflow/agent-workflow.js';

async function tempDir(prefix) {
  return mkdtemp(join(tmpdir(), prefix));
}

async function createVueProject() {
  const projectRoot = await tempDir('pixelrosetta-agent-workflow-project-');
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/styles/vant.css'), ':root { --van-primary-color: #1989fa; }\n', 'utf8');
  return projectRoot;
}

function pageSpec() {
  return {
    schemaVersion: 'pixelrosetta.page-spec.v1',
    metadata: { source: { path: 'inline-agent-workflow.json' } },
    tokens: { colors: [], typography: [], spacing: [], radius: [], shadows: [], borders: [], opacity: [] },
    diagnostics: [],
    layoutTree: {
      id: 'layout-root',
      type: 'artboard',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 360, height: 240 },
      layoutHints: {
        autoLayout: {
          mode: 'stack',
          axis: 'vertical',
          spacing: 16,
          padding: { top: 24, right: 24, bottom: 24, left: 24 }
        }
      },
      children: [{
        id: 'layout-primary-button',
        type: 'group',
        name: 'Primary Button',
        sourceLayerIds: ['primary-button'],
        geometry: { x: 24, y: 24, width: 160, height: 44 },
        styles: { fills: ['#1989fa'], radius: 6 },
        children: [{
          id: 'layout-label',
          type: 'text',
          name: 'Label',
          sourceLayerIds: ['button-label'],
          geometry: { x: 48, y: 35, width: 90, height: 22 },
          text: { content: 'Continue', fontFamily: 'Inter', fontSize: 16, fontWeight: 600, lineHeight: 22 },
          styles: { fills: ['#ffffff'] },
          children: []
        }]
      }]
    }
  };
}

test('runAgentWorkflow writes Vue and review artifacts under one outDir', async () => {
  const outDir = await tempDir('pixelrosetta-agent-workflow-');
  const projectRoot = await createVueProject();
  const report = await runAgentWorkflow({
    pageSpec: pageSpec(),
    outDir,
    projectRoot,
    responsiveCss: true,
    responsiveBreakpoints: true
  });

  assert.equal(report.schemaVersion, AGENT_WORKFLOW_REPORT_SCHEMA_VERSION);
  assert.equal(report.status, 'pass');
  assert.equal(report.summary.projectAware, true);
  assert.ok(report.artifacts.vueFiles.some((file) => file.path.endsWith('App.vue')));
  assert.ok(report.artifacts.vueFiles.some((file) => file.path.endsWith('theme-compiler-report.json')));
  assert.match(report.artifacts.reviewReportFile, /pixelrosetta\.review\.html$/);
  const persisted = JSON.parse(await readFile(report.reportFile, 'utf8'));
  assert.equal(persisted.schemaVersion, AGENT_WORKFLOW_REPORT_SCHEMA_VERSION);
});

test('runAgentWorkflow can apply semantic model tags before Vue generation', async () => {
  const outDir = await tempDir('pixelrosetta-agent-workflow-semantic-');
  let generatedSpec = null;
  const report = await runAgentWorkflow({
    pageSpec: pageSpec(),
    outDir,
    semanticModelProvider: {
      async completeJson({ request }) {
        const candidate = request.candidates.find((item) => item.nodeId === 'layout-primary-button');
        return {
          schemaVersion: 'pixelrosetta.semantic-tagging.v1',
          tags: [{
            candidateId: candidate.candidateId,
            role: 'button',
            confidence: 0.94,
            outputPreference: 'component',
            evidence: ['workflow semantic model fixture']
          }]
        };
      }
    },
    async generateVueUi(spec, options) {
      generatedSpec = spec;
      await mkdir(options.outDir, { recursive: true });
      const appPath = join(options.outDir, 'App.vue');
      const generationReportPath = join(options.outDir, 'generation-report.json');
      await writeFile(appPath, '<template><button>Continue</button></template>\n', 'utf8');
      await writeFile(generationReportPath, JSON.stringify({ diagnostics: [] }), 'utf8');
      return {
        target: 'vue',
        profile: options.profile,
        files: [{ path: appPath }, { path: generationReportPath }],
        diagnostics: []
      };
    },
    async createReviewReport({ outDir: reviewOutDir }) {
      await mkdir(reviewOutDir, { recursive: true });
      const reportFile = join(reviewOutDir, 'pixelrosetta.review.html');
      await writeFile(reportFile, '<html></html>\n', 'utf8');
      return { reportFile, diagnostics: [] };
    }
  });

  assert.equal(generatedSpec.layoutTree.children[0].semanticTag.role, 'button');
  assert.equal(generatedSpec.layoutTree.children[0].semanticTag.outputPreference, 'component');
  assert.equal(report.summary.semanticTagging.acceptedTagCount, 1);
  assert.equal(report.summary.semanticTagging.diagnosticCount, 0);
  assert.equal(report.summary.semanticTagging.coverage.candidateCount > 0, true);
  assert.equal(report.summary.semanticTagging.coverage.acceptedTagCount, 1);
  assert.equal(report.summary.semanticTagging.coverage.roleCounts.button, 1);
  assert.match(report.artifacts.semanticRequestFile, /semantic-tagging-request\.json$/);
  assert.match(report.artifacts.semanticValidationFile, /semantic-tagging-validation\.json$/);
  assert.match(report.artifacts.semanticPageSpecFile, /page-spec\.semantic\.json$/);
  const semanticSpec = JSON.parse(await readFile(report.artifacts.semanticPageSpecFile, 'utf8'));
  assert.equal(semanticSpec.layoutTree.children[0].semanticTag.role, 'button');
});

test('public docs and types mention agent workflow API', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /runAgentWorkflow/);
  assert.match(readme, /pixelrosetta\.agent-workflow\.v1/);
  assert.match(readme, /semanticModelProvider/);
  assert.match(types, /AGENT_WORKFLOW_REPORT_SCHEMA_VERSION/);
  assert.match(types, /runAgentWorkflow/);
  assert.match(types, /semanticModelProvider/);
});
