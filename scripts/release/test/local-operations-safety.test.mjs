import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyAcceptance } from '../evidence.mjs';
const execute = promisify(execFile);

async function blocked(environment, message) {
  const directory = await mkdtemp(join(tmpdir(), 'highstyle-ops-safety-'));
  const output = join(directory, 'report.json');
  try {
    await assert.rejects(() => execute(process.execPath, ['scripts/acceptance/local-operations.mjs'], {
      env: { PATH: process.env.PATH, LOCAL_OPERATIONS_OUTPUT: output, ...environment }, timeout: 5000,
    }), error => error.code === 1);
    const result = JSON.parse(await readFile(output, 'utf8'));
    assert.equal(result.outcome, 'blocked-or-failed');
    assert.match(result.error, message);
    assert.deepEqual(result.checks, {});
    assert.equal(result.productionAccepted, false);
    assert.equal(result.hostedPaymentAccepted, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
test('operations drill refuses missing consent before opening any database', () => blocked({}, /acknowledgement/));
test('operations drill refuses relative executables before opening any database', () => blocked({
  LOCAL_OPERATIONS_ACK: 'disposable-loopback-only', MONGODUMP_BIN: 'mongodump', MONGORESTORE_BIN: 'mongorestore',
}, /absolute executable/));
test('operations drill refuses relative output before opening any database', async () => {
  await assert.rejects(() => execute(process.execPath, ['scripts/acceptance/local-operations.mjs'], {
    env: { PATH: process.env.PATH, LOCAL_OPERATIONS_ACK: 'disposable-loopback-only', LOCAL_OPERATIONS_OUTPUT: 'relative.json' }, timeout: 5000,
  }), error => error.code === 1 && /absolute report path/.test(error.stdout));
});
test('local recovery evidence can never substitute for hosted purchase acceptance', () => {
  assert.throws(() => verifyAcceptance({ schemaVersion: 1, kind: 'isolated-local-operations', outcome: 'passed-local-only' }), /cannot substitute/);
});
test('drill keeps fixed loopback target, payment-off switches, ownership leases and bounded traffic', async () => {
  const source = await readFile(new URL('../../acceptance/local-operations.mjs', import.meta.url), 'utf8');
  for (const required of [
    "const uri = 'mongodb://127.0.0.1:27017/?replicaSet=rs0'",
    "hello.hosts, ['127.0.0.1:27017']", "PAYMENTS_ENABLED: 'false'", "STRIPE_SECRET_KEY: ''",
    "LIVE_PAYMENTS_APPROVED: 'false'", "productionRollback: 'not-executed'",
    'requests: 960, concurrency: 8', "findOne({ _id: lease, fixture: true })", "'--stopOnError'",
  ]) assert.ok(source.includes(required), required);
  assert.ok(!source.includes("'--drop'"));
});
