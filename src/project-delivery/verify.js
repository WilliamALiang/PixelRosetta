import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { ProductionCancelledError } from '../production/cancellation.js';
import { runBoundedProcess } from '../security/bounded-process.js';

export const PROJECT_DELIVERY_RECEIPT_SCHEMA = 'pixelrosetta.project-delivery-receipt.v1';

const ALLOWED_BUILD_EXECUTABLES = new Set(['bun', 'npm', 'npx', 'pnpm', 'yarn']);
const DEFAULT_VIEWPORT = { width: 1440, height: 900 };
const DEFAULT_BUILD_TIMEOUT_MS = 10 * 60 * 1_000;
const DEFAULT_NAVIGATION_TIMEOUT_MS = 45_000;
const DEFAULT_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function boundedText(value, limit = 8_000) {
  const text = typeof value === 'string' ? value : '';
  return text.length <= limit ? text : text.slice(-limit);
}

function safeRouteId(value, index) {
  const normalized = String(value ?? `route-${index + 1}`)
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || `route-${index + 1}`;
}

function assertRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new TypeError('verify_project_delivery requires an object request');
  }
  if (typeof request.projectRoot !== 'string' || !request.projectRoot.trim()) {
    throw new TypeError('projectRoot is required');
  }
  if (typeof request.outDir !== 'string' || !request.outDir.trim()) {
    throw new TypeError('outDir is required');
  }
  if (!request.build || typeof request.build !== 'object' || Array.isArray(request.build)) {
    throw new TypeError('build is required');
  }
  const executable = String(request.build.executable ?? '');
  if (!ALLOWED_BUILD_EXECUTABLES.has(executable)) {
    throw new TypeError(`build executable must be one of: ${[...ALLOWED_BUILD_EXECUTABLES].join(', ')}`);
  }
  if (!Array.isArray(request.build.args) || request.build.args.length === 0
    || request.build.args.some((argument) => typeof argument !== 'string')) {
    throw new TypeError('build.args must be a non-empty string array');
  }
  if (!Array.isArray(request.routes) || request.routes.length === 0) {
    throw new TypeError('routes must contain at least one page URL');
  }
  if (!Array.isArray(request.sourceFiles) || request.sourceFiles.length === 0
    || request.sourceFiles.some((sourceFile) => typeof sourceFile !== 'string' || !sourceFile.trim())) {
    throw new TypeError('sourceFiles must contain at least one project source file');
  }
  if (new Set(request.sourceFiles).size !== request.sourceFiles.length) {
    throw new TypeError('sourceFiles must not contain duplicates');
  }
  const routeIds = new Set();
  const expectedTexts = new Set();
  for (const [index, route] of request.routes.entries()) {
    if (!route || typeof route !== 'object' || Array.isArray(route)) {
      throw new TypeError(`routes[${index}] must be an object`);
    }
    const id = safeRouteId(route.id, index);
    if (routeIds.has(id)) throw new TypeError(`route id must be unique: ${id}`);
    routeIds.add(id);
    let url;
    try {
      url = new URL(route.url);
    } catch {
      throw new TypeError(`routes[${index}].url must be an absolute HTTP(S) URL`);
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new TypeError(`routes[${index}].url must use HTTP or HTTPS`);
    }
    if (typeof route.expectedText !== 'string' || !route.expectedText.trim()) {
      throw new TypeError(`routes[${index}].expectedText must be a distinctive page-specific text`);
    }
    const expectedText = route.expectedText.trim();
    if (expectedTexts.has(expectedText)) {
      throw new TypeError(`route expectedText must be unique: ${expectedText}`);
    }
    expectedTexts.add(expectedText);
  }
}

function within(root, candidate) {
  const relation = relative(root, candidate);
  return relation === '' || (!relation.startsWith('..') && !isAbsolute(relation));
}

async function resolveExistingFile(projectRoot, sourceFile) {
  const candidate = resolve(projectRoot, sourceFile);
  const canonical = await realpath(candidate);
  if (!within(projectRoot, canonical)) {
    throw new TypeError(`source file is outside projectRoot: ${sourceFile}`);
  }
  const metadata = await lstat(canonical);
  if (!metadata.isFile()) throw new TypeError(`source file is not a regular file: ${sourceFile}`);
  return canonical;
}

