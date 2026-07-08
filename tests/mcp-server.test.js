import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const serverPath = new URL('../src/mcp/server.js', import.meta.url);
const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

function startServer() {
  const server = spawn(process.execPath, [serverPath.pathname], {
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
  } finally {
    server.kill();
  }

  assert.equal(stderrChunks.join(''), '');
});
