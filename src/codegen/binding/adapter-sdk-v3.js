import { ADAPTER_SDK_V2_SCHEMA_VERSION, normalizeAdapterToV2, validateAdapterV2 } from './adapter-sdk-v2.js';

export const ADAPTER_SDK_V3_SCHEMA_VERSION = 'pixelrosetta.adapter.v3';
export const ADAPTER_REGISTRY_SUMMARY_SCHEMA_VERSION = 'pixelrosetta.adapter-registry-summary.v1';

const EXECUTABLE_FIELD_NAMES = new Set(['transform', 'render', 'setup', 'matcher', 'handler', 'factory']);

function diagnostic(code, message, path = null, severity = 'error') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function scanRawAdapter(value, path = '') {
  const diagnostics = [];
  if (!value || typeof value !== 'object') {
    return diagnostics;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'componentLibrary')) {
    diagnostics.push(diagnostic(
      'adapter.componentLibrarySingularRejected',
      'Use plural componentLibraries metadata instead of singular componentLibrary',
      path ? `${path}.componentLibrary` : 'componentLibrary'
    ));
  }
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (EXECUTABLE_FIELD_NAMES.has(key)) {
      diagnostics.push(diagnostic('adapter.executableFieldRejected', `Executable adapter field is not allowed: ${childPath}`, childPath));
    }
    if (child && typeof child === 'object') {
      diagnostics.push(...scanRawAdapter(child, childPath));
    }
  }
  return diagnostics;
}

function librariesFor(adapter) {
  if (Array.isArray(adapter.componentLibraries) && adapter.componentLibraries.length > 0) {
    return adapter.componentLibraries.map((library) => ({
      id: library.id,
      ...(typeof library.priority === 'number' ? { priority: library.priority } : {}),
      ...(library.versionRange ? { versionRange: library.versionRange } : {})
    })).filter((library) => library.id);
  }
  return [{
    id: adapter.id,
    ...(adapter.libraryVersionRange ? { versionRange: adapter.libraryVersionRange } : {})
  }];
}

function libraryIdFor(component, adapter, libraries) {
  if (component.libraryId) {
    return component.libraryId;
  }
  if (component.library) {
    return component.library;
  }
  if (libraries.some((library) => library.id === adapter.id)) {
    return adapter.id;
  }
  return libraries[0]?.id ?? adapter.id;
}

function slotsFor(component) {
  const slots = component.slots && Object.keys(component.slots).length > 0
    ? component.slots
    : { default: { accepts: ['text', 'inline-node'], required: false } };
  return Object.fromEntries(Object.entries(slots).map(([name, slot]) => [name, {
    accepts: Array.isArray(slot.accepts) ? [...slot.accepts] : ['text', 'inline-node'],
    required: Boolean(slot.required),
    ...(slot.regionHints ? { regionHints: [...slot.regionHints] } : {})
  }]));
}

function buildCapabilityMatrix(adapter, libraries) {
  return Object.fromEntries((adapter.components ?? []).map((component) => {
    const slots = slotsFor(component);
    return [component.name, {
      libraryId: libraryIdFor(component, adapter, libraries),
      roles: [...(component.roles ?? [])],
      props: Object.keys(component.props ?? {}).sort(),
      slots: Object.keys(slots).sort(),
      themeCapabilities: Object.keys(component.themeCapabilities ?? {}).sort(),
      stylePolicy: component.stylePolicy ?? {}
    }];
  }));
}

function buildSlotContracts(adapter) {
  return Object.fromEntries((adapter.components ?? []).map((component) => [
    component.name,
    slotsFor(component)
  ]));
}

function buildThemeSurfaces(adapter) {
  const surfaces = {};
  for (const component of adapter.components ?? []) {
    for (const [name, capability] of Object.entries(component.themeCapabilities ?? {})) {
      const current = surfaces[name] ?? {
        kind: capability.kind,
        valueType: capability.valueType,
        components: []
      };
      surfaces[name] = {
        ...current,
        ...(capability.variable ? { variable: capability.variable } : {}),
        components: [...new Set([...current.components, component.name])].sort()
      };
    }
  }
  return Object.fromEntries(Object.entries(surfaces).sort(([left], [right]) => left.localeCompare(right)));
}

function buildStylePolicies(adapter) {
  return Object.fromEntries((adapter.components ?? []).map((component) => [
    component.name,
    component.stylePolicy ?? {}
  ]));
}