async function sourceEvidence(projectRoot, sourceFiles) {
  const files = [];
  for (const sourceFile of [...new Set(sourceFiles)]) {
    const path = await resolveExistingFile(projectRoot, sourceFile);
    const content = await readFile(path);
    files.push({
      path,
      relativePath: relative(projectRoot, path),
      bytes: content.byteLength,
      sha256: sha256(content),
    });
  }
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  return {
    files,
    sha256: sha256(JSON.stringify(files.map(({ relativePath, bytes, sha256: digest }) => (
      { relativePath, bytes, sha256: digest }
    )))),
  };
}

function buildEvidence(build, result, durationMs) {
  const stdout = boundedText(result?.stdout);
  const stderr = boundedText(result?.stderr);
  return {
    executable: build.executable,
    args: build.args,
    cwd: build.cwd,
    exitCode: Number.isInteger(result?.status) ? result.status : -1,
    signal: result?.signal ?? null,
    timedOut: Boolean(result?.timedOut),
    durationMs,
    stdoutTail: stdout,
    stderrTail: stderr,
    stdoutSha256: sha256(result?.stdout ?? ''),
    stderrSha256: sha256(result?.stderr ?? ''),
    status: result?.status === 0 ? 'pass' : 'blocked',
  };
}

async function screenshotEvidence(path) {
  const metadata = await stat(path);
  if (!metadata.isFile() || metadata.size <= 0) {
    throw new Error(`screenshot was not written: ${path}`);
  }
  return {
    path,
    bytes: metadata.size,
    sha256: sha256(await readFile(path)),
  };
}

async function inspectFatalOverlay(page) {
  return page.evaluate(() => {
    const selectors = [
      'vite-error-overlay',
      '#webpack-dev-server-client-overlay',
      'iframe#webpack-dev-server-client-overlay',
      '[data-nextjs-dialog-overlay]',
    ];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (!element) continue;
      const shadowText = element.shadowRoot?.textContent ?? '';
      const text = `${shadowText}\n${element.textContent ?? ''}`.trim();
      return { found: true, selector, text: text.slice(0, 4_000) };
    }
    const bodyText = document.body?.innerText ?? '';
    const fatalPattern = /\[(?:plugin:)?vite:[^\]]+\]|failed to resolve import|internal server error|module build failed/i;
    const match = bodyText.match(fatalPattern);
    return match
      ? { found: true, selector: 'body-text', text: bodyText.slice(0, 4_000) }
      : { found: false, selector: null, text: '' };
  });
}

function routeIdentity(rawUrl) {
  const url = new URL(rawUrl);
  const hashPath = url.hash
    ? url.hash.slice(1).split('?')[0].replace(/\/+$/, '')
    : '';
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  return `${url.origin}${pathname}${hashPath ? `#${hashPath}` : ''}`;
}

async function captureRoutes({
  routes,
  screenshotDir,
  viewport,
  navigationTimeoutMs,
  signal,
  browserLauncher,
}) {
  const launcher = browserLauncher ?? (await import('playwright')).chromium;
  let browser;
  let context;
  const pages = [];
  try {
    if (signal?.aborted) throw new ProductionCancelledError();
    browser = await launcher.launch({ headless: true });
    context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      locale: 'zh-CN',
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    for (const [index, route] of routes.entries()) {
      if (signal?.aborted) throw new ProductionCancelledError();
      const id = safeRouteId(route.id, index);
      const screenshotPath = join(screenshotDir, `${id}.png`);
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => pageErrors.push(error.message));
      const pageEvidence = {
        id,
        requestedUrl: route.url,
        finalUrl: null,
        httpStatus: null,
        title: null,
        expectedText: route.expectedText,
        consoleErrors,
        pageErrors,
        overlay: null,
        screenshot: null,
        status: 'blocked',
      };
      try {
        const response = await page.goto(route.url, {
          waitUntil: 'load',
          timeout: navigationTimeoutMs,
        });
        await page.addStyleTag({
          content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}',
        });
        if (route.readySelector) {
          await page.locator(route.readySelector).first().waitFor({
            state: 'visible',
            timeout: navigationTimeoutMs,
          });
        }
        pageEvidence.finalUrl = page.url();
        pageEvidence.httpStatus = response?.status() ?? null;
        pageEvidence.title = await page.title();
        pageEvidence.overlay = await inspectFatalOverlay(page);
        if (routeIdentity(pageEvidence.finalUrl) !== routeIdentity(route.url)) {
          pageErrors.push(`Page redirected away from requested route: ${pageEvidence.finalUrl}`);
        }
        const bodyText = await page.locator('body').innerText();
        if (!bodyText.includes(route.expectedText)) {
          pageErrors.push(`Expected page text was not found: ${route.expectedText}`);
        }
        await page.screenshot({ path: screenshotPath, fullPage: true });
        pageEvidence.screenshot = await screenshotEvidence(screenshotPath);
        const responsePassed = pageEvidence.httpStatus !== null && pageEvidence.httpStatus < 400;
        pageEvidence.status = responsePassed
          && consoleErrors.length === 0
          && pageErrors.length === 0
          && !pageEvidence.overlay.found
          ? 'pass'
          : 'blocked';
      } catch (error) {
        if (error instanceof ProductionCancelledError || signal?.aborted) throw error;
        pageErrors.push(error instanceof Error ? error.message : String(error));
        try {
          await page.screenshot({ path: screenshotPath, fullPage: true });
          pageEvidence.screenshot = await screenshotEvidence(screenshotPath);
        } catch {
          // The absence of a screenshot remains explicit in the blocked page evidence.
        }
      } finally {
        await page.close();
      }
      pages.push(pageEvidence);
    }
    return { browserVersion: browser.version(), pages };
  } finally {
    await context?.close();
    await browser?.close();
  }
}

