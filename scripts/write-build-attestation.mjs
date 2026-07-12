import { createHash } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { validateJsonSchema } from '../src/production/schema-validator.js';

const commit = process.env.PIXELROSETTA_BUILD_COMMIT ?? '';
const builderId = process.env.PIXELROSETTA_BUILDER_ID ?? '';
const sourceDateEpoch = Number(process.env.SOURCE_DATE_EPOCH);
if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error('PIXELROSETTA_BUILD_COMMIT must be a full lowercase Git OID');
if (!builderId || builderId.length > 128 || /[\u0000-\u001f\u007f]/.test(builderId)) throw new Error('PIXELROSETTA_BUILDER_ID is required');
if (!Number.isSafeInteger(sourceDateEpoch) || sourceDateEpoch < 0) throw new Error('SOURCE_DATE_EPOCH must be a non-negative safe integer');

const packagePath = resolve('package.json');
const trustedPolicyPath = resolve('config/trusted-evidence-producers.v1.json');
const schemaPath = resolve('src/schema/production/trusted-evidence-producers.v1.schema.json');
const outputPath = resolve('build/pixelrosetta-build-attestation.json');
const packageBytes = await readFile(packagePath); const trustedPolicyBytes = await readFile(trustedPolicyPath);
const packageValue = JSON.parse(packageBytes.toString('utf8')); const trustedPolicyValue = JSON.parse(trustedPolicyBytes.toString('utf8')); const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
if (packageValue.name !== 'pixelrosetta' || !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(packageValue.version)) throw new Error('package.json name/version cannot be attested');
if (!validateJsonSchema({ schema, value: trustedPolicyValue }).valid) throw new Error('trusted evidence producer policy cannot be attested');
const hash = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const attestation = { schemaVersion: 'pixelrosetta.build-attestation.v1', packageName: packageValue.name, packageVersion: packageValue.version, commit, packageJsonSha256: hash(packageBytes), trustedEvidenceProducerPolicySha256: hash(trustedPolicyBytes), build: { mode: 'release', builderId, sourceDateEpoch } };
await mkdir(dirname(outputPath), { recursive: true });
await chmod(outputPath, 0o644).catch((error) => { if (error.code !== 'ENOENT') throw error; });
await writeFile(outputPath, `${JSON.stringify(attestation, null, 2)}\n`, { mode: 0o444 });
await chmod(outputPath, 0o444);
