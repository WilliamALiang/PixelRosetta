import { normalizeAdapterToV3, validateAdapterV3 } from './adapter-sdk-v3.js';

export const ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION = 'pixelrosetta.adapter-conformance.v1';

const defaultRequiredRoles = [
  'button',
  'input',
  'card',
  'image',
  'list',
  'modal',
  'form',
  'navigation'
];

function diagnostic(code, message, details = {}) {
  return { code, severity: 'error', message, ...details };
}

function normalizedAdapter(adapter) {
  return adapter?.adapterSdkVersion === 3 ? adapter : normalizeAdapterToV3(adapter);
}

function capabilityEntries(adapter) {
  return Object.entries(adapter.registry?.capabilityMatrix ?? {})
    .sort(([left], [right]) => left.localeCompare(right));
}

function roleCoverage(adapter) {
  return [...new Set(capabilityEntries(adapter).flatMap(([, capability]) => capability.roles ?? []))].sort();
}

function checkRequiredRoles(adapter, requiredRoles) {
  const covered = new Set(roleCoverage(adapter));
  return requiredRoles
    .filter((role) => !covered.has(role))
    .map((role) => diagnostic(
      'adapter.conformance.roleMissing',
      `Adapter ${adapter.id} does not cover required role: ${role}`,
      { adapterId: adapter.id, role }
    ));
}

function requiredSlotDiagnostics(adapter, requiredSlots) {
  const diagnostics = [];
  const slotContracts = adapter.registry?.slotContracts ?? {};
  for (const [requirement, slotNames] of Object.entries(requiredSlots ?? {}).sort(([left], [right]) => left.localeCompare(right))) {
    const matchingComponents = capabilityEntries(adapter)
      .filter(([componentName, capability]) => componentName === requirement || (capability.roles ?? []).includes(requirement));
    if (matchingComponents.length === 0) {
      diagnostics.push(diagnostic(
        'adapter.conformance.slotTargetMissing',
        `Adapter ${adapter.id} has no component or role for slot requirement: ${requirement}`,
        { adapterId: adapter.id, requirement }
      ));
      continue;
    }
    for (const [componentName] of matchingComponents) {
      const componentSlots = slotContracts[componentName] ?? {};
      for (const slotName of slotNames) {
        if (!componentSlots[slotName]) {
          diagnostics.push(diagnostic(
            'adapter.conformance.slotMissing',
            `Component ${componentName} is missing required slot: ${slotName}`,
            { adapterId: adapter.id, component: componentName, slot: slotName }
          ));
        }
      }
    }
  }
  return diagnostics;
}

function registryShapeDiagnostics(adapter) {
  const diagnostics = [];
  if (!Array.isArray(adapter.registry?.componentLibraries) || adapter.registry.componentLibraries.length === 0) {
    diagnostics.push(diagnostic(
      'adapter.conformance.registryLibrariesMissing',
      `Adapter ${adapter.id} has no component library registrations`,
      { adapterId: adapter.id }
    ));
  }
  if (capabilityEntries(adapter).length === 0) {
    diagnostics.push(diagnostic(
      'adapter.conformance.capabilityMatrixMissing',
      `Adapter ${adapter.id} has no component capability matrix entries`,
      { adapterId: adapter.id }
    ));
  }
  return diagnostics;
}

function stylePolicyDiagnostics(adapter) {
  const diagnostics = [];
  for (const [componentName, policy] of Object.entries(adapter.registry?.stylePolicies ?? {}).sort(([left], [right]) => left.localeCompare(right))) {
    if (policy?.allowDeepSelector === true) {
      diagnostics.push(diagnostic(
        'adapter.conformance.deepSelectorAllowed',
        `Component ${componentName} cannot allow deep selectors`,
        { adapterId: adapter.id, component: componentName }
      ));
    }
  }
  return diagnostics;
}

function adapterConformance(adapter, { requiredRoles, requiredSlots }) {
  const normalized = normalizedAdapter(adapter);
  const sdkValidation = validateAdapterV3(normalized);
  const diagnostics = [
    ...sdkValidation.diagnostics,
    ...registryShapeDiagnostics(normalized),
    ...checkRequiredRoles(normalized, requiredRoles),
    ...requiredSlotDiagnostics(normalized, requiredSlots),
    ...stylePolicyDiagnostics(normalized)
  ];
  const uniqueDiagnostics = new Map();
  for (const entry of diagnostics) {
    uniqueDiagnostics.set(`${entry.code}:${entry.path ?? ''}:${entry.adapterId ?? ''}:${entry.component ?? ''}:${entry.slot ?? ''}:${entry.message}`, entry);
  }
  const finalDiagnostics = [...uniqueDiagnostics.values()];
  return {
    adapterId: normalized.id ?? null,
    schemaVersion: normalized.schemaVersion ?? null,
    valid: finalDiagnostics.length === 0,
    summary: {
      componentCount: capabilityEntries(normalized).length,
      libraryIds: (normalized.registry?.componentLibraries ?? []).map((library) => library.id).sort(),
      roleCoverage: roleCoverage(normalized),
      slotContractCount: Object.values(normalized.registry?.slotContracts ?? {})
        .reduce((sum, slots) => sum + Object.keys(slots ?? {}).length, 0),
      themeSurfaceCount: Object.keys(normalized.registry?.themeSurfaces ?? {}).length
    },
    diagnostics: finalDiagnostics
  };
}

export function runAdapterConformance({
  adapters = [],
  requiredRoles = defaultRequiredRoles,
  requiredSlots = {}
} = {}) {
  const adapterReports = adapters.map((adapter) => adapterConformance(adapter, { requiredRoles, requiredSlots }))
    .sort((left, right) => String(left.adapterId).localeCompare(String(right.adapterId)));
  const roleSet = new Set(adapterReports.flatMap((entry) => entry.summary.roleCoverage));
  const diagnostics = adapterReports.flatMap((entry) => entry.diagnostics.map((diagnosticEntry) => ({
    ...diagnosticEntry,
    adapterId: diagnosticEntry.adapterId ?? entry.adapterId
  })));

  return {
    schemaVersion: ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION,
    summary: {
      adapterCount: adapterReports.length,
      validCount: adapterReports.filter((entry) => entry.valid).length,
      invalidCount: adapterReports.filter((entry) => !entry.valid).length,
      diagnosticCount: diagnostics.length,
      roleCoverage: [...roleSet].sort()
    },
    adapters: adapterReports,
    diagnostics
  };
}

