import { hashJson } from '../artifacts.js';

const roots = { page: 'pages/', component: 'components/', style: 'styles/', asset: 'assets/', font: 'assets/fonts/', contract: '', evidence: '' };
function validateFiles(files) {
  const seen = new Set();
  for (const file of files) {
    const path = String(file.path ?? ''); const folded = path.toLowerCase();
    if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.includes('//') || path.split('/').some((part) => !part || part === '.' || part === '..') || !(file.role in roots) || (roots[file.role] && !path.startsWith(roots[file.role])) || !/^sha256:[a-f0-9]{64}$/.test(file.sha256 ?? '') || !Number.isSafeInteger(file.byteLength) || file.byteLength < 0) throw new Error(`File must use a normalized confined path under its role root: ${path}`);
    if (seen.has(folded) || [...seen].some((item) => item.startsWith(`${folded}/`) || folded.startsWith(`${item}/`))) throw new Error(`Duplicate or colliding integration path: ${path}`); seen.add(folded);
  }
}

export function createIntegrationPlan({ files = [], contracts, dependencies, fontRequirements = { schemaVersion: 'pixelrosetta.font-requirements.v1', requirements: [] }, verificationCases, generationInputsSha256 = null } = {}) {
  validateFiles(files);
  if (contracts?.schemaVersion !== 'pixelrosetta.component-contracts.v1' || dependencies?.schemaVersion !== 'pixelrosetta.dependency-requirements.v1' || fontRequirements?.schemaVersion !== 'pixelrosetta.font-requirements.v1' || verificationCases?.schemaVersion !== 'pixelrosetta.verification-cases.v1') throw new Error('Invalid v15.3 integration input contract.');
  for (const item of dependencies.packages ?? []) if (item.exact !== true || /^\^|~/.test(item.version ?? '')) throw new Error('Dependency requirements must use exact versions.');
  return {
    schemaVersion: 'pixelrosetta.ui-integration-plan.v1', mode: 'read-only',
    generationInputsSha256: generationInputsSha256 ?? hashJson({ files, contracts, dependencies, fontRequirements, verificationCases }),
    filesToCopy: files.filter((item) => ['page', 'component', 'style', 'asset', 'font'].includes(item.role)).map((item) => ({ ...item, targetPath: `src/pixelrosetta/${item.path}` })),
    componentExports: (contracts?.components ?? []).map((item) => ({ name: item.name, importPath: `components/${item.name}.vue` })),
    dependencyRequirements: dependencies?.packages ?? [], fontRequirements: fontRequirements.requirements ?? [], assumptions: ['Vue 3 application integration is owned by the outer agent.'],
    verificationCommands: [
      { id: 'verify-ui-package', command: 'pixelrosetta', args: ['verify-ui-package', '--request', 'verification/verify-ui-package-request.json'], requestSchema: 'pixelrosetta.verify-ui-package-request.v1' },
      { id: 'verify-integration', command: 'pixelrosetta', args: ['verify-integration', '--request', 'verification/verify-integration-request.json'], requestSchema: 'pixelrosetta.verify-integration-request.v1' }
    ]
  };
}
