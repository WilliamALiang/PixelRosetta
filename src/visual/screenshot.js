import { access, mkdir, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const defaultViewport = { width: 390, height: 844 };

// v2 EN: Screenshot capture is best-effort and reports browser gaps as diagnostics.
// v2 中文：截图采集是尽力执行；浏览器缺失会以诊断形式返回。
function normalizeViewport(viewport = defaultViewport) {
  return {
    width: Number(viewport.width ?? defaultViewport.width),
    height: Number(viewport.height ?? defaultViewport.height)
  };
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch (error) {
    return {
      diagnostic: {
        code: 'visual.playwrightMissing',
        severity: 'warning',
        message: 'Playwright is not available, so no screenshot was captured.',
        detail: error.message
      }
    };
  }
}

async function launchBrowser(chromium) {
  try {
    return await chromium.launch({ headless: true });
  } catch (defaultError) {
    try {
      return await chromium.launch({ channel: 'chrome', headless: true });
    } catch (chromeError) {
      return {
        diagnostic: {
          code: 'visual.browserUnavailable',
          severity: 'warning',
          message: 'No Playwright-compatible Chromium browser is available.',
          detail: `${defaultError.message}\n${chromeError.message}`
        }
      };
    }
  }
}

async function waitForLocalAssets(page) {
  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    await Promise.all(
      [...document.images].map((image) => {
        if (image.complete) {
          return undefined;
        }
        return image.decode?.().catch(() => undefined);
      })
    );
  });
}

async function assertPreviewFileExists(previewPath) {
  const resolvedPreviewPath = resolve(previewPath);
  try {
    await access(resolvedPreviewPath);
    return resolvedPreviewPath;
  } catch {
    let candidates = [];
    const requestedDirectory = dirname(resolvedPreviewPath);
    const candidateDirectories = [...new Set([requestedDirectory, dirname(requestedDirectory)])];
    for (const candidateDirectory of candidateDirectories) {
      try {
        candidates.push(...(await readdir(candidateDirectory))
          .filter((name) => /^preview(?:-[^/]+)?\.html$/i.test(name))
          .map((name) => join(candidateDirectory, name)));
      } catch {
        // A guessed nested directory may not exist; inspect its parent before giving up.
      }
    }
    candidates = [...new Set(candidates)].sort().slice(0, 8);
    const candidateText = candidates.length > 0
      ? `\nAvailable preview artifacts:\n${candidates.map((candidate) => `- ${candidate}`).join('\n')}`
      : '\nNo PixelRosetta preview artifacts were found in the requested directory.';
    const error = new Error(
      `PREVIEW_FILE_NOT_FOUND: ${resolvedPreviewPath}${candidateText}\n` +
      'Use the exact previewPath returned by render_ui_preview; do not guess preview.html, index.html, or page-*/preview.html.'
    );
    error.code = 'PREVIEW_FILE_NOT_FOUND';
    error.requestedPath = resolvedPreviewPath;
    error.candidates = candidates;
    throw error;
  }
}

export async function capturePreviewScreenshot({ previewPath, outDir, viewport = defaultViewport }) {
  // v2 EN: Keep screenshot artifacts deterministic: fixed viewport, local file URL, deviceScaleFactor 1.
  // v2 中文：保持截图产物确定性：固定视口、本地文件 URL、deviceScaleFactor 为 1。
  const normalizedViewport = normalizeViewport(viewport);
  const screenshotPath = join(outDir, 'preview.png');
  const resolvedPreviewPath = await assertPreviewFileExists(previewPath);
  await mkdir(outDir, { recursive: true });

  const playwright = await loadPlaywright();
  if (playwright.diagnostic) {
    return {
      screenshotPath,
      viewport: normalizedViewport,
      diagnostics: [playwright.diagnostic]
    };
  }

  const browserResult = await launchBrowser(playwright.chromium);
  if (browserResult.diagnostic) {
    return {
      screenshotPath,
      viewport: normalizedViewport,
      diagnostics: [browserResult.diagnostic]
    };
  }

  const browser = browserResult;
  try {
    const page = await browser.newPage({
      viewport: normalizedViewport,
      deviceScaleFactor: 1
    });
    await page.goto(pathToFileURL(resolvedPreviewPath).href, { waitUntil: 'networkidle' });
    await waitForLocalAssets(page);
    await page.screenshot({ path: screenshotPath, fullPage: false });
  } finally {
    await browser.close();
  }

  return {
    screenshotPath,
    viewport: normalizedViewport,
    diagnostics: []
  };
}
