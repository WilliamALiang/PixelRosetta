export const GUARDED_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-plan.v1';
export const GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-apply-report.v1';
export const GUARDED_REPAIR_ALLOWED_TARGET_PATH = 'src/styles/pixelrosetta-overrides.css';

const SUPPORTED_SUGGESTION_KINDS = new Set([
  'shared-override-adjustment',
  'visual-layout-review'
]);

const UNSAFE_COMMAND_PATTERN =
  /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx|run)\b|\bnpx\b|\bvite\b|\bnode\s+(?:\.\/)?scripts\/[^\s"'`]+|\b(?:exec|spawn)\s*\(|\brm\s+-(?:r[fm]*|f)\b/i;

export function guardedRepairDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

export function guardedRepairStatus({ actions = [], diagnostics = [] } = {}) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) return 'blocked';
  if (actions.some((action) => action.supported === true)) return 'needs-review';
  return 'clean';
}

export function isSupportedSuggestionKind(kind) {
  return SUPPORTED_SUGGESTION_KINDS.has(kind);
}

export function repairActionId(kind, index) {
  return `repair.${kind}.${index + 1}`;
}

export function assertAllowedRepairTargetPath(targetPath) {
  const text = String(targetPath ?? '');
  if (text.split(/[\\/]+/).includes('..')) {
    throw new Error(`repair target path traversal is not allowed: ${targetPath}`);
  }
  if (text !== GUARDED_REPAIR_ALLOWED_TARGET_PATH) {
    throw new Error(`repair target path is not allowlisted: ${targetPath}`);
  }
  return text;
}

export function validateCssPatchContent(content) {
  const diagnostics = [];
  const text = String(content ?? '');
  if (/(^|[^-]):deep\b|::v-deep\b/.test(text)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.css.deepSelectorRejected',
      'block',
      'CSS patch must not use deep selectors'
    ));
  }
  if (/@import\s+(?:url\()?["']?https?:\/\//i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.css.remoteImportRejected',
      'block',
      'CSS patch must not import remote URLs'
    ));
  }
  if (/url\(\s*["']?javascript:/i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.css.javascriptUrlRejected',
      'block',
      'CSS patch must not contain javascript: URLs'
    ));
  }
  if (/(^|\n)\s*(?:\*|html|body)\s*\{/i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.css.globalSelectorRejected',
      'block',
      'CSS patch must not target global reset selectors'
    ));
  }
  if (UNSAFE_COMMAND_PATTERN.test(text)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.css.unsafeCommandTextRejected',
      'block',
      'CSS patch must not contain unsafe command text'
    ));
  }
  return diagnostics;
}
