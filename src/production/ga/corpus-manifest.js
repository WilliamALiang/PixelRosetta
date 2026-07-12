import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { inspectDesignFile } from '../../core/pipeline.js';

const HASH = /^sha256:[a-f0-9]{64}$/;
const SUPPORT_ROLES = new Set(['current', 'preceding-1', 'preceding-2']);

function sha256(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

function validateRecord(record, label) {
  if (record?.status !== (label === 'authorization' ? 'authorized' : 'complete') || !HASH.test(record.recordSha256 ?? '')) {
    throw new Error(`GA corpus ${label} record is invalid`);
  }
}

function pageArtboards(inspection) {
  return (inspection.pages ?? [])
    .flatMap((page) => page.artboards ?? [])
    .filter((artboard) => artboard.role === 'page' && typeof artboard.id === 'string' && artboard.id.length > 0);
}

export async function buildGaCorpusManifest({ files = [], outRoot, maxArtboardsPerFile = 10 } = {}) {
  if (!outRoot || !Number.isSafeInteger(maxArtboardsPerFile) || maxArtboardsPerFile < 1) {
    throw new Error('GA corpus output and artboard limit are required');
  }
  await mkdir(join(outRoot, 'cases'), { recursive: true });
  const unique = new Map();
  for (const entry of files) {
    validateRecord(entry.authorization, 'authorization');
    validateRecord(entry.deIdentification, 'deIdentification');
    if (!SUPPORT_ROLES.has(entry.supportRole)) throw new Error('GA corpus support role is invalid');
    const bytes = await readFile(entry.sourceFile);
    const digest = sha256(bytes);
    if (!unique.has(digest)) unique.set(digest, { ...entry, digest });
  }

  const cases = [];
  let artboardCount = 0;
  const ordered = [...unique.values()].sort((left, right) => left.digest.localeCompare(right.digest));
  for (const [index, entry] of ordered.entries()) {
    const inspection = await inspectDesignFile(entry.sourceFile);
    const artboardIds = pageArtboards(inspection).slice(0, maxArtboardsPerFile).map(({ id }) => id);
    if (artboardIds.length === 0) throw new Error(`GA corpus document has no page artboards: ${entry.digest}`);
    const designPath = `cases/${String(index + 1).padStart(4, '0')}.sketch`;
    await copyFile(entry.sourceFile, join(outRoot, designPath));
    cases.push({
      caseId: `ga-${entry.digest.slice(7, 23)}`,
      fixtureKind: 'real',
      designPath,
      designSha256: entry.digest,
      artboardIds,
      expectedStatus: 'pass',
      authorization: structuredClone(entry.authorization),
      deIdentification: structuredClone(entry.deIdentification),
      support: { supportRole: entry.supportRole }
    });
    artboardCount += artboardIds.length;
  }

  const manifest = {
    schemaVersion: 'pixelrosetta.production-corpus-manifest.v1',
    partition: 'private',
    cases
  };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  const manifestFile = join(outRoot, 'manifest.json');
  await writeFile(manifestFile, manifestBytes);
  return {
    manifestFile,
    manifestSha256: sha256(manifestBytes),
    fileCount: cases.length,
    duplicateCount: files.length - cases.length,
    artboardCount
  };
}
