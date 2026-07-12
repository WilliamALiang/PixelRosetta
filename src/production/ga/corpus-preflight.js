import { lstat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

import { loadProductionCorpusManifest } from '../release/corpus.js';
import { normalizeRelativePosix, readStableTreeFile } from '../release/safe-tree.js';

const SUPPORT_ROLES = Object.freeze(['current', 'preceding-1', 'preceding-2']);

function diagnostic(code, evidenceId = null) {
  return { code, severity: 'block', ...(evidenceId ? { evidenceId } : {}) };
}

function contained(root, relative) {
  const base = resolve(root);
  const path = resolve(base, normalizeRelativePosix(relative));
  if (!path.startsWith(`${base}${sep}`)) throw new Error('GA corpus path escapes root');
  return path;
}

async function evidenceReady(root, relative) {
  try {
    const path = contained(root, relative);
    const metadata = await lstat(path);
    if (!metadata.isDirectory() || metadata.isSymbolicLink()) return false;
    await readStableTreeFile(root, `${normalizeRelativePosix(relative)}/manifest.json`);
    return true;
  } catch {
    return false;
  }
}

export async function preflightGaCorpus({ manifestFiles = [], onReady } = {}) {
  const loaded = await Promise.all(manifestFiles.map(loadProductionCorpusManifest));
  const diagnostics = [];
  const roles = new Set();
  let caseCount = 0;
  let nativeEvidenceReadyCount = 0;
  for (const source of loaded) {
    for (const item of source.manifest.cases) {
      caseCount += 1;
      const role = item.support?.supportRole;
      if (SUPPORT_ROLES.includes(role)) roles.add(role);
      const evidenceId = `case-${caseCount}`;
      try {
        await readStableTreeFile(source.root, normalizeRelativePosix(item.policyPath));
      } catch {
        diagnostics.push(diagnostic('production.ga.corpus.policyUnavailable', evidenceId));
      }
      if (await evidenceReady(source.root, item.nativeEvidencePath)) nativeEvidenceReadyCount += 1;
      else diagnostics.push(diagnostic('production.ga.corpus.nativeEvidenceUnavailable', evidenceId));
    }
  }
  for (const role of SUPPORT_ROLES) {
    if (!roles.has(role)) diagnostics.push(diagnostic('production.ga.corpus.supportRoleMissing', role));
  }
  const status = diagnostics.length === 0 && caseCount > 0 ? 'pass' : 'blocked';
  const report = {
    schemaVersion: 'pixelrosetta.ga-corpus-preflight.v1',
    status,
    summary: {
      caseCount,
      nativeEvidenceReadyCount,
      supportRoles: SUPPORT_ROLES.filter((role) => roles.has(role))
    },
    diagnostics
  };
  if (status === 'pass' && typeof onReady === 'function') await onReady(report);
  return report;
}
