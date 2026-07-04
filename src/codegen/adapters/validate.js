import { join } from 'node:path';

import { normalizeAdapterToV2, validateAdapterV2 } from '../binding/adapter-sdk-v2.js';
import {
  prepareArtifactOutDir,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import { ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION } from '../handoff/schema.js';
import { loadAdapterFixtures } from './fixtures.js';

const REQUIRED_SEMANTICS = ['button', 'input', 'card', 'image', 'list', 'tab', 'modal', 'form', 'navigation', 'tag'];
const DEEP_SELECTOR_PATTERN = /(^|[^-]):deep\b|::v-deep\b/;

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function scoreFromMissing(total, missing) {
  return total === 0 ? 1 : Math.max(0, (total - missing) / total);
}

function schemaDimension(adapter) {
  const result = validateAdapterV2(adapter);
  return {
    score: result.valid ? 1 : 0,
    diagnostics: result.diagnostics.map((item) => diagnostic(item.code, 'error', item.message, { path: item.path }))
  };
}

function semanticsDimension(adapter) {
  const roles = new Set(adapter.components.flatMap((component) => component.roles ?? []));
  const unsupportedRoles = new Set(Array.isArray(adapter.unsupportedRoles) ? adapter.unsupportedRoles : []);
  const missing = REQUIRED_SEMANTICS.filter((role) => !roles.has(role) && !unsupportedRoles.has(role));
  const explicitlyUnsupported = REQUIRED_SEMANTICS.filter((role) => !roles.has(role) && unsupportedRoles.has(role));
  return {
    score: scoreFromMissing(REQUIRED_SEMANTICS.length, missing.length),
    diagnostics: [
      ...missing.map((role) => diagnostic('adapterValidation.semanticCoverageMissing', 'warn', `Adapter does not declare a component for semantic role: ${role}`, { role })),
      ...explicitlyUnsupported.map((role) => diagnostic('adapterValidation.semanticCoverageUnsupported', 'info', `Adapter explicitly marks semantic role as unsupported: ${role}`, { role }))
    ]
  };
}

function libraryIdsFromMetadata(componentLibraries) {
  return new Set(componentLibraries.map((library) => library.id));
}

function componentLibraryReferences(component) {
  const references = [];
  if (typeof component.library === 'string') references.push(component.library);
  if (typeof component.libraryId === 'string') references.push(component.libraryId);
  for (const sourceRef of component.sourceRefs ?? []) {
    if (typeof sourceRef?.library === 'string') references.push(sourceRef.library);
    if (typeof sourceRef?.libraryId === 'string') references.push(sourceRef.libraryId);
  }
  return [...new Set(references)];
}

function normalizedComponentLibraries(adapter, rawAdapter = adapter) {
  const componentLibraries = rawAdapter?.componentLibraries ?? adapter.componentLibraries;
  if (!Array.isArray(componentLibraries)) return [];
  return componentLibraries
    .map((library) => ({
      id: typeof library?.id === 'string' ? library.id : null,
      ...(typeof library?.priority === 'number' ? { priority: library.priority } : {}),
      ...(typeof library?.versionRange === 'string' ? { versionRange: library.versionRange } : {})
    }))
    .filter((library) => library.id);
}

function componentLibrariesDimension(adapter, rawAdapter = adapter) {
  const componentLibraries = rawAdapter?.componentLibraries ?? adapter.componentLibraries;
  if (componentLibraries === undefined) {
    return { score: 1, diagnostics: [] };
  }
  const diagnostics = [];
  if (!Array.isArray(componentLibraries) || componentLibraries.length === 0) {
    return {
      score: 0,
      diagnostics: [
        diagnostic('adapterValidation.componentLibrariesInvalid', 'error', 'componentLibraries must be a non-empty array when provided')
      ]
    };
  }

  const seen = new Set();
  for (const [index, library] of componentLibraries.entries()) {
    if (!library || typeof library !== 'object' || typeof library.id !== 'string' || library.id.length === 0) {
      diagnostics.push(diagnostic('adapterValidation.componentLibraryIdMissing', 'error', 'componentLibraries entries require string id', { path: `componentLibraries[${index}].id` }));
      continue;
    }
    if (seen.has(library.id)) {
      diagnostics.push(diagnostic('adapterValidation.componentLibraryDuplicate', 'error', `Duplicate component library id: ${library.id}`, { library: library.id }));
    }
    seen.add(library.id);
    if (library.priority !== undefined && (typeof library.priority !== 'number' || !Number.isFinite(library.priority))) {
      diagnostics.push(diagnostic('adapterValidation.componentLibraryPriorityInvalid', 'error', `Component library priority must be a finite number: ${library.id}`, { library: library.id }));
    }
  }

  const libraryIds = libraryIdsFromMetadata(normalizedComponentLibraries(adapter, rawAdapter));
  const components = Array.isArray(rawAdapter?.components) ? rawAdapter.components : adapter.components;
  for (const component of components ?? []) {
    for (const library of componentLibraryReferences(component)) {
      if (!libraryIds.has(library)) {
        diagnostics.push(diagnostic('adapterValidation.componentLibraryUnknown', 'error', `Component ${component.name} references unknown component library: ${library}`, { component: component.name, library }));
      }
    }
  }

  return {
    score: diagnostics.length === 0 ? 1 : 0,
    diagnostics
  };
}

function slotsDimension(adapter) {
  const slotComponents = adapter.components.filter((component) => component.slots && Object.keys(component.slots).length > 0);
  const invalid = slotComponents.filter((component) => Object.values(component.slots).some((slot) => !Array.isArray(slot.accepts) || slot.accepts.length === 0));
  return {
    score: invalid.length === 0 ? 1 : scoreFromMissing(slotComponents.length, invalid.length),
    diagnostics: invalid.map((component) => diagnostic('adapterValidation.slotAcceptsMissing', 'warn', `Component ${component.name} has a slot without accepted content kinds`, { component: component.name }))
  };
}

function themeDimension(adapter) {
  const componentsWithTheme = adapter.components.filter((component) => Object.keys(component.themeCapabilities ?? {}).length > 0);
  const score = componentsWithTheme.length > 0 ? Math.min(1, componentsWithTheme.length / Math.max(1, adapter.components.length * 0.5)) : 0;
  return {
    score,
    diagnostics: score === 0 ? [diagnostic('adapterValidation.themeCapabilitiesMissing', 'warn', 'Adapter does not declare theme token or CSS variable capabilities')] : []
  };
}

function findUnsafeSelectorValues(value, path = '') {
  const matches = [];
  if (typeof value === 'string') {
    if (DEEP_SELECTOR_PATTERN.test(value)) {
      matches.push({ path, value });
    }
    return matches;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      matches.push(...findUnsafeSelectorValues(item, `${path}[${index}]`));
    }
    return matches;
  }
  if (!value || typeof value !== 'object') return matches;
  for (const [key, item] of Object.entries(value)) {
    if (key === 'blockedSelectors') continue;
    const childPath = path ? `${path}.${key}` : key;
    matches.push(...findUnsafeSelectorValues(item, childPath));
  }
  return matches;
}

