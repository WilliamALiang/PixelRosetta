import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createTrustedRendererDiscoveryForTest } from '../src/production/evidence/trusted-renderer.js';
import { produceNativeEvidencePack } from '../src/production/evidence/produce-pack.js';

const policyPath = '/Library/Application Support/PixelRosetta/trusted-sketch-renderers.v1.json';
const parentPath = '/Library/Application Support/PixelRosetta';
const root = '/Applications';
const bundlePath = '/Applications/Sketch.app';
const toolPath = '/Applications/Sketch.app/Contents/MacOS/sketchtool';
const requirement = 'anchor apple generic and certificate leaf[subject.OU] = TEAMID1234';
const toolRequirement = 'anchor apple generic and identifier "com.bohemiancoding.sketchtool" and certificate leaf[subject.OU] = TEAMID1234';
function stat({ directory = false } = {}) { return { uid: 0, mode: directory ? 0o40755 : 0o100755, isSymbolicLink: () => false, isDirectory: () => directory, isFile: () => !directory }; }

function dependencies(fault = null) {
  const policy = { path: policyPath, parentPath, sha256: `sha256:${'a'.repeat(64)}`, value: { schemaVersion: 'pixelrosetta.trusted-sketch-renderers.v1', installRoots: [root], relativeBundlePaths: ['Sketch.app'], identities: [{ bundleIdentifier: 'com.bohemiancoding.sketch3', teamIdentifier: 'TEAMID1234', designatedRequirement: requirement, toolDesignatedRequirement: toolRequirement, toolRelativePaths: ['Contents/MacOS/sketchtool'] }] } };
  return {
    platform: fault === 'platform' ? 'linux' : 'darwin',
    readAndValidatePolicy: async () => policy,
    lstat: async (path) => fault === 'policy-mode' && path === policyPath ? { ...stat(), mode: 0o100777 } : stat({ directory: [parentPath, root, bundlePath].includes(path) }),
    realpath: async (path) => fault === 'bundle-outside-root' && path === bundlePath ? '/tmp/Sketch.app' : path,
    runBoundedProcess: async (_command, args) => {
      if (fault === 'codesign-verify' && args[0] === '--verify') return { status: 1, stdout: '', stderr: '' };
      if (args[0] === '-dv') return { status: 0, stdout: '', stderr: 'Identifier=com.bohemiancoding.sketch3\nTeamIdentifier=TEAMID1234\n' };
      if (args[0] === '-dr') return { status: 0, stdout: '', stderr: `designated => ${fault === 'requirement' ? 'wrong requirement' : requirement}\n` };
      return { status: 0, stdout: '', stderr: '' };
    },
    inspectStableTool: async () => ({ version: '100.2.1', sha256: `sha256:${'b'.repeat(64)}` }),
    readBundleMetadata: async () => ({ bundleIdentifier: fault === 'bundle-id' ? 'attacker.bundle' : 'com.bohemiancoding.sketch3', sketchAppVersion: '100.2', sketchBuild: '12345' })
  };
}

test('trusted renderer discovery returns exact signed provenance', async () => {
  const value = await createTrustedRendererDiscoveryForTest(dependencies())();
  assert.equal(value.toolPath, toolPath);
  assert.equal(value.teamIdentifier, 'TEAMID1234');
  assert.equal(value.sketchtoolVersion, '100.2.1');
});

test('trusted renderer verifies the signed sketchtool with its own designated requirement', async () => {
  const input = dependencies();
  input.readAndValidatePolicy = async () => {
    const policy = await dependencies().readAndValidatePolicy();
    policy.value.identities[0].toolDesignatedRequirement = toolRequirement;
    return policy;
  };
  const verificationRequirements = [];
  const run = input.runBoundedProcess;
  input.runBoundedProcess = async (command, args, limits) => {
    if (args[0] === '--verify') verificationRequirements.push({ path: args.at(-1), requirement: args.find((arg) => arg.startsWith('-R=')) });
    return run(command, args, limits);
  };

  const value = await createTrustedRendererDiscoveryForTest(input)();

  assert.deepEqual(verificationRequirements, [
    { path: bundlePath, requirement: `-R=${requirement}` },
    { path: toolPath, requirement: `-R=${toolRequirement}` }
  ]);
});

test('trusted renderer parses codesign requirement output after its Executable line', async () => {
  const input = dependencies();
  const run = input.runBoundedProcess;
  input.runBoundedProcess = async (command, args, limits) => {
    if (args[0] === '-dr') return { status: 0, stdout: '', stderr: `Executable=${bundlePath}/Contents/MacOS/Sketch\ndesignated => ${requirement}\n` };
    return run(command, args, limits);
  };

  const value = await createTrustedRendererDiscoveryForTest(input)();

  assert.equal(value.designatedRequirement, requirement);
});

for (const fault of ['platform', 'policy-mode', 'bundle-outside-root', 'codesign-verify', 'requirement', 'bundle-id']) {
  test(`trusted renderer discovery fails closed for ${fault}`, async () => {
    await assert.rejects(() => createTrustedRendererDiscoveryForTest(dependencies(fault))(), (error) => error.code === 'production.environment.sketchProvenanceUnavailable');
  });
}

test('public producer rejects renderer and dependency overrides before filesystem work', async () => {
  for (const forbidden of ['sketchtoolPath', 'sketchBundlePath', 'rendererPolicyPath', 'trustedInstallRoots', 'teamIdentifier', 'designatedRequirement', 'resolveTrustedRenderer']) {
    await assert.rejects(() => produceNativeEvidencePack({ designFile: '/missing', outDir: '/missing', selection: {}, fontSources: [], redistributeFonts: [], [forbidden]: true }), (error) => error.code === 'production.input.rendererOverrideForbidden');
  }
  assert.equal(produceNativeEvidencePack.length, 1);
});