async function writeReceipt(outDir, receipt) {
  await mkdir(outDir, { recursive: true });
  const receiptPath = join(outDir, 'pixelrosetta-project-delivery-receipt.json');
  const temporaryPath = join(outDir, `.pixelrosetta-project-delivery-receipt-${process.pid}.tmp`);
  await writeFile(temporaryPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  await rename(temporaryPath, receiptPath);
  return receiptPath;
}

export async function verifyProjectDelivery(request, context = {}) {
  assertRequest(request);
  const projectRoot = await realpath(resolve(request.projectRoot));
  const outDir = resolve(request.outDir);
  const buildCwd = request.build.cwd
    ? resolve(projectRoot, request.build.cwd)
    : projectRoot;
  const canonicalBuildCwd = await realpath(buildCwd);
  if (!within(projectRoot, canonicalBuildCwd)) {
    throw new TypeError('build.cwd must be inside projectRoot');
  }
  const viewport = {
    width: request.viewport?.width ?? DEFAULT_VIEWPORT.width,
    height: request.viewport?.height ?? DEFAULT_VIEWPORT.height,
  };
  const build = {
    executable: request.build.executable,
    args: request.build.args,
    cwd: canonicalBuildCwd,
  };
  const diagnostics = [];
  await mkdir(outDir, { recursive: true });
  const screenshotDir = join(outDir, 'screenshots');
  await mkdir(screenshotDir, { recursive: true });

  let buildResult;
  const buildStartedAt = Date.now();
  try {
    buildResult = await (context.processRunner ?? runBoundedProcess)(
      build.executable,
      build.args,
      {
        cwd: build.cwd,
        timeoutMs: request.build.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS,
        maxOutputBytes: request.build.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
        signal: context.signal,
        cleanupScope: context.cleanupScope,
        stageId: 'project-delivery-build',
      },
    );
  } catch (error) {
    if (error instanceof ProductionCancelledError || context.signal?.aborted) throw error;
    buildResult = {
      status: Number.isInteger(error?.status) ? error.status : -1,
      signal: error?.signal ?? null,
      stdout: error?.stdout ?? '',
      stderr: error?.stderr ?? (error instanceof Error ? error.message : String(error)),
      timedOut: Boolean(error?.timedOut),
    };
  }
  const verifiedBuild = buildEvidence(build, buildResult, Date.now() - buildStartedAt);
  let browserVersion = null;
  let pages = [];
  if (verifiedBuild.status === 'pass') {
    try {
      const browserResult = await (context.routeVerifier ?? captureRoutes)({
        routes: request.routes,
        screenshotDir,
        viewport,
        navigationTimeoutMs: request.navigationTimeoutMs ?? DEFAULT_NAVIGATION_TIMEOUT_MS,
        signal: context.signal,
        browserLauncher: context.browserLauncher,
      });
      browserVersion = browserResult.browserVersion ?? null;
      pages = browserResult.pages ?? [];
      for (const page of pages) {
        if (!page?.screenshot?.path) continue;
        try {
          page.screenshot = await screenshotEvidence(page.screenshot.path);
        } catch (error) {
          page.status = 'blocked';
          page.pageErrors = [
            ...(Array.isArray(page.pageErrors) ? page.pageErrors : []),
            error instanceof Error ? error.message : String(error),
          ];
          page.screenshot = null;
        }
      }
    } catch (error) {
      if (error instanceof ProductionCancelledError || context.signal?.aborted) throw error;
      diagnostics.push({
        code: 'project_delivery.browser_failed',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  } else {
    diagnostics.push({
      code: 'project_delivery.build_failed',
      message: `Build exited with code ${verifiedBuild.exitCode}`,
    });
  }

  let source;
  try {
    source = await sourceEvidence(projectRoot, request.sourceFiles);
  } catch (error) {
    diagnostics.push({
      code: 'project_delivery.source_evidence_failed',
      message: error instanceof Error ? error.message : String(error),
    });
    source = { files: [], sha256: null };
  }

  const screenshotsByHash = new Map();
  for (const page of pages) {
    const digest = page?.screenshot?.sha256;
    if (typeof digest !== 'string' || !digest) continue;
    const matchingIds = screenshotsByHash.get(digest) ?? [];
    matchingIds.push(page.id);
    screenshotsByHash.set(digest, matchingIds);
  }
  const duplicateScreenshotGroups = [...screenshotsByHash.values()]
    .filter((ids) => ids.length > 1);
  if (duplicateScreenshotGroups.length > 0) {
    const duplicateIds = new Set(duplicateScreenshotGroups.flat());
    for (const page of pages) {
      if (duplicateIds.has(page.id)) page.status = 'blocked';
    }
    diagnostics.push({
      code: 'project_delivery.duplicate_screenshots',
      message: `Distinct routes produced identical screenshots: ${duplicateScreenshotGroups
        .map((ids) => ids.join(', '))
        .join('; ')}`,
    });
  }
  const pagesPassed = pages.length === request.routes.length
    && pages.every((page) => page.status === 'pass' && page.screenshot);
  const status = verifiedBuild.status === 'pass'
    && pagesPassed
    && source.files.length === request.sourceFiles.length
    && diagnostics.length === 0
    ? 'pass'
    : 'blocked';
  if (!pagesPassed && verifiedBuild.status === 'pass'
    && !diagnostics.some(({ code }) => code === 'project_delivery.page_gate_failed')) {
    diagnostics.push({
      code: 'project_delivery.page_gate_failed',
      message: 'Every requested route must load without runtime errors and produce a non-empty screenshot.',
    });
  }
  const unsignedReceipt = {
    schemaVersion: PROJECT_DELIVERY_RECEIPT_SCHEMA,
    producer: {
      tool: 'verify_project_delivery',
      implementation: 'pixelrosetta',
      gateVersion: 2,
    },
    status,
    verifiedAt: (context.now?.() ?? new Date()).toISOString(),
    projectRoot,
    source,
    build: verifiedBuild,
    browser: {
      version: browserVersion,
      viewport,
      routeCount: request.routes.length,
      passedRouteCount: pages.filter((page) => page.status === 'pass').length,
      screenshotCount: pages.filter((page) => page.screenshot).length,
      pages,
    },
    diagnostics,
  };
  const receipt = {
    ...unsignedReceipt,
    attestationSha256: sha256(JSON.stringify(unsignedReceipt)),
  };
  const receiptPath = await writeReceipt(outDir, receipt);
  return {
    schemaVersion: PROJECT_DELIVERY_RECEIPT_SCHEMA,
    status,
    receiptPath,
    projectRoot,
    sourceSha256: source.sha256,
    buildStatus: verifiedBuild.status,
    routeCount: request.routes.length,
    passedRouteCount: receipt.browser.passedRouteCount,
    screenshotCount: receipt.browser.screenshotCount,
    diagnostics,
    artifacts: [
      { role: 'report', path: receiptPath },
      ...pages.flatMap((page) => page.screenshot
        ? [{ role: 'preview', path: page.screenshot.path, pageId: page.id }]
        : []),
    ],
  };
}