function unsafeStylePolicyDiagnostics(adapter) {
  const diagnostics = [];
  for (const [index, component] of (adapter.components ?? []).entries()) {
    const policy = component.stylePolicy ?? {};
    if (policy.allowDeepSelector === true) {
      diagnostics.push(diagnostic(
        'adapter.deepSelectorPolicyRejected',
        'Adapter style policy cannot allow deep selectors',
        `components.${index}.stylePolicy.allowDeepSelector`
      ));
    }
    if (Array.isArray(policy.blockedSelectors) && (
      !policy.blockedSelectors.includes(':deep') ||
      !policy.blockedSelectors.includes('::v-deep')
    )) {
      diagnostics.push(diagnostic(
        'adapter.deepSelectorPolicyRejected',
        'Adapter style policy must keep :deep and ::v-deep blocked',
        `components.${index}.stylePolicy.blockedSelectors`
      ));
    }
  }
  return diagnostics;
}

export function normalizeAdapterToV3(adapter = {}) {
  const rawDiagnostics = scanRawAdapter(adapter);
  const v2 = normalizeAdapterToV2(adapter);
  const componentLibraries = librariesFor(v2);
  return {
    ...v2,
    schemaVersion: ADAPTER_SDK_V3_SCHEMA_VERSION,
    adapterSdkVersion: 3,
    registry: {
      componentLibraries,
      capabilityMatrix: buildCapabilityMatrix(v2, componentLibraries),
      slotContracts: buildSlotContracts(v2),
      themeSurfaces: buildThemeSurfaces(v2),
      stylePolicies: buildStylePolicies(v2)
    },
    diagnostics: [
      ...(v2.diagnostics ?? []),
      ...rawDiagnostics
    ]
  };
}

export function validateAdapterV3(adapter = {}) {
  const diagnostics = [];
  if (adapter.schemaVersion !== ADAPTER_SDK_V3_SCHEMA_VERSION) {
    diagnostics.push(diagnostic('adapter.schemaVersionInvalid', 'Adapter schemaVersion must be pixelrosetta.adapter.v3'));
  }
  if (adapter.adapterSdkVersion !== 3) {
    diagnostics.push(diagnostic('adapter.sdkVersionInvalid', 'Adapter adapterSdkVersion must be 3'));
  }
  if (Object.prototype.hasOwnProperty.call(adapter, 'componentLibrary')) {
    diagnostics.push(diagnostic(
      'adapter.componentLibrarySingularRejected',
      'Use plural componentLibraries metadata instead of singular componentLibrary',
      'componentLibrary'
    ));
  }
  if (!Array.isArray(adapter.registry?.componentLibraries) || adapter.registry.componentLibraries.length === 0) {
    diagnostics.push(diagnostic('adapter.registryLibrariesMissing', 'Adapter v3 registry requires componentLibraries', 'registry.componentLibraries'));
  }

  diagnostics.push(...(adapter.diagnostics ?? []));
  diagnostics.push(...scanRawAdapter(adapter));
  diagnostics.push(...unsafeStylePolicyDiagnostics(adapter));

  const asV2 = {
    ...adapter,
    schemaVersion: ADAPTER_SDK_V2_SCHEMA_VERSION,
    adapterSdkVersion: 2
  };
  diagnostics.push(...validateAdapterV2(asV2).diagnostics.filter((entry) => ![
    'adapter.schemaVersionInvalid',
    'adapter.sdkVersionInvalid'
  ].includes(entry.code)));

  const unique = new Map();
  for (const entry of diagnostics) {
    unique.set(`${entry.code}:${entry.path ?? ''}:${entry.message}`, entry);
  }
  return { valid: unique.size === 0, diagnostics: [...unique.values()] };
}

export function adapterRegistrySummary(adapter = {}) {
  const components = adapter.components ?? [];
  const roleCoverage = [...new Set(components.flatMap((component) => component.roles ?? []))].sort();
  return {
    schemaVersion: ADAPTER_REGISTRY_SUMMARY_SCHEMA_VERSION,
    adapterId: adapter.id ?? null,
    libraryIds: (adapter.registry?.componentLibraries ?? []).map((library) => library.id).sort(),
    componentCount: components.length,
    roleCoverage,
    themeSurfaceCount: Object.keys(adapter.registry?.themeSurfaces ?? {}).length,
    slotContractCount: Object.values(adapter.registry?.slotContracts ?? {})
      .reduce((sum, slots) => sum + Object.keys(slots ?? {}).length, 0)
  };
}
