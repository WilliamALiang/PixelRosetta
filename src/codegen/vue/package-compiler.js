import { compilePageStyles } from '../style/production-style.js';
import { createHash } from 'node:crypto';
import { compileProductionResponsiveLayout } from '../layout/production-responsive.js';
import { pascalCase } from '../shared.js';
import { renderSemanticVueNode } from './semantic-renderer.js';
import { extractReusableComponents } from './component-extraction.js';
import { buildComponentContracts } from './component-contracts.js';
import { buildDependencyRequirements } from './dependency-requirements.js';
import { createIntegrationPlan } from './integration-plan.js';
import { writeUiPackageCandidate } from './package-writer.js';
import { buildPortableFontArtifacts } from './font-packaging.js';
import { hashJson, stableJson } from '../artifacts.js';
import { validateNativeEvidencePack } from '../../production/evidence/validate-pack.js';
import { createNativeEvidenceProvider } from '../../production/evidence/provider.js';
import { verifyCompilerDecisionCoverage } from '../../production/facts/ledger.js';

const blocked = (diagnostics, decisions = []) => ({ status: 'blocked', files: [], compilerPlan: { schemaVersion: 'pixelrosetta.vue-compiler-plan.v1', status: 'blocked', uncertainties: diagnostics.map((item) => ({ code: item.code, diagnosticId: item.id ?? null })), decisions }, diagnostics });
const json = (value) => value;
function pageName(spec) { return `${pascalCase(spec.metadata?.page?.name ?? spec.metadata?.page?.id ?? spec.layoutTree?.id ?? 'Page')}Page`; }
function entryRecord(entry) { const bytes = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(typeof entry.content === 'string' ? entry.content : `${stableJson(entry.content)}\n`); return { path: entry.path, role: entry.role, sha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, byteLength: bytes.length }; }
function walk(node, output = []) { if (!node) return output; output.push(node); if (!node.asset?.replacement) for (const child of node.children ?? []) walk(child, output); return output; }
async function packageAssets(pageSpecs, evidenceValidation, evidenceProvider) {
  const bindings = new Map(); const entries = []; if (!evidenceValidation || !evidenceProvider) return { bindings, entries };
  for (const node of pageSpecs.flatMap((spec) => walk(spec.layoutTree))) {
    if (!node.asset?.path) continue; const record = (evidenceValidation.assets ?? []).find((item) => item.relativePath === node.asset.path || `assets/${item.relativePath.split('/').at(-1)}` === node.asset.path);
    if (!record) continue; const verified = await evidenceProvider.readAsset({ relativePath: record.relativePath, sha256: record.sha256, sourceLayerIds: node.sourceLayerIds ?? [node.id] }); if (!verified) continue;
    const extension = record.relativePath.split('.').at(-1).toLowerCase(); const path = `assets/${record.sha256.slice(7)}.${extension}`; const identifier = `prAsset_${record.sha256.slice(7, 19)}`; bindings.set(node.asset.path, { identifier, importPath: `../${path}` }); entries.push({ path, role: 'asset', content: verified.bytes });
  }
  return { bindings, entries: [...new Map(entries.map((item) => [item.path, item])).values()] };
}
function scriptJson(value) { return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029'); }
function sfc({ markup, styleImport, intentSources }) { return `<script setup lang="ts">\nconst emit = defineEmits<{ intent: [kind: 'activate' | 'change' | 'submit', sourceLayerIds: string[]] }>();\nconst emitIntent = (kind: 'activate' | 'change' | 'submit', sourceLayerIds: string[]) => emit('intent', kind, sourceLayerIds);\nconst intentSources: Record<string, string[]> = ${scriptJson(intentSources)};\n</script>\n\n<template>\n${markup}\n</template>\n\n<style scoped src="${styleImport}"></style>\n`; }
function bindFactIds(decisions, ledger) { return decisions.map((item) => ({ ...item, factIds: (ledger.facts ?? []).filter((fact) => fact.sourceLayerIds?.some((id) => item.sourceLayerIds?.includes(id))).map((fact) => fact.id).sort() })); }

export async function compileVueUiPackage({ pageSpecs = [], factLedger, outDir, fixedCanvasByArtboard = {}, evidenceValidation = null, evidenceProvider = null } = {}) {
  if (!pageSpecs.length || factLedger?.status !== 'complete') return blocked([{ code: 'production.compiler.inputInvalid', severity: 'block', message: 'Complete page specs and Fact Ledger are required.' }]);
  const decisions = []; const diagnostics = []; const entries = []; const pages = []; const packagedAssets = await packageAssets(pageSpecs, evidenceValidation, evidenceProvider);
  for (const spec of pageSpecs) {
    const responsive = compileProductionResponsiveLayout({ pageSpec: spec, fixedCanvas: fixedCanvasByArtboard[spec.metadata?.page?.id] }); diagnostics.push(...responsive.diagnostics); decisions.push(...responsive.decisions);
    const rendered = renderSemanticVueNode({ node: spec.layoutTree, assetBindings: packagedAssets.bindings }); diagnostics.push(...rendered.diagnostics); decisions.push(...rendered.decisions);
    const style = compilePageStyles({ pageSpec: spec }); decisions.push(...style.decisions); diagnostics.push(...style.diagnostics);
    if (diagnostics.length) continue;
    const name = pageName(spec); pages.push({ name, sourceLayerIds: spec.layoutTree.sourceLayerIds ?? [spec.layoutTree.id] });
    entries.push({ path: `pages/${name}.vue`, role: 'page', content: sfc({ markup: rendered.markup, styleImport: '../styles/generated.css', intentSources: rendered.intentSources }) });
    entries.push({ path: `styles/${name}.css`, role: 'style', content: `${style.generatedCss}${responsive.css}` });
  }
  if (diagnostics.length) return blocked(diagnostics, decisions);
  const coveredDecisions = bindFactIds(decisions, factLedger); const coverage = verifyCompilerDecisionCoverage({ ledger: factLedger, decisions: coveredDecisions });
  if (coverage.status !== 'pass') return blocked(coverage.diagnostics, coveredDecisions);
  entries.push(...packagedAssets.entries);
  const fonts = await buildPortableFontArtifacts({ evidenceValidation, evidenceProvider, factLedger }); if (fonts.status !== 'pass') return blocked(fonts.diagnostics, coveredDecisions); entries.push(...fonts.entries);
  const extraction = extractReusableComponents({ pageSpecs }); const contracts = buildComponentContracts({ pages, components: extraction.components }); const dependencies = buildDependencyRequirements();
  const verificationCases = { schemaVersion: 'pixelrosetta.verification-cases.v1', cases: pages.map((page) => ({ id: `page-${page.name}`, kind: 'page', importPath: `pages/${page.name}.vue`, props: {}, slots: {} })) };
  entries.push({ path: 'styles/tokens.css', role: 'style', content: compilePageStyles({ pageSpec: pageSpecs[0] }).tokensCss });
  entries.push({ path: 'styles/fonts.css', role: 'style', content: fonts.css });
  entries.push({ path: 'styles/generated.css', role: 'style', content: `@import "./fonts.css";\n${pageSpecs.map((spec) => { const style = compilePageStyles({ pageSpec: spec }); const responsive = compileProductionResponsiveLayout({ pageSpec: spec, fixedCanvas: fixedCanvasByArtboard[spec.metadata?.page?.id] }); return `${style.generatedCss}${responsive.css}`; }).join('\n')}` });
  const fontRequirements = { schemaVersion: 'pixelrosetta.font-requirements.v1', requirements: fonts.requirements }; const generationInputs = { schemaVersion: 'pixelrosetta.generation-inputs.v1', sourceHashes: { ledger: hashJson(factLedger), design: evidenceValidation?.inputHashes?.designSha256 ?? null, manifest: evidenceValidation?.inputHashes?.manifestSha256 ?? null, checksums: evidenceValidation?.inputHashes?.checksumsSha256 ?? null }, compilerOptions: { fixedCanvasByArtboard } }; const generationInputsSha256 = hashJson(generationInputs);
  entries.push({ path: 'component-contracts.json', role: 'contract', content: json(contracts) }, { path: 'dependency-requirements.json', role: 'contract', content: json(dependencies) }, { path: 'font-requirements.json', role: 'contract', content: fontRequirements }, { path: 'generation-inputs.json', role: 'evidence', content: generationInputs }, { path: 'verification-cases.json', role: 'contract', content: json(verificationCases) }, { path: 'fact-ledger.json', role: 'evidence', content: json(factLedger) });
  entries.push({ path: 'verification/verify-ui-package-request.json', role: 'evidence', content: { schemaVersion: 'pixelrosetta.verify-ui-package-request.v1', packageRoot: '.' } }, { path: 'verification/verify-integration-request.json', role: 'evidence', content: { schemaVersion: 'pixelrosetta.verify-integration-request.v1', packageRoot: '.', projectRoot: null } });
  const inventory = entries.map(entryRecord); const integration = createIntegrationPlan({ files: inventory, contracts, dependencies, fontRequirements, verificationCases, generationInputsSha256 }); entries.push({ path: 'integration-plan.json', role: 'contract', content: integration });
  const files = await writeUiPackageCandidate({ outDir, entries });
  return { status: 'candidate', candidateDir: outDir, files, sketchFormat: structuredClone(factLedger.source?.sketchFormat ?? {}), compilerPlan: { schemaVersion: 'pixelrosetta.vue-compiler-plan.v1', status: 'pass', uncertainties: [], generationInputsSha256, decisions: coveredDecisions }, diagnostics: [] };
}

export async function generateUiPackage(options = {}, execution = {}) {
  const validation = await validateNativeEvidencePack({ designFile: options.designFile, packDir: options.nativeEvidencePackDir, selection: options.selection, fontSources: options.fontSources ?? [] }, execution);
  if (validation.status !== 'pass') return blocked(validation.diagnostics);
  return compileVueUiPackage({ ...options, evidenceValidation: validation, evidenceProvider: createNativeEvidenceProvider(validation) });
}
