#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

import { buildVisualEvidence } from '../src/codegen/handoff/visual-evidence.js';
import { createReviewReport } from '../src/codegen/review/report.js';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const serverPath = join(repoRoot, 'src/mcp/server.js');
const fixturePath = join(repoRoot, 'fixtures/normalized/home.json');
export const requiredIntegrationPackArtifacts = [
  'pixelrosetta.integration-plan.json',
  'component-map.generated.json',
  'adapter-lock.generated.json',
  'integration-validation-report.json'
];

function startServer() {
  const server = spawn(process.execPath, [serverPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  server.stdout.setEncoding('utf8');
  server.stderr.setEncoding('utf8');
  return server;
}

function createJsonRpcClient(server) {
  let nextId = 1;
  let buffer = '';
  const pending = new Map();

  server.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) {
        continue;
      }
      const message = JSON.parse(line);
      const request = pending.get(message.id);
      if (!request) {
        continue;
      }
      pending.delete(message.id);
      clearTimeout(request.timeout);
      if (message.error) {
        request.reject(new Error(message.error.message));
      } else {
        request.resolve(message.result);
      }
    }
  });

  function request(method, params = {}) {
    const id = nextId;
    nextId += 1;
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}`));
      }, 15000);
      pending.set(id, { resolve, reject, timeout });
    });
  }

  function notify(method, params = {}) {
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  return { request, notify };
}

const crcTable = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const name = Buffer.from(type);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  name.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return chunk;
}

function rgbaPng(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const scanlines = [];
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width * 4;
    scanlines.push(Buffer.from([0]), Buffer.from(pixels.slice(rowStart, rowStart + width * 4)));
  }

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(scanlines))),
    pngChunk('IEND')
  ]);
}

async function writeFallbackPngs(outDir) {
  const actualPath = join(outDir, 'fallback-actual.png');
  const expectedPath = join(outDir, 'fallback-expected.png');
  const png = rgbaPng(1, 1, [0, 0, 0, 255]);
  await writeFile(actualPath, png);
  await writeFile(expectedPath, png);
  return { actualPath, expectedPath, source: 'synthetic-browser-unavailable' };
}

async function createSmokeVueProject(projectRoot) {
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }), 'utf8');
  await writeFile(
    join(projectRoot, 'src/main.ts'),
    "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n",
    'utf8'
  );
  await writeFile(join(projectRoot, 'src/styles/vant.css'), ':root { --van-primary-color: #1989fa; }\n', 'utf8');
  await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ type?: "primary" | "default"; disabled?: boolean }>();',
    '</script>',
    '<template><button><slot /></button></template>'
  ].join('\n'), 'utf8');
}

function verifyArtifacts(files = [], requiredArtifacts = [], label) {
  const paths = files.map((file) => file.path);
  for (const artifact of requiredArtifacts) {
    if (!paths.some((path) => path.endsWith(artifact))) {
      throw new Error(`${label} missing artifact: ${artifact}`);
    }
  }
  return paths.filter((path) => requiredArtifacts.some((artifact) => path.endsWith(artifact)));
}

async function readNonEmptyJson(filePath, label) {
  let content;
  try {
    content = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new Error(`${label} missing artifact on disk: ${filePath} (${error.code ?? error.message})`);
  }
  if (content.trim().length === 0) {
    throw new Error(`${label} artifact is empty: ${filePath}`);
  }
  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`${label} artifact is not valid JSON: ${filePath} (${error.message})`);
  }
}

function assertArtifactShape(condition, label, artifact, detail) {
  if (!condition) {
    throw new Error(`${label} invalid ${artifact}: ${detail}`);
  }
}

export async function verifyIntegrationPackArtifacts({
  files = [],
  outDir,
  requiredArtifacts = requiredIntegrationPackArtifacts,
  label = 'Vue integration pack smoke'
} = {}) {
  if (!outDir) {
    throw new Error(`${label} requires outDir`);
  }

  const returnedArtifacts = verifyArtifacts(files, requiredArtifacts, `${label} MCP result`);
  const diskArtifacts = [];

  for (const artifact of requiredArtifacts) {
    const expectedPath = join(outDir, artifact);
    if (!returnedArtifacts.some((path) => resolve(path) === resolve(expectedPath))) {
      throw new Error(`${label} MCP result path mismatch for ${artifact}: expected ${expectedPath}`);
    }
    diskArtifacts.push(expectedPath);
  }

  const plan = await readNonEmptyJson(join(outDir, 'pixelrosetta.integration-plan.json'), label);
  assertArtifactShape(Array.isArray(plan.actions), label, 'pixelrosetta.integration-plan.json', 'missing actions array');
  assertArtifactShape(Array.isArray(plan.files), label, 'pixelrosetta.integration-plan.json', 'missing files array');
  assertArtifactShape(Array.isArray(plan.diagnostics), label, 'pixelrosetta.integration-plan.json', 'missing diagnostics array');

  const componentMap = await readNonEmptyJson(join(outDir, 'component-map.generated.json'), label);
  assertArtifactShape(Array.isArray(componentMap.entries), label, 'component-map.generated.json', 'missing entries array');

  const adapterLock = await readNonEmptyJson(join(outDir, 'adapter-lock.generated.json'), label);
  assertArtifactShape(Array.isArray(adapterLock.adapters), label, 'adapter-lock.generated.json', 'missing adapters array');
  assertArtifactShape(typeof adapterLock.runtime === 'string' && adapterLock.runtime.length > 0, label, 'adapter-lock.generated.json', 'missing runtime');

  const validationReport = await readNonEmptyJson(join(outDir, 'integration-validation-report.json'), label);
  assertArtifactShape(typeof validationReport.status === 'string' && validationReport.status.length > 0, label, 'integration-validation-report.json', 'missing status');
  assertArtifactShape(Array.isArray(validationReport.diagnostics), label, 'integration-validation-report.json', 'missing diagnostics array');

  return {
    returnedArtifacts,
    diskArtifacts,
    plan,
    componentMap,
    adapterLock,
    validationReport
  };
}

function compactDiagnostics(diagnostics = []) {
  return diagnostics.map((diagnostic) => ({
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message
  }));
}

function createSmokeComponentMapSuggestion(componentMap, adapterLock) {
  const entry = componentMap?.entries?.[0];
  if (!entry?.signature) {
    return null;
  }
  const adapterIds = new Set((adapterLock?.adapters ?? []).map((adapter) => adapter.id));
  const targetLibrary = adapterIds.has('vant')
    ? 'vant'
    : (adapterIds.has('ant-design-vue') ? 'ant-design-vue' : null);
  if (!targetLibrary) {
    return null;
  }
  const targetComponent = targetLibrary === 'vant' ? 'VanButton' : 'AButton';
  return {
    id: 'smoke.component-remap.1',
    kind: 'component-remap',
    risk: 'low',
    requiresAcceptance: true,
    evidence: ['smoke.component-map.generated'],
    proposedChange: {
      match: {
        entryIndex: 0,
        role: entry.signature.role,
        intent: entry.signature.intent,
        visualBucket: entry.signature.visualBucket,
        library: entry.binding?.library,
        component: entry.binding?.component
      },
      binding: {
        library: targetLibrary,
        component: targetComponent,
        props: entry.binding.props ?? {},
        slots: entry.binding.slots ?? { default: 'text' },
        stylePolicy: entry.binding.stylePolicy ?? {
          themeFirst: true,
          allowSharedOverride: true,
          allowComponentOverride: false
        }
      }
    }
  };
}

function createSmokeProjectIntegrationSuggestions() {
  return [
    {
      id: 'smoke.style-entry-import.1',
      kind: 'style-entry-import',
      risk: 'low',
      requiresAcceptance: true,
      evidence: ['smoke.project-integration'],
      proposedChange: {
        targetPath: 'src/main.ts',
        importSource: './styles/pixelrosetta-theme.css'
      }
    },
    {
      id: 'smoke.theme-token-adjustment.1',
      kind: 'theme-token-adjustment',
      risk: 'low',
      requiresAcceptance: true,
      evidence: ['smoke.theme-delta'],
      proposedChange: {
        cssVariables: {
          '--van-primary-color': '#1677ff'
        }
      }
    }
  ];
}

async function stopServer(server) {
  if (server.exitCode !== null) {
    return;
  }
  server.kill();
  await Promise.race([
    once(server, 'exit'),
    new Promise((resolve) => setTimeout(resolve, 1000))
  ]);
}

async function main() {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-agent-smoke-'));
  const previewDir = join(outDir, 'preview');
  const screenshotDir = join(outDir, 'screenshot');
  const diffDir = join(outDir, 'diff');
  const codegenDir = join(outDir, 'react');
  const integrationPackDir = join(outDir, 'vue-integration-pack');
  const qualityDir = join(outDir, 'quality');
  const handoffDir = join(outDir, 'handoff');
  const reviewDir = join(outDir, 'review');
  const guardedRepairDir = join(outDir, 'guarded-repair');
  const guardedApplyDir = join(outDir, 'guarded-apply');
  const integrationProjectRoot = join(outDir, 'vue-project');
  await Promise.all([
    previewDir,
    screenshotDir,
    diffDir,
    codegenDir,
    integrationPackDir,
    qualityDir,
    handoffDir,
    reviewDir,
    guardedRepairDir,
    guardedApplyDir
  ].map((dir) => mkdir(dir, { recursive: true })));
  await createSmokeVueProject(integrationProjectRoot);

  const server = startServer();
  const stderr = [];
  server.stderr.on('data', (chunk) => stderr.push(chunk));

  try {
    const client = createJsonRpcClient(server);
    const initialized = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'pixelrosetta-smoke-agent', version: '0.0.0' }
    });
    client.notify('notifications/initialized');

    const tools = await client.request('tools/list');
    const preview = await client.request('tools/call', {
      name: 'render_ui_preview',
      arguments: { designFile: fixturePath, profile: 'default', outDir: previewDir }
    });
    const screenshot = await client.request('tools/call', {
      name: 'render_ui_screenshot',
      arguments: {
        previewPath: preview.structuredContent.previewPath,
        outDir: screenshotDir,
        viewport: { width: 390, height: 844 }
      }
    });

    // v3 EN: Keep the smoke test usable in browserless agent sandboxes.
    // v3 中文：在无浏览器的 agent 沙箱中，smoke 测试仍要可运行并保留诊断。
    const comparisonInput = screenshot.structuredContent.diagnostics.length === 0
      ? {
          actualPath: screenshot.structuredContent.screenshotPath,
          expectedPath: screenshot.structuredContent.screenshotPath,
          source: 'rendered-screenshot'
        }
      : await writeFallbackPngs(outDir);

    const diff = await client.request('tools/call', {
      name: 'compare_ui_preview',
      arguments: {
        actualPath: comparisonInput.actualPath,
        expectedPath: comparisonInput.expectedPath,
        outDir: diffDir,
        threshold: 0.01
      }
    });
    const diffReportPath = join(diffDir, 'pixelrosetta.diff-report.json');
    await writeFile(diffReportPath, `${JSON.stringify(diff.structuredContent, null, 2)}\n`, 'utf8');
    const visualEvidence = await buildVisualEvidence({
      expectedScreenshot: comparisonInput.expectedPath,
      actualScreenshot: comparisonInput.actualPath,
      diffReportFile: diffReportPath,
      diffImageFile: diff.structuredContent.diffImagePath,
      outDir: handoffDir
    });
    const codegen = await client.request('tools/call', {
      name: 'generate_ui_code',
      arguments: { designFile: fixturePath, profile: 'default', target: 'react', outDir: codegenDir }
    });
    const integrationPack = await client.request('tools/call', {
      name: 'convert_design_to_code',
      arguments: {
        designFile: fixturePath,
        target: 'vue',
        vueProfile: 'component',
        projectRoot: integrationProjectRoot,
        integrationPack: true,
        outDir: integrationPackDir
      }
    });
    const verifiedIntegrationArtifacts = await verifyIntegrationPackArtifacts({
      files: integrationPack.structuredContent.codegen.files,
      outDir: integrationPackDir,
      requiredArtifacts: requiredIntegrationPackArtifacts,
      label: 'Vue integration pack smoke'
    });
    const quality = await client.request('tools/call', {
      name: 'evaluate_integration_quality',
      arguments: {
        planFile: join(integrationPackDir, 'pixelrosetta.integration-plan.json'),
        projectRoot: integrationProjectRoot,
        pageSpecFile: preview.structuredContent.pageSpecPath,
        visualEvidenceFile: visualEvidence.evidenceFile,
        expectedScreenshot: comparisonInput.expectedPath,
        actualScreenshot: comparisonInput.actualPath,
        outDir: qualityDir
      }
    });
    const qualityReportPath = join(qualityDir, 'pixelrosetta.quality-report.json');
    const qualityRepairPlanPath = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
    const qualityReport = await readNonEmptyJson(qualityReportPath, 'Quality gate smoke');
    let qualityRepairPlan = await readNonEmptyJson(qualityRepairPlanPath, 'Quality gate smoke');
    if (qualityReport.schemaVersion !== 'pixelrosetta.quality-report.v1') {
      throw new Error('quality smoke did not write a v7 quality report');
    }
    if (qualityRepairPlan.schemaVersion !== 'pixelrosetta.quality-repair-plan.v1') {
      throw new Error('quality smoke did not write a v7 repair plan');
    }
    const componentMapSuggestion = createSmokeComponentMapSuggestion(
      verifiedIntegrationArtifacts.componentMap,
      verifiedIntegrationArtifacts.adapterLock
    );
    const projectIntegrationSuggestions = createSmokeProjectIntegrationSuggestions();
    if (componentMapSuggestion || projectIntegrationSuggestions.length > 0) {
      qualityRepairPlan = {
        ...qualityRepairPlan,
        suggestions: [
          ...(qualityRepairPlan.suggestions ?? []),
          ...(componentMapSuggestion ? [componentMapSuggestion] : []),
          ...projectIntegrationSuggestions
        ]
      };
      await writeFile(qualityRepairPlanPath, `${JSON.stringify(qualityRepairPlan, null, 2)}\n`, 'utf8');
    }
    const handoff = await client.request('tools/call', {
      name: 'create_agent_handoff',
      arguments: {
        planFile: join(integrationPackDir, 'pixelrosetta.integration-plan.json'),
        projectRoot: integrationProjectRoot,
        qualityReportFile: qualityReportPath,
        qualityRepairPlanFile: qualityRepairPlanPath,
        pageSpecFile: preview.structuredContent.pageSpecPath,
        visualEvidenceFile: visualEvidence.evidenceFile,
        expectedScreenshot: comparisonInput.expectedPath,
        actualScreenshot: comparisonInput.actualPath,
        diffReportFile: diffReportPath,
        diffImageFile: diff.structuredContent.diffImagePath,
        outDir: handoffDir
      }
    });
    const handoffPath = join(handoffDir, 'pixelrosetta.agent-handoff.json');
    const handoffArtifact = await readNonEmptyJson(handoffPath, 'Agent handoff smoke');
    if (handoffArtifact.schemaVersion !== 'pixelrosetta.agent-handoff.v1') {
      throw new Error('handoff smoke did not write a v8 agent handoff');
    }
    if (handoffArtifact.workflowSummary?.schemaVersion !== 'pixelrosetta.workflow-summary.v1') {
      throw new Error('handoff smoke did not write a v10.4 workflow summary');
    }
    const reviewReport = await createReviewReport({
      outDir: reviewDir,
      handoffFile: handoffPath,
      qualityReportFile: qualityReportPath,
      componentMapFile: join(integrationPackDir, 'component-map.generated.json'),
      responsiveLayoutFile: join(integrationPackDir, 'generation-report.json')
    });
    const reviewHtml = await readFile(reviewReport.reportFile, 'utf8');
    if (!reviewHtml.includes('PixelRosetta Review Report')) {
      throw new Error('review report smoke did not write review HTML');
    }
    const guardedHandoffPath = componentMapSuggestion
      ? join(handoffDir, 'pixelrosetta.agent-handoff.guard-ready.json')
      : handoff.structuredContent.handoffFile;
    if (componentMapSuggestion) {
      await writeFile(guardedHandoffPath, `${JSON.stringify({
        schemaVersion: 'pixelrosetta.agent-handoff.v1',
        status: 'ready',
        project: {
          root: integrationProjectRoot,
          fingerprint: verifiedIntegrationArtifacts.componentMap.projectFingerprint ?? 'smoke-project'
        },
        readiness: { blocking: [], warnings: [], nextActions: [] },
        diagnostics: []
      }, null, 2)}\n`, 'utf8');
    }
    const guardedRepair = await client.request('tools/call', {
      name: 'create_guarded_repair_plan',
      arguments: {
        handoffFile: guardedHandoffPath,
        qualityRepairPlanFile: qualityRepairPlanPath,
        projectRoot: integrationProjectRoot,
        componentMapFile: join(integrationPackDir, 'component-map.generated.json'),
        adapterLockFile: join(integrationPackDir, 'adapter-lock.generated.json'),
        integrationPlanFile: join(integrationPackDir, 'pixelrosetta.integration-plan.json'),
        projectContextFile: join(integrationPackDir, 'project-context-report.json'),
        themeDeltaReportFile: join(integrationPackDir, 'theme-delta-report.json'),
        outDir: guardedRepairDir
      }
    });
    const guardedRepairPlanPath = join(guardedRepairDir, 'pixelrosetta.guarded-repair-plan.json');
    const guardedRepairPlan = await readNonEmptyJson(guardedRepairPlanPath, 'Guarded repair smoke');
    if (guardedRepairPlan.schemaVersion !== 'pixelrosetta.guarded-repair-plan.v1') {
      throw new Error('guarded repair smoke did not write a v9.1 guarded repair plan');
    }
    const acceptedRepairIds = (guardedRepairPlan.actions ?? [])
      .filter((action) => action.supported === true)
      .map((action) => action.id);
    const guardedApply = await client.request('tools/call', {
      name: 'apply_guarded_repair',
      arguments: {
        guardedRepairPlanFile: guardedRepairPlanPath,
        projectRoot: integrationProjectRoot,
        acceptedRepairIds,
        integrationPackDir,
        dryRun: true,
        outDir: guardedApplyDir
      }
    });

    process.stdout.write(`${JSON.stringify({
      ok: true,
      outDir,
      server: initialized.serverInfo,
      tools: tools.tools.map((tool) => tool.name),
      previewPath: preview.structuredContent.previewPath,
      screenshot: {
        screenshotPath: screenshot.structuredContent.screenshotPath,
        viewport: screenshot.structuredContent.viewport,
        diagnostics: compactDiagnostics(screenshot.structuredContent.diagnostics)
      },
      comparisonSource: comparisonInput.source,
      diff: {
        valid: diff.structuredContent.valid,
        diffReportPath,
        changedPixels: diff.structuredContent.changedPixels,
        analysis: diff.structuredContent.analysis
      },
      visualEvidence: {
        status: visualEvidence.status,
        evidenceFile: visualEvidence.evidenceFile,
        degraded: visualEvidence.degraded
      },
      codegen: {
        target: codegen.structuredContent.target,
        files: codegen.structuredContent.files
      },
      integrationPack: {
        target: integrationPack.structuredContent.codegen.target,
        files: integrationPack.structuredContent.codegen.files,
        verifiedArtifacts: verifiedIntegrationArtifacts.returnedArtifacts,
        verifiedDiskArtifacts: verifiedIntegrationArtifacts.diskArtifacts,
        verificationSummary: {
          planActions: verifiedIntegrationArtifacts.plan.actions.length,
          componentMapEntries: verifiedIntegrationArtifacts.componentMap.entries.length,
          rankingEvidence: verifiedIntegrationArtifacts.componentMap.entries.filter((entry) => (
            entry.ranking?.scoreBreakdown
          )).length,
          styleStrategyReport: integrationPack.structuredContent.codegen.files.some((file) => (
            file.path.endsWith('style-strategy-report.json')
          )),
          adapterLockAdapters: verifiedIntegrationArtifacts.adapterLock.adapters.length,
          validationStatus: verifiedIntegrationArtifacts.validationReport.status,
          validationDiagnostics: verifiedIntegrationArtifacts.validationReport.diagnostics.length
        }
      },
      qualityGate: {
        status: quality.structuredContent.status,
        score: quality.structuredContent.score,
        verifiedQualityArtifacts: [qualityReportPath, qualityRepairPlanPath],
        highFidelity: {
          score: quality.structuredContent.dimensions.highFidelity?.score ?? null,
          degraded: quality.structuredContent.dimensions.highFidelity?.degraded ?? null,
          regions: quality.structuredContent.dimensions.highFidelity?.regions?.length ?? 0,
          diagnostics: compactDiagnostics(
            quality.structuredContent.dimensions.highFidelity?.diagnostics ?? []
          ),
          visualRegionDrift: (
            quality.structuredContent.dimensions.highFidelity?.diagnostics ?? []
          ).filter((diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift').length
        }
      },
      agentHandoff: {
        status: handoff.structuredContent.status,
        handoffFile: handoff.structuredContent.handoffFile,
        visualEvidenceFile: handoff.structuredContent.visualEvidenceFile,
        workflowSummary: {
          status: handoffArtifact.workflowSummary.status,
          safeNextSteps: handoffArtifact.workflowSummary.safeNextSteps.length,
          componentLibraries: handoffArtifact.workflowSummary.componentLibraries.examples
        }
      },
      reviewReport: {
        reportFile: reviewReport.reportFile,
        qualityStatus: reviewReport.sections.quality.qualityStatus,
        responsiveStrategy: reviewReport.sections.responsiveLayout.strategy
      },
      guardedRepair: {
        status: guardedRepair.structuredContent.status,
        planFile: guardedRepair.structuredContent.planFile,
        acceptedRepairIds,
        componentMapRepairIds: acceptedRepairIds.filter((repairId) => repairId.startsWith('repair.component-map.')),
        projectIntegrationRepairIds: acceptedRepairIds.filter((repairId) => repairId.startsWith('repair.project-integration.')),
        dryRunStatus: guardedApply.structuredContent.status
      }
    }, null, 2)}\n`);
  } finally {
    await stopServer(server);
  }

  const stderrOutput = stderr.join('');
  if (stderrOutput) {
    throw new Error(stderrOutput);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
    process.exitCode = 1;
  });
}
