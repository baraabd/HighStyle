import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setupLocalEnvironment } from './local-setup.ts';

const dummySecret = 'a'.repeat(96);

function fixture(t: import("node:test").TestContext) {
  const root = mkdtempSync(resolve(tmpdir(), 'highstyle-local-setup-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  for (const [dir, name] of [
    ['API', 'highstyle-api'],
    ['backend', 'highstyle-admin'],
    ['frontend', 'highstyle-storefront'],
  ]) {
    mkdirSync(resolve(root, dir));
    writeFileSync(resolve(root, dir, 'package.json'), JSON.stringify({ name }));
  }
  writeFileSync(resolve(root, 'API', '.env.example'), [
    'NODE_ENV=production', 'APP_ENV=production', 'JWT_SECRET=placeholder',
    'MONGODB_ATLAS=mongodb://127.0.0.1:27017/highstyle_dev?replicaSet=rs0',
    'PAYMENTS_ENABLED=true', 'STRIPE_MODE=live', 'LIVE_PAYMENTS_APPROVED=true',
  ].join('\n') + '\n');
  return root;
}

test('creates isolated API and Next.js settings with disabled payments and same-origin GraphQL', t => {
  const root = fixture(t);
  const result = setupLocalEnvironment(root, { secret: dummySecret });
  assert.deepEqual(Object.values(result), ['created', 'created', 'created']);
  const api = readFileSync(resolve(root, 'API/.env'), 'utf8');
  assert.match(api, new RegExp(`^JWT_SECRET=${dummySecret}$`, 'm'));
  assert.match(api, /^NODE_ENV=development$/m);
  assert.match(api, /^PAYMENTS_ENABLED=false$/m);
  assert.match(api, /^STRIPE_MODE=test$/m);
  assert.match(api, /^LIVE_PAYMENTS_APPROVED=false$/m);
  for (const file of ['backend/.env.local', 'frontend/.env.local']) {
    const env = readFileSync(resolve(root, file), 'utf8');
    assert.match(env, /^API_ORIGIN=http:\/\/127\.0\.0\.1:2024$/m);
    assert.match(env, /^NEXT_PUBLIC_GRAPHQL_ENDPOINT=\/api\/graphql$/m);
    assert.doesNotMatch(env, /JWT_SECRET|STRIPE_SECRET_KEY/);
  }
});

test('preserves all existing configuration files on re-run', t => {
  const root = fixture(t);
  setupLocalEnvironment(root, { secret: dummySecret });
  const original = readFileSync(resolve(root, 'API/.env'), 'utf8');
  writeFileSync(resolve(root, 'frontend/.env.local'), 'USER_SETTING=kept\n');
  const status = setupLocalEnvironment(root, { secret: 'b'.repeat(96) });
  assert.deepEqual(Object.values(status), ['preserved', 'preserved', 'preserved']);
  assert.equal(readFileSync(resolve(root, 'API/.env'), 'utf8'), original);
  assert.equal(readFileSync(resolve(root, 'frontend/.env.local'), 'utf8'), 'USER_SETTING=kept\n');
});

test('rejects the un-migrated main branch without writing secrets', t => {
  const root = fixture(t);
  writeFileSync(resolve(root, 'API/package.json'), JSON.stringify({ name: 'multikart-api' }));
  assert.throws(() => setupLocalEnvironment(root, { secret: dummySecret }), /validated HighStyle development branch/);
  assert.throws(() => readFileSync(resolve(root, 'API/.env'), 'utf8'), { code: 'ENOENT' });
});

test('rejects templates that lack a payment-disable guard before creating files', t => {
  const root = fixture(t);
  writeFileSync(resolve(root, 'API/.env.example'), 'JWT_SECRET=abc\n');
  assert.throws(() => setupLocalEnvironment(root, { secret: dummySecret }), /Missing NODE_ENV/);
  assert.throws(() => readFileSync(resolve(root, 'API/.env'), 'utf8'), { code: 'ENOENT' });
});