function overridePolicyDimension(adapter, rawAdapter = adapter) {
  const diagnostics = [];
  for (const component of adapter.components) {
    if (component.stylePolicy?.allowDeepSelector) {
      diagnostics.push(diagnostic('adapterValidation.deepSelectorAllowed', 'error', `Component ${component.name} allows deep selectors`, { component: component.name }));
    }
    for (const match of findUnsafeSelectorValues(component.stylePolicy ?? {}, 'stylePolicy')) {
      diagnostics.push(
        diagnostic(
          'adapterValidation.deepSelectorAllowed',
          'error',
          `Component ${component.name} contains unsafe deep selector policy value`,
          { component: component.name, path: match.path, value: match.value }
        )
      );
    }
  }
  if (
    Object.prototype.hasOwnProperty.call(adapter, 'componentLibrary') ||
    Object.prototype.hasOwnProperty.call(rawAdapter ?? {}, 'componentLibrary')
  ) {
    diagnostics.push(diagnostic('adapterValidation.componentLibrarySingularRejected', 'error', 'Use componentLibraries-style multi-library metadata; singular componentLibrary is not allowed'));
  }
  return {
    score: diagnostics.length === 0 ? 1 : 0,
    diagnostics
  };
}

function hasExpectedSlot(component, slotName) {
  if (!slotName || slotName === 'default') {
    return true;
  }
  return Boolean(component.slots?.[slotName]);
}

