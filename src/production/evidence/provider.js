import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';

const indexBy = (items, key) => new Map(items.map((item) => [key(item), item]));
const sameIdentity = (left, right) => left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs;
function freezeRecord(item) { return Object.freeze({ ...item, ...(item.coveredSourceIds ? { coveredSourceIds: Object.freeze([...item.coveredSourceIds]) } : {}), ...(item.sourceLayerIds ? { sourceLayerIds: Object.freeze([...item.sourceLayerIds]) } : {}) }); }

async function readVerified(item) {
  if (!constants.O_NOFOLLOW) throw new Error('Native evidence provider requires O_NOFOLLOW');
  let handle;
  try {
    handle = await open(item.path, constants.O_RDONLY | constants.O_NOFOLLOW); const before = await handle.stat();
    if (!before.isFile() || before.size !== item.byteLength) throw new Error(`Native evidence hash changed after validation (byte length differs): ${item.relativePath}`);
    const bytes = await handle.readFile(); const after = await handle.stat(); const current = await lstat(item.path);
    if (!sameIdentity(before, after) || !sameIdentity(after, current)) throw new Error(`Native evidence identity changed after validation: ${item.relativePath}`);
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`; if (digest !== item.sha256) throw new Error(`Native evidence hash changed after validation: ${item.relativePath}`);
    return Object.freeze({ ...item, bytes, intrinsicSize: Object.freeze({ width: item.width, height: item.height }) });
  } finally { await handle?.close(); }
}

export function createNativeEvidenceProvider(validation) {
  if (validation?.status !== 'pass') throw new Error('A passing native evidence validation is required');
  const trustedValidation = Object.freeze({ ...validation, references: Object.freeze(validation.references.map(freezeRecord)), assets: Object.freeze(validation.assets.map(freezeRecord)), fonts: Object.freeze(validation.fonts.map(freezeRecord)), diagnostics: Object.freeze([...validation.diagnostics]) });
  const references = indexBy(trustedValidation.references, (item) => `${item.artboardId}@${item.scale}`); const layers = indexBy(trustedValidation.assets.filter((item) => item.layerId), (item) => item.layerId); const assets = indexBy(trustedValidation.assets, (item) => item.relativePath);
  const fonts = indexBy(trustedValidation.fonts, (item) => `${item.postScriptName}\0${item.sha256}`);
  return Object.freeze({
    available: true,
    packageName: 'pixelrosetta-native-evidence-pack-v2',
    validation: trustedValidation,
    exportArtboard(input) { const item = references.get(`${input.artboardId}@${input.scale ?? 2}`); return item ? readVerified(item) : null; },
    exportLayer(input) { const item = layers.get(input.layerId); if (!item) return null; const requested = new Set(input.sourceLayerIds ?? [input.layerId]); return [...requested].some((sourceId) => !item.coveredSourceIds.includes(sourceId)) ? null : readVerified(item); },
    readAsset(input) { const item = assets.get(input.relativePath); if (!item || item.sha256 !== input.sha256) return null; const requested = new Set(input.sourceLayerIds ?? []); return [...requested].some((sourceId) => !item.coveredSourceIds?.includes(sourceId)) ? null : readVerified(item); }
    ,readFont(input) { const item = fonts.get(`${input.postScriptName}\0${input.sha256}`); return item ? readVerified(item) : null; }
  });
}
