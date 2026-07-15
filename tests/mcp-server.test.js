import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const serverPath = new URL('../src/mcp/server.js', import.meta.url);
const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);
const pluginRootPath = fileURLToPath(new URL('..', import.meta.url));

function startServer() {
  const server = spawn(process.execPath, [serverPath.pathname], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  server.stdout.setEncoding('utf8');
  server.stderr.setEncoding('utf8');
  return server;
}

function startExecutable(executablePath) {
  const server = spawn(executablePath, [], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  server.stdout.setEncoding('utf8');
  server.stderr.setEncoding('utf8');
  return server;
}

function createJsonRpcClient(server) {
  let nextId = 1;
  let buffer = '';
  const pending = new Map();

  server.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) {
        continue;
      }
      const message = JSON.parse(line);
      const request = pending.get(message.id);
      if (request) {
        pending.delete(message.id);
        if (message.error) {
          request.reject(new Error(message.error.message));
        } else {
          request.resolve(message.result);
        }
      }
    }
  });

  function request(method, params = {}) {
    const id = nextId;
    nextId += 1;
    const message = { jsonrpc: '2.0', id, method, params };
    server.stdin.write(`${JSON.stringify(message)}\n`);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  }

  function notify(method, params = {}) {
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  return { request, notify };
}

function createFramedJsonRpcClient(server) {
  let nextId = 1;
  let buffer = Buffer.alloc(0);
  const pending = new Map();

  server.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
    while (buffer.length > 0) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) {
        return;
      }
      const headerText = buffer.subarray(0, headerEnd).toString('ascii');
      const match = headerText.match(/^Content-Length:\s*(\d+)\s*$/im);
      assert.ok(match, `expected Content-Length header, got ${headerText}`);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + Number(match[1]);
      if (buffer.length < bodyEnd) {
        return;
      }
      const message = JSON.parse(buffer.subarray(bodyStart, bodyEnd).toString('utf8'));
      buffer = buffer.subarray(bodyEnd);
      const request = pending.get(message.id);
      if (request) {
        pending.delete(message.id);
        if (message.error) {
          request.reject(new Error(message.error.message));
        } else {
          request.resolve(message.result);
        }
      }
    }
  });

  function writeFrame(message) {
    const payload = JSON.stringify(message);
    server.stdin.write(`Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`);
  }

  function request(method, params = {}) {
    const id = nextId;
    nextId += 1;
    writeFrame({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  }

  function notify(method, params = {}) {
    writeFrame({ jsonrpc: '2.0', method, params });
  }

  return { request, notify };
}

test('stdio MCP server lists tools and calls render_ui_preview', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-server-preview-'));
  const server = startServer();
  const stderrChunks = [];
  server.stderr.on('data', (chunk) => stderrChunks.push(chunk));

  try {
    const client = createJsonRpcClient(server);
    const initialized = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'pixelrosetta-test', version: '0.0.0' }
    });

    assert.equal(initialized.serverInfo.name, 'pixelrosetta');
    assert.ok(initialized.capabilities.tools);
    client.notify('notifications/initialized');

    const listResult = await client.request('tools/list');
    const toolNames = listResult.tools.map((tool) => tool.name);
    assert.ok(toolNames.includes('inspect_design_file'));
    assert.ok(toolNames.includes('export_page_spec'));
    assert.ok(toolNames.includes('render_ui_preview'));

    const callResult = await client.request('tools/call', {
      name: 'render_ui_preview',
      arguments: {
        designFile: fixturePath.pathname,
        profile: 'default',
        outDir
      }
    });

    assert.equal(callResult.structuredContent.previewPath, join(outDir, 'preview.html'));
    assert.equal(callResult.structuredContent.previewMode, 'structured');
    assert.equal(callResult.structuredContent.domFidelityReportPath, join(outDir, 'dom-fidelity-report.json'));
    assert.equal(callResult.structuredContent.resourceBindingsReportPath, join(outDir, 'resource-bindings-report.json'));
    assert.equal(callResult.structuredContent.previewLayoutReportPath, join(outDir, 'preview-layout-report.json'));
    assert.equal(callResult.structuredContent.artifactSchemaVersion, 'pixelrosetta.artifacts.v1');
    assert.ok(callResult.structuredContent.artifacts.some((artifact) => (
      artifact.role === 'preview' && artifact.path === join(outDir, 'preview.html')
    )));
    assert.deepEqual(JSON.parse(callResult.content[0].text), callResult.structuredContent);
  } finally {
    server.kill();
  }

  assert.equal(stderrChunks.join(''), '');
});

test('stdio MCP server supports standard Content-Length framing', async () => {
  const server = startServer();
  const stderrChunks = [];
  server.stderr.on('data', (chunk) => stderrChunks.push(chunk));

  try {
    const client = createFramedJsonRpcClient(server);
    const initialized = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'pixelrosetta-framed-test', version: '0.0.0' }
    });

    assert.equal(initialized.serverInfo.name, 'pixelrosetta');
    assert.ok(initialized.capabilities.tools);
    client.notify('notifications/initialized');

    const listResult = await client.request('tools/list');
    const toolNames = listResult.tools.map((tool) => tool.name);
    assert.ok(toolNames.includes('inspect_design_file'));
    assert.ok(toolNames.includes('export_page_spec'));
    assert.ok(toolNames.includes('render_ui_preview'));
  } finally {
    server.kill();
  }

  assert.equal(stderrChunks.join(''), '');
});

test('stdio MCP wrapper starts when the plugin root is reached through a symlink', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-symlink-'));
  const linkedPluginRoot = join(tempRoot, 'pixelrosetta');
  await symlink(pluginRootPath, linkedPluginRoot, 'dir');

  const server = startExecutable(join(linkedPluginRoot, 'bin', 'pixelrosetta-mcp'));
  const stderrChunks = [];
  server.stderr.on('data', (chunk) => stderrChunks.push(chunk));

  try {
    const client = createFramedJsonRpcClient(server);
    const initialized = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'pixelrosetta-symlink-test', version: '0.0.0' }
    });

    assert.equal(initialized.serverInfo.name, 'pixelrosetta');
    const listResult = await client.request('tools/list');
    const toolNames = listResult.tools.map((tool) => tool.name);
    assert.ok(toolNames.includes('inspect_design_file'));
  } finally {
    server.kill();
  }

  assert.equal(stderrChunks.join(''), '');
});
