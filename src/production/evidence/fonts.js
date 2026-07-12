import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path';
import * as fontkit from 'fontkit';

import { isProductionCancellation, throwIfProductionCancelled } from '../cancellation.js';
import { createProductionDiagnostic } from '../diagnostics.js';
import { inputLimits } from '../../security/input-limits.js';

const EXTENSIONS = new Set(['.ttf', '.otf', '.ttc', '.woff', '.woff2']);
const digest = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const sortedObject = (value = {}, map = (item) => item) => Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, map(item)]));
const within = (root, path) => { const rel = relative(root, path); return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)); };

function diagnostic(code, message, entry, owner = 'input') {
  return createProductionDiagnostic({ code, severity: 'block', owner, retryable: true, message, evidenceRefs: entry?.path ? [entry.path] : [], sourceLayerIds: entry?.sourceLayerIds ?? [], remediation: { action: 'provide-font-source', requiredInputs: [entry?.postScriptName ?? 'exact PostScript font'] } });
}

async function listFiles(root, limits, { optional, signal }) {
  let info;
  try { info = await lstat(root); } catch (error) { if (optional && error.code === 'ENOENT') return []; throw error; }
  if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`Font root must be a non-symlink directory: ${root}`);
  const canonicalRoot = await realpath(root); const files = []; let visited = 0;
  async function visit(dir) {
    for (const name of (await readdir(dir)).sort((a, b) => Buffer.from(a).compare(Buffer.from(b)))) {
      throwIfProductionCancelled(signal); visited += 1;
      if (visited > limits.maxEntries) throw new Error(`Font root entry count exceeds ${limits.maxEntries}`);
      const path = join(dir, name); const stat = await lstat(path);
      if (stat.isSymbolicLink()) throw new Error(`Font roots must not contain symlinks: ${path}`);
      const canonical = await realpath(path); if (!within(canonicalRoot, canonical)) throw new Error(`Font path escapes its root: ${path}`);
      if (stat.isDirectory()) await visit(path);
      else if (!stat.isFile()) throw new Error(`Font roots must not contain special files: ${path}`);
      else if (EXTENSIONS.has(extname(name).toLowerCase())) { if (stat.size > limits.maxEntryBytes) throw new Error(`Font file exceeds ${limits.maxEntryBytes} bytes: ${path}`); files.push({ path: canonical, byteLength: stat.size }); }
    }
  }
  await visit(canonicalRoot); return files;
}

export async function inspectFontFaces(filePath, suppliedBytes = null) {
  const resource = fontkit.create(suppliedBytes ?? await readFile(filePath));
  return (Array.isArray(resource.fonts) ? resource.fonts : [resource]).map((face) => ({ family: face.familyName, postScriptName: face.postscriptName, style: face.subfamilyName, variationAxes: sortedObject(face.variationAxes, (axis) => ({ min: axis.min, default: axis.default, max: axis.max })) }));
}

export function collectSketchFontInventory(design) {
  const map = new Map(); const roots = [...(design?.selectedRoots ?? [design?.root]), ...(design?.resourceRoots ?? [])].filter(Boolean);
  const visit = (node) => { if (node.type === 'text') for (const style of [node.text, ...(node.text?.runs ?? [])].filter(Boolean)) { const postScriptName = style.postScriptName ?? ''; const key = postScriptName || `missing:${style.fontFamily ?? ''}:${style.fontWeight ?? ''}:${style.fontStyle ?? ''}`; const entry = map.get(key) ?? { family: style.fontFamily ?? '', postScriptName, weight: style.fontWeight ?? 400, style: style.fontStyle ?? 'normal', variableAxes: sortedObject(style.variableAxes), sourceLayerIds: [], availability: postScriptName ? 'available' : 'missing', redistributionStatus: 'not-authorized' }; entry.sourceLayerIds = [...new Set([...entry.sourceLayerIds, node.sourceId])].sort(); map.set(key, entry); } for (const child of node.children ?? []) visit(child); };
  roots.forEach(visit); return [...map.values()].sort((a, b) => a.postScriptName.localeCompare(b.postScriptName));
}

