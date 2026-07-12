import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { lstat, open, readdir, readFile } from 'node:fs/promises';
import { extname, join, posix, resolve } from 'node:path';

import { parseDesignFile } from '../../core/pipeline.js';
import { DEFAULT_INPUT_LIMITS } from '../../security/input-limits.js';
import { throwIfProductionCancelled } from '../cancellation.js';
import { createProductionDiagnostic } from '../diagnostics.js';
import { validateNativeEvidencePackContract, NATIVE_EVIDENCE_VALIDATION_SCHEMA_VERSION } from './contracts.js';
import { collectSketchFontInventory, inspectFontFaces, resolveEvidenceFonts } from './fonts.js';
import { inspectEvidencePng } from './png.js';
import { collectNativeEvidenceRequirements } from './requirements.js';
import { canonicalEvidenceRoot, nativeEvidenceManifestSemanticHash } from './attestation.js';

const ROOT_JSON = ['manifest.json', 'layer-index.json', 'fonts.json', 'export-diagnostics.json', 'producer-attestation.json', 'checksums.json'];
const ROOT_FILES = new Set([...ROOT_JSON, 'producer-attestation.sig']);
const ROOT_DIRS = new Set(['reference', 'layers', 'fonts', 'assets']);
const sha256 = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

function block(code, message, path = null, sourceLayerIds = []) {
  return createProductionDiagnostic({ code, severity: 'block', owner: 'evidence-producer', retryable: true, message, evidenceRefs: path ? [path] : [], sourceLayerIds, remediation: { action: 'regenerate-native-evidence', requiredInputs: ['native evidence pack'] } });
}

function safePath(value) {
  return typeof value === 'string' && value.length > 0 && !value.includes('\\') && !value.includes('\0') && posix.normalize(value) === value && !value.startsWith('/') && !value.startsWith('../');
}

