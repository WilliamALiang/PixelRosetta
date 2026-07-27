import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  PROJECT_DELIVERY_RECEIPT_SCHEMA,
  verifyProjectDelivery,
} from '../src/project-delivery/verify.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-project-delivery-'));
  const projectRoot = join(root, 'project');
  const outDir = join(root, 'evidence');
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(join(projectRoot, 'src', 'Home.vue'), '<template><main>Home</main></template>\n', 'utf8');
  return {
    root,
    projectRoot,
    outDir,
    request: {
      projectRoot,
      sourceFiles: ['src/Home.vue'],
      build: { executable: 'pnpm', args: ['run', 'build'] },
      routes: [{
        id: 'home',
        url: 'http://127.0.0.1:8195/#/home',
        expectedText: 'Home',
      }],
      outDir,
    },
  };
}

function passingRouteVerifier() {
  return async ({ routes, screenshotDir }) => {
    const screenshotPath = join(screenshotDir, 'home.png');
    await writeFile(screenshotPath, Buffer.from('real screenshot bytes'));
    return {
      browserVersion: 'test-browser',
      pages: [{
        id: routes[0].id,
        requestedUrl: routes[0].url,
        finalUrl: routes[0].url,
        httpStatus: 200,
        title: 'Home',
        consoleErrors: [],
        pageErrors: [],
        overlay: { found: false, selector: null, text: '' },
        screenshot: {
          path: screenshotPath,
          bytes: 21,
          sha256: 'created-by-route-verifier',
        },
        status: 'pass',
      }],
    };
  };
}

test('passes only after a successful build, page visit, and screenshot capture', async () => {
  const testFixture = await fixture();
  try {
    const result = await verifyProjectDelivery(testFixture.request, {
      processRunner: async () => ({
        status: 0,
        signal: null,
        stdout: 'build complete',
        stderr: '',
        timedOut: false,
      }),
      routeVerifier: passingRouteVerifier(),
      now: () => new Date('2026-07-28T00:00:00.000Z'),
    });

    assert.equal(result.status, 'pass');
    assert.equal(result.buildStatus, 'pass');
    assert.equal(result.passedRouteCount, 1);
    assert.equal(result.screenshotCount, 1);
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.equal(receipt.schemaVersion, PROJECT_DELIVERY_RECEIPT_SCHEMA);
    assert.equal(receipt.status, 'pass');
    assert.equal(receipt.producer.tool, 'verify_project_delivery');
    assert.equal(receipt.producer.gateVersion, 2);
    assert.equal(receipt.source.files.length, 1);
    assert.match(receipt.source.files[0].sha256, /^[a-f0-9]{64}$/);
    assert.match(receipt.attestationSha256, /^[a-f0-9]{64}$/);
  } finally {
    await rm(testFixture.root, { recursive: true, force: true });
  }
});

test('a self-authored completion report cannot bypass a failed build', async () => {
  const testFixture = await fixture();
  let routeVerifierCalled = false;
  try {
    await writeFile(
      join(testFixture.projectRoot, 'COMPLETED.md'),
      'Build passed. Page visited. Screenshot captured.',
      'utf8',
    );
    const result = await verifyProjectDelivery(testFixture.request, {
      processRunner: async () => ({
        status: 1,
        signal: null,
        stdout: '',
        stderr: 'vite build failed',
        timedOut: false,
      }),
      routeVerifier: async () => {
        routeVerifierCalled = true;
        return { browserVersion: 'test-browser', pages: [] };
      },
    });

    assert.equal(result.status, 'blocked');
    assert.equal(result.buildStatus, 'blocked');
    assert.equal(result.screenshotCount, 0);
    assert.equal(routeVerifierCalled, false);
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.equal(receipt.status, 'blocked');
    assert.ok(receipt.diagnostics.some(({ code }) => code === 'project_delivery.build_failed'));
  } finally {
    await rm(testFixture.root, { recursive: true, force: true });
  }
});

