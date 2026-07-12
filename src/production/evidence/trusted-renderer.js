import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { isContainedPath } from '../../codegen/artifacts.js';
import { inspectTrustedSketchtoolExecutable, readTrustedSketchBundleMetadata } from '../../core/sketchtool-export.js';
import { runBoundedProcess } from '../../security/bounded-process.js';
import { validateJsonSchema } from '../schema-validator.js';

export const TRUSTED_RENDERER_POLICY_PATH = '/Library/Application Support/PixelRosetta/trusted-sketch-renderers.v1.json';
const SIGNING_LIMITS = Object.freeze({ cwd: '/', timeoutMs: 10_000, maxOutputBytes: 256 * 1024, env: Object.freeze({ PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C', LC_ALL: 'C' }) });
function provenanceError(message) { const error = new Error(`Sketch renderer provenance unavailable: ${message}`); error.code = 'production.environment.sketchProvenanceUnavailable'; return error; }
async function assertRootOwnedImmutable(path, dependencies) {
  const canonical = await dependencies.realpath(path); if (canonical !== path) throw provenanceError(`noncanonical trusted path ${path}`);
  const info = await dependencies.lstat(path); if (info.uid !== 0 || (info.mode & 0o022) !== 0 || info.isSymbolicLink()) throw provenanceError(`trusted path is not root-owned and immutable: ${path}`); return info;
}
function parseSigningFacts(detail, requirement) {
  const field = (name) => detail.match(new RegExp(`^${name}=(.+)$`, 'm'))?.[1]?.trim() ?? '';
  const designatedRequirement = requirement.match(/^designated\s*=>\s*(.+)$/m)?.[1]?.trim() ?? '';
  return { bundleIdentifier: field('Identifier'), teamIdentifier: field('TeamIdentifier'), designatedRequirement };
}
async function readAndValidateProductionPolicy(path) {
  const schema = JSON.parse(await readFile(new URL('../../schema/production/trusted-sketch-renderers.v1.schema.json', import.meta.url), 'utf8'));
  let handle;
  try {
    const before = await lstat(path); if (before.isSymbolicLink() || !before.isFile() || !constants.O_NOFOLLOW) throw provenanceError('renderer policy is not a stable regular file');
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW); const opened = await handle.stat(); if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size || opened.mtimeMs !== before.mtimeMs) throw provenanceError('renderer policy changed while opening');
    const bytes = await handle.readFile(); const after = await handle.stat(); if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) throw provenanceError('renderer policy changed while reading');
    let value; try { value = JSON.parse(bytes.toString('utf8')); } catch { throw provenanceError('renderer policy is not JSON'); }
    if (!validateJsonSchema({ schema, value }).valid) throw provenanceError('renderer policy does not satisfy its schema');
    return { path, parentPath: dirname(path), value, sha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}` };
  } finally { await handle?.close(); }
}

export function createTrustedRendererDiscoveryForTest({ platform, readAndValidatePolicy, lstat: statPath, realpath: canonicalPath, runBoundedProcess: run, inspectStableTool, readBundleMetadata }) {
  return async function discover() {
    try {
      if (platform !== 'darwin') throw provenanceError('trusted local renderer requires macOS');
      const dependencies = { lstat: statPath, realpath: canonicalPath }; const policy = await readAndValidatePolicy(TRUSTED_RENDERER_POLICY_PATH, { requireUid: 0, forbiddenModeBits: 0o022 });
      await assertRootOwnedImmutable(policy.path, dependencies); await assertRootOwnedImmutable(policy.parentPath, dependencies);
      for (const configuredRoot of policy.value.installRoots) {
        const root = await canonicalPath(configuredRoot); if (root !== configuredRoot) continue; await assertRootOwnedImmutable(root, dependencies);
        for (const relativeBundlePath of policy.value.relativeBundlePaths) {
          const requestedBundle = join(root, relativeBundlePath); let bundlePath; try { bundlePath = await canonicalPath(requestedBundle); } catch { continue; }
          if (!isContainedPath(root, bundlePath) || bundlePath !== requestedBundle) continue;
          const detail = await run('/usr/bin/codesign', ['-dv', '--verbose=4', bundlePath], SIGNING_LIMITS); const requirement = await run('/usr/bin/codesign', ['-dr', '-', bundlePath], SIGNING_LIMITS);
          const facts = parseSigningFacts(`${detail.stdout}\n${detail.stderr}`, `${requirement.stdout}\n${requirement.stderr}`);
          const identity = policy.value.identities.find((candidate) => candidate.bundleIdentifier === facts.bundleIdentifier && candidate.teamIdentifier === facts.teamIdentifier && candidate.designatedRequirement === facts.designatedRequirement);
          if (!identity || !facts.teamIdentifier) continue;
          const verified = await run('/usr/bin/codesign', ['--verify', '--strict', '--verbose=4', `-R=${identity.designatedRequirement}`, bundlePath], SIGNING_LIMITS); if (verified.status !== 0) continue;
          for (const relativeToolPath of identity.toolRelativePaths) {
            const requestedTool = join(bundlePath, ...relativeToolPath.split('/')); let toolPath; try { toolPath = await canonicalPath(requestedTool); } catch { continue; }
            if (toolPath !== requestedTool || !isContainedPath(bundlePath, toolPath)) continue;
            const toolVerified = await run('/usr/bin/codesign', ['--verify', '--strict', '--verbose=4', `-R=${identity.toolDesignatedRequirement}`, toolPath], SIGNING_LIMITS); if (toolVerified.status !== 0) continue;
            const tool = await inspectStableTool(toolPath); const metadata = await readBundleMetadata(bundlePath); if (metadata.bundleIdentifier !== facts.bundleIdentifier) continue;
            return Object.freeze({ bundlePath, toolPath, ...facts, sketchAppVersion: metadata.sketchAppVersion, sketchBuild: metadata.sketchBuild, sketchtoolVersion: tool.version, executableSha256: tool.sha256, rendererPolicySha256: policy.sha256 });
          }
        }
      }
      throw provenanceError('no configured installation satisfies signing policy');
    } catch (error) { if (error.code === 'production.environment.sketchProvenanceUnavailable') throw error; throw provenanceError('trusted discovery failed'); }
  };
}

const productionDiscovery = createTrustedRendererDiscoveryForTest({ platform: process.platform, readAndValidatePolicy: readAndValidateProductionPolicy, lstat, realpath, runBoundedProcess, inspectStableTool: inspectTrustedSketchtoolExecutable, readBundleMetadata: readTrustedSketchBundleMetadata });
export function discoverTrustedSketchRenderer() { return productionDiscovery(); }
