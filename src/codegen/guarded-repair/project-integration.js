import { guardedRepairDiagnostic, validateCssPatchContent } from './schema.js';

export const GUARDED_REPAIR_THEME_TARGET_PATH = 'src/styles/pixelrosetta-theme.css';
export const GUARDED_REPAIR_STYLE_ENTRY_IMPORTS = [
  './styles/pixelrosetta-overrides.css',
  './styles/pixelrosetta-theme.css'
];
export const GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS = [
  'ant-design-vue/dist/reset.css',
  'vant/lib/index.css'
];

const STYLE_ENTRY_PATHS = new Set([
  'src/main.ts',
  'src/main.js',
  'src/main.tsx',
  'src/main.jsx'
]);

const SIDE_EFFECT_IMPORTS = new Set([
  ...GUARDED_REPAIR_STYLE_ENTRY_IMPORTS,
  ...GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS
]);

const CUSTOM_PROPERTY_PATTERN = /^--[a-z0-9-]+$/i;

function projectIntegrationDiagnostic(code, severity, message, details = {}) {
  return guardedRepairDiagnostic(`guardedRepair.projectIntegration.${code}`, severity, message, details);
}

export function isProjectIntegrationSuggestionKind(kind) {
  return kind === 'style-entry-import' ||
    kind === 'theme-token-adjustment' ||
    kind === 'library-style-import';
}

export function projectIntegrationRepairActionId(kind, index) {
  return `repair.project-integration.${kind}.${index + 1}`;
}

export function assertAllowedStyleEntryPath(targetPath) {
  const text = String(targetPath ?? '');
  if (text.split(/[\\/]+/).includes('..')) {
    throw new Error(`style entry path traversal is not allowed: ${targetPath}`);
  }
  if (!STYLE_ENTRY_PATHS.has(text)) {
    throw new Error(`style entry path is not allowlisted: ${targetPath}`);
  }
  return text;
}

export function assertAllowedSideEffectImport(source) {
  const text = String(source ?? '');
  if (!SIDE_EFFECT_IMPORTS.has(text)) {
    throw new Error(`side-effect import is not allowlisted: ${source}`);
  }
  return text;
}

export function insertSideEffectImport(sourceText, importSource) {
  const diagnostics = [];
  let safeImportSource;
  try {
    safeImportSource = assertAllowedSideEffectImport(importSource);
  } catch (error) {
    diagnostics.push(projectIntegrationDiagnostic('importSourceRejected', 'block', error.message, {
      importSource
    }));
    return { code: String(sourceText ?? ''), changed: false, diagnostics };
  }

  const code = String(sourceText ?? '');
  const importPattern = new RegExp(`^\\s*import\\s+['"]${safeImportSource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"];?\\s*$`, 'm');
  if (importPattern.test(code)) {
    return { code, changed: false, diagnostics };
  }

  const importLine = `import '${safeImportSource}';`;
  const lines = code.split('\n');
  let insertAt = 0;
  for (const [index, line] of lines.entries()) {
    if (/^\s*import(?:\s|['"])/.test(line)) {
      insertAt = index + 1;
    }
  }
  lines.splice(insertAt, 0, importLine);
  return { code: lines.join('\n'), changed: true, diagnostics };
}

export function buildThemeCss(variables = {}) {
  const diagnostics = [];
  if (!variables || typeof variables !== 'object' || Array.isArray(variables)) {
    diagnostics.push(projectIntegrationDiagnostic(
      'themeVariablesInvalid',
      'block',
      'Theme variables must be an object'
    ));
    return { content: '', diagnostics };
  }

  const lines = [];
  for (const [name, rawValue] of Object.entries(variables).sort(([left], [right]) => left.localeCompare(right))) {
    if (!CUSTOM_PROPERTY_PATTERN.test(name)) {
      diagnostics.push(projectIntegrationDiagnostic(
        'themeVariableNameRejected',
        'block',
        'Theme variable name must be a CSS custom property',
        { name }
      ));
      continue;
    }
    const value = String(rawValue);
    lines.push(`  ${name}: ${value};`);
  }

  const content = [
    '/* PixelRosetta guarded theme repair */',
    ':root {',
    ...lines,
    '}',
    ''
  ].join('\n');
  diagnostics.push(...validateCssPatchContent(content));
  return { content, diagnostics };
}

export function buildProjectIntegrationAction({ suggestion, index } = {}) {
  const diagnostics = [];
  const id = projectIntegrationRepairActionId(suggestion?.kind ?? 'unknown', index ?? 0);
  if (!isProjectIntegrationSuggestionKind(suggestion?.kind)) {
    diagnostics.push(projectIntegrationDiagnostic(
      'suggestionKindUnsupported',
      'block',
      'Suggestion kind is not a project integration repair kind',
      { kind: suggestion?.kind ?? null }
    ));
    return { action: null, diagnostics };
  }
  if (suggestion?.risk !== 'low') {
    diagnostics.push(projectIntegrationDiagnostic(
      'riskUnsupported',
      'block',
      'Project integration repair suggestions must be low risk',
      { risk: suggestion?.risk ?? null }
    ));
    return { action: null, diagnostics };
  }

  if (suggestion.kind === 'theme-token-adjustment') {
    const { content, diagnostics: cssDiagnostics } = buildThemeCss(suggestion.proposedChange?.cssVariables);
    diagnostics.push(...cssDiagnostics);
    return {
      action: diagnostics.some((diagnostic) => diagnostic.severity === 'block') ? null : {
        id,
        sourceSuggestionId: suggestion.id ?? null,
        kind: 'theme-css-write',
        sourceKind: suggestion.kind,
        risk: 'low',
        requiresAcceptance: true,
        supported: true,
        targetPath: GUARDED_REPAIR_THEME_TARGET_PATH,
        contentFile: 'patches/pixelrosetta-theme.css',
        content,
        evidence: suggestion.evidence ?? []
      },
      diagnostics
    };
  }

  let targetPath;
  let importSource;
  try {
    targetPath = assertAllowedStyleEntryPath(suggestion.proposedChange?.targetPath);
    importSource = assertAllowedSideEffectImport(suggestion.proposedChange?.importSource);
  } catch (error) {
    diagnostics.push(projectIntegrationDiagnostic(
      'importActionRejected',
      'block',
      error.message,
      { suggestionId: suggestion?.id ?? null }
    ));
  }

  return {
    action: diagnostics.some((diagnostic) => diagnostic.severity === 'block') ? null : {
      id,
      sourceSuggestionId: suggestion.id ?? null,
      kind: suggestion.kind === 'library-style-import' ? 'library-style-import' : 'style-entry-import',
      sourceKind: suggestion.kind,
      risk: 'low',
      requiresAcceptance: true,
      supported: true,
      targetPath,
      importSource,
      contentFile: `patches/project-integration/${id}.txt`,
      evidence: suggestion.evidence ?? []
    },
    diagnostics
  };
}
