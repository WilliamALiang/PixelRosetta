import { normalizeAdapterToV3, validateAdapterV3 } from './adapter-sdk-v3.js';

export const ADAPTER_AUTHORING_KIT_SCHEMA_VERSION = 'pixelrosetta.adapter-authoring-kit.v1';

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

function safeId(value) {
  const id = String(value ?? '').trim();
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) {
    throw new Error(`Adapter id is invalid: ${id}`);
  }
  return id;
}

function pascalCase(value) {
  return String(value)
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join('');
}

function defaultComponents(adapterId) {
  const prefix = pascalCase(adapterId) || 'Library';
  return [
    { name: `${prefix}Button`, roles: ['button', 'primary-action'], props: { disabled: 'boolean' } },
    { name: `${prefix}Input`, roles: ['input', 'text-input'], props: { disabled: 'boolean', placeholder: 'string' } },
    { name: `${prefix}Card`, roles: ['card', 'panel'], props: { bordered: 'boolean' } }
  ];
}

function normalizeSlots(component) {
  if (Array.isArray(component.slots) && component.slots.length > 0) {
    return component.slots;
  }
  return [{
    name: 'default',
    accepts: component.roles?.includes('button') ? ['text', 'icon-text'] : ['text', 'container'],
    required: component.roles?.includes('button') ?? false,
    regionHints: component.roles?.includes('card') ? ['body', 'center'] : ['body']
  }];
}

function normalizeComponent(component, adapterId, packageName) {
  const name = component.name ?? `${pascalCase(adapterId)}Component`;
  return {
    name,
    roles: component.roles ?? ['container'],
    props: component.props ?? {},
    slots: normalizeSlots(component),
    stylePolicy: component.stylePolicy ?? {
      mode: 'theme-first',
      allowInlineStyle: false,
      allowSharedOverride: true,
      allowScopedClass: true,
      allowDeepSelector: false
    },
    evidence: component.evidence ?? [`adapter-authoring:${adapterId}`],
    sourceRefs: component.sourceRefs ?? [{ library: packageName, component: name }]
  };
}

function importsFor(components, packageName) {
  return Object.fromEntries(components.map((component) => [
    component.name,
    {
      source: packageName,
      name: component.importName ?? component.name,
      as: component.name
    }
  ]));
}

function fixtureFor(component) {
  const role = component.roles?.[0] ?? 'container';
  return {
    id: `fixture.${role}.${component.name}`,
    role,
    component: component.name,
    semanticNode: {
      role,
      intent: role,
      content: { text: role === 'image' ? '' : `${component.name} content` },
      visual: { width: 160, height: 44, radius: 6 },
      sourceLayerIds: [`fixture-${component.name}`]
    }
  };
}

export function createAdapterAuthoringKit({
  adapterId,
  displayName = null,
  packageName = null,
  versionRange = 'project',
  components = null,
  requiredRoles = defaultRequiredRoles
} = {}) {
  const id = safeId(adapterId);
  const sourcePackage = packageName ?? id;
  const normalizedComponents = (Array.isArray(components) && components.length ? components : defaultComponents(id))
    .map((component) => normalizeComponent(component, id, sourcePackage));
  const rawAdapter = {
    id,
    displayName: displayName ?? id,
    runtime: 'vue3',
    libraryVersionRange: versionRange,
    componentLibraries: [{ id, packageName: sourcePackage, versionRange }],
    imports: importsFor(normalizedComponents, sourcePackage),
    defaultTheme: {},
    themeCapabilities: { tokens: {}, cssVars: {} },
    components: normalizedComponents
  };
  const adapter = normalizeAdapterToV3(rawAdapter);
  const validation = validateAdapterV3(adapter);
  const coveredRoles = new Set(normalizedComponents.flatMap((component) => component.roles ?? []));
  return {
    schemaVersion: ADAPTER_AUTHORING_KIT_SCHEMA_VERSION,
    adapter,
    fixtures: normalizedComponents.map(fixtureFor),
    checklist: {
      requiredRoles,
      missingRoles: requiredRoles.filter((role) => !coveredRoles.has(role)),
      requiredSlots: Object.fromEntries(normalizedComponents.map((component) => [
        component.name,
        (component.slots ?? []).map((slot) => slot.name).sort()
      ])),
      conformanceCommand: 'node src/cli.js validate-adapter <adapter.json> --out <dir>'
    },
    validation
  };
}
