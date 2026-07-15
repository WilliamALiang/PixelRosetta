const ARTIFACT_SCHEMA_VERSION = 'pixelrosetta.artifacts.v1';
const SUPPORTED_ROLES = new Set(['page', 'preview', 'asset', 'report', 'manifest']);
const PATH_FIELDS = new Map([
  ['manifestPath', 'manifest'],
  ['deliveryManifestPath', 'manifest'],
  ['designExportManifestPath', 'manifest'],
  ['artifactPath', 'page'],
  ['pageSpecPath', 'page'],
  ['semanticPageSpecPath', 'page'],
  ['previewPath', 'preview'],
  ['debugFlatPreviewPath', 'preview'],
  ['screenshotPath', 'preview'],
  ['diffImagePath', 'preview'],
  ['referenceArtboardPath', 'asset'],
  ['diagnosticsPath', 'report'],
  ['domFidelityReportPath', 'report'],
  ['resourceBindingsReportPath', 'report'],
  ['previewLayoutReportPath', 'report'],
  ['semanticRequestPath', 'report'],
  ['semanticValidationPath', 'report'],
  ['reportFile', 'report'],
  ['repairPlanFile', 'report'],
  ['planFile', 'report'],
  ['handoffFile', 'report']
]);

function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function fileRole(value) {
  const role = String(record(value).role ?? '');
  if (/asset|image|font/i.test(role)) return 'asset';
  if (/preview|screenshot/i.test(role)) return 'preview';
  if (/report|diagnostic|plan/i.test(role)) return 'report';
  if (/manifest/i.test(role)) return 'manifest';
  return 'page';
}

function append(entries, seen, role, path, pageId) {
  if (!SUPPORTED_ROLES.has(role) || typeof path !== 'string' || !path.trim()) return;
  const key = JSON.stringify([role, path, pageId ?? '']);
  if (seen.has(key)) return;
  seen.add(key);
  entries.push({ role, path, ...(pageId ? { pageId } : {}) });
}

function collectContainer(value, entries, seen, inheritedPageId) {
  const container = record(value);
  const pageId = typeof container.pageId === 'string' ? container.pageId : inheritedPageId;
  for (const [field, role] of PATH_FIELDS) append(entries, seen, role, container[field], pageId);
  for (const file of Array.isArray(container.files) ? container.files : []) {
    append(entries, seen, fileRole(file), record(file).path, pageId);
  }
  for (const item of Array.isArray(container.items) ? container.items : []) {
    collectContainer(item, entries, seen, pageId);
  }
  for (const nested of [container.codegen, container.manifest, container.deliveryManifest]) {
    if (nested) collectContainer(nested, entries, seen, pageId);
  }
  const delivery = record(container.manifest ?? container.deliveryManifest);
  for (const page of Array.isArray(delivery.pages) ? delivery.pages : []) {
    collectContainer(page, entries, seen, pageId);
  }
}

export function withArtifactIndex(structuredContent) {
  const original = record(structuredContent);
  const artifacts = [];
  collectContainer(original, artifacts, new Set());
  return {
    ...original,
    artifactSchemaVersion: ARTIFACT_SCHEMA_VERSION,
    artifacts
  };
}
