import { createHash } from 'node:crypto';

const digest = (value) => createHash('sha256').update(String(value)).digest('hex');
export async function buildPortableFontArtifacts({ evidenceValidation, evidenceProvider, factLedger } = {}) {
  const grants = evidenceValidation?.manifest?.fontRedistributionGrants ?? [];
  const requirements = []; const entries = []; const faces = [];
  for (const font of evidenceValidation?.fonts ?? []) {
    const related = (factLedger?.facts ?? []).filter((fact) => fact.sourceLayerIds?.some((id) => font.sourceLayerIds?.includes(id)));
    const format = String(font.format ?? font.extension ?? 'ttf').replace(/^\./, '').toLowerCase(); const matching = grants.filter((grant) => grant.postScriptName === font.postScriptName && grant.sha256 === font.sha256);
    if (matching.length > 1) return { status: 'blocked', diagnostics: [{ code: 'production.font.redistributionGrantAmbiguous', severity: 'block' }], entries: [], css: '', requirements: [] };
    const grant = matching[0];
    if (grant) {
      if (grant.scope !== 'ui-delivery' || !grant.grantId || !/^sha256:[a-f0-9]{64}$/.test(grant.grantTextSha256 ?? '') || !/^[A-Za-z0-9.-]+$/.test(grant.spdxLicenseId ?? '') || !['otf', 'ttf', 'woff', 'woff2'].includes(format) || !evidenceProvider) return { status: 'blocked', diagnostics: [{ code: 'production.font.redistributionGrantInvalid', severity: 'block' }], entries: [], css: '', requirements: [] };
      const verified = await evidenceProvider.readFont({ postScriptName: font.postScriptName, sha256: font.sha256 }); if (!verified) return { status: 'blocked', diagnostics: [{ code: 'production.font.verifiedBytesUnavailable', severity: 'block' }], entries: [], css: '', requirements: [] };
      const path = `assets/fonts/${font.sha256.slice(7)}.${format}`; entries.push({ path, role: 'font', content: verified.bytes }); faces.push(`@font-face { font-family: ${JSON.stringify(font.family ?? font.postScriptName)}; src: url("../${path}") format("${format}"); font-style: ${font.style ?? 'normal'}; font-weight: ${Number(font.weight ?? 400)}; }`); continue;
    }
    requirements.push({ id: `font_${digest(`${font.postScriptName}\0${font.sha256}`)}`, family: font.family ?? font.postScriptName, postScriptName: font.postScriptName, sha256: font.sha256, format, style: font.style ?? 'normal', weight: { min: Number(font.weight ?? 400), max: Number(font.weight ?? 400) }, variationAxes: font.variationAxes ?? {}, source: 'consumer-environment', redistribution: 'not-authorized', licensePolicySha256: evidenceValidation.inputHashes?.manifestSemanticSha256 ?? `sha256:${'0'.repeat(64)}`, factIds: related.map((fact) => fact.id).sort(), evidenceRefs: related.flatMap((fact) => fact.evidenceRefs ?? []).sort() });
  }
  return { status: 'pass', diagnostics: [], entries, css: faces.join('\n'), requirements };
}
