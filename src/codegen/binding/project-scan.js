import { createHash } from 'node:crypto';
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
const THEME_ROOTS = ['src/theme'];
const READ_EXTENSIONS = new Set(['.vue', '.ts', '.tsx', '.js', '.css', '.scss', '.less']);
const ANT_DESIGN_VUE_THEME_TOKENS = ['colorPrimary', 'borderRadius', 'controlHeight', 'fontSize'];
const defaultFs = { lstat, readdir, readFile, realpath, stat };

function diagnostic(code, message, path = null, severity = 'warning') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashValue(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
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

async function resolveProjectPath({ root, rootReal, relativePath, diagnostics, fs }) {
  const normalized = normalizeInsideRoot(root, relativePath);
  const linkInfo = await fs.lstat(normalized.absolute).catch(() => null);
  if (!linkInfo) {
    return null;
  }
  const targetReal = await fs.realpath(normalized.absolute).catch(() => null);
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

async function statProjectPath({ root, rootReal, relativePath, diagnostics, fs }) {
  const resolved = await resolveProjectPath({ root, rootReal, relativePath, diagnostics, fs });
  if (!resolved) {
    return null;
  }
  const info = await fs.stat(resolved.absolute).catch(() => null);
  return info ? { ...resolved, info } : null;
}

async function readProjectFile({ root, rootReal, relativePath, filesRead, diagnostics, maxFileBytes, fs }) {
  const resolved = await statProjectPath({ root, rootReal, relativePath, diagnostics, fs });
  const info = resolved?.info;
  if (!info || !info.isFile()) {
    return null;
  }
  if (info.size > maxFileBytes) {
    diagnostics.push(diagnostic('project.fileSkippedTooLarge', `Skipped ${relativePath}; file exceeds maxFileBytes`, relativePath));
    return null;
  }
  try {
    const source = await fs.readFile(resolved.absolute, 'utf8');
    filesRead.push(relativePath);
    return source;
  } catch (error) {
    diagnostics.push(diagnostic(
      'project.fileUnreadable',
      `Skipped ${relativePath}; file could not be read${error?.code ? ` (${error.code})` : ''}`,
      relativePath
    ));
    return null;
  }
}

async function collectFiles(root, rootReal, startRelative, { maxFiles, diagnostics, fs }) {
  const start = await statProjectPath({ root, rootReal, relativePath: startRelative, diagnostics, fs });
  if (!start?.info.isDirectory()) {
    return [];
  }
  const results = [];
  async function walk(relativeDir) {
    if (results.length >= maxFiles) {
      diagnostics.push(diagnostic('project.fileLimitReached', `Stopped scanning after ${maxFiles} files`, relativeDir));
      return;
    }
    const dir = await statProjectPath({ root, rootReal, relativePath: relativeDir, diagnostics, fs });
    if (!dir?.info.isDirectory()) {
      return;
    }
    if (dir.linkInfo.isSymbolicLink()) {
      diagnostics.push(diagnostic('project.dirSymlinkSkipped', `Skipped ${relativeDir}; symlinked directories are not scanned`, relativeDir));
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(dir.absolute, { withFileTypes: true });
    } catch (error) {
      diagnostics.push(diagnostic(
        'project.dirUnreadable',
        `Skipped ${relativeDir}; directory could not be read${error?.code ? ` (${error.code})` : ''}`,
        relativeDir
      ));
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const child = `${relativeDir}/${entry.name}`.replace(/^\.\//, '');
      const childInfo = await statProjectPath({ root, rootReal, relativePath: child, diagnostics, fs });
      if (!childInfo) {
        continue;
      }
      if (childInfo.info.isDirectory()) {
        if (childInfo.linkInfo.isSymbolicLink()) {
          diagnostics.push(diagnostic('project.dirSymlinkSkipped', `Skipped ${child}; symlinked directories are not scanned`, child));
          continue;
        }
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

function parseAntDesignVueTokens(content) {
  const tokens = {};
  for (const token of ANT_DESIGN_VUE_THEME_TOKENS) {
    const match = content.match(new RegExp(`\\b${token}\\s*:\\s*(["']([^"']+)["']|-?\\d+(?:\\.\\d+)?)`));
    if (!match) continue;
    tokens[token] = match[2] ?? Number(match[1]);
  }
  return tokens;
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
    const antDesignVueTokens = parseAntDesignVueTokens(file.content);
    if (Object.keys(antDesignVueTokens).length > 0 && /\btoken\s*:/.test(file.content)) {
      themes.push({
        library: 'ant-design-vue',
        source: file.path,
        sourceRefs: [{ path: file.path }],
        tokens: antDesignVueTokens,
        confidence: 0.82,
        reasons: Object.keys(antDesignVueTokens).map((key) => `theme.token.${key}`),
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

function fingerprintThemeSources(themeSources) {
  return [...themeSources]
    .map((theme) => ({
      library: theme.library,
      source: theme.source,
      cssVars: theme.cssVars ?? {},
      tokens: theme.tokens ?? {}
    }))
    .sort((left, right) => (
      left.library.localeCompare(right.library) ||
      left.source.localeCompare(right.source)
    ));
}

function fingerprintLocalComponents(localComponents) {
  return [...localComponents]
    .map((component) => ({
      name: component.name,
      file: component.file,
      roles: [...(component.roles ?? [])].sort(),
      props: component.props ?? {},
      slots: [...(component.slots ?? [])]
        .map((slot) => ({
          name: slot.name,
          accepts: [...(slot.accepts ?? [])].sort()
        }))
        .sort((left, right) => left.name.localeCompare(right.name))
    }))
    .sort((left, right) => (
      left.name.localeCompare(right.name) ||
      left.file.localeCompare(right.file)
    ));
}

function buildProjectFingerprint({ dependencies, entries, themeSources, localComponents }) {
  return hashValue({
    dependencies,
    entryFiles: [...entries]
      .map((entry) => ({
        path: entry.path,
        contentHash: hashValue(entry.content)
      }))
      .sort((left, right) => left.path.localeCompare(right.path)),
    themeSources: fingerprintThemeSources(themeSources),
    localComponents: fingerprintLocalComponents(localComponents)
  });
}

export async function scanVueProject({ projectRoot, maxFiles = DEFAULT_MAX_FILES, maxFileBytes = DEFAULT_MAX_FILE_BYTES, fs = defaultFs } = {}) {
  if (!projectRoot) {
    throw new Error('projectRoot is required');
  }
  const root = resolve(projectRoot);
  const rootInfo = await fs.stat(root).catch(() => null);
  if (!rootInfo || !rootInfo.isDirectory()) {
    throw new Error(`projectRoot does not exist: ${projectRoot}`);
  }
  const rootReal = await fs.realpath(root);

  const filesRead = [];
  const diagnostics = [];
  const packageSource = await readProjectFile({ root, rootReal, relativePath: 'package.json', filesRead, diagnostics, maxFileBytes, fs });
  const dependencies = parsePackageJson(packageSource, diagnostics);
  const entries = [];
  for (const entryPath of ENTRY_CANDIDATES) {
    const content = await readProjectFile({ root, rootReal, relativePath: entryPath, filesRead, diagnostics, maxFileBytes, fs });
    if (content != null) {
      entries.push({ path: entryPath, content });
    }
  }
  if (entries.length === 0) {
    diagnostics.push(diagnostic('project.entryNotFound', 'No Vue entry files were found'));
  }

  const styleFiles = [];
  for (const styleRoot of STYLE_ROOTS) {
    for (const filePath of await collectFiles(root, rootReal, styleRoot, { maxFiles, diagnostics, fs })) {
      const content = await readProjectFile({ root, rootReal, relativePath: filePath, filesRead, diagnostics, maxFileBytes, fs });
      if (content != null) {
        styleFiles.push({ path: filePath, content });
      }
    }
  }

  const themeFiles = [];
  for (const themeRoot of THEME_ROOTS) {
    for (const filePath of await collectFiles(root, rootReal, themeRoot, { maxFiles, diagnostics, fs })) {
      const content = await readProjectFile({ root, rootReal, relativePath: filePath, filesRead, diagnostics, maxFileBytes, fs });
      if (content != null) {
        themeFiles.push({ path: filePath, content });
      }
    }
  }

  const componentFiles = [];
  for (const componentRoot of COMPONENT_ROOTS) {
    for (const filePath of await collectFiles(root, rootReal, componentRoot, { maxFiles, diagnostics, fs })) {
      const content = await readProjectFile({ root, rootReal, relativePath: filePath, filesRead, diagnostics, maxFileBytes, fs });
      if (content != null && filePath.endsWith('.vue')) {
        componentFiles.push({ path: filePath, content });
      }
    }
  }
  const themeSources = detectThemeSources([...styleFiles, ...themeFiles]);
  const localComponents = componentFiles.map(parseLocalComponent).sort((a, b) => a.name.localeCompare(b.name));

  return {
    projectRoot: root,
    projectFingerprint: buildProjectFingerprint({
      dependencies,
      entries,
      themeSources,
      localComponents
    }),
    filesRead: [...new Set(filesRead)].sort(),
    dependencies,
    entryFiles: entries.map((entry) => entry.path).sort(),
    uiLibraries: detectUiLibraries({ dependencies, entries }),
    themeSources,
    localComponents,
    diagnostics
  };
}
