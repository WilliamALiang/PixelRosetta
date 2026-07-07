import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const pluginManifestPath = new URL('../.codex-plugin/plugin.json', import.meta.url);
const mcpManifestPath = new URL('../.mcp.json', import.meta.url);
const marketplacePath = new URL('../.agents/plugins/marketplace.json', import.meta.url);
const skillPath = new URL('../skills/pixelrosetta/SKILL.md', import.meta.url);

async function readJson(url) {
  return JSON.parse(await readFile(url, 'utf8'));
}

test('Codex plugin manifest exposes PixelRosetta as an installable plugin', async () => {
  const manifest = await readJson(pluginManifestPath);

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.version, '1.0.0');
  assert.equal(manifest.skills, './skills/');
  assert.equal(manifest.mcpServers, './.mcp.json');
  assert.equal(manifest.interface.displayName, 'PixelRosetta');
  assert.ok(manifest.interface.capabilities.includes('Read'));
  assert.ok(manifest.interface.capabilities.includes('Write'));
});

test('plugin MCP manifest starts the local PixelRosetta server from the plugin root', async () => {
  const manifest = await readJson(mcpManifestPath);
  const server = manifest.mcpServers.pixelrosetta;

  assert.equal(server.cwd, '.');
  assert.equal(server.command, 'node');
  assert.deepEqual(server.args, ['./src/mcp/server.js']);
});

test('repo-local marketplace exposes the PixelRosetta plugin source', async () => {
  const marketplace = await readJson(marketplacePath);
  const entry = marketplace.plugins.find((plugin) => plugin.name === 'pixelrosetta');

  assert.equal(marketplace.name, 'pixelrosetta-dev');
  assert.ok(entry);
  assert.equal(entry.source.source, 'url');
  assert.equal(entry.source.url, './');
  assert.equal(entry.policy.installation, 'AVAILABLE');
  assert.equal(entry.policy.authentication, 'ON_INSTALL');
});

test('PixelRosetta plugin skill has valid frontmatter and MCP guidance', async () => {
  const skill = await readFile(skillPath, 'utf8');

  assert.match(skill, /^---\nname: pixelrosetta\n/m);
  assert.match(skill, /description: Use when converting Sketch/);
  assert.match(skill, /Prefer the PixelRosetta MCP tools/);
  assert.match(skill, /Vue Component Libraries/);
});
