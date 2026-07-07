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
const THEME_SOURCE_PATH_PATTERN = /^src\/(?:styles|theme)\/[a-z0-9._/-]+\.(?:css|scss|less|ts|js|mts|mjs)$/i;
const THEME_TOKEN_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const THEME_LIBRARY_VARIABLE_PREFIXES = [
  { library: 'vant', prefix: '--van-' },
  { library: 'ant-design-vue', prefix: '--ant-' }
];
const ANT_DESIGN_VUE_TOKEN_NAMES = new Set(['colorPrimary', 'borderRadius', 'controlHeight', 'fontSize']);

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

function projectThemeSources(projectContext) {
  return Array.isArray(projectContext?.themeSources) ? projectContext.themeSources : [];
}

function isThemeSourcePathCandidate(targetPath) {
  return THEME_SOURCE_PATH_PATTERN.test(String(targetPath ?? ''));
}

function inferThemeLibraries({ cssVariables = {}, themeTokens = {}, library = null } = {}) {
  if (library) {
    return new Set([library]);
  }
  const names = Object.keys(cssVariables && typeof cssVariables === 'object' && !Array.isArray(cssVariables)
    ? cssVariables
    : {});
  const libraries = new Set(THEME_LIBRARY_VARIABLE_PREFIXES
    .filter(({ prefix }) => names.some((name) => name.startsWith(prefix)))
    .map(({ library }) => library));
  const tokenNames = Object.keys(themeTokens && typeof themeTokens === 'object' && !Array.isArray(themeTokens)
    ? themeTokens
    : {});
  if (tokenNames.some((name) => ANT_DESIGN_VUE_TOKEN_NAMES.has(name))) {
    libraries.add('ant-design-vue');
  }
  return libraries;
}

export function findProjectThemeSource({ projectContext = null, cssVariables = {}, themeTokens = {}, library = null } = {}) {
  const inferredLibraries = inferThemeLibraries({ cssVariables, themeTokens, library });
  const sources = projectThemeSources(projectContext)
    .filter((source) => typeof source?.source === 'string' && isThemeSourcePathCandidate(source.source));
  return sources.find((source) => inferredLibraries.size === 0 || inferredLibraries.has(source.library)) ?? null;
}

export function hasProjectThemeSource(projectContext) {
  return Boolean(findProjectThemeSource({ projectContext }));
}

export function assertAllowedThemeWritePath(targetPath, { projectContext = null, allowProjectThemeSource = false } = {}) {
  const text = String(targetPath ?? '');
  if (text.split(/[\\/]+/).includes('..')) {
    throw new Error(`theme write path traversal is not allowed: ${targetPath}`);
  }
  if (text === GUARDED_REPAIR_THEME_TARGET_PATH) {
    return text;
  }
  if (!isThemeSourcePathCandidate(text)) {
    throw new Error(`theme write path is not allowlisted: ${targetPath}`);
  }
  const sourceIsKnown = projectThemeSources(projectContext).some((source) => source?.source === text);
  if (!sourceIsKnown && !allowProjectThemeSource) {
    throw new Error(`theme write path must come from projectContext themeSources: ${targetPath}`);
  }
  return text;
}

function themeSourceContentFile(targetPath) {
  const extension = String(targetPath).match(/\.([a-z0-9]+)$/i)?.[0] ?? '.txt';
  const safeName = String(targetPath)
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `patches/project-integration/theme-source-${safeName}${extension}`;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

function validateThemeTokens(tokens = {}) {
  const diagnostics = [];
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) {
    diagnostics.push(projectIntegrationDiagnostic(
      'themeTokensInvalid',
      'block',
      'Theme tokens must be an object'
    ));
    return diagnostics;
  }
  for (const name of Object.keys(tokens)) {
    if (!THEME_TOKEN_PATTERN.test(name)) {
      diagnostics.push(projectIntegrationDiagnostic(
        'themeTokenNameRejected',
        'block',
        'Theme token name must be a safe identifier',
        { name }
      ));
    }
  }
  return diagnostics;
}

function formatThemeTokenValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function upsertThemeCssVariables(sourceText, variables = {}, actionId = 'theme-token-adjustment') {
  const diagnostics = [];
  const { diagnostics: variableDiagnostics } = buildThemeCss(variables);
  diagnostics.push(...variableDiagnostics);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return { content: String(sourceText ?? ''), diagnostics };
  }

  let content = String(sourceText ?? '');
  const missing = {};
  for (const [name, rawValue] of Object.entries(variables).sort(([left], [right]) => left.localeCompare(right))) {
    const declarationPattern = new RegExp(`(${escapeRegExp(name)}\\s*:\\s*)([^;]+)(;)`);
    if (declarationPattern.test(content)) {
      content = content.replace(declarationPattern, `$1${String(rawValue)}$3`);
    } else {
      missing[name] = rawValue;
    }
  }

  if (Object.keys(missing).length > 0) {
    const { content: missingContent, diagnostics: missingDiagnostics } = buildThemeCss(missing);
    diagnostics.push(...missingDiagnostics);
    if (!diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
      content = `${content.replace(/\s*$/, '\n')}\n${missingContent}`;
    }
  }

  diagnostics.push(...validateCssPatchContent(content).map((diagnostic) => ({
    ...diagnostic,
    actionId
  })));
  return { content, diagnostics };
}