test('blocks when a visited page contains runtime failure evidence even if a screenshot exists', async () => {
  const testFixture = await fixture();
  try {
    const result = await verifyProjectDelivery(testFixture.request, {
      processRunner: async () => ({
        status: 0,
        signal: null,
        stdout: 'build complete',
        stderr: '',
        timedOut: false,
      }),
      routeVerifier: async ({ routes, screenshotDir }) => {
        const screenshotPath = join(screenshotDir, 'home.png');
        await writeFile(screenshotPath, Buffer.from('vite overlay screenshot'));
        return {
          browserVersion: 'test-browser',
          pages: [{
            id: routes[0].id,
            requestedUrl: routes[0].url,
            finalUrl: routes[0].url,
            httpStatus: 200,
            title: 'Error',
            consoleErrors: ['Failed to resolve import'],
            pageErrors: [],
            overlay: { found: true, selector: 'vite-error-overlay', text: 'Failed to resolve import' },
            screenshot: {
              path: screenshotPath,
              bytes: 23,
              sha256: 'overlay',
            },
            status: 'blocked',
          }],
        };
      },
    });

    assert.equal(result.status, 'blocked');
    assert.equal(result.screenshotCount, 1);
    assert.equal(result.passedRouteCount, 0);
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.equal(receipt.browser.pages[0].overlay.found, true);
    assert.ok(receipt.diagnostics.some(({ code }) => code === 'project_delivery.page_gate_failed'));
  } finally {
    await rm(testFixture.root, { recursive: true, force: true });
  }
});

test('real gate executes a build, visits the served page, and captures a PNG', async () => {
  const testFixture = await fixture();
  const server = createServer(async (_request, response) => {
    try {
      const html = await readFile(join(testFixture.projectRoot, 'dist', 'index.html'));
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(html);
    } catch {
      response.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('build output unavailable');
    }
  });
  try {
    await writeFile(join(testFixture.projectRoot, 'package.json'), JSON.stringify({
      private: true,
      scripts: { build: 'node build.mjs' },
    }), 'utf8');
    await writeFile(join(testFixture.projectRoot, 'build.mjs'), [
      "import { mkdir, writeFile } from 'node:fs/promises';",
      "await mkdir('dist', { recursive: true });",
      "await writeFile('dist/index.html', '<!doctype html><title>Built Vue Page</title><main id=\"app\">PixelRosetta real page</main>');",
      '',
    ].join('\n'), 'utf8');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');

    const result = await verifyProjectDelivery({
      ...testFixture.request,
      build: { executable: 'npm', args: ['run', 'build'] },
      routes: [{
        id: 'home',
        url: `http://127.0.0.1:${address.port}/`,
        readySelector: '#app',
        expectedText: 'PixelRosetta real page',
      }],
    });

    assert.equal(result.status, 'pass');
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.equal(receipt.build.exitCode, 0);
    assert.equal(receipt.browser.pages[0].httpStatus, 200);
    assert.equal(receipt.browser.pages[0].status, 'pass');
    const screenshot = await readFile(receipt.browser.pages[0].screenshot.path);
    assert.deepEqual([...screenshot.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  } finally {
    server.close();
    await once(server, 'close').catch(() => {});
    await rm(testFixture.root, { recursive: true, force: true });
  }
});

test('blocks distinct routes that render the same fallback screenshot', async () => {
  const testFixture = await fixture();
  try {
    const request = {
      ...testFixture.request,
      routes: [
        {
          id: 'home',
          url: 'http://127.0.0.1:8195/#/home',
          expectedText: 'Home',
        },
        {
          id: 'profile',
          url: 'http://127.0.0.1:8195/#/profile',
          expectedText: 'Profile',
        },
      ],
    };
    const result = await verifyProjectDelivery(request, {
      processRunner: async () => ({
        status: 0,
        signal: null,
        stdout: 'build complete',
        stderr: '',
        timedOut: false,
      }),
      routeVerifier: async ({ screenshotDir }) => {
        const homeScreenshot = join(screenshotDir, 'home.png');
        const profileScreenshot = join(screenshotDir, 'profile.png');
        await writeFile(homeScreenshot, Buffer.from('same fallback screenshot'));
        await writeFile(profileScreenshot, Buffer.from('same fallback screenshot'));
        return {
          browserVersion: 'test-browser',
          pages: [
            {
              id: 'home',
              requestedUrl: request.routes[0].url,
              finalUrl: request.routes[0].url,
              httpStatus: 200,
              consoleErrors: [],
              pageErrors: [],
              overlay: { found: false },
              screenshot: { path: homeScreenshot },
              status: 'pass',
            },
            {
              id: 'profile',
              requestedUrl: request.routes[1].url,
              finalUrl: 'http://127.0.0.1:8195/#/home',
              httpStatus: 200,
              consoleErrors: [],
              pageErrors: ['Page redirected away from requested route'],
              overlay: { found: false },
              screenshot: { path: profileScreenshot },
              status: 'blocked',
            },
          ],
        };
      },
    });

    assert.equal(result.status, 'blocked');
    assert.equal(result.passedRouteCount, 0);
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.ok(receipt.diagnostics.some(({ code }) => (
      code === 'project_delivery.duplicate_screenshots'
    )));
  } finally {
    await rm(testFixture.root, { recursive: true, force: true });
  }
});
