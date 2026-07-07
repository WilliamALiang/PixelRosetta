export const THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION = 'pixelrosetta.theme-guarded-suggestions.v1';

const QUALITY_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.quality-repair-plan.v1';
const cssVariablePattern = /^--[a-z0-9-]+$/i;
const themeTokenPattern = /^theme\.token\.([a-z][a-zA-Z0-9]*)$/;

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function isThemeCompilerReport(report) {
  return report?.schemaVersion === 'pixelrosetta.theme-compiler.v1' && Array.isArray(report.entries);
}

function supportedEntry(entry = {}) {
  return (entry.strategy === 'project-theme' || entry.strategy === 'official-theme') &&
    (cssVariablePattern.test(String(entry.path ?? '')) || themeTokenPattern.test(String(entry.path ?? ''))) &&
    entry.target != null;
}

function proposedChangeForEntry(entry = {}) {
  const path = String(entry.path ?? '');
  const tokenMatch = path.match(themeTokenPattern);
  if (tokenMatch) {
    return {
      library: entry.library ?? null,
      themeTokens: {
        [entry.property ?? tokenMatch[1]]: entry.target
      }
    };
  }
  return {
    library: entry.library ?? null,
    cssVariables: {
      [path]: entry.target
    }
  };
}

export function createThemeGuardedRepairPlan({
  themeCompilerReport,
  targetPath = 'src/styles/pixelrosetta-theme.css'
} = {}) {
  const diagnostics = [];
  if (!isThemeCompilerReport(themeCompilerReport)) {
    return {
      schemaVersion: QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
      sourceSchemaVersion: THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION,
      targetPath,
      suggestions: [],
      diagnostics: [diagnostic(
        'themeGuardedSuggestions.reportInvalid',
        'block',
        'themeCompilerReport must use schemaVersion pixelrosetta.theme-compiler.v1 and contain entries'
      )]
    };
  }

  const suggestions = [];
  for (const entry of themeCompilerReport.entries) {
    if (!supportedEntry(entry)) {
      diagnostics.push(diagnostic(
        'themeGuardedSuggestions.entryUnsupported',
        'warn',
        'Theme compiler entry cannot be converted to a guarded CSS variable suggestion',
        {
          entryId: entry.id ?? null,
          strategy: entry.strategy ?? null,
          path: entry.path ?? null
        }
      ));
      continue;
    }
    suggestions.push({
      id: `suggestion.theme-compiler.${suggestions.length + 1}`,
      kind: 'theme-token-adjustment',
      risk: 'low',
      proposedChange: proposedChangeForEntry(entry),
      evidence: [
        `theme-compiler:${entry.id ?? entry.path}`,
        `theme-strategy:${entry.strategy}`,
        ...(entry.reasons ?? [])
      ]
    });
  }

  return {
    schemaVersion: QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
    sourceSchemaVersion: THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION,
    targetPath,
    suggestions,
    diagnostics
  };
}
