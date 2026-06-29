#!/usr/bin/env node

import { createInterface } from 'node:readline';

import { callPixelRosettaTool, pixelRosettaTools } from './tools.js';

const serverInfo = {
  name: 'pixelrosetta',
  version: '1.0.0'
};

// v2 EN: The stdio MCP server exposes the same deterministic engine as the CLI.
// v2 中文：stdio MCP server 暴露与 CLI 相同的确定性引擎。
function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id, code, message, data = undefined) {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      ...(data === undefined ? {} : { data })
    }
  };
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function toolResultForMcp(result) {
  const text = JSON.stringify(result.structuredContent ?? result, null, 2);
  return {
    content: [{ type: 'text', text }],
    ...result
  };
}

async function handleRequest(message) {
  if (message.method === 'initialize') {
    return {
      protocolVersion: message.params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo
    };
  }

  if (message.method === 'tools/list') {
    return { tools: pixelRosettaTools };
  }

  if (message.method === 'tools/call') {
    const name = message.params?.name;
    const args = message.params?.arguments ?? {};
    if (!name) {
      throw new Error('tools/call requires params.name');
    }
    return toolResultForMcp(await callPixelRosettaTool(name, args));
  }

  if (message.method === 'ping') {
    return {};
  }

  throw new Error(`Unknown MCP method: ${message.method}`);
}

async function handleMessage(message) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    writeMessage(jsonRpcError(message?.id ?? null, -32600, 'Invalid JSON-RPC request'));
    return;
  }

  if (message.id === undefined || message.id === null) {
    return;
  }

  try {
    const result = await handleRequest(message);
    writeMessage(jsonRpcResult(message.id, result));
  } catch (error) {
    writeMessage(jsonRpcError(message.id, -32603, error.message));
  }
}

export function runMcpServer() {
  // v2 EN: Use newline-delimited JSON-RPC so local agents can stream requests over stdio.
  // v2 中文：使用按行分隔的 JSON-RPC，方便本地 agent 通过 stdio 流式调用。
  const input = createInterface({
    input: process.stdin,
    crlfDelay: Infinity
  });

  input.on('line', (line) => {
    if (!line.trim()) {
      return;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch (error) {
      writeMessage(jsonRpcError(null, -32700, 'Parse error', { detail: error.message }));
      return;
    }

    void handleMessage(message);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMcpServer();
}
