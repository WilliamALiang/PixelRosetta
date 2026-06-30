import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { adapterCatalogHash, normalizeAdapterToV2, validateAdapterV2 } from '../binding/adapter-sdk-v2.js';
import { buildComponentMap } from './component-map.js';
import { validateIntegrationPlan } from './validate.js';

export const INTEGRATION_PLAN_SCHEMA_VERSION = 'pixelrosetta.integration-plan.v1';
export const ADAPTER_LOCK_SCHEMA_VERSION = 'pixelrosetta.adapter-lock.v1';

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashJson(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
}

function unixRelative(from, to) {
  return relative(from, to).split(sep).join('/');
}

function cssFromSharedOverrides(sharedOverridesPlan = {}) {
  return (sharedOverridesPlan.patches ?? []).map((patch) => {
    const declarations = Object.entries(patch.properties ?? {})
      .map(([property, value]) => `  ${property}: ${value};`).join('\n');
    return `${patch.selector} {\n${declarations}\n}`;
  }).join('\n\n');
}

function themeActions(themePatchPlan = {}) {
  return (themePatchPlan.patches ?? []).map((patch) => ({
    id: `action.${patch.id}`,
    kind: 'theme-patch',
    library: patch.library,
    targetPath: patch.targetFile,
    operation: patch.operation,
    risk: 'medium',
    confidence: patch.confidence ?? 0,
    requiresAcceptance: true,
    supported: false,
    evidence: patch.reasons ?? [],
    diagnostics: patch.diagnostics ?? []
  }));
}

function sharedOverrideActions(sharedOverridesPlan = {}) {
  if (!(sharedOverridesPlan.patches ?? []).length) {
    return [];
  }
  return [{
    id: 'action.styles.shared-overrides',
    kind: 'shared-style-override',
    targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
    operation: 'write-file',
    contentFile: 'patches/shared-overrides.generated.css',
    risk: 'low',
    confidence: Math.min(...sharedOverridesPlan.patches.map((patch) => patch.confidence ?? 0.7)),
    requiresAcceptance: true,
    supported: true,
    evidence: [...new Set(sharedOverridesPlan.patches.flatMap((patch) => patch.reasons ?? []))],
    diagnostics: sharedOverridesPlan.rejected ?? []
  }];
}

function usageNotes({ integrationPlan }) {
  const actionLines = integrationPlan.actions
    .map((action) => `- ${action.id}: ${action.kind} -> ${action.targetPath ?? 'review only'}`)
    .join('\n');
  return [
    '# PixelRosetta Project Integration Pack',
    '',
    'This pack is dry-run output. It does not modify the target project until `apply-plan` or `apply_integration_plan` is called explicitly.',
    '',
    '## Actions',
    '',
    actionLines || '- No project actions were suggested.',
    '',
    '## Apply',
    '',
    'Use `pixelrosetta apply-plan <plan> --project-root <project> --accept <action-id>` for accepted supported actions.'
  ].join('\n');
}

function validateAdaptersForPack(adapters = []) {
  const diagnostics = [];
  for (const adapter of adapters) {
    const adapterResult = validateAdapterV2(adapter);
    if (adapterResult.valid) {
      continue;
    }
    for (const diagnostic of adapterResult.diagnostics) {
      diagnostics.push({
        ...diagnostic,
        adapterId: adapter.id
      });
    }
  }

  return {
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: diagnostics.some((item) => item.severity === 'error') ? 'block' : 'pass',
    diagnostics
  };
}

function statusFromDiagnostics(diagnostics = []) {
  if (diagnostics.some((item) => item.severity === 'block' || item.severity === 'error')) {
    return 'block';
  }
  if (diagnostics.some((item) => item.severity === 'warn')) {
    return 'warn';
  }
  return 'pass';
}