async function candidates({ packDir, fontSources, limits, inspectFontFile, signal }) {
  const roots = [{ root: join(packDir, 'fonts'), origin: 'pack', optional: true, rootIndex: -1 }, ...fontSources.map((root, rootIndex) => ({ root, origin: 'external', optional: false, rootIndex }))]; const found = []; const diagnostics = [];
  for (const root of roots) for (const file of await listFiles(root.root, limits, { optional: root.optional, signal })) {
    const bytes = await readFile(file.path, { signal }); if (bytes.length !== file.byteLength) throw new Error(`Font changed while reading: ${file.path}`); const sha256 = digest(bytes); let faces;
    try { faces = await inspectFontFile(file.path, bytes); } catch (error) { if (isProductionCancellation(error, signal)) throw error; diagnostics.push(diagnostic('production.font.invalidFile', `Font inspection failed for ${basename(file.path)}: ${error.message}`, { path: root.origin === 'pack' ? `fonts/${basename(file.path)}` : null }, root.origin === 'pack' ? 'evidence-producer' : 'input')); continue; }
    for (const face of faces) if (!face?.postScriptName) diagnostics.push(diagnostic('production.font.postScriptNameMissing', `Font has no PostScript name: ${basename(file.path)}`)); else found.push({ ...face, path: file.path, relativePath: root.origin === 'pack' ? `fonts/${basename(file.path)}` : `external-font/${root.rootIndex}/${face.postScriptName}`, byteLength: bytes.length, sha256, origin: root.origin });
  }
  return { found, diagnostics };
}

export async function resolveEvidenceFonts({ inventory, packDir, fontSources = [], fontGrants = [], limits: overrides = {}, signal, inspectFontFile = inspectFontFaces }) {
  const scanned = await candidates({ packDir, fontSources, limits: inputLimits(overrides), inspectFontFile, signal }); const diagnostics = [...scanned.diagnostics]; const fonts = []; const grants = new Set(fontGrants.map((grant) => `${grant.postScriptName}\0${grant.sha256}`));
  for (const entry of [...inventory].sort((a, b) => a.postScriptName.localeCompare(b.postScriptName))) {
    if (!entry.postScriptName) { diagnostics.push(diagnostic('production.font.postScriptNameMissing', 'Sketch text is missing an exact PostScript font name.', entry)); continue; }
    let matches = scanned.found.filter((item) => item.postScriptName === entry.postScriptName && (entry.path ? item.origin === 'pack' && item.relativePath === entry.path : item.origin === 'external'));
    if (entry.expectedSha256) matches = matches.filter((item) => item.sha256 === entry.expectedSha256);
    if (!matches.length) { diagnostics.push(diagnostic('production.font.exactMatchMissing', `No exact PostScript-name and SHA-256 match exists for ${entry.postScriptName}.`, entry)); continue; }
    if (new Set(matches.map(({ sha256 }) => sha256)).size !== 1) { diagnostics.push(diagnostic('production.font.ambiguousExactMatch', `Exact PostScript name ${entry.postScriptName} resolves to multiple hashes.`, entry)); continue; }
    const selected = matches.sort((a, b) => a.path.localeCompare(b.path))[0];
    if (selected.origin === 'pack' && !grants.has(`${entry.postScriptName}\0${selected.sha256}`)) { diagnostics.push(diagnostic('production.font.redistributionUnauthorized', `Embedded font ${entry.postScriptName} lacks its exact hash grant.`, entry, 'evidence-producer')); continue; }
    fonts.push({ ...entry, variableAxes: sortedObject(entry.variableAxes), faceVariationAxes: selected.variationAxes, sourceLayerIds: [...entry.sourceLayerIds], redistributionStatus: selected.origin === 'pack' ? 'authorized' : 'not-authorized', relativePath: selected.relativePath, path: selected.path, byteLength: selected.byteLength, sha256: selected.sha256 });
  }
  diagnostics.sort((a, b) => `${a.code}\0${a.id}`.localeCompare(`${b.code}\0${b.id}`)); return { fonts, diagnostics };
}
