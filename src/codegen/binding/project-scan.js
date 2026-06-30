import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const DEFAULT_MAX_FILES = 200;
const DEFAULT_MAX_FILE_BYTES = 256 * 1024;
const UI_LIBRARY_IDS = ['ant-design-vue', 'vant'];
const ENTRY_CANDIDATES = [
  'src/main.ts',
  'src/main.js',
  'src/main.mts',
  'src/App.vue',
  'vite.config.ts',
  'vite.config.js'
];
const COMPONENT_ROOTS = ['src/components', 'src/shared/components', 'src/ui'];
const STYLE_ROOTS = ['src/styles'];
const READ_EXTENSIONS = new Set(['.vue', '.ts', '.tsx', '.js', '.css', '.scss', '.less']);

function diagnostic(code, message, path = null, severity = 'warning') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function normalizeInsideRoot(projectRoot, filePath) {
  const root = resolve(projectRoot);
  const absolute = resolve(root, filePath);
  if (absolute !== root && !absolute.startsWith(`${root}${sep}`)) {
    throw new Error(`project path escapes projectRoot: ${filePath}`);
  }
  return { absolute, relativePath: relative(root, absolute).split(sep).join('/') };
}

function isInsideRealRoot(rootReal, targetReal) {
  return targetReal === rootReal || targetReal.startsWith(`${rootReal}${sep}`);
}

async function resolveProjectPath({ root, rootReal, relativePath, diagnostics }) {
  const normalized = normalizeInsideRoot(root, relativePath);
  const linkInfo = await lstat(normalized.absolute).catch(() => null);
  if (!linkInfo) {
    return null;
  }
  const targetReal = await realpath(normalized.absolute).catch(() => null);
  if (!targetReal) {
    diagnostics.push(diagnostic('project.pathUnreadable', `Skipped ${relativePath}; real path could not be resolved`, relativePath));
    return null;
  }
  if (!isInsideRealRoot(rootReal, targetReal)) {
    diagnostics.push(diagnostic('project.pathEscapesRoot', `Skipped ${relativePath}; real path escapes projectRoot`, relativePath, 'error'));
    return null;
  }
  return { ...normalized, realPath: targetReal, linkInfo };
}

async function statProjectPath({ root, rootReal, relativePath, diagnostics }) {
  const resolved = await resolveProjectPath({ root, rootReal, relativePath, diagnostics });
  if (!resolved) {
    return null;
  }
  const info = await stat(resolved.absolute).catch(() => null);
  return info ? { ...resolved, info } : null;
}

async function readProjectFile({ root, rootReal, relativePath, filesRead, diagnostics, maxFileBytes }) {
  const resolved = await statProjectPath({ root, rootReal, relativePath, diagnostics });
  const info = resolved?.info;
  if (!info || !info.isFile()) {
    return null;
  }
  if (info.size > maxFileBytes) {
    diagnostics.push(diagnostic('project.fileSkippedTooLarge', `Skipped ${relativePath}; file exceeds maxFileBytes`, relativePath));
    return null;
  }
  filesRead.push(relativePath);
  return readFile(resolved.absolute, 'utf8');
}

