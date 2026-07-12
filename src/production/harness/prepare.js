import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runHarnessCommand } from './process.js';

const ROOTS = new Set(['pages', 'components', 'styles', 'assets', 'verification']);
async function copyAllowed(source, target) { for (const item of await readdir(source, { withFileTypes: true })) { if (!ROOTS.has(item.name)) continue; if (!item.isDirectory()) continue; await cp(join(source, item.name), join(target, 'ui', item.name), { recursive: true, errorOnExist: true, force: false }); } }
export async function prepareVueHarness({ packageDir, jobRoot, storeDir, evidenceDir = join(jobRoot, 'evidence'), runCommand = runHarnessCommand, signal } = {}) {
  const root = join(resolve(jobRoot), 'vue-harness'); const templateRoot = fileURLToPath(new URL('../../../harness/vue', import.meta.url)); await cp(join(templateRoot, 'template'), root, { recursive: true }); for (const name of ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts']) await cp(join(templateRoot, name), join(root, name)); await mkdir(join(root, 'src'), { recursive: true }); await mkdir(join(root, 'ui', 'components'), { recursive: true }); await mkdir(join(root, 'ui', 'assets'), { recursive: true }); await mkdir(evidenceDir, { recursive: true }); await copyAllowed(resolve(packageDir), root);
  const cases = JSON.parse(await readFile(join(packageDir, 'verification-cases.json'), 'utf8')).cases ?? [];
  const imports = cases.map((item, index) => `import Mount${index} from '../ui/${item.importPath}';`).join('\n'); const registry = `${imports}\nexport const mounts = [${cases.map((item, index) => `{ id: ${JSON.stringify(item.id)}, component: Mount${index} }`).join(', ')}];\n`; await writeFile(join(root, 'src/generated-mounts.ts'), registry);
  const args = ['install', '--offline', '--frozen-lockfile', '--store-dir', storeDir]; await runCommand({ cwd: root, command: 'pnpm', args, signal }); return { root, uiDir: join(root, 'ui'), evidenceDir, caseIds: cases.map((item) => item.id), storeDir };
}
