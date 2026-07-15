import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';

import { stableJson } from '../../codegen/artifacts.js';
import { parseDesignFile } from '../../core/pipeline.js';
import { ProductionCancelledError, isProductionCancellation, throwIfProductionCancelled } from '../cancellation.js';
import { createProductionDiagnostic } from '../diagnostics.js';
import { attestationPayload, canonicalEvidenceRoot } from './attestation.js';
import { collectSketchFontInventory, inspectFontFaces, resolveEvidenceFonts } from './fonts.js';
import { inspectEvidencePng, normalizeEvidencePng } from './png.js';
import { collectNativeEvidenceRequirements } from './requirements.js';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const sha256 = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const jsonBytes = (value) => Buffer.from(`${stableJson(value)}\n`);
const safeSegment = (value) => String(value).replace(/[^A-Za-z0-9._+-]+/g, '-').replace(/^-+|-+$/g, '') || 'evidence';
function portableRendererProvenance(renderer) {
  const fields = ['bundleIdentifier', 'teamIdentifier', 'designatedRequirement', 'rendererPolicySha256', 'sketchAppVersion', 'sketchBuild', 'sketchtoolVersion', 'executableSha256'];
  return Object.fromEntries(fields.map((field) => [field, renderer[field]]));
}
async function exists(path) { try { await lstat(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
function producerBlock(code, message, sourceLayerIds = []) { return createProductionDiagnostic({ code, severity: 'block', owner: 'evidence-producer', retryable: true, message, sourceLayerIds, evidenceRefs: [], remediation: { action: 'regenerate-native-evidence', requiredInputs: ['native evidence pack'] } }); }

async function validatePaths(designFile, outDir) {
  const design = resolve(designFile); const output = resolve(outDir); const designInfo = await lstat(design); if (designInfo.isSymbolicLink() || !designInfo.isFile()) throw new Error('designFile must be a non-symlink regular file');
  const parentInfo = await lstat(dirname(output)); if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) throw new Error('native evidence output parent must be a non-symlink directory');
  if (await exists(output)) throw new Error(`native evidence outDir already exists: ${output}`); return { designFile: design, outDir: output };
}
async function mkdirTree(root) { await mkdir(root); for (const name of ['reference', 'layers', 'fonts', 'assets']) await mkdir(join(root, name)); }
async function writePackFile(root, relativePath, bytes, signal) { throwIfProductionCancelled(signal); const path = join(root, ...relativePath.split('/')); await writeFile(path, bytes, { mode: 0o644, signal }); return { path: relativePath, byteLength: bytes.length, sha256: sha256(bytes) }; }

async function exportReferences(exporter, root, artboards, signal, diagnostics, normalizePng, convertPngToSrgb) {
  const output = [];
  for (const artboard of artboards) {
    const references = [];
    for (const scale of [1, 2]) {
      try {
        const exported = await exporter.exportArtboard({ artboardId: artboard.sourceId, scale, signal }); if (!exported?.bytes) throw new Error('renderer returned no artboard bytes'); const bytes = await normalizePng(exported.bytes, { convertToSrgb: convertPngToSrgb, signal });
        const inspected = inspectEvidencePng(bytes, { signal }); const width = Math.round(artboard.geometry.width * scale); const height = Math.round(artboard.geometry.height * scale); if (inspected.width !== width || inspected.height !== height) throw new Error('renderer artboard dimensions mismatch');
        references.push({ scale, ...await writePackFile(root, `reference/${safeSegment(artboard.sourceId)}@${scale}x.png`, bytes, signal), width, height });
      } catch (error) { if (isProductionCancellation(error, signal) || String(error.code ?? '').startsWith('production.environment.')) throw error; diagnostics.push(producerBlock('production.evidence.referenceExportInvalid', error.message, [artboard.sourceId])); }
    }
    output.push({ artboardId: artboard.sourceId, width: artboard.geometry.width, height: artboard.geometry.height, referenceScales: [1, 2], references });
  }
  return output.sort((a, b) => a.artboardId.localeCompare(b.artboardId));
}

async function exportLayers(exporter, root, requirements, signal, diagnostics, normalizePng, convertPngToSrgb) {
  const output = [];
  for (const required of requirements) {
    try {
      const exported = await exporter.exportLayer({ layerId: required.layerId, sourceLayerIds: required.coveredSourceIds, scale: 2, signal }); if (!exported?.bytes) throw new Error('renderer returned no layer bytes'); const bytes = await normalizePng(exported.bytes, { convertToSrgb: convertPngToSrgb, signal });
      const inspected = inspectEvidencePng(bytes, { signal }); const expected = { width: Math.round(required.sourceFrame.width * 2), height: Math.round(required.sourceFrame.height * 2) }; const roundingMatch = Math.abs(inspected.width - expected.width) <= 1 && Math.abs(inspected.height - expected.height) <= 1; const rasterSpan = (axis, size) => Math.ceil((axis + size) * 2) - Math.floor(axis * 2); const bitmapRasterMatch = required.reason === 'bitmap' && inspected.width >= expected.width && inspected.height >= expected.height && inspected.width <= rasterSpan(required.sourceFrame.x, required.sourceFrame.width) + 2 && inspected.height <= rasterSpan(required.sourceFrame.y, required.sourceFrame.height) + 2; const expandedEffect = ['blur', 'complex-vector', 'mask'].includes(required.reason) && inspected.width >= expected.width && inspected.height >= expected.height; if (!roundingMatch && !bitmapRasterMatch && !expandedEffect) throw new Error('renderer layer dimensions mismatch');
      const exportedPixels = { width: inspected.width, height: inspected.height };
      output.push({ ...required, exportedPixels, exportScale: 2, cropRect: { x: 0, y: 0, width: exportedPixels.width / 2, height: exportedPixels.height / 2 }, alphaBounds: inspected.alphaBounds, contentType: 'image/png', ...await writePackFile(root, `layers/${safeSegment(required.layerId)}@2x.png`, bytes, signal) });
    } catch (error) { if (isProductionCancellation(error, signal) || String(error.code ?? '').startsWith('production.environment.')) throw error; diagnostics.push(producerBlock('production.evidence.layerExportInvalid', error.message, required.coveredSourceIds)); }
  }
  return output.sort((a, b) => `${a.artboardId}\0${a.layerId}`.localeCompare(`${b.artboardId}\0${b.layerId}`));
}

async function copyAssets(root, design, signal, diagnostics, normalizePng, convertPngToSrgb) {
  const output = [];
  for (const asset of [...(design.assets ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    const extension = extname(asset.path ?? '').toLowerCase(); if (!IMAGE_EXTENSIONS.has(extension) || !Buffer.isBuffer(asset.bytes)) { diagnostics.push(producerBlock('production.evidence.embeddedAssetUnavailable', `Embedded asset bytes unavailable: ${asset.id}`, asset.sourceLayerIds)); continue; }
    const bytes = extension === '.png' ? await normalizePng(asset.bytes, { convertToSrgb: convertPngToSrgb, signal }) : asset.bytes; const dimensions = extension === '.png' ? (() => { const inspected = inspectEvidencePng(bytes, { signal }); return { width: inspected.width, height: inspected.height }; })() : {};
    output.push({ assetId: asset.id, contentType: extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg', sourceLayerIds: [...(asset.sourceLayerIds ?? [])].sort(), ...dimensions, ...await writePackFile(root, `assets/${safeSegment(asset.id)}${extension}`, bytes, signal) });
  }
  return output;
}

function validGrant(grant) {
  return grant && typeof grant.postScriptName === 'string' && /^sha256:[a-f0-9]{64}$/.test(grant.sha256 ?? '') && /^[A-Za-z0-9.+-]+$/.test(grant.spdxLicenseId ?? '') && typeof grant.grantId === 'string' && grant.grantId && /^sha256:[a-f0-9]{64}$/.test(grant.grantTextSha256 ?? '') && grant.scope === 'ui-delivery' && Object.keys(grant).sort().join('\0') === ['grantId', 'grantTextSha256', 'postScriptName', 'scope', 'sha256', 'spdxLicenseId'].join('\0');
}

async function resolveAndCopyFonts(root, design, input, inspectFontFile, signal) {
  const inventory = collectSketchFontInventory(design); const grants = input.redistributeFonts ?? [];
  if (!grants.every(validGrant)) throw new Error('redistributeFonts entries require exact PostScript name, SHA-256, SPDX ID, grant ID, grant-text SHA-256, and ui-delivery scope');
  const resolved = await resolveEvidenceFonts({ inventory, packDir: root, fontSources: input.fontSources ?? [], fontGrants: [], signal, inspectFontFile }); const byName = new Map(resolved.fonts.map((font) => [font.postScriptName, font])); const fonts = []; const usedGrants = [];
  for (const item of inventory) {
    const match = byName.get(item.postScriptName);
    if (!match) { fonts.push({ ...item, availability: 'missing', expectedSha256: item.expectedSha256 ?? `sha256:${'0'.repeat(64)}` }); continue; }
    const grant = grants.find((candidate) => candidate.postScriptName === item.postScriptName && candidate.sha256 === match.sha256); const record = { ...item, availability: 'available', redistributionStatus: grant ? 'authorized' : 'not-authorized', expectedSha256: match.sha256 };
    if (grant) { const bytes = await readFile(match.path, { signal }); if (sha256(bytes) !== grant.sha256) throw new Error(`Font changed after grant verification: ${item.postScriptName}`); Object.assign(record, await writePackFile(root, `fonts/${safeSegment(item.postScriptName)}${extname(match.path).toLowerCase()}`, bytes, signal)); usedGrants.push({ ...grant }); }
    fonts.push(record);
  }
  return { fonts: fonts.sort((a, b) => a.postScriptName.localeCompare(b.postScriptName)), grants: usedGrants.sort((a, b) => a.postScriptName.localeCompare(b.postScriptName)), diagnostics: resolved.diagnostics };
}

async function filesUnder(root, dir = root) {
  const output = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) { const path = join(dir, entry.name); if (entry.isSymbolicLink()) throw new Error('producer output contains symlink'); if (entry.isDirectory()) output.push(...await filesUnder(root, path)); else if (entry.isFile()) output.push(path); else throw new Error('producer output contains special file'); }
  return output;
}
async function writeChecksums(root, signal) {
  const records = [];
  for (const path of (await filesUnder(root)).filter((path) => basename(path) !== 'checksums.json').sort()) { const bytes = await readFile(path, { signal }); records.push({ path: path.slice(root.length + 1).split('\\').join('/'), byteLength: bytes.length, sha256: sha256(bytes) }); }
  await writeFile(join(root, 'checksums.json'), jsonBytes({ algorithm: 'sha256', files: records }), { mode: 0o644, signal });
}

async function writeContracts(root, context) {
  const layerBytes = jsonBytes({ layers: context.layers }); const fontBytes = jsonBytes({ fonts: context.fonts }); const diagnosticBytes = jsonBytes({ diagnostics: context.diagnostics });
  await writeFile(join(root, 'layer-index.json'), layerBytes); await writeFile(join(root, 'fonts.json'), fontBytes); await writeFile(join(root, 'export-diagnostics.json'), diagnosticBytes);
  const meta = context.design.source.meta ?? {};
  const manifestCore = { schemaVersion: 'pixelrosetta.native-evidence-pack.v2', originalSketchSha256: context.design.source.digest, originalSketchByteLength: context.design.source.byteLength, sketchDocument: { version: meta.version ?? 0, appVersion: String(meta.appVersion ?? ''), compatibilityVersion: meta.compatibilityVersion ?? 0 }, producer: { ...portableRendererProvenance(context.renderer), ...context.buildIdentity }, selection: { pageIds: [...(context.design.selectedPageIds ?? [context.design.page.id])].sort(), artboardIds: [...context.input.selection.artboardIds].sort() }, artboards: context.references, assets: context.assets, colorProfile: 'sRGB IEC61966-2.1', pngColorSpace: 'srgb', generatedAt: context.clock().toISOString(), indexHashes: { layerIndex: sha256(layerBytes), fonts: sha256(fontBytes), exportDiagnostics: sha256(diagnosticBytes) }, requiredProducerCapabilities: ['artboard-png-1x', 'artboard-png-2x', 'layer-png-2x', 'font-availability', 'sha256'], fontRedistributionAuthorized: context.grants.length > 0, fontRedistributionGrants: context.grants };
  const evidenceRootSha256 = canonicalEvidenceRoot([{ path: 'layer-index.json', byteLength: layerBytes.length, sha256: sha256(layerBytes) }, { path: 'fonts.json', byteLength: fontBytes.length, sha256: sha256(fontBytes) }, { path: 'export-diagnostics.json', byteLength: diagnosticBytes.length, sha256: sha256(diagnosticBytes) }, ...context.references.flatMap((item) => item.references), ...context.layers, ...context.assets]);
  const attestation = attestationPayload({ manifestCore, evidenceRootSha256 }); const signed = await context.signProducerAttestation({ attestation, signal: context.signal });
  if (!signed?.keyId || !Buffer.isBuffer(signed.attestationBytes) || !Buffer.isBuffer(signed.signatureBytes)) throw new Error('producer signer returned invalid result');
  await writeFile(join(root, 'producer-attestation.json'), signed.attestationBytes); await writeFile(join(root, 'producer-attestation.sig'), signed.signatureBytes);
  const manifest = { ...manifestCore, producerAttestation: { algorithm: 'ed25519', keyId: signed.keyId, payloadSha256: sha256(signed.attestationBytes), signatureSha256: sha256(signed.signatureBytes), evidenceRootSha256, manifestCoreSha256: attestation.manifestCoreSha256 } };
  await writeFile(join(root, 'manifest.json'), jsonBytes(manifest)); await writeChecksums(root, context.signal);
}

export function createNativeEvidenceProducerForTest({ resolveTrustedRenderer, loadBuildIdentity, loadExporter, inspectFontFile = inspectFontFaces, normalizePng = normalizeEvidencePng, convertPngToSrgb, signProducerAttestation, validatePack, clock = () => new Date() }) {
  for (const [name, value] of Object.entries({ resolveTrustedRenderer, loadBuildIdentity, loadExporter, signProducerAttestation, validatePack })) if (typeof value !== 'function') throw new TypeError(`${name} is required by the test producer factory`);
  return async function produce(input, { signal, cleanupScope } = {}) {
    throwIfProductionCancelled(signal); if (!Array.isArray(input.selection?.artboardIds) || !input.selection.artboardIds.length) throw new Error('Native evidence production requires at least one artboard ID.');
    const paths = await validatePaths(input.designFile, input.outDir); const temporaryDir = `${paths.outDir}.tmp-${randomUUID()}`; let cleanupPath = temporaryDir; let unregister = () => {};
    try {
      const buildIdentity = await loadBuildIdentity({ signal }); const renderer = await resolveTrustedRenderer({ signal, cleanupScope }); await mkdirTree(temporaryDir);
      unregister = cleanupScope?.register({ stageId: 'native-evidence-producer', resourceKind: 'native-export-dir', cleanup: () => rm(cleanupPath, { recursive: true, force: true }) }) ?? (() => {});
      const design = await parseDesignFile(paths.designFile, { ...input.selection, signal, cleanupScope }); const artboards = design.selectedRoots ?? [design.root]; const requirements = collectNativeEvidenceRequirements(design, input.selection);
      const producerDir = join(temporaryDir, '.producer'); const exporter = await loadExporter({ designFile: paths.designFile, trustedRenderer: renderer, exportRootDir: producerDir, signal, cleanupScope });
      const diagnostics = []; const references = await exportReferences(exporter, temporaryDir, artboards, signal, diagnostics, normalizePng, convertPngToSrgb); const layers = await exportLayers(exporter, temporaryDir, requirements, signal, diagnostics, normalizePng, convertPngToSrgb); const assets = await copyAssets(temporaryDir, design, signal, diagnostics, normalizePng, convertPngToSrgb); const fontResult = await resolveAndCopyFonts(temporaryDir, design, input, inspectFontFile, signal); diagnostics.push(...fontResult.diagnostics);
      await exporter.assertProvenance?.({ signal }); const confirmedBuild = await loadBuildIdentity({ signal }); if (stableJson(confirmedBuild) !== stableJson(buildIdentity)) { const error = new Error('Build identity changed during production'); error.code = 'production.environment.buildIdentityUnavailable'; throw error; }
      await rm(producerDir, { recursive: true, force: true }); await writeContracts(temporaryDir, { design, input, references, layers, assets, fonts: fontResult.fonts, grants: fontResult.grants, diagnostics, renderer, buildIdentity, signProducerAttestation, clock, signal });
      const validationInput = { designFile: paths.designFile, packDir: temporaryDir, selection: input.selection, fontSources: input.fontSources ?? [] }; const validation = await validatePack(validationInput, { signal, cleanupScope });
      if (validation.status !== 'pass') { await rm(temporaryDir, { recursive: true, force: true }); unregister(); return { packDir: null, validation }; }
      await rename(temporaryDir, paths.outDir); cleanupPath = paths.outDir; const publishedValidation = await validatePack({ ...validationInput, packDir: paths.outDir }, { signal, cleanupScope }); if (publishedValidation.status !== 'pass') throw new Error('Published native evidence pack failed revalidation');
      unregister(); return { packDir: paths.outDir, validation: publishedValidation };
    } catch (error) { await rm(cleanupPath, { recursive: true, force: true }); unregister(); if (isProductionCancellation(error, signal)) throw new ProductionCancelledError(); throw error; }
  };
}
