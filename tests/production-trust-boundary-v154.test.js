import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as api from '../src/agent-api.js';
import { pixelRosettaTools } from '../src/mcp/tools.js';

test('public API cannot inject gates browsers trust contexts or sealer authority', () => { for (const name of ['sealUiDeliveryPackage', 'completeProductionDelivery', 'runMandatoryGates', 'withProductionBrowser', 'createNativeEvidenceProvider']) assert.equal(name in api, false, name); for (const tool of pixelRosettaTools) { const properties = tool.inputSchema?.properties ?? {}; for (const forbidden of ['runners', 'gateReports', 'browserLauncher', 'evidenceProvider', 'trustedContext', 'seal']) assert.equal(Object.hasOwn(properties, forbidden), false, `${tool.name}:${forbidden}`); } });

test('verify package MCP contract is read-only and request-file based', () => { const tool = pixelRosettaTools.find((item) => item.name === 'verify_ui_package'); assert.deepEqual(tool.inputSchema.required, ['requestFile']); assert.deepEqual(Object.keys(tool.inputSchema.properties), ['requestFile']); assert.equal(tool.inputSchema.additionalProperties, false); });