async function collectFiles(root, rootReal, startRelative, { maxFiles, diagnostics }) {
  const start = await statProjectPath({ root, rootReal, relativePath: startRelative, diagnostics });
  if (!start?.info.isDirectory()) {
    return [];
  }
  const results = [];
  async function walk(relativeDir) {
    if (results.length >= maxFiles) {
      diagnostics.push(diagnostic('project.fileLimitReached', `Stopped scanning after ${maxFiles} files`, relativeDir));
      return;
    }
    const dir = await statProjectPath({ root, rootReal, relativePath: relativeDir, diagnostics });
    if (!dir?.info.isDirectory()) {
      return;
    }
    const entries = await readdir(dir.absolute, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const child = `${relativeDir}/${entry.name}`.replace(/^\.\//, '');
      const childInfo = await statProjectPath({ root, rootReal, relativePath: child, diagnostics });
      if (!childInfo) {
        continue;
      }
      if (childInfo.info.isDirectory()) {
        await walk(child);
      } else if (childInfo.info.isFile() && [...READ_EXTENSIONS].some((extension) => entry.name.endsWith(extension))) {
        results.push(child);
      }
    }
  }
  await walk(startRelative);
  return results.slice(0, maxFiles);
}

function parsePackageJson(source, diagnostics) {
  if (!source) {
    diagnostics.push(diagnostic('project.packageJsonMissing', 'package.json was not found'));
    return {};
  }
  try {
    const json = JSON.parse(source);
    return { ...(json.dependencies ?? {}), ...(json.devDependencies ?? {}) };
  } catch {
    diagnostics.push(diagnostic('project.packageJsonInvalid', 'package.json could not be parsed', 'package.json'));
    return {};
  }
}

function detectUiLibraries({ dependencies, entries }) {
  return UI_LIBRARY_IDS.map((id) => {
    const evidence = [];
    const diagnostics = [];
    const reasons = [];
    if (dependencies[id]) {
      evidence.push('package.json');
      reasons.push('dependency.package-json');
    }
    for (const entry of entries) {
      if (entry.content.includes(id)) {
        evidence.push(entry.path);
        reasons.push(`import-or-reference.${entry.path}`);
      }
    }
    const uniqueEvidence = [...new Set(evidence)];
    return {
      id,
      version: dependencies[id] ?? null,
      installed: Boolean(dependencies[id]),
      evidence: uniqueEvidence,
      sourceRefs: uniqueEvidence.map((path) => ({ path })),
      confidence: dependencies[id] && uniqueEvidence.length > 1 ? 0.92 : uniqueEvidence.length > 0 ? 0.76 : 0,
      reasons: [...new Set(reasons)],
      diagnostics
    };
  }).filter((library) => library.installed || library.evidence.length > 0);
}

function parseCssVars(content) {
  const cssVars = {};
  for (const match of content.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    cssVars[match[1]] = match[2].trim();
  }
  return cssVars;
}

function detectThemeSources(styleFiles) {
  const themes = [];
  for (const file of styleFiles) {
    const cssVars = parseCssVars(file.content);
    if (Object.keys(cssVars).some((key) => key.startsWith('--van-'))) {
      themes.push({
        library: 'vant',
        source: file.path,
        sourceRefs: [{ path: file.path }],
        cssVars,
        confidence: 0.78,
        reasons: Object.keys(cssVars).filter((key) => key.startsWith('--van-')).map((key) => `css-var.${key}`),
        diagnostics: []
      });
    }
  }
  return themes;
}

function parseDefineOptionsName(content) {
  return content.match(/defineOptions\s*\(\s*\{\s*name:\s*['"]([^'"]+)['"]/s)?.[1] ?? null;
}

function parseProps(content) {
  const props = {};
  for (const name of ['disabled', 'loading']) {
    if (new RegExp(`${name}\\??:\\s*boolean`).test(content)) {
      props[name] = 'boolean';
    }
  }
  const typeMatch = content.match(/type\??:\s*([^;\n}]+)/);
  if (typeMatch) {
    const values = [...typeMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
    props.type = values.length ? values : 'string';
  }
  const sizeMatch = content.match(/size\??:\s*([^;\n}]+)/);
  if (sizeMatch) {
    const values = [...sizeMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
    props.size = values.length ? values : 'string';
  }
  return props;
}

function parseSlots(content) {
  const names = new Set();
  if (/defineSlots/.test(content) || /<slot[\s>]/.test(content)) {
    names.add('default');
  }
  for (const match of content.matchAll(/<slot[^>]+name=['"]([^'"]+)['"]/g)) {
    names.add(match[1]);
  }
  for (const match of content.matchAll(/([a-zA-Z0-9_-]+)\s*\(\)\s*:\s*unknown/g)) {
    names.add(match[1]);
  }
  return [...names].map((name) => ({ name, accepts: name === 'icon' ? ['icon'] : ['text', 'icon-text', 'container'] }));
}

function rolesForComponent(name) {
  const lower = name.toLowerCase();
  if (lower.includes('button')) {
    return ['button', 'primary-action', 'secondary-action'];
  }
  if (lower.includes('card')) {
    return ['card', 'panel'];
  }
  if (lower.includes('input') || lower.includes('field')) {
    return ['input', 'text-input'];
  }
  return ['container'];
}

function parseLocalComponent(file) {
  const fallbackName = file.path.split('/').pop().replace(/\.[^.]+$/, '');
  const name = parseDefineOptionsName(file.content) ?? fallbackName;
  const props = parseProps(file.content);
  const slots = parseSlots(file.content);
  return {
    name,
    file: file.path,
    roles: rolesForComponent(name),
    props,
    slots,
    confidence: Object.keys(props).length || slots.length ? 0.78 : 0.55,
    reasons: [
      `name.${name.toLowerCase()}`,
      ...Object.keys(props).map((prop) => `prop.${prop}`),
      ...slots.map((slot) => `slot.${slot.name}`)
    ],
    diagnostics: [],
    evidence: [file.path],
    sourceRefs: [{ path: file.path }]
  };
}

export async function scanVueProject({ projectRoot, maxFiles = DEFAULT_MAX_FILES, maxFileBytes = DEFAULT_MAX_FILE_BYTES } = {}) {
  if (!projectRoot) {
    throw new Error('projectRoot is required');
  }
  const root = resolve(projectRoot);
  const rootInfo = await stat(root).catch(() => null);
  if (!rootInfo || !rootInfo.isDirectory()) {
    throw new Error(`projectRoot does not exist: ${projectRoot}`);
  }
  const rootReal = await realpath(root);

  const filesRead = [];
  const diagnostics = [];
  const packageSource = await readProjectFile({ root, rootReal, relativePath: 'package.json', filesRead, diagnostics, maxFileBytes });
  const dependencies = parsePackageJson(packageSource, diagnostics);
  const entries = [];
  for (const entryPath of ENTRY_CANDIDATES) {
    const content = await readProjectFile({ root, rootReal, relativePath: entryPath, filesRead, diagnostics, maxFileBytes });
    if (content != null) {
      entries.push({ path: entryPath, content });
    }
  }
  if (entries.length === 0) {
    diagnostics.push(diagnostic('project.entryNotFound', 'No Vue entry files were found'));
  }

  const styleFiles = [];
  for (const styleRoot of STYLE_ROOTS) {
    for (const filePath of await collectFiles(root, rootReal, styleRoot, { maxFiles, diagnostics })) {
      const content = await readProjectFile({ root, rootReal, relativePath: filePath, filesRead, diagnostics, maxFileBytes });
      if (content != null) {
        styleFiles.push({ path: filePath, content });
      }
    }
  }

  const componentFiles = [];
  for (const componentRoot of COMPONENT_ROOTS) {
    for (const filePath of await collectFiles(root, rootReal, componentRoot, { maxFiles, diagnostics })) {
      const content = await readProjectFile({ root, rootReal, relativePath: filePath, filesRead, diagnostics, maxFileBytes });
      if (content != null && filePath.endsWith('.vue')) {
        componentFiles.push({ path: filePath, content });
      }
    }
  }

  return {
    projectRoot: root,
    filesRead: [...new Set(filesRead)].sort(),
    dependencies,
    entryFiles: entries.map((entry) => entry.path).sort(),
    uiLibraries: detectUiLibraries({ dependencies, entries }),
    themeSources: detectThemeSources(styleFiles),
    localComponents: componentFiles.map(parseLocalComponent).sort((a, b) => a.name.localeCompare(b.name)),
    diagnostics
  };
}
