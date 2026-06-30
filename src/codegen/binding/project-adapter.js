import { COMPONENT_BINDING_PROTOCOL_VERSION } from './protocol.js';

function importSourceFor(file) {
  return file.startsWith('src/') ? `@/${file.slice('src/'.length)}` : file;
}

function componentStylePolicy() {
  return {
    mode: 'theme-first',
    allowInlineStyle: false,
    allowSharedOverride: true,
    allowScopedClass: true,
    allowDeepSelector: false,
    allowedProperties: ['width', 'height', 'margin', 'font-size'],
    blockedProperties: ['internal-padding']
  };
}

function evidenceFor(localComponent) {
  return Array.isArray(localComponent.evidence) ? localComponent.evidence : [localComponent.file];
}

export function buildProjectAdapter(projectContext) {
  const imports = {};
  const components = [];
  for (const localComponent of projectContext.localComponents ?? []) {
    imports[localComponent.name] = {
      source: importSourceFor(localComponent.file),
      name: 'default',
      as: localComponent.name
    };
    components.push({
      name: localComponent.name,
      roles: localComponent.roles ?? ['container'],
      props: localComponent.props ?? {},
      slots: localComponent.slots ?? [],
      evidence: evidenceFor(localComponent),
      confidence: localComponent.confidence ?? 0.5,
      projectConfidence: localComponent.confidence ?? 0.5,
      reasons: localComponent.reasons ?? [],
      diagnostics: localComponent.diagnostics ?? [],
      sourceRefs: localComponent.sourceRefs ?? [],
      stylePolicy: componentStylePolicy(localComponent)
    });
  }

  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    id: 'project-local',
    displayName: 'Project Local Components',
    libraryVersionRange: 'project',
    runtime: 'vue3',
    imports,
    components: components.sort((a, b) => a.name.localeCompare(b.name)),
    diagnostics: projectContext.diagnostics ?? []
  };
}
