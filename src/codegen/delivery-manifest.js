import { copyFile, lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export function buildDeliveryManifest({
  projectRoot = null,
  targetModule = null,
  pages = [],
  assets = [],
  routes = [],
  dependencies = [],
  validation = { valid: true, errors: [] }
}) {
  return {
    schemaVersion: 'pixelrosetta.delivery.v1',
    projectRoot,
    targetModule,
    pages,
    assets,
    routes,
    dependencies,
    validation,
    deliveryStatus: validation.valid ? 'generated' : 'failed'
  };
}

export function resolveTargetModule(projectRoot, targetModule) {
  if (!projectRoot || !isAbsolute(projectRoot)) throw new Error('projectRoot must be an absolute path');
  if (!targetModule || isAbsolute(targetModule)) throw new Error('targetModule must be a workspace-relative path');
  const root = resolve(projectRoot);
  const target = resolve(root, targetModule);
  const rel = relative(root, target);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error('targetModule must stay inside projectRoot');
  }
  return target;
}

export function stablePageName(name, index = 0) {
  const words = String(name ?? '')
    .normalize('NFKC')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const latin = words.every((word) => /^[A-Za-z0-9]+$/.test(word));
  const base = latin
    ? words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('')
    : words.join('');
  return `${base || `Page${index + 1}`}.vue`;
}

export function packageImports(source) {
  const packages = new Set();
  const pattern = /(?:from\s*|import\s*)['"]([^.'\/][^'"]*)['"]/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (!specifier) continue;
    packages.add(specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]);
  }
  return [...packages];
}

export async function integrateDeliveryPages({ projectRoot, targetModule, pages, routes = [], assets = [] }) {
  const targetRoot = resolveTargetModule(projectRoot, targetModule);
  await assertNoSymbolicLinkPath(resolve(projectRoot), targetRoot);
  const stagingRoot = join(resolve(projectRoot), `.pixelrosetta-staging-${process.pid}-${Date.now()}`);
  const stagedFiles = join(stagingRoot, 'files');
  const backupRoot = join(stagingRoot, 'backup');
  const entries = [];
  for (const page of pages) entries.push({ sourcePath: page.sourcePath, targetPath: page.targetPath });
  for (const asset of assets) entries.push({ sourcePath: asset.sourcePath ?? asset.path, targetPath: asset.targetPath });
  const routeTarget = join(targetRoot, 'pixelrosetta.routes.json');
  const routeModuleTarget = join(targetRoot, 'routes', 'pixelrosetta.generated.ts');
  await mkdir(stagedFiles, { recursive: true });
  const committed = [];
  const backups = new Map();
  try {
    await mkdir(stagedFiles, { recursive: true });
    for (const [index, entry] of entries.entries()) {
      const staged = join(stagedFiles, String(index));
      await copyFile(entry.sourcePath, staged);
      entry.stagedPath = staged;
    }
    const stagedRoutes = join(stagedFiles, 'routes.json');
    await writeFile(stagedRoutes, `${JSON.stringify({ schemaVersion: 'pixelrosetta.routes.v1', routes }, null, 2)}\n`);
    entries.push({ stagedPath: stagedRoutes, targetPath: routeTarget });
    const stagedRouteModule = join(stagedFiles, 'routes.ts');
    const routeModule = routes.map((route, index) => {
      const componentPath = `../views/${route.targetPath.split(/[\\/]/).pop()}`;
      return `  { path: ${JSON.stringify(route.path)}, name: ${JSON.stringify(route.pageId ?? `page-${index + 1}`)}, component: () => import(${JSON.stringify(componentPath)}) }`;
    });
    await writeFile(stagedRouteModule, `export const pixelRosettaRoutes = [\n${routeModule.join(',\n')}\n];\n`);
    entries.push({ stagedPath: stagedRouteModule, targetPath: routeModuleTarget });
    for (const [index, entry] of entries.entries()) {
      const target = resolve(entry.targetPath);
      const rel = relative(targetRoot, target);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`targetPath escapes targetModule: ${target}`);
      await assertNoSymbolicLinkPath(resolve(projectRoot), dirname(target));
      await mkdir(dirname(target), { recursive: true });
      try {
        const stat = await lstat(target);
        if (stat.isSymbolicLink()) throw new Error(`target path contains symbolic link: ${target}`);
        if (!stat.isFile()) throw new Error(`target path is not a file: ${target}`);
        const backup = join(backupRoot, String(index));
        await mkdir(dirname(backup), { recursive: true });
        await copyFile(target, backup);
        backups.set(target, backup);
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      await rename(entry.stagedPath, target);
      committed.push(target);
    }
  } catch (error) {
    for (const target of committed.reverse()) {
      const backup = backups.get(target);
      if (backup) await copyFile(backup, target);
      else await rm(target, { force: true });
    }
    throw error;
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }
  return targetRoot;
}

async function assertNoSymbolicLinkPath(root, target) {
  const rootPath = resolve(root);
  const rootStat = await lstat(rootPath);
  if (rootStat.isSymbolicLink()) throw new Error(`path contains symbolic link: ${rootPath}`);
  const relation = relative(rootPath, resolve(target));
  if (relation === '..' || relation.startsWith(`..${sep}`) || isAbsolute(relation)) throw new Error('path escapes project root');
  const parts = relation ? relation.split(sep) : [];
  let current = rootPath;
  for (const part of parts) {
    current = join(current, part);
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) throw new Error(`path contains symbolic link: ${current}`);
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
  }
}