function boundedLimits(overrides = {}) {
  const limits = { ...DEFAULT_INPUT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${key} must be a positive safe integer`);
    if (value > DEFAULT_INPUT_LIMITS[key]) throw new TypeError(`${key} may not exceed the production limit`);
  }
  return Object.freeze(limits);
}

async function scanPack(packDir, limits, signal) {
  const root = resolve(packDir); const entries = new Map(); const diagnostics = []; let count = 0; let total = 0;
  let rootStat;
  try { rootStat = await lstat(root); } catch (error) { if (error.code === 'ENOENT') return { root, entries, diagnostics: [block('production.evidence.packMissing', 'Native evidence pack is missing.')] }; throw error; }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) return { root, entries, diagnostics: [block('production.evidence.symlink', 'Native evidence pack root must be a non-symlink directory.')] };
  async function visit(dir, prefix = '') {
    for (const name of (await readdir(dir)).sort((a, b) => Buffer.from(a).compare(Buffer.from(b)))) {
      throwIfProductionCancelled(signal); count += 1;
      if (count > limits.maxEntries) { diagnostics.push(block('production.evidence.tooManyFiles', 'Native evidence entry limit exceeded.')); return; }
      const relativePath = prefix ? `${prefix}/${name}` : name; const path = join(dir, name); const stat = await lstat(path);
      const type = stat.isSymbolicLink() ? 'symlink' : stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : 'special';
      entries.set(relativePath, { relativePath, path, type, size: stat.size, dev: stat.dev, ino: stat.ino, mtimeMs: stat.mtimeMs, mode: stat.mode });
      if (type === 'symlink') diagnostics.push(block('production.evidence.symlink', `Pack path is a symlink: ${relativePath}`, relativePath));
      else if (type === 'special') diagnostics.push(block('production.evidence.specialFile', `Pack path is special: ${relativePath}`, relativePath));
      else if (type === 'directory') await visit(path, relativePath);
      else {
        total += stat.size;
        if (stat.size > limits.maxEntryBytes) diagnostics.push(block('production.evidence.fileTooLarge', `Pack file is too large: ${relativePath}`, relativePath));
        if (stat.mode & 0o111) diagnostics.push(block('production.evidence.executable', `Pack file is executable: ${relativePath}`, relativePath));
        if (total > limits.maxExpandedBytes) diagnostics.push(block('production.evidence.totalSizeExceeded', 'Native evidence pack byte limit exceeded.'));
      }
    }
  }
  await visit(root); return { root, entries, diagnostics };
}

async function stableRead(record, maxBytes, signal) {
  if (!record || record.type !== 'file') return null;
  if (record.size > maxBytes) throw new Error('bounded file limit exceeded');
  if (!constants.O_NOFOLLOW) throw new Error('O_NOFOLLOW unavailable');
  const handle = await open(record.path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    if (before.dev !== record.dev || before.ino !== record.ino || before.size !== record.size || before.mtimeMs !== record.mtimeMs) throw new Error('pack file changed');
    const bytes = await handle.readFile({ signal }); const after = await handle.stat(); const pathStat = await lstat(record.path);
    if (after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size || after.mtimeMs !== before.mtimeMs || pathStat.dev !== after.dev || pathStat.ino !== after.ino) throw new Error('pack file changed');
    return bytes;
  } finally { await handle.close(); }
}

async function loadRoots(scan, signal) {
  const values = {}; const bytes = {}; const diagnostics = [];
  for (const name of ROOT_JSON) {
    try {
      const content = await stableRead(scan.entries.get(name), 16 * 1024 * 1024, signal);
      if (!content) { diagnostics.push(block('production.evidence.rootFileMissing', `Required root file is missing: ${name}`, name)); continue; }
      bytes[name] = content; values[name] = JSON.parse(content.toString('utf8'));
    } catch { diagnostics.push(block('production.evidence.jsonInvalid', `Required root JSON is invalid: ${name}`, name)); }
  }
  try { bytes['producer-attestation.sig'] = await stableRead(scan.entries.get('producer-attestation.sig'), 16 * 1024, signal); if (!bytes['producer-attestation.sig']) diagnostics.push(block('production.evidence.rootFileMissing', 'Detached producer signature is missing.', 'producer-attestation.sig')); } catch { diagnostics.push(block('production.evidence.producerAttestationInvalid', 'Detached producer signature is invalid.', 'producer-attestation.sig')); }
  return { values, bytes, diagnostics };
}

function emptyResult(designHash = sha256(Buffer.alloc(0)), diagnostics = []) {
  return { schemaVersion: NATIVE_EVIDENCE_VALIDATION_SCHEMA_VERSION, status: 'blocked', inputHashes: { designSha256: designHash, manifestSha256: sha256(Buffer.alloc(0)), manifestSemanticSha256: sha256(Buffer.alloc(0)), checksumsSha256: sha256(Buffer.alloc(0)) }, manifest: null, references: [], assets: [], fonts: [], diagnostics };
}

async function evidenceRoot(scan, limits, signal) {
  const records = [];
  for (const [path, record] of [...scan.entries].sort(([left], [right]) => Buffer.from(left).compare(Buffer.from(right)))) {
    const admitted = ['layer-index.json', 'fonts.json', 'export-diagnostics.json'].includes(path) || ['reference', 'layers', 'fonts', 'assets'].includes(path.split('/')[0]);
    if (!admitted || record.type !== 'file') continue;
    const bytes = await stableRead(record, limits.maxEntryBytes, signal);
    records.push({ path, byteLength: bytes.length, sha256: sha256(bytes) });
  }
  return canonicalEvidenceRoot(records);
}

export function createNativeEvidenceValidatorForTest({ loadConsumerTrust, verifyProducerAttestation, inspectFontFile = inspectFontFaces, limits: limitOverrides = {} } = {}) {
  if (typeof loadConsumerTrust !== 'function') throw new TypeError('loadConsumerTrust must be a function');
  if (typeof verifyProducerAttestation !== 'function') throw new TypeError('verifyProducerAttestation must be a function');
  if (typeof inspectFontFile !== 'function') throw new TypeError('inspectFontFile must be a function');
  const limits = boundedLimits(limitOverrides);
  return async function validate(input, { signal, cleanupScope } = {}) {
    throwIfProductionCancelled(signal);
    const scan = await scanPack(input.packDir, limits, signal); const roots = await loadRoots(scan, signal);
    const diagnostics = [...scan.diagnostics, ...roots.diagnostics];
    const files = { manifest: roots.values['manifest.json'], layerIndex: roots.values['layer-index.json'], fonts: roots.values['fonts.json'], exportDiagnostics: roots.values['export-diagnostics.json'], producerAttestation: roots.values['producer-attestation.json'], checksums: roots.values['checksums.json'] };
    diagnostics.push(...validateNativeEvidencePackContract(files).diagnostics);
    if (diagnostics.length) return emptyResult(undefined, diagnostics);
    const recomputedEvidenceRootSha256 = await evidenceRoot(scan, limits, signal);
    const trust = await loadConsumerTrust({ signal });
    const attestation = await verifyProducerAttestation({ consumerTrust: trust, manifest: files.manifest, attestation: files.producerAttestation, attestationBytes: roots.bytes['producer-attestation.json'], signatureBytes: roots.bytes['producer-attestation.sig'], evidenceRootSha256: recomputedEvidenceRootSha256, scan, signal });
    if (!attestation?.valid) return emptyResult(undefined, attestation?.diagnostics?.length ? attestation.diagnostics : [block('production.evidence.producerAttestationInvalid', 'Producer attestation is invalid.')]);
    const design = await parseDesignFile(input.designFile, { ...(input.selection ?? {}), signal, cleanupScope });
    const manifest = files.manifest; const layerEntries = files.layerIndex.layers; const checkEntries = files.checksums.files;
    if (design.source.digest !== manifest.originalSketchSha256 || design.source.byteLength !== manifest.originalSketchByteLength) diagnostics.push(block('production.evidence.sourceHashMismatch', 'Sketch source identity does not match the pack.'));
    const requested = input.selection ?? {}; for (const key of ['pageIds', 'artboardIds']) if (requested[key]?.length && JSON.stringify([...requested[key]].sort()) !== JSON.stringify([...(manifest.selection[key] ?? [])].sort())) diagnostics.push(block('production.evidence.selectionMismatch', 'Requested selection does not match the pack.'));
    for (const [key, name] of [['layerIndex', 'layer-index.json'], ['fonts', 'fonts.json'], ['exportDiagnostics', 'export-diagnostics.json']]) if (sha256(roots.bytes[name]) !== manifest.indexHashes[key]) diagnostics.push(block('production.evidence.indexHashMismatch', `Index hash mismatch: ${name}`, name));
    const listed = new Set();
    for (const item of checkEntries) {
      if (!safePath(item.path) || listed.has(item.path)) { diagnostics.push(block('production.evidence.checksumsInvalid', 'Checksum inventory contains an unsafe or duplicate path.')); continue; }
      listed.add(item.path); const record = scan.entries.get(item.path);
      try { const bytes = await stableRead(record, limits.maxEntryBytes, signal); if (!bytes || bytes.length !== item.byteLength || sha256(bytes) !== item.sha256) diagnostics.push(block('production.evidence.checksumMismatch', `Checksum mismatch: ${item.path}`, item.path)); }
      catch { diagnostics.push(block('production.evidence.checksumMismatch', `Checksum mismatch: ${item.path}`, item.path)); }
    }
    for (const [path, record] of scan.entries) if (record.type === 'file' && !listed.has(path) && path !== 'checksums.json') diagnostics.push(block('production.evidence.unlistedFile', `Unlisted file: ${path}`, path));
    for (const path of scan.entries.keys()) { const first = path.split('/')[0]; if (!ROOT_FILES.has(path) && !ROOT_DIRS.has(first)) diagnostics.push(block('production.evidence.pathInvalid', `Unexpected pack path: ${path}`, path)); }
    const pngRecords = [...manifest.artboards.flatMap((item) => item.references), ...layerEntries, ...(manifest.assets ?? [])].filter((item) => item.contentType === 'image/png' || item.path?.endsWith('.png'));
    const inspected = new Map();
    for (const item of pngRecords) try { const bytes = await stableRead(scan.entries.get(item.path), limits.maxEntryBytes, signal); const value = inspectEvidencePng(bytes, { maxPixels: limits.maxDecodedRasterPixels, signal }); inspected.set(item.path, value); if (value.width !== (item.width ?? item.exportedPixels?.width) || value.height !== (item.height ?? item.exportedPixels?.height)) diagnostics.push(block('production.evidence.pngInvalid', `PNG dimensions mismatch: ${item.path}`, item.path)); } catch { diagnostics.push(block('production.evidence.pngInvalid', `PNG evidence is invalid: ${item.path}`, item.path)); }
    const nodeMap = new Map(); const visit = (node) => { if (node?.sourceId) nodeMap.set(node.sourceId, node); for (const child of node?.children ?? []) visit(child); }; for (const root of [...(design.selectedRoots ?? [design.root]), ...(design.resourceRoots ?? [])].filter(Boolean)) visit(root);
    for (const entry of layerEntries) { const source = nodeMap.get(entry.layerId); if (!source || ['x', 'y', 'width', 'height'].some((key) => source.geometry?.[key] !== entry.sourceFrame?.[key])) diagnostics.push(block('production.evidence.layerFrameMismatch', `Layer frame mismatch: ${entry.layerId}`, entry.path, [entry.layerId])); }
    const evidenceLayers = new Set(layerEntries.map(({ layerId }) => layerId)); for (const required of collectNativeEvidenceRequirements(design, manifest.selection)) if (!evidenceLayers.has(required.layerId)) diagnostics.push(block('production.evidence.requiredAssetMissing', `Required native evidence is missing: ${required.layerId}`, null, [required.layerId]));
    for (const artboard of manifest.artboards) if (artboard.references?.length !== 2 || artboard.references[0]?.scale !== 1 || artboard.references[1]?.scale !== 2) diagnostics.push(block('production.evidence.referenceIncomplete', `Reference set is incomplete: ${artboard.artboardId}`));
    const inventory = collectSketchFontInventory(design); const indexed = new Set(files.fonts.fonts.map(({ postScriptName }) => postScriptName)); for (const font of inventory) if (!indexed.has(font.postScriptName)) diagnostics.push(block('production.font.inventoryIncomplete', `Font inventory is incomplete: ${font.postScriptName}`, null, font.sourceLayerIds));
    let resolvedFonts = []; if (!diagnostics.length && inventory.length) { const resolved = await resolveEvidenceFonts({ inventory: files.fonts.fonts, packDir: scan.root, fontSources: input.fontSources ?? [], fontGrants: manifest.fontRedistributionGrants, signal, inspectFontFile, limits }); diagnostics.push(...resolved.diagnostics); resolvedFonts = resolved.fonts; }
    if (files.exportDiagnostics.diagnostics.some((item) => item.severity === 'block' || item.severity === 'error')) diagnostics.push(block('production.evidence.exportBlocked', 'Evidence producer reported blocking export diagnostics.'));
    diagnostics.sort((a, b) => `${a.code}\0${a.id}`.localeCompare(`${b.code}\0${b.id}`));
    const passed = diagnostics.length === 0;
    const resolveRecord = (item) => ({ ...item, relativePath: item.path, path: join(scan.root, ...item.path.split('/')) });
    return { schemaVersion: NATIVE_EVIDENCE_VALIDATION_SCHEMA_VERSION, status: passed ? 'pass' : 'blocked', inputHashes: { designSha256: design.source.digest, manifestSha256: sha256(roots.bytes['manifest.json']), manifestSemanticSha256: nativeEvidenceManifestSemanticHash(manifest), checksumsSha256: sha256(roots.bytes['checksums.json']) }, manifest: passed ? manifest : null, references: passed ? manifest.artboards.flatMap((item) => item.references.map((reference) => resolveRecord({ ...reference, artboardId: item.artboardId }))) : [], assets: passed ? [...layerEntries, ...(manifest.assets ?? [])].map(resolveRecord) : [], fonts: passed ? resolvedFonts : [], diagnostics };
  };
}
