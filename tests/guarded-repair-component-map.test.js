import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';
import { loadGuardedRepairEvidence } from '../src/codegen/guarded-repair/evidence.js';
import {
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE,
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION,
  GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE,
  applyComponentMapRepairPatch,
  buildComponentMapRepairPatch,
  componentMapRepairActionId,
  isComponentMapSuggestionKind,
  validateComponentMapRepairPatch
} from '../src/codegen/guarded-repair/component-map.js';

const componentMap = {
  schemaVersion: 'pixelrosetta.component-map.v1',
  projectFingerprint: 'sha256:project',
  entries: [{
    signature: {
      role: 'button',
      intent: 'primary-action',
      visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
    },
    binding: {
      library: 'ant-design-vue',
      component: 'AButton',
      props: { type: 'primary', size: 'small' },
      slots: { default: 'text' },
      stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
    },
    evidence: ['existing'],
    confidence: 0.74,
    sourceRefs: [{ nodeId: 'button-1' }]
  }]
};

const adapterLock = {
  schemaVersion: 'pixelrosetta.adapter-lock.v1',
  runtime: 'vue3',
  adapters: [{
    id: 'vant',
    adapterSdkVersion: 2,
    libraryVersionRange: '^4',
    detectedLibraryVersion: '4.9.0',
    catalogHash: 'sha256:vant'
  }]
};

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

test('component-map repair schema exposes v9.2 constants and action helpers', () => {
  assert.equal(GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION, 'pixelrosetta.component-map-repair-patch.v1');
  assert.equal(GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE, 'patches/component-map.repair-patch.json');
  assert.equal(GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE, 'component-map.repaired.json');
  assert.equal(isComponentMapSuggestionKind('component-remap'), true);
  assert.equal(isComponentMapSuggestionKind('slot-remap'), true);
  assert.equal(isComponentMapSuggestionKind('shared-override-adjustment'), false);
  assert.equal(componentMapRepairActionId('component-remap', 0), 'repair.component-map.component-remap.1');
});

test('component-map repair patch remaps a library component and preserves style policy', () => {
  const suggestion = {
    id: 'suggestion.component.1',
    kind: 'component-remap',
    risk: 'low',
    proposedChange: {
      match: { role: 'button', intent: 'primary-action' },
      binding: {
        library: 'vant',
        component: 'VanButton',
        props: { type: 'primary', size: 'small' },
        slots: { default: 'text' },
        stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
      }
    },
    evidence: ['quality.component.lowConfidenceBinding']
  };
  const { patch, diagnostics } = buildComponentMapRepairPatch({ componentMap, adapterLock, suggestion, index: 0 });
  assert.deepEqual(diagnostics, []);
  assert.equal(patch.schemaVersion, GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION);
  assert.equal(validateComponentMapRepairPatch(patch, adapterLock).length, 0);

  const result = applyComponentMapRepairPatch({ componentMap, patch });
  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.componentMap.entries[0].binding.library, 'vant');
  assert.equal(result.componentMap.entries[0].binding.component, 'VanButton');
  assert.equal(result.componentMap.entries[0].binding.stylePolicy.themeFirst, true);
});

test('component-map repair patch updates slots without source code payloads', () => {
  const suggestion = {
    id: 'suggestion.slot.1',
    kind: 'slot-remap',
    risk: 'low',
    proposedChange: {
      match: { role: 'button', intent: 'primary-action' },
      slots: { default: 'text', icon: 'node' }
    }
  };
  const { patch, diagnostics } = buildComponentMapRepairPatch({ componentMap, adapterLock, suggestion, index: 1 });
  assert.deepEqual(diagnostics, []);
  const result = applyComponentMapRepairPatch({ componentMap, patch });
  assert.deepEqual(result.componentMap.entries[0].binding.slots, { default: 'text', icon: 'node' });
});

