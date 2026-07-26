import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const pluginManifestPath = new URL('../.codex-plugin/plugin.json', import.meta.url);
const mcpManifestPath = new URL('../.mcp.json', import.meta.url);
const marketplacePath = new URL('../.agents/plugins/marketplace.json', import.meta.url);
const skillPath = new URL('../skills/pixelrosetta/SKILL.md', import.meta.url);
const auradeManifestPath = new URL('../plugin.json', import.meta.url);
const auradeMetadataManifestPath = new URL('../.aurade-plugin/plugin.json', import.meta.url);
const auradeBinPath = new URL('../bin/pixelrosetta-mcp', import.meta.url);
const claudeManifestPath = new URL('../.claude-plugin/plugin.json', import.meta.url);
const claudeMarketplacePath = new URL('../.claude-plugin/marketplace.json', import.meta.url);
const kimiManifestPath = new URL('../.kimi-plugin/plugin.json', import.meta.url);
const cursorManifestPath = new URL('../.cursor-plugin/plugin.json', import.meta.url);
const opencodePluginPath = new URL('../.opencode/plugins/pixelrosetta.js', import.meta.url);
const opencodeInstallPath = new URL('../.opencode/INSTALL.md', import.meta.url);
const geminiManifestPath = new URL('../gemini-extension.json', import.meta.url);
const geminiContextPath = new URL('../GEMINI.md', import.meta.url);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function readJson(url) {
  return JSON.parse(await readFile(url, 'utf8'));
}

test('Codex plugin manifest exposes PixelRosetta as an installable plugin', async () => {
  const manifest = await readJson(pluginManifestPath);

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.version, '1.0.2');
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
  assert.match(skill, /Aurade Semantic Tagging Workflow/);
  assert.match(skill, /create_design_semantic_tagging_request/);
  assert.match(skill, /validate_semantic_tagging_patch/);
  assert.match(skill, /semanticPatchFile/);
  assert.match(skill, /outputPreference/);
  assert.match(skill, /agent workspace/i);
  assert.match(skill, /system temporary directory/i);
  assert.match(skill, /must not write.*plugin source directory/is);
  assert.match(skill, /all generated artifacts/i);
  assert.match(skill, /explicitly requested delivery directory/i);
  assert.match(skill, /Vue Component Libraries/);
  assert.match(skill, /Project-Direct Vue Delivery/);
  assert.match(skill, /must not call `generate_ui_code` or `convert_design_to_code`/);
  assert.match(skill, /write the final Vue files directly into the requested target project/i);
  assert.match(skill, /must not create or copy an intermediate candidate `App\.vue`/);
  assert.match(skill, /Do not guess, invent, or leave placeholder asset paths/);
  assert.match(skill, /Preflight project-direct host capabilities before expensive design work/);
  assert.match(skill, /do not repeatedly search for a missing tool/);
  assert.match(skill, /PixelRosetta cannot grant host file-system or process permissions/);
  assert.match(skill, /must stop rather than loop on tool discovery or permission requests/);
});

test('Aurade plugin manifest exposes the PixelRosetta MCP server through plugin bin', async () => {
  const manifest = await readJson(auradeManifestPath);
  const server = manifest.mcp_servers.pixelrosetta;
  const binMode = (await stat(auradeBinPath)).mode;

  assert.equal(manifest.name, 'pixelrosetta');
  assert.deepEqual(manifest.skills, ['skills/pixelrosetta/SKILL.md']);
  assert.equal(manifest.bin['pixelrosetta-mcp'], 'bin/pixelrosetta-mcp');
  assert.equal(server.transport, 'stdio');
  assert.equal(server.command, 'pixelrosetta-mcp');
  assert.equal(server.cwd, '.');
  assert.deepEqual(server.args, []);
  assert.equal(server.timeout, 300);
  assert.ok(binMode & 0o111, 'Aurade MCP wrapper should be executable');
});

test('Aurade plugin metadata directory mirrors the root manifest for new Node loaders', async () => {
  const rootManifest = await readJson(auradeManifestPath);
  const metadataManifest = await readJson(auradeMetadataManifestPath);

  assert.equal(metadataManifest.name, rootManifest.name);
  assert.equal(metadataManifest.version, rootManifest.version);
  assert.deepEqual(metadataManifest.skills, rootManifest.skills);
  assert.deepEqual(metadataManifest.bin, rootManifest.bin);
  assert.deepEqual(metadataManifest.mcp_servers, rootManifest.mcp_servers);
});

test('Aurade Node plugin aggregation resolves PixelRosetta cwd and bin paths', async () => {
  const manifest = await readJson(auradeManifestPath);
  const server = manifest.mcp_servers.pixelrosetta;
  const binPath = manifest.bin['pixelrosetta-mcp'];

  const normalized = {
    ...server,
    cwd: resolve(repoRoot, server.cwd || '.'),
    _plugin_bin_paths: [resolve(repoRoot, binPath, '..')]
  };

  assert.equal(normalized.cwd, repoRoot);
  assert.deepEqual(normalized._plugin_bin_paths, [resolve(repoRoot, 'bin')]);
  assert.equal(normalized.command, 'pixelrosetta-mcp');
});

test('README documents current Aurade CLI plugin installation', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /aurade plugins install \/absolute\/path\/to\/PixelRosetta --yes/);
  assert.match(readme, /pnpm exec tsx src-node\/cli\/main\.ts plugins install \/absolute\/path\/to\/PixelRosetta --yes/);
  assert.match(readme, /Aurade treats as a high-risk plugin permission/);
  assert.match(readme, /Manual\s+copying to `~\/\.aurade\/plugins\/pixelrosetta` remains a fallback/);
});

test('Claude plugin metadata and marketplace expose PixelRosetta', async () => {
  const manifest = await readJson(claudeManifestPath);
  const marketplace = await readJson(claudeMarketplacePath);

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.version, '1.0.2');
  assert.ok(manifest.keywords.includes('sketch'));
  assert.equal(marketplace.name, 'pixelrosetta-dev');
  assert.equal(marketplace.plugins[0].source, './');
});

test('Kimi plugin metadata carries skills and host guidance', async () => {
  const manifest = await readJson(kimiManifestPath);

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.skills, './skills/');
  assert.equal(manifest.interface.displayName, 'PixelRosetta');
  assert.match(manifest.skillInstructions, /Prefer PixelRosetta MCP tools/);
});

test('Cursor plugin metadata points at PixelRosetta skills', async () => {
  const manifest = await readJson(cursorManifestPath);

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.displayName, 'PixelRosetta');
  assert.equal(manifest.skills, './skills/');
});

test('OpenCode plugin registers PixelRosetta skills and local fallback guidance', async () => {
  const plugin = await readFile(opencodePluginPath, 'utf8');
  const install = await readFile(opencodeInstallPath, 'utf8');

  assert.match(plugin, /PixelRosettaPlugin/);
  assert.match(plugin, /pixelRosettaSkillsDir/);
  assert.match(plugin, /node \.\/src\/cli\.js/);
  assert.match(install, /OpenCode/);
  assert.match(install, /node \.\/src\/cli\.js --help/);
});

test('Gemini extension points at the PixelRosetta context file', async () => {
  const manifest = await readJson(geminiManifestPath);
  const context = await readFile(geminiContextPath, 'utf8');

  assert.equal(manifest.name, 'pixelrosetta');
  assert.equal(manifest.contextFileName, 'GEMINI.md');
  assert.match(context, /PixelRosetta is available/);
  assert.match(context, /node \.\/src\/cli\.js --help/);
});
