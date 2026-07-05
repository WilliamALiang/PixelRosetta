import { COMPONENT_MAP_SCHEMA_VERSION } from '../integration/component-map.js';

export const FEEDBACK_MEMORY_SCHEMA_VERSION = 'pixelrosetta.feedback-memory.v1';

function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function normalizeRecord(record, diagnostics) {
  if (!record || typeof record !== 'object') {
    diagnostics.push(diagnostic('feedback.recordInvalid', 'warning', 'Feedback record must be an object'));
    return null;
  }
  if (!record.id) {
    diagnostics.push(diagnostic('feedback.recordIdMissing', 'warning', 'Feedback record is missing id'));
    return null;
  }
  return {
    ...clone(record),
    id: String(record.id),
    kind: String(record.kind ?? 'unknown'),
    status: String(record.status ?? 'pending')
  };
}

function sortedRecords(recordsById) {
  return [...recordsById.values()].sort((left, right) => left.id.localeCompare(right.id));
}

function normalizeProject(project, diagnostics) {
  const projectFingerprint = project?.projectFingerprint ?? project?.fingerprint ?? null;
  if (!projectFingerprint) {
    diagnostics.push(diagnostic(
      'feedback.projectFingerprintMissing',
      'warning',
      'Feedback project is missing projectFingerprint'
    ));
    return null;
  }
  const recordsById = new Map();
  for (const record of project.records ?? []) {
    const normalized = normalizeRecord(record, diagnostics);
    if (!normalized) continue;
    recordsById.set(normalized.id, normalized);
  }
  return {
    projectFingerprint: String(projectFingerprint),
    records: sortedRecords(recordsById)
  };
}

function projectsFromMemory(memory) {
  if (Array.isArray(memory?.projects)) return memory.projects;
  if (memory?.projectFingerprint || memory?.fingerprint) return [memory];
  return [];
}

function sortProjects(projectsByFingerprint) {
  return [...projectsByFingerprint.values()].sort((left, right) => (
    left.projectFingerprint.localeCompare(right.projectFingerprint)
  ));
}

export function normalizeFeedbackMemory(memory = {}) {
  const diagnostics = Array.isArray(memory?.diagnostics) ? clone(memory.diagnostics) : [];
  const projectsByFingerprint = new Map();

  for (const project of projectsFromMemory(memory)) {
    const normalized = normalizeProject(project, diagnostics);
    if (!normalized) continue;
    const existing = projectsByFingerprint.get(normalized.projectFingerprint);
    if (!existing) {
      projectsByFingerprint.set(normalized.projectFingerprint, normalized);
      continue;
    }
    const recordsById = new Map(existing.records.map((record) => [record.id, record]));
    for (const record of normalized.records) {
      recordsById.set(record.id, record);
    }
    projectsByFingerprint.set(normalized.projectFingerprint, {
      projectFingerprint: normalized.projectFingerprint,
      records: sortedRecords(recordsById)
    });
  }

  return {
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: sortProjects(projectsByFingerprint),
    diagnostics
  };
}

export function memoryForProject(memory = {}, projectFingerprint = null) {
  if (!projectFingerprint) return null;
  const normalized = normalizeFeedbackMemory(memory);
  const project = normalized.projects.find((entry) => entry.projectFingerprint === projectFingerprint);
  return project ? clone(project) : null;
}

export function mergeFeedbackMemory({ current = {}, feedback = {}, projectFingerprint = null } = {}) {
  const normalizedCurrent = normalizeFeedbackMemory(current);
  const normalizedFeedback = normalizeFeedbackMemory(feedback);
  const diagnostics = [
    ...(normalizedCurrent.diagnostics ?? []),
    ...(normalizedFeedback.diagnostics ?? [])
  ];
  if (!projectFingerprint) {
    return {
      ...normalizedCurrent,
      diagnostics: [
        ...diagnostics,
        diagnostic('feedback.projectFingerprintMissing', 'warning', 'mergeFeedbackMemory requires projectFingerprint')
      ]
    };
  }

  const projectsByFingerprint = new Map(normalizedCurrent.projects.map((project) => [
    project.projectFingerprint,
    clone(project)
  ]));
  for (const project of normalizedFeedback.projects) {
    if (project.projectFingerprint !== projectFingerprint) {
      diagnostics.push(diagnostic(
        'feedback.projectFingerprintMismatch',
        'warning',
        'Feedback project fingerprint does not match current project',
        { expected: projectFingerprint, actual: project.projectFingerprint }
      ));
      continue;
    }
    const existing = projectsByFingerprint.get(projectFingerprint) ?? { projectFingerprint, records: [] };
    const recordsById = new Map(existing.records.map((record) => [record.id, record]));
    for (const record of project.records) {
      recordsById.set(record.id, record);
    }
    projectsByFingerprint.set(projectFingerprint, {
      projectFingerprint,
      records: sortedRecords(recordsById)
    });
  }

  return {
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: sortProjects(projectsByFingerprint),
    diagnostics
  };
}

function defaultStylePolicy(binding = {}, record = {}) {
  return binding.stylePolicy ?? record.stylePolicy ?? {
    themeFirst: true,
    allowSharedOverride: true,
    allowComponentOverride: false
  };
}

function componentMapEntry(record) {
  const binding = record.binding ?? {};
  return {
    signature: clone(record.signature),
    binding: {
      library: binding.library,
      component: binding.component,
      props: clone(binding.props ?? {}),
      slots: clone(binding.slots ?? { default: 'text' }),
      stylePolicy: clone(defaultStylePolicy(binding, record))
    },
    evidence: [`feedback-memory:${record.id}`, ...(record.evidence ?? [])],
    ranking: {
      scoreBreakdown: clone(record.scoreBreakdown ?? null),
      reasons: clone(record.reasons ?? record.evidence ?? [])
    },
    confidence: typeof record.confidence === 'number' ? record.confidence : 1,
    sourceRefs: clone(record.sourceRefs ?? [])
  };
}

export function componentMapFromFeedback(memory = {}, projectFingerprint = null) {
  const project = memoryForProject(memory, projectFingerprint);
  if (!project) return null;
  const entries = [];
  const diagnostics = [];

  for (const record of project.records) {
    if (record.kind !== 'component-mapping') continue;
    if (record.status === 'rejected') {
      diagnostics.push(diagnostic(
        'feedback.mappingRejected',
        'warning',
        'Rejected component mapping feedback was not converted to binding memory',
        { recordId: record.id, reason: record.reason ?? null }
      ));
      continue;
    }
    if (record.status !== 'approved') continue;
    if (!record.signature || !record.binding?.library || !record.binding?.component) {
      diagnostics.push(diagnostic(
        'feedback.mappingInvalid',
        'warning',
        'Approved component mapping feedback is missing signature or binding',
        { recordId: record.id }
      ));
      continue;
    }
    entries.push(componentMapEntry(record));
  }

  return {
    schemaVersion: COMPONENT_MAP_SCHEMA_VERSION,
    projectFingerprint,
    entries,
    diagnostics
  };
}