test('guarded repair evidence loads optional component-map artifacts with hashes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-evidence-'));
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: []
  });
  const componentMapFile = await writeJson(join(root, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(root, 'adapter-lock.generated.json'), adapterLock);
  const bindingReportFile = await writeJson(join(root, 'component-bindings-report.json'), {
    schemaVersion: 'pixelrosetta.component-bindings.v1',
    decisions: []
  });

  const evidence = await loadGuardedRepairEvidence({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    bindingReportFile
  });

  assert.equal(evidence.componentMap.entries.length, 1);
  assert.equal(evidence.adapterLock.adapters[0].id, 'vant');
  assert.equal(evidence.bindingReport.decisions.length, 0);
  assert.ok(evidence.source.componentMapHash.startsWith('sha256:'));
  assert.ok(evidence.source.adapterLockHash.startsWith('sha256:'));
  assert.ok(evidence.source.bindingReportHash.startsWith('sha256:'));
});

test('guarded repair plan creates reviewable component-map update artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-create-'));
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{
      id: 'suggestion.component.1',
      kind: 'component-remap',
      risk: 'low',
      proposedChange: {
        match: { role: 'button', intent: 'primary-action' },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        }
      }
    }]
  });
  const componentMapFile = await writeJson(join(root, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(root, 'adapter-lock.generated.json'), adapterLock);

  const result = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    outDir
  });

  assert.equal(result.actions[0].kind, 'component-map-update');
  assert.equal(result.actions[0].supported, true);
  const repaired = JSON.parse(await readFile(join(outDir, 'component-map.repaired.json'), 'utf8'));
  assert.equal(repaired.entries[0].binding.library, 'vant');
  assert.equal(repaired.entries[0].binding.component, 'VanButton');
});

test('guarded repair plan keeps malformed component-map suggestions local', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-create-mixed-'));
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [
      {
        id: 'suggestion.component.bad',
        kind: 'component-remap',
        risk: 'low',
        proposedChange: { action: 'component-remap' }
      },
      {
        id: 'suggestion.component.good',
        kind: 'component-remap',
        risk: 'low',
        proposedChange: {
          match: { role: 'button', intent: 'primary-action' },
          binding: {
            library: 'vant',
            component: 'VanButton',
            props: { type: 'primary' },
            slots: { default: 'text' },
            stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
          }
        }
      }
    ]
  });
  const componentMapFile = await writeJson(join(root, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(root, 'adapter-lock.generated.json'), adapterLock);

  const result = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    outDir
  });

  assert.equal(result.status, 'needs-review');
  assert.equal(result.actions[0].kind, 'unsupported');
  assert.equal(result.actions[1].kind, 'component-map-update');
  assert.equal(result.diagnostics.some((diagnostic) => diagnostic.severity === 'block'), false);
});

async function createComponentMapPlanFixture(root) {
  const outDir = join(root, 'guarded');
  const integrationPackDir = join(root, 'integration');
  await mkdir(integrationPackDir, { recursive: true });
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{
      id: 'suggestion.component.1',
      kind: 'component-remap',
      risk: 'low',
      proposedChange: {
        match: { role: 'button', intent: 'primary-action' },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        }
      }
    }]
  });
  const componentMapFile = await writeJson(join(integrationPackDir, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(integrationPackDir, 'adapter-lock.generated.json'), adapterLock);
  const plan = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    outDir
  });
  return { plan, integrationPackDir };
}

test('guarded repair apply dry-runs component-map updates without writing integration pack', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-apply-dry-'));
  const { plan, integrationPackDir } = await createComponentMapPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: [plan.actions[0].id],
    integrationPackDir,
    dryRun: true
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.skipped[0].kind, 'component-map-update');
  assert.equal(report.skipped[0].path.endsWith('component-map.generated.json'), true);
  const current = JSON.parse(await readFile(join(integrationPackDir, 'component-map.generated.json'), 'utf8'));
  assert.equal(current.entries[0].binding.library, 'ant-design-vue');
});

test('guarded repair apply writes accepted component-map update to integration pack', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-apply-real-'));
  const { plan, integrationPackDir } = await createComponentMapPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: [plan.actions[0].id],
    integrationPackDir,
    dryRun: false
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.applied[0].kind, 'component-map-update');
  assert.equal(report.applied[0].path.endsWith('component-map.generated.json'), true);
  const current = JSON.parse(await readFile(join(integrationPackDir, 'component-map.generated.json'), 'utf8'));
  assert.equal(current.entries[0].binding.library, 'vant');
  assert.equal(current.entries[0].binding.component, 'VanButton');
});
