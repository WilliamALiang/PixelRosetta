import { randomBytes } from 'node:crypto';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateCanonicalGateReportSet } from '../sealed-checkpoint.js';
import { validateGateReport } from '../gates/report.js';
import { assembleDeliveryManifest } from './manifest.js';

export async function sealUiDeliveryPackage({ packageDir, jobId, requestHash, policyHash, gateReports, clock = () => new Date() } = {}) {
  const ordered = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence']; const reports = ordered.map((gate) => gateReports.find((item) => item.gate === gate));
  if (reports.some((item) => !item || item.status !== 'pass' || !validateGateReport(item).valid)) throw new Error('All six canonical production gate reports must pass before sealing');
  const manifest = await assembleDeliveryManifest({ packageDir, jobId, requestHash, policyHash, gateReports: reports, sealedAt: clock().toISOString() }); const temporary = join(packageDir, `.delivery-manifest.${randomBytes(8).toString('hex')}.tmp`); await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' }); await rename(temporary, join(packageDir, 'delivery-manifest.json'));
  return { status: 'pass', state: 'sealed', packageDir, manifest, gateReports: reports, certificate: { schemaVersion: 'pixelrosetta.ui-package-certificate.v1', jobId, requestHash, policyHash, deliveryManifestSha256: manifest.reportHash } };
}
