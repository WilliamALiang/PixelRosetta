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

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function recordTime(record) {
  const value = Date.parse(record.updatedAt ?? record.createdAt ?? '');
  return Number.isFinite(value) ? value : 0;
}

function isStaleRecord(record, { staleBefore = null, now = new Date() } = {}) {
  if (record.expiresAt && Date.parse(record.expiresAt) < Date.parse(now)) {
    return true;
  }
  if (!staleBefore) {
    return false;
  }
  const updatedAt = Date.parse(record.updatedAt ?? record.createdAt ?? '');
  return Number.isFinite(updatedAt) && updatedAt < Date.parse(staleBefore);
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

export function summarizeFeedbackMemory(memory = {}, {
  projectFingerprint = null,
  staleBefore = null,
  now = new Date()
} = {}) {
  const normalized = normalizeFeedbackMemory(memory);
  const projects = projectFingerprint
    ? normalized.projects.filter((project) => project.projectFingerprint === projectFingerprint)
    : normalized.projects;
  const mismatchedProjectCount = projectFingerprint
    ? normalized.projects.filter((project) => project.projectFingerprint !== projectFingerprint).length
    : 0;
  const records = projects.flatMap((project) => project.records.map((record) => ({
    ...record,
    projectFingerprint: project.projectFingerprint
  })));
  const conflictKeys = new Map();
  for (const record of records) {
    if (record.kind !== 'component-mapping' || record.status !== 'approved' || !record.signature) {
      continue;
    }
    const key = stableJson(record.signature);
    const bindings = conflictKeys.get(key) ?? new Set();
    bindings.add(stableJson(record.binding ?? {}));
    conflictKeys.set(key, bindings);
  }
  const conflictCount = [...conflictKeys.values()].filter((bindings) => bindings.size > 1).length;
  const staleCount = records.filter((record) => isStaleRecord(record, { staleBefore, now })).length;

  return {
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projectFingerprint,
    projectCount: projects.length,
    recordCount: records.length,
    approvedCount: records.filter((record) => record.status === 'approved').length,
    rejectedCount: records.filter((record) => record.status === 'rejected').length,
    pendingCount: records.filter((record) => record.status === 'pending').length,
    staleCount,
    mismatchedProjectCount,
    conflictCount,
    diagnostics: normalized.diagnostics
  };
}

export function pruneFeedbackMemory(memory = {}, {
  projectFingerprint = null,
  keepRejected = true,
  staleBefore = null,
  now = new Date()
} = {}) {
  const normalized = normalizeFeedbackMemory(memory);
  const projects = normalized.projects
    .filter((project) => !projectFingerprint || project.projectFingerprint === projectFingerprint)
    .map((project) => ({
      projectFingerprint: project.projectFingerprint,
      records: project.records.filter((record) => {
        if (!keepRejected && record.status === 'rejected') return false;
        return !isStaleRecord(record, { staleBefore, now });
      })
    }))
    .filter((project) => project.records.length > 0);

  return {
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: sortProjects(new Map(projects.map((project) => [project.projectFingerprint, project]))),
    diagnostics: normalized.diagnostics
  };
}

export function mergeFeedbackMemories(memories = [], { projectFingerprint = null } = {}) {
  const diagnostics = [];
  const projectsByFingerprint = new Map();

  for (const memory of memories) {
    const normalized = normalizeFeedbackMemory(memory);
    diagnostics.push(...(normalized.diagnostics ?? []));
    for (const project of normalized.projects) {
      if (projectFingerprint && project.projectFingerprint !== projectFingerprint) {
        diagnostics.push(diagnostic(
          'feedback.projectFingerprintMismatch',
          'warning',
          'Feedback project fingerprint does not match current project',
          { expected: projectFingerprint, actual: project.projectFingerprint }
        ));
        continue;
      }
      const existing = projectsByFingerprint.get(project.projectFingerprint) ?? {
        projectFingerprint: project.projectFingerprint,
        records: []
      };
      const recordsById = new Map(existing.records.map((record) => [record.id, record]));
      for (const record of project.records) {
        const current = recordsById.get(record.id);
        if (!current || recordTime(record) >= recordTime(current)) {
          recordsById.set(record.id, record);
        }
      }
      projectsByFingerprint.set(project.projectFingerprint, {
        projectFingerprint: project.projectFingerprint,
        records: sortedRecords(recordsById)
      });
    }
  }

  return {
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: sortProjects(projectsByFingerprint),
    diagnostics
  };
}
