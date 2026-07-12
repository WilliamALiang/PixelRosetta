#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

const FRAMING = {
  line: 'line',
  contentLength: 'content-length'
};

function writeMessage(message, framing = FRAMING.line) {
  const payload = JSON.stringify(message);
  if (framing === FRAMING.contentLength) {
    process.stdout.write(`Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`);
    return;
  }
  process.stdout.write(`${payload}\n`);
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

async function handleMessage(message, framing = FRAMING.line) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    writeMessage(jsonRpcError(message?.id ?? null, -32600, 'Invalid JSON-RPC request'), framing);
    return;
  }

  if (message.id === undefined || message.id === null) {
    return;
  }

  try {
    const result = await handleRequest(message);
    writeMessage(jsonRpcResult(message.id, result), framing);
  } catch (error) {
    writeMessage(jsonRpcError(message.id, -32603, error.message), framing);
  }
}

export function runMcpServer() {
  // v4 EN: Support standard MCP Content-Length framing while keeping newline JSON-RPC for local tests.
  // v4 中文：支持标准 MCP Content-Length 帧，同时保留本地测试使用的按行 JSON-RPC。
  let framing = null;
  let buffer = Buffer.alloc(0);

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (!framing) {
      const probe = buffer.toString('utf8', 0, Math.min(buffer.length, 64)).trimStart();
      if (!probe) return;
      framing = /^content-length\s*:/i.test(probe) ? FRAMING.contentLength : FRAMING.line;
    }

    if (framing === FRAMING.contentLength) {
      buffer = drainContentLengthFrames(buffer);
      return;
    }

    buffer = drainLineFrames(buffer);
  });
}

function drainLineFrames(inputBuffer) {
  let start = 0;
  while (start < inputBuffer.length) {
    const newline = inputBuffer.indexOf(0x0a, start);
    if (newline === -1) break;
    const line = inputBuffer.subarray(start, newline).toString('utf8').trim();
    start = newline + 1;
    if (!line) continue;
    try {
      void handleMessage(JSON.parse(line), FRAMING.line);
    } catch (error) {
      writeMessage(jsonRpcError(null, -32700, 'Parse error', { detail: error.message }), FRAMING.line);
    }
  }
  return inputBuffer.subarray(start);
}

function drainContentLengthFrames(inputBuffer) {
  let remaining = inputBuffer;
  while (remaining.length > 0) {
    const header = findHeaderBoundary(remaining);
    if (!header) break;

    const headerText = remaining.subarray(0, header.index).toString('ascii');
    const match = headerText.match(/^content-length\s*:\s*(\d+)\s*$/im);
    if (!match) {
      writeMessage(jsonRpcError(null, -32600, 'Invalid MCP frame headers'), FRAMING.contentLength);
      remaining = remaining.subarray(header.index + header.length);
      continue;
    }

    const contentLength = Number(match[1]);
    const bodyStart = header.index + header.length;
    const bodyEnd = bodyStart + contentLength;
    if (remaining.length < bodyEnd) break;

    const body = remaining.subarray(bodyStart, bodyEnd).toString('utf8');
    remaining = remaining.subarray(bodyEnd);
    try {
      void handleMessage(JSON.parse(body), FRAMING.contentLength);
    } catch (error) {
      writeMessage(jsonRpcError(null, -32700, 'Parse error', { detail: error.message }), FRAMING.contentLength);
    }
  }
  return remaining;
}

function findHeaderBoundary(inputBuffer) {
  const crlf = inputBuffer.indexOf('\r\n\r\n');
  const lf = inputBuffer.indexOf('\n\n');
  if (crlf === -1 && lf === -1) return null;
  if (crlf !== -1 && (lf === -1 || crlf < lf)) return { index: crlf, length: 4 };
  return { index: lf, length: 2 };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return fileURLToPath(import.meta.url) === process.argv[1];
  }
}

if (isMainModule()) {
  runMcpServer();
}