export function upsertThemeTokens(sourceText, tokens = {}, actionId = 'theme-token-adjustment') {
  const diagnostics = validateThemeTokens(tokens);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return { content: String(sourceText ?? ''), diagnostics };
  }

  let content = String(sourceText ?? '');
  const missing = {};
  for (const [name, rawValue] of Object.entries(tokens).sort(([left], [right]) => left.localeCompare(right))) {
    const declarationPattern = new RegExp(`(${escapeRegExp(name)}\\s*:\\s*)(["'][^"']*["']|-?\\d+(?:\\.\\d+)?)(\\s*,?)`);
    if (declarationPattern.test(content)) {
      content = content.replace(declarationPattern, `$1${formatThemeTokenValue(rawValue)}$3`);
    } else {
      missing[name] = rawValue;
    }
  }

  if (Object.keys(missing).length > 0) {
    const tokenBlockPattern = /(token\s*:\s*\{)([\s\S]*?)(\n\s*\})/;
    if (!tokenBlockPattern.test(content)) {
      diagnostics.push(projectIntegrationDiagnostic(
        'themeTokenBlockMissing',
        'block',
        'Theme token source must contain a token object for guarded token insertion',
        { actionId }
      ));
    } else {
      const insertion = Object.entries(missing)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, value]) => `    ${name}: ${formatThemeTokenValue(value)},`)
        .join('\n');
      content = content.replace(tokenBlockPattern, (_, open, body, close) => `${open}${body.replace(/\s*$/, '\n')}${insertion}${close}`);
    }
  }

  diagnostics.push(...validateCssPatchContent(content).map((diagnostic) => ({
    ...diagnostic,
    actionId
  })));
  return { content, diagnostics };
}

export function buildProjectIntegrationAction({ suggestion, index, projectContext = null } = {}) {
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
    const cssVariables = suggestion.proposedChange?.cssVariables;
    const themeTokens = suggestion.proposedChange?.themeTokens;
    const projectThemeSource = findProjectThemeSource({
      projectContext,
      cssVariables,
      themeTokens,
      library: suggestion.proposedChange?.library
    });
    let targetPath = projectThemeSource?.source ?? suggestion.proposedChange?.targetPath ?? GUARDED_REPAIR_THEME_TARGET_PATH;
    try {
      targetPath = assertAllowedThemeWritePath(targetPath, { projectContext });
    } catch (error) {
      diagnostics.push(projectIntegrationDiagnostic(
        'themeWriteTargetRejected',
        'block',
        error.message,
        { suggestionId: suggestion?.id ?? null, targetPath }
      ));
    }
    const sourceTheme = targetPath !== GUARDED_REPAIR_THEME_TARGET_PATH;
    if (!sourceTheme && themeTokens && Object.keys(themeTokens).length > 0 && (!cssVariables || Object.keys(cssVariables).length === 0)) {
      diagnostics.push(projectIntegrationDiagnostic(
        'themeTokenSourceMissing',
        'block',
        'Theme token adjustment requires an existing project theme source',
        { suggestionId: suggestion?.id ?? null }
      ));
    }
    const { content, diagnostics: cssDiagnostics } = sourceTheme
      ? { content: '', diagnostics: [] }
      : buildThemeCss(cssVariables);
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
        targetPath,
        contentFile: sourceTheme ? themeSourceContentFile(targetPath) : 'patches/pixelrosetta-theme.css',
        content,
        cssVariables,
        themeTokens,
        themeSource: sourceTheme ? {
          strategy: 'project-theme-source',
          source: targetPath,
          library: projectThemeSource?.library ?? null
        } : {
          strategy: 'unified-theme-override',
          source: targetPath
        },
        evidence: suggestion.evidence ?? []
      },
      diagnostics
    };
  }

  if (
    suggestion.kind === 'style-entry-import' &&
    suggestion.proposedChange?.importSource === './styles/pixelrosetta-theme.css' &&
    hasProjectThemeSource(projectContext)
  ) {
    const themeSource = findProjectThemeSource({ projectContext });
    diagnostics.push(projectIntegrationDiagnostic(
      'styleEntryImportSuperseded',
      'info',
      'Existing project theme source detected; adjust the source theme file instead of importing PixelRosetta theme override CSS.',
      {
        suggestionId: suggestion.id ?? null,
        importSource: suggestion.proposedChange.importSource,
        themeSource: themeSource?.source ?? null
      }
    ));
    return { action: null, diagnostics, skipped: true };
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
