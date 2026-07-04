import { createHash } from 'node:crypto';

export const ADAPTER_SDK_V2_SCHEMA_VERSION = 'pixelrosetta.adapter.v2';

const EXECUTABLE_FIELD_NAMES = new Set(['transform', 'render', 'setup', 'matcher', 'handler', 'factory']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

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

function diagnostic(code, message, path = null, severity = 'error') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function normalizeProp(value) {
  if (Array.isArray(value)) {
    return { kind: 'enum', values: [...value] };
  }
  if (value === 'boolean') {
    return { kind: 'boolean' };
  }
  if (value === 'number') {
    return { kind: 'number' };
  }
  if (value === 'string') {
    return { kind: 'string' };
  }
  if (value && typeof value === 'object' && value.kind) {
    return value;
  }
  return { kind: 'unknown' };
}

function normalizeSlots(slots) {
  if (slots === undefined || slots === null) {
    return undefined;
  }
  const slotList = Array.isArray(slots) ? slots : Object.entries(slots).map(([name, value]) => ({ name, ...value }));
  if (slotList.length === 0) {
    return {};
  }
  const normalized = {};
  for (const slot of slotList) {
    const name = slot.name ?? 'default';
    normalized[name] = {
      accepts: Array.isArray(slot.accepts) && slot.accepts.length ? slot.accepts : ['text', 'inline-node'],
      required: Boolean(slot.required),
      ...(slot.regionHints ? { regionHints: slot.regionHints } : {})
    };
  }
  return normalized;
}

function normalizeThemeCapabilities(adapter, component) {
  const tokenCapabilities = adapter.themeCapabilities?.tokens ?? {};
  const cssVarCapabilities = adapter.themeCapabilities?.cssVars ?? {};
  const capabilities = {};
  for (const [name] of Object.entries(tokenCapabilities)) {
    capabilities[name] = { kind: 'token', valueType: typeof adapter.defaultTheme?.[name] === 'number' ? 'number' : 'string' };
  }
  for (const [name, variable] of Object.entries(cssVarCapabilities)) {
    capabilities[name] = { kind: 'css-var', variable, valueType: 'string' };
  }
  return { ...capabilities, ...(component.themeCapabilities ?? {}) };
}

function normalizeStylePolicy(component) {
  const current = component.stylePolicy ?? {};
  const allowThemePatch = current.allowThemePatch ?? (current.mode === 'theme-first' || current.mode === undefined);
  return {
    ...current,
    allowThemePatch,
    allowSharedOverride: current.allowSharedOverride ?? true,
    allowComponentOverride: current.allowComponentOverride ?? false,
    blockedSelectors: current.blockedSelectors ?? [':deep', '::v-deep'],
    allowedProperties: current.allowedProperties ?? ['width', 'height', 'margin', 'font-size', 'border-radius']
  };
}

export function normalizeAdapterToV2(adapter) {
  return {
    schemaVersion: ADAPTER_SDK_V2_SCHEMA_VERSION,
    adapterSdkVersion: 2,
    id: adapter.id,
    displayName: adapter.displayName ?? adapter.id,
    runtime: adapter.runtime ?? 'vue3',
    libraryVersionRange: adapter.libraryVersionRange ?? 'project',
    imports: adapter.imports ?? {},
    defaultTheme: adapter.defaultTheme ?? {},
    ...(Array.isArray(adapter.componentLibraries)
      ? {
          componentLibraries: adapter.componentLibraries
            .map((library) => ({
              id: library.id,
              ...(typeof library.priority === 'number' ? { priority: library.priority } : {}),
              ...(library.versionRange ? { versionRange: library.versionRange } : {})
            }))
            .filter((library) => library.id)
        }
      : {}),
    ...(Array.isArray(adapter.unsupportedRoles) ? { unsupportedRoles: [...adapter.unsupportedRoles] } : {}),
    components: (adapter.components ?? []).map((component) => ({
      name: component.name,
      roles: component.roles ?? [],
      ...(component.library ? { library: component.library } : {}),
      ...(component.libraryId ? { libraryId: component.libraryId } : {}),
      props: Object.fromEntries(Object.entries(component.props ?? {}).map(([key, value]) => [key, normalizeProp(value)])),
      ...(Object.prototype.hasOwnProperty.call(component, 'slots')
        ? { slots: normalizeSlots(component.slots) }
        : {}),
      themeCapabilities: normalizeThemeCapabilities(adapter, component),
      stylePolicy: normalizeStylePolicy(component),
      evidence: component.evidence ?? [],
      reasons: component.reasons ?? [],
      diagnostics: component.diagnostics ?? [],
      sourceRefs: component.sourceRefs ?? []
    })),
    diagnostics: adapter.diagnostics ?? []
  };
}

function scanExecutableFields(value, path = '') {
  const diagnostics = [];
  if (!value || typeof value !== 'object') {
    return diagnostics;
  }
  if (!isPlainObject(value) && !Array.isArray(value)) {
    diagnostics.push(
      diagnostic(
        'adapter.jsonObjectRejected',
        `Adapter payload must only contain plain JSON objects, found: ${Object.prototype.toString.call(value)}`,
        path
      )
    );
    return diagnostics;
  }
  if (Array.isArray(value)) {
    for (const [index, child] of value.entries()) {
      diagnostics.push(...scanExecutableFields(child, `${path}[${index}]`));
    }
    return diagnostics;
  }

  for (const key of Reflect.ownKeys(value)) {
    const child = value[key];
    const childPath = path ? `${path}.${String(key)}` : String(key);

    if (typeof key === 'symbol') {
      diagnostics.push(
        diagnostic('adapter.jsonPropertyRejected', `Adapter payload cannot contain symbol property keys`, childPath)
      );
      continue;
    }

    if (EXECUTABLE_FIELD_NAMES.has(key)) {
      diagnostics.push(diagnostic('adapter.executableFieldRejected', `Executable adapter field is not allowed: ${childPath}`, childPath));
    }
    if (typeof child === 'function' || typeof child === 'symbol' || typeof child === 'undefined' || typeof child === 'bigint') {
      const childType = child === undefined ? 'undefined' : typeof child;
      diagnostics.push(diagnostic('adapter.jsonValueRejected', `Adapter payload cannot contain non-JSON value (${childType}): ${childPath}`, childPath));
      continue;
    }
    if (typeof child === 'number' && (!Number.isFinite(child) || Number.isNaN(child))) {
      diagnostics.push(
        diagnostic('adapter.jsonValueRejected', `Adapter payload cannot contain non-finite number: ${childPath}`, childPath)
      );
      continue;
    }
    if (typeof child === 'object') {
      diagnostics.push(...scanExecutableFields(child, childPath));
    }
  }
  return diagnostics;
}

export function validateAdapterV2(adapter) {
  const diagnostics = [];
  if (adapter.schemaVersion !== ADAPTER_SDK_V2_SCHEMA_VERSION) {
    diagnostics.push(diagnostic('adapter.schemaVersionInvalid', 'Adapter schemaVersion must be pixelrosetta.adapter.v2'));
  }
  if (adapter.adapterSdkVersion !== 2) {
    diagnostics.push(diagnostic('adapter.sdkVersionInvalid', 'Adapter adapterSdkVersion must be 2'));
  }
  if (adapter.runtime !== 'vue3') {
    diagnostics.push(diagnostic('adapter.runtimeUnsupported', 'Adapter runtime must be vue3'));
  }
  for (const [index, component] of (adapter.components ?? []).entries()) {
    const basePath = `components.${index}`;
    if (!component.name) {
      diagnostics.push(diagnostic('adapter.componentNameMissing', 'Adapter component name is required', basePath));
    }
    if (!Array.isArray(component.roles) || component.roles.length === 0) {
      diagnostics.push(diagnostic('adapter.componentRolesMissing', 'Adapter component roles are required', `${basePath}.roles`));
    }
    if ('slots' in component && (!component.slots || Object.keys(component.slots).length === 0)) {
      diagnostics.push(diagnostic('adapter.slotCapabilityMissing', 'Adapter component must declare at least one slot capability', `${basePath}.slots`));
    }
  }
  diagnostics.push(...scanExecutableFields(adapter));
  return { valid: diagnostics.length === 0, diagnostics };
}

export function adapterCatalogHash(adapter) {
  return `sha256:${createHash('sha256').update(stableJson(adapter)).digest('hex')}`;
}