export function buildIntegrationPackPayload({
  outDir,
  designFile = null,
  projectContext = null,
  adapters = [],
  bindingReport,
  themePatchPlan,
  sharedOverridesPlan,
  generatedFiles = [],
  componentMap = null
} = {}) {
  const normalizedAdapters = adapters.map((adapter) => (adapter.schemaVersion === 'pixelrosetta.adapter.v2' ? adapter : normalizeAdapterToV2(adapter)));
  const resolvedComponentMap = componentMap ?? buildComponentMap({ bindingReport, projectContext });
  const adapterLock = {
    schemaVersion: ADAPTER_LOCK_SCHEMA_VERSION,
    runtime: 'vue3',
    adapters: normalizedAdapters.map((adapter) => ({
      id: adapter.id,
      adapterSdkVersion: 2,
      libraryVersionRange: adapter.libraryVersionRange,
      detectedLibraryVersion: projectContext?.dependencies?.[adapter.id] ?? null,
      catalogHash: adapterCatalogHash(adapter)
    }))
  };
  const actions = [
    ...themeActions(themePatchPlan),
    ...sharedOverrideActions(sharedOverridesPlan)
  ];
  const integrationPlan = {
    schemaVersion: INTEGRATION_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    source: {
      designFile,
      pageSpecHash: null
    },
    project: {
      root: projectContext?.projectRoot ?? null,
      packageJsonHash: projectContext?.dependencies ? hashJson(projectContext.dependencies) : null,
      detectedVueVersion: projectContext?.dependencies?.vue ?? null
    },
    policy: {
      defaultMode: 'dry-run',
      allowProjectWrites: false,
      allowPackageInstall: false
    },
    actions,
    files: [
      { path: 'pixelrosetta.integration-plan.json', role: 'integration-plan' },
      { path: 'patches/shared-overrides.generated.css', role: 'shared-overrides-css' },
      ...generatedFiles.map((file) => ({
        ...file,
        path: file.path?.startsWith(outDir) ? unixRelative(outDir, file.path) : file.path
      })),
      { path: 'component-map.generated.json', role: 'component-map' },
      { path: 'adapter-lock.generated.json', role: 'adapter-lock' },
      { path: 'integration-validation-report.json', role: 'integration-validation-report' },
      { path: 'usage-notes.md', role: 'usage-notes' }
    ],
    diagnostics: []
  };

  return {
    integrationPlan,
    componentMap: resolvedComponentMap,
    adapterLock,
    sharedOverridesCss: cssFromSharedOverrides(sharedOverridesPlan),
    validationReport: validateAdaptersForPack(normalizedAdapters),
    usageNotes: usageNotes({ integrationPlan })
  };
}

export async function writeIntegrationPack(options = {}) {
  const payload = buildIntegrationPackPayload(options);
  const planValidationReport = await validateIntegrationPlan({
    plan: payload.integrationPlan,
    projectRoot: options.projectContext?.projectRoot,
    acceptedActionIds: [],
    mode: 'dry-run'
  });
  payload.validationReport = {
    ...payload.validationReport,
    ...planValidationReport,
    diagnostics: [
      ...payload.validationReport.diagnostics,
      ...planValidationReport.diagnostics
    ],
    status: statusFromDiagnostics([
      ...payload.validationReport.diagnostics,
      ...planValidationReport.diagnostics
    ])
  };
  const patchDir = join(options.outDir, 'patches');
  await mkdir(patchDir, { recursive: true });

  const planPath = join(options.outDir, 'pixelrosetta.integration-plan.json');
  const componentMapPath = join(options.outDir, 'component-map.generated.json');
  const adapterLockPath = join(options.outDir, 'adapter-lock.generated.json');
  const validationPath = join(options.outDir, 'integration-validation-report.json');
  const notesPath = join(options.outDir, 'usage-notes.md');
  const sharedCssPath = join(patchDir, 'shared-overrides.generated.css');
  const notes = payload.usageNotes;

  await writeFile(planPath, `${JSON.stringify(payload.integrationPlan, null, 2)}\n`, 'utf8');
  await writeFile(componentMapPath, `${JSON.stringify(payload.componentMap, null, 2)}\n`, 'utf8');
  await writeFile(adapterLockPath, `${JSON.stringify(payload.adapterLock, null, 2)}\n`, 'utf8');
  await writeFile(validationPath, `${JSON.stringify(payload.validationReport, null, 2)}\n`, 'utf8');
  await writeFile(notesPath, `${notes}\n`, 'utf8');
  await writeFile(sharedCssPath, `${payload.sharedOverridesCss}\n`, 'utf8');

  return {
    ...payload,
    files: [
      { path: planPath, role: 'integration-plan' },
      { path: componentMapPath, role: 'component-map' },
      { path: adapterLockPath, role: 'adapter-lock' },
      { path: validationPath, role: 'integration-validation-report' },
      { path: notesPath, role: 'usage-notes' },
      { path: sharedCssPath, role: 'shared-overrides-css' }
    ]
  };
}