function hasExpectedThemeToken(component, themeToken) {
  if (!themeToken) {
    return true;
  }
  return Boolean(component.themeCapabilities?.[themeToken]);
}

function fixturesDimension(adapter, fixtures) {
  if (fixtures.length === 0) return { score: 1, diagnostics: [] };
  const diagnostics = [];
  let failedFixtures = 0;
  for (const fixture of fixtures) {
    let fixtureFailed = false;
    const expectedComponent = fixture.expected?.component;
    const component = adapter.components.find((candidate) => candidate.name === expectedComponent);
    if (!component) {
      diagnostics.push(diagnostic('adapterValidation.fixtureComponentMissing', 'warn', `Fixture ${fixture.name} expected missing component ${expectedComponent}`, { fixture: fixture.name }));
      failedFixtures += 1;
      continue;
    }
    const slotName = fixture.expected?.slot;
    if (!hasExpectedSlot(component, slotName)) {
      diagnostics.push(diagnostic('adapterValidation.fixtureSlotMissing', 'warn', `Fixture ${fixture.name} expected missing slot ${slotName}`, { fixture: fixture.name, component: expectedComponent }));
      fixtureFailed = true;
    }
    const themeToken = fixture.expected?.themeToken;
    if (!hasExpectedThemeToken(component, themeToken)) {
      diagnostics.push(diagnostic('adapterValidation.fixtureThemeTokenMissing', 'warn', `Fixture ${fixture.name} expected missing theme token ${themeToken}`, { fixture: fixture.name, component: expectedComponent }));
      fixtureFailed = true;
    }
    if (fixtureFailed) {
      failedFixtures += 1;
    }
  }
  return {
    score: scoreFromMissing(fixtures.length, failedFixtures),
    diagnostics
  };
}

function statusFromDimensions(dimensions) {
  const diagnostics = Object.values(dimensions).flatMap((dimension) => dimension.diagnostics ?? []);
  if (diagnostics.some((item) => item.severity === 'error')) return 'fail';
  if (diagnostics.some((item) => item.severity === 'warn')) return 'warn';
  return 'pass';
}

export async function validateComponentAdapter(options = {}) {
  const rawAdapter = options.adapter ?? await readJsonArtifact(options.adapterFile, 'adapterFile', { mustExist: true });
  const adapter = rawAdapter.schemaVersion === 'pixelrosetta.adapter.v2' ? rawAdapter : normalizeAdapterToV2(rawAdapter);
  const fixtures = await loadAdapterFixtures(options.fixturesDir ?? null);
  const dimensions = {
    schema: schemaDimension(adapter),
    semantics: semanticsDimension(adapter),
    slots: slotsDimension(adapter),
    theme: themeDimension(adapter),
    componentLibraries: componentLibrariesDimension(adapter, rawAdapter),
    overridePolicy: overridePolicyDimension(adapter, rawAdapter),
    fixtures: fixturesDimension(adapter, fixtures)
  };
  const diagnostics = Object.values(dimensions).flatMap((dimension) => dimension.diagnostics ?? []);
  const score = Object.values(dimensions).reduce((sum, dimension) => sum + dimension.score, 0) / Object.keys(dimensions).length;
  const status = statusFromDimensions(dimensions);
  const report = {
    schemaVersion: ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    adapter: {
      id: adapter.id,
      version: String(adapter.adapterSdkVersion),
      componentLibraries: normalizedComponentLibraries(adapter, rawAdapter)
    },
    status,
    score,
    dimensions,
    diagnostics
  };
  let reportFile = null;
  if (options.outDir) {
    const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
    reportFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.adapter-validation-report.json'), report);
  }
  return { status, score, report, reportFile };
}
