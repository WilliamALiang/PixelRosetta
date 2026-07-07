import { FEEDBACK_MEMORY_SCHEMA_VERSION, normalizeFeedbackMemory } from '../memory/feedback.js';

export const REVIEW_ACTIONS_SCHEMA_VERSION = 'pixelrosetta.review-actions.v1';

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function feedbackStatus(status) {
  if (status === 'accepted' || status === 'approved') return 'approved';
  if (status === 'rejected') return 'rejected';
  if (status === 'pending') return 'pending';
  return null;
}

function feedbackKind(action = {}) {
  if (action.kind) return action.kind;
  if (action.signature && action.binding) return 'component-mapping';
  if (action.slotAssignment) return 'slot';
  if (action.theme) return 'theme';
  if (action.style) return 'style';
  return 'unknown';
}

function feedbackRecord(action = {}, diagnostics) {
  const id = String(action.id ?? '').trim();
  if (!id) {
    diagnostics.push(diagnostic('reviewActions.idMissing', 'warning', 'Review action is missing id'));
    return null;
  }
  const status = feedbackStatus(action.status);
  if (!status) {
    diagnostics.push(diagnostic(
      'reviewActions.statusInvalid',
      'warning',
      'Review action status must be accepted, approved, rejected, or pending',
      { actionId: id, status: action.status ?? null }
    ));
    return null;
  }
  return {
    id: `review.${id}`,
    kind: feedbackKind(action),
    status,
    createdAt: action.createdAt ?? '1970-01-01T00:00:00.000Z',
    updatedAt: action.updatedAt ?? action.createdAt ?? '1970-01-01T00:00:00.000Z',
    ...(action.signature ? { signature: action.signature } : {}),
    ...(action.binding ? { binding: action.binding } : {}),
    ...(action.slotAssignment ? { slotAssignment: action.slotAssignment } : {}),
    ...(action.theme ? { theme: action.theme } : {}),
    ...(action.style ? { style: action.style } : {}),
    ...(action.reason ? { reason: action.reason } : {}),
    evidence: [`review-action:${id}`, ...(action.evidence ?? [])]
  };
}

export function reviewActionsToFeedbackMemory({
  projectFingerprint = null,
  actions = []
} = {}) {
  const diagnostics = [];
  if (!projectFingerprint) {
    return {
      schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
      sourceSchemaVersion: REVIEW_ACTIONS_SCHEMA_VERSION,
      projects: [],
      diagnostics: [diagnostic(
        'reviewActions.projectFingerprintMissing',
        'error',
        'projectFingerprint is required before review actions can become feedback memory'
      )]
    };
  }
  if (!Array.isArray(actions)) {
    return {
      schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
      sourceSchemaVersion: REVIEW_ACTIONS_SCHEMA_VERSION,
      projects: [],
      diagnostics: [diagnostic(
        'reviewActions.actionsInvalid',
        'error',
        'actions must be an array'
      )]
    };
  }
  const records = actions
    .map((action) => feedbackRecord(action, diagnostics))
    .filter(Boolean);
  const memory = normalizeFeedbackMemory({
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: [{
      projectFingerprint,
      records
    }],
    diagnostics
  });
  return {
    ...memory,
    sourceSchemaVersion: REVIEW_ACTIONS_SCHEMA_VERSION
  };
}
