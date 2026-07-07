import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export const INTEGRATION_VALIDATION_SCHEMA_VERSION = 'pixelrosetta.integration-validation.v1';
export const SUPPORTED_APPLY_WRITE_ACTION_KINDS = new Set([
  'create-generated-file',
  'update-generated-file',
  'shared-style-override'
]);

function diagnostic(code, severity, message, actionId = null, path = null) {
  return { code, severity, message, ...(actionId ? { actionId } : {}), ...(path ? { path } : {}) };
}

export function assertInsideProject(projectRoot, relativePath) {
  const root = resolve(projectRoot);
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error(`path escapes projectRoot: ${relativePath}`);
  }
  return target;
}

export async function fileHash(filePath) {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) {
    return null;
  }
  const content = await readFile(filePath);
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

function statusFromDiagnostics(diagnostics) {
  if (diagnostics.some((item) => item.severity === 'block')) {
    return 'block';
  }
  if (diagnostics.some((item) => item.severity === 'warn')) {
    return 'warn';
  }
  return 'pass';
}

function isReviewableWriteAction(action) {
  return action?.supported === true &&
    action.operation === 'write-file' &&
    typeof action.contentFile === 'string' &&
    action.contentFile.length > 0;
}

export function isApplyableSupportedWriteAction(action) {
  return action?.supported === true &&
    SUPPORTED_APPLY_WRITE_ACTION_KINDS.has(action.kind) &&
    action.operation === 'write-file' &&
    typeof action.contentFile === 'string' &&
    action.contentFile.length > 0;
}

async function canonicalPath(filePath) {
  if (!filePath) {
    return null;
  }
  return realpath(filePath).catch(() => resolve(filePath));
}

export async function validateIntegrationPlan({
  plan,
  projectRoot = plan?.project?.root,
  acceptedActionIds = [],
  mode = 'apply'
} = {}) {
  const diagnostics = [];
  const canonicalProjectRoot = await canonicalPath(projectRoot);
  const canonicalPlanRoot = await canonicalPath(plan?.project?.root);
  if (plan?.schemaVersion !== 'pixelrosetta.integration-plan.v1') {
    diagnostics.push(
      diagnostic(
        'integration.schemaInvalid',
        'block',
        'Integration plan schemaVersion is invalid'
      )
    );
  }
  if (!canonicalProjectRoot || !canonicalPlanRoot || canonicalProjectRoot !== canonicalPlanRoot) {
    diagnostics.push(
      diagnostic(
        'integration.projectRootMismatch',
        'block',
        'Plan project root must match requested projectRoot'
      )
    );
  }

  const accepted = new Set(acceptedActionIds);
  for (const action of plan?.actions ?? []) {
    if (action.targetPath) {
      try {
        const target = assertInsideProject(projectRoot, action.targetPath);
        if (action.preflight?.targetHash) {
          const currentHash = await fileHash(target);
          if (currentHash !== action.preflight.targetHash) {
            diagnostics.push(
              diagnostic(
                'integration.preflightHashMismatch',
                'block',
                `Preflight hash mismatch for ${action.targetPath}`,
                action.id,
                action.targetPath
              )
            );
          }
        }
      } catch {
        diagnostics.push(
          diagnostic(
            'integration.pathEscapesProject',
            'block',
            `Action target escapes projectRoot: ${action.targetPath}`,
            action.id,
            action.targetPath
          )
        );
      }
    }
    if (mode === 'apply' && isReviewableWriteAction(action) && !isApplyableSupportedWriteAction(action)) {
      diagnostics.push(
        diagnostic(
          'integration.actionUnsupported',
          'warn',
          `Action is review-only in v6 apply mode: ${action.id}`,
          action.id,
          action.targetPath ?? null
        )
      );
    }
    if (mode === 'apply' && isApplyableSupportedWriteAction(action) && !accepted.has(action.id)) {
      diagnostics.push(
        diagnostic(
          'integration.actionNotAccepted',
          'block',
          `Action requires explicit acceptance: ${action.id}`,
          action.id,
          action.targetPath ?? null
        )
      );
    }
    if (mode === 'apply' && action.supported === false) {
      diagnostics.push(
        diagnostic(
          'integration.actionUnsupported',
          'warn',
          `Action is review-only in v6: ${action.id}`,
          action.id,
          action.targetPath ?? null
        )
      );
    }
  }

  return {
    schemaVersion: INTEGRATION_VALIDATION_SCHEMA_VERSION,
    status: statusFromDiagnostics(diagnostics),
    diagnostics
  };
}
