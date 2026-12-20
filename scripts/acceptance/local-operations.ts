/**
 * Bounded, disposable loopback recovery/load drill. Never targets Railway or production.
 * Run with LOCAL_OPERATIONS_ACK=disposable-loopback-only and absolute MONGODUMP_BIN,
 * MONGORESTORE_BIN, LOCAL_OPERATIONS_OUTPUT paths. Mongo must be a local rs0 on 27017.
 * A passed result certifies only this fixture drill, never hosted acceptance or production.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, copyFile, readFile, writeFile, unlink, rm, readdir } from 'node:fs/promises';
import { resolve, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const execute = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(join(root, 'API/package.json'));
import type { Collection, Db, ObjectId, WithId } from 'mongodb';
type Lease = { _id: string; fixture: true };
const { MongoClient, BSON }: typeof import('mongodb') = require('mongodb');
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const uri = 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const output = process.env.LOCAL_OPERATIONS_OUTPUT;
type RunDetails = {
  source?: Awaited<ReturnType<typeof sourceFingerprint>>;
  recovery?: Record<string, unknown>;
  load?: { p95Ms: number } & Record<string, unknown>;
  error?: string;
  finishedAt?: string;
};
const details: RunDetails = {};
const report = {
  ...details, runtime: {} as Record<string, string>, cleanup: {} as Record<string, string | boolean | number | null>,
  schemaVersion: 1, kind: 'isolated-local-operations', outcome: 'blocked-or-failed',
  scope: 'loopback fixture database, synthetic data, payments disabled',
  productionAccepted: false, hostedPaymentAccepted: false, productionRollback: 'not-executed',
  startedAt: new Date().toISOString(),
  thresholds: { recoverySeconds: 120, requests: 960, concurrency: 8, minimumLoadSeconds: 30, maximumLoadSeconds: 45, maxErrors: 0, p95Ms: 1000 },
  checks: {} as Record<string, string>,
};
let client: InstanceType<typeof MongoClient> | undefined;
let source: Db | undefined, restored: Db | undefined;
let lease: string | undefined, work: string | undefined, uploadedFile: string | undefined;
let api: import('node:child_process').ChildProcess | undefined, apiLog = '';
const ownedDatabases = new Set();

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(Reflect.get(value, key))]));
  return value;
}
const canonicalBson = (value: unknown) => JSON.stringify(canonical(BSON.EJSON.serialize(value, { relaxed: false })));
async function snapshot(db: Db) {
  const result: Record<string, {documents: number; sha256:string; indexes:object[]}> = {};
  for (const { name } of (await db.listCollections({}, { nameOnly: true }).toArray()).sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
    assert.ok(!name.startsWith('system.'), 'Unexpected system collection in fixture database');
    const documents = await db.collection(name).find().sort({ _id: 1 }).toArray();
    const indexes = (await db.collection(name).listIndexes().toArray()).map(({ ns, ...index }) => index).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    result[name] = { documents: documents.length, sha256: sha256(canonicalBson(documents)), indexes };
  }
  return result;
}
// Use the runtime models so the backup drill exercises their real unique and partial indexes.
async function seedGulf(db: Db, company: ObjectId, order: ObjectId) {
  const mongoose: typeof import('mongoose') = require('mongoose');
  const shipment: typeof import('../../API/Model/shipmentModel.ts') = require('./dist/Model/shipmentModel');
  const returns: typeof import('../../API/Model/returnRequestModel.ts') = require('./dist/Model/returnRequestModel');
  const sync: typeof import('../../API/Model/syncRunModel.ts') = require('./dist/Model/syncRunModel');
  const payment: typeof import('../../API/Model/paymentEventModel.ts') = require('./dist/Model/paymentEventModel');
  try {
    await mongoose.connect(uri, { dbName: db.databaseName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
    assert.equal(mongoose.connection.name, db.databaseName);
    assert.ok(mongoose.connection.db && lease);
    assert.ok(await mongoose.connection.db.collection<Lease>('ops_lease').findOne({ _id: lease, fixture: true }));
    for (const model of [shipment, returns, sync, payment]) {
      await model.createCollection();
      await model.createIndexes();
    }
    const deliveredAt = new Date('2026-01-03T00:00:00Z');
    await sync.create({ company, source: 'CSV', status: 'SUCCEEDED', count: 50 });
    await shipment.create({ order, carrier: 'DHL', trackingNumber: 'OPS-001', quantity: 1, status: 'DELIVERED',
      trackingUrl: 'https://example.invalid/OPS-001', deliveredAt });
    await returns.create({ order, reason: 'SIZE', unused: true, tags: true, packaging: true, quantity: 1,
      deadline: new Date('2026-01-17T00:00:00Z') });
    const event = { _id: 'evt_ops_test', order, type: 'payment_intent.succeeded' };
    await payment.create(event);
    return { payment: payment.collection.name, event, shipments: shipment.collection.name, returns: returns.collection.name };
  } finally { await mongoose.disconnect(); }
}
async function sourceFingerprint() {
  const hashes: Record<string,string> = {};
  async function visit(directory: string) {
    for (const entry of (await readdir(join(root, directory), { withFileTypes: true })).sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
      if (['node_modules', 'dist', 'Gulf-build', 'uploads', '.next', '.git', '.DS_Store'].includes(entry.name) || entry.name.startsWith('.env')) continue;
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) hashes[path] = sha256(await readFile(join(root, path)));
      // Symlinks are deliberately not followed into dependencies or outside the source.
    }
  }
  await visit('API'); await visit('scripts'); await visit('shared');
  let git: {available:boolean;commit?:string;dirty?:boolean} = { available: false };
  try {
    const { stdout } = await execute('git', ['rev-parse', 'HEAD'], { cwd: root, timeout: 5000 });
    const status = await execute('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd: root, timeout: 5000 });
    git = { available: true, commit: stdout.trim(), dirty: Boolean(status.stdout.trim()) };
  } catch { /* Downloaded source archives legitimately have no Git directory. */ }
  return { git, algorithm: 'sha256-sorted-api-scripts-shared-file-map', digest: sha256(JSON.stringify(hashes)), files: hashes };
}
async function availablePort() {
  const socket = createServer();
  await new Promise<void>((ok, no) => { socket.once('error', no); socket.listen(0, '127.0.0.1', ok); });
  const address=socket.address(); assert.ok(address && typeof address==="object"); const {port}=address;
  await new Promise<void>(ok => socket.close(()=>ok()));
  return port;
}
async function stopApi() {
  if (!api || api.exitCode !== null || api.signalCode !== null) return;
  api.kill('SIGTERM');
  for (let i = 0; i < 150 && api.exitCode === null && api.signalCode === null; i++) await sleep(100);
  if (api.exitCode === null && api.signalCode === null) {
    report.cleanup.apiForcedStop = true;
    api.kill('SIGKILL');
    for (let i = 0; i < 20 && api.exitCode === null && api.signalCode === null; i++) await sleep(100);
  }
  assert.ok(api.exitCode !== null || api.signalCode !== null, 'Local API child did not stop');
  report.cleanup.apiExitCode = api.exitCode;
  report.cleanup.apiSignal = api.signalCode;
}

try {
  assert.equal(process.env.LOCAL_OPERATIONS_ACK, 'disposable-loopback-only', 'Explicit disposable loopback acknowledgement is required');
  assert.ok(output && isAbsolute(output), 'LOCAL_OPERATIONS_OUTPUT must be an absolute report path');
  for (const name of ['MONGODUMP_BIN', 'MONGORESTORE_BIN']) assert.ok(isAbsolute(process.env[name] || ''), `${name} must be an absolute executable path`);
  await mkdir(dirname(output), { recursive: true });
  work = await mkdtemp(join(tmpdir(), 'highstyle-ops-'));
  report.source = await sourceFingerprint();
  report.runtime = { node: process.version };
  for (const [name, executable] of [['mongodump', process.env.MONGODUMP_BIN], ['mongorestore', process.env.MONGORESTORE_BIN]]) {
    assert.ok(executable && name);
    const result = await execute(executable, ['--version'], { timeout: 5000 });
    report.runtime[name] = result.stdout.split('\n')[0];
  }
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const hello = await client.db('admin').command({ hello: 1 });
  assert.equal(hello.setName, 'rs0');
  assert.deepEqual(hello.hosts, ['127.0.0.1:27017']);
  assert.equal(hello.isWritablePrimary, true);
  const suffix = randomUUID().replaceAll('-', '');
  lease = randomUUID();
  source = client.db(`highstyle_ops_${suffix}`);
  restored = client.db(`highstyle_restored_${suffix}`);
  for (const db of [source, restored]) {
    assert.equal((await db.listCollections().toArray()).length, 0, 'Refusing a pre-existing database');
    await db.collection<Lease>('ops_lease').insertOne({ _id: lease, fixture: true });
    ownedDatabases.add(db.databaseName);
  }
  const companyId = new BSON.ObjectId();
  await source.collection('companies').insertOne({ _id: companyId, name: 'Isolated operations fixture' });
  await source.collection('physicalproducts').createIndex({ SKU: 1 }, { unique: true, name: 'SKU_1' });
  uploadedFile = join(root, 'API/uploads', `ops-${suffix}.jpg`);
  await mkdir(dirname(uploadedFile), { recursive: true });
  const originalImage = await readFile(join(root, 'frontend/public/assets/images/pro3/1.jpg'));
  await writeFile(uploadedFile, originalImage);
  const products = Array.from({ length: 50 }, (_, index) => ({
    _id: new BSON.ObjectId(), title: `Operations fixture ${index + 1}`, SKU: `OPS-${suffix}-${index}`,
    description: 'Synthetic local test data', price: 25 + index, discount: 0, stockQuantity: 100, reservedQuantity: 0,
    status: 'Available', company: companyId, images: [`/uploads/ops-${suffix}.jpg`],
    createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z'),
  }));
  await source.collection('physicalproducts').insertMany(products);
  await source.collection('orders').createIndex({ checkoutKey: 1 }, { unique: true, sparse: true, name: 'checkoutKey_1' });
  const orders = await source.collection('orders').insertMany(Array.from({ length: 10 }, (_, index) => ({
    _id: new BSON.ObjectId(), checkoutKey: `local-fixture-${index}`, amountMinor: 2500, currency: 'usd',
    paymentStatus: index === 0 ? 'PAID' : 'PENDING', inventoryStatus: index === 0 ? 'COMMITTED' : 'UNRESERVED',
    products: [{ productType: 'PHYSICAL', productId: products[index]._id, quantity: 1, unitAmountMinor: 2500, totalAmountMinor: 2500 }],
    createdAt: new Date('2026-01-01T00:00:00Z'),
  })));
  const order = orders.insertedIds[0];
  const gulf = await seedGulf(source, companyId, order);
  await source.collection('ops_bson_types').insertOne({
    _id: new BSON.ObjectId(), int64: BSON.Long.fromString('9223372036854775800'),
    decimal: BSON.Decimal128.fromString('19.99'), blob: new BSON.Binary(Buffer.from('fixture-only')),
    when: new Date('2026-01-01T00:00:00Z'), nullable: null,
  });
  const before = await snapshot(source);
  const dump = join(work, 'database.archive.gz');
  assert.ok(process.env.MONGODUMP_BIN && process.env.MONGORESTORE_BIN);
  await execute(process.env.MONGODUMP_BIN, ['--uri', uri, '--db', source.databaseName, `--archive=${dump}`, '--gzip'], { timeout: 120000, maxBuffer: 1024 * 1024 });
  await copyFile(uploadedFile, join(work, 'uploads.jpg'));
  const archiveHash = sha256(await readFile(dump));
  const fileHash = sha256(originalImage);
  // Poison the live fixture AFTER the snapshot: copying current rows would now fail verification.
  await source.collection('physicalproducts').updateOne({ _id: products[0]._id }, { $set: { title: 'AFTER_BACKUP_SENTINEL' } });
  await writeFile(uploadedFile, 'AFTER_BACKUP_SENTINEL');
  const restoreStart = performance.now();
  // The target ownership lease already exists and must not be overwritten by a backup.
  // All business collections are restored; source and target ownership markers are identical.
  await execute(process.env.MONGORESTORE_BIN, ['--uri', uri, `--archive=${dump}`, '--gzip',
    `--nsInclude=${source.databaseName}.*`, `--nsExclude=${source.databaseName}.ops_lease`,
    `--nsFrom=${source.databaseName}.*`, `--nsTo=${restored.databaseName}.*`,
    '--stopOnError'], { timeout: 120000, maxBuffer: 1024 * 1024 });
  await copyFile(join(work, 'uploads.jpg'), uploadedFile);
  const after = await snapshot(restored);
  assert.deepEqual(after, before, 'Restored BSON documents or indexes differ from the backup');
  assert.equal(sha256(await readFile(uploadedFile)), fileHash);
  assert.equal((await source.collection('physicalproducts').findOne({ _id: products[0]._id }))?.title, 'AFTER_BACKUP_SENTINEL');
  assert.equal((await restored.collection('physicalproducts').findOne({ _id: products[0]._id }))?.title, products[0].title);
  await assert.rejects(() => restored!.collection('physicalproducts').insertOne({ ...products[0], _id: new BSON.ObjectId() }), error => error instanceof Error && "code" in error && error.code === 11000);
  const ledger = restored.collection<typeof gulf.event>(gulf.payment);
  assert.deepEqual((await ledger.findOne({ _id: gulf.event._id }))?.order, order);
  await assert.rejects(ledger.insertOne(gulf.event), { code: 11000 });
  type OrderRecord = { order: ObjectId };
  for (const name of [gulf.shipments, gulf.returns]) {
    const collection: Collection<OrderRecord> = restored.collection<OrderRecord>(name);
    const original: WithId<OrderRecord> | null = await collection.findOne({ order });
    assert.ok(original);
    await assert.rejects(collection.insertOne({ ...original, _id: new BSON.ObjectId() }), { code: 11000 });
  }
  report.checks.restoredGulfReplayProtection = 'passed';
  const restoreSeconds = (performance.now() - restoreStart) / 1000;
  assert.ok(restoreSeconds <= report.thresholds.recoverySeconds, 'Fixture restore exceeded the predefined threshold');
  report.recovery = {
    outcome: 'passed', seconds: restoreSeconds, archiveSha256: archiveHash, uploadedFileSha256: fileHash,
    collections: after, excludedRestoreCollections: ['ops_lease'],
    sourceMutationExcluded: true, uniqueIndexEnforced: true,
    recoveryPoint: 'quiesced synthetic snapshot; no production RPO is asserted',
    productionBackup: false, retainedArchive: false,
  };
  report.checks.databaseAndFileRestore = 'passed';

  const port = await availablePort();
  const childEnv = {
    ...process.env, NODE_ENV: 'development', APP_ENV: 'development',
    MONGODB_ATLAS: `mongodb://127.0.0.1:27017/${restored.databaseName}?replicaSet=rs0`,
    JWT_SECRET: randomBytes(48).toString('hex'), API_BIND_HOST: '127.0.0.1', PORT: String(port),
    PAYMENTS_ENABLED: 'false', STRIPE_MODE: 'test', LIVE_PAYMENTS_APPROVED: 'false',
    STRIPE_SECRET_KEY: '', STRIPE_PUBLISHABLE_KEY: '', STRIPE_WEBHOOK_SECRET: '',
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', USER_EMAIL: '',
    OPENAI_API_KEY: '', MAISON_PRODUCT_AI_ENABLED: 'false', COOKIE_DOMAIN: '', COOKIE_SECURE: 'false',
    CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${port}`, TRUST_PROXY_HOPS: '0',
  };
  api = spawn(process.execPath, ['dist/server.js'], { cwd: join(root, 'API'), env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  api.on('error', error => { apiLog += `spawn error: ${"code" in error ? error.code : "unknown"}`; });
  for (const stream of [api.stdout, api.stderr]) stream?.on('data', data => { apiLog = (apiLog + String(data)).slice(-16000); });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100; i++) {
    assert.equal(api.exitCode, null, 'Restored API exited before readiness');
    try { if ((await fetch(`${origin}/health/ready`, { signal: AbortSignal.timeout(1000) })).status === 200) { ready = true; break; } } catch {}
    await sleep(100);
  }
  assert.equal(ready, true, 'Restored API did not become ready');
  const release = await (await fetch(`${origin}/health/release`)).json();
  assert.equal(release.paymentsEnabled, false);
  assert.notEqual(release.stripeMode, 'live');
  const photo = await fetch(origin + products[0].images[0]);
  assert.equal(photo.status, 200);
  assert.equal(sha256(Buffer.from(await photo.arrayBuffer())), fileHash);
  const denied = await (await fetch(`${origin}/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '{getAllCoupons{total}}' }) })).json();
  assert.equal(denied.errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
  report.checks.restoredApplicationAndAuthorization = 'passed';

  let next = 0;
  const samples: number[] = [], failures: {request:number;message:string}[] = [];
  const query = '{physicalProducts(pagination:{page:1,limit:10}){total products{id title SKU price}}}';
  async function request(index: number, record = true) {
    const begin = performance.now();
    try {
      const isCatalog = index % 4 !== 0;
      const response = await fetch(origin + (isCatalog ? '/graphql' : '/health/ready'), {
        ...(isCatalog ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) } : {}),
        signal: AbortSignal.timeout(5000), redirect: 'error',
      });
      assert.equal(response.status, 200);
      const body = await response.json();
      if (isCatalog) { assert.equal(body.errors, undefined); assert.equal(body.data.physicalProducts.total, 50); assert.equal(body.data.physicalProducts.products.length, 10); }
      else assert.equal(body.status, 'ready');
    } catch (error) {
      if (!record) throw error;
      failures.push({ request: index, message: (error instanceof Error ? error.message : "Request failed").slice(0, 250) });
    } finally { if (record) samples.push(performance.now() - begin); }
  }
  for (let i = 0; i < 8; i++) await request(i, false);
  const loadStart = performance.now();
  await Promise.all(Array.from({ length: report.thresholds.concurrency }, async () => {
    while (true) {
      const i = next++;
      if (i >= report.thresholds.requests) return;
      const due = loadStart + i / report.thresholds.requests * report.thresholds.minimumLoadSeconds * 1000;
      const wait = due - performance.now();
      if (wait > 0) await sleep(wait);
      assert.ok(performance.now() - loadStart < report.thresholds.maximumLoadSeconds * 1000, 'Bounded local load deadline exceeded');
      await request(i);
    }
  }));
  const remaining = report.thresholds.minimumLoadSeconds * 1000 - (performance.now() - loadStart);
  if (remaining > 0) await sleep(remaining);
  const elapsed = (performance.now() - loadStart) / 1000;
  samples.sort((a, b) => a - b);
  const percentile = (p: number) => samples[Math.ceil(samples.length * p) - 1];
  report.load = {
    requests: samples.length, concurrency: report.thresholds.concurrency, elapsedSeconds: elapsed,
    requestsPerSecond: samples.length / elapsed, errors: failures.length, failures,
    p50Ms: percentile(0.50), p95Ms: percentile(0.95), p99Ms: percentile(0.99),
    mix: { realCatalogReads: 720, readiness: 240 }, providerRequests: 0,
    arrivalRatePerSecond: report.thresholds.requests / report.thresholds.minimumLoadSeconds,
    target: 'loopback API with restored fixture MongoDB; not a production-capacity claim',
  };
  assert.equal(failures.length, report.thresholds.maxErrors);
  assert.ok(report.load.p95Ms <= report.thresholds.p95Ms, 'Local read-load p95 exceeded the predefined threshold');
  report.checks.boundedReadLoad = 'passed';
  report.outcome = 'passed-local-only';
} catch (error) {
  report.error = (error instanceof Error ? error.message : "Operation failed").slice(0, 3000);
  process.exitCode = 1;
} finally {
  report.cleanup = { stoppedApi: false, removedFixtureDatabases: false, removedFixtureFile: false, removedTemporaryArchive: false };
  try { await stopApi(); report.cleanup.stoppedApi = true; } catch { report.cleanup.error = 'API cleanup failed'; process.exitCode = 1; }
  try {
    for (const db of [source, restored].filter(Boolean)) {
      if (!db || !ownedDatabases.has(db.databaseName)) continue;
      assert.match(db.databaseName, /^highstyle_(?:ops|restored)_[a-f0-9]{32}$/);
      assert.ok(await db.collection<Lease>('ops_lease').findOne({ _id: lease, fixture: true }), 'Ownership lease missing; refusing deletion');
      await db.dropDatabase();
    }
    report.cleanup.removedFixtureDatabases = true;
  } catch { report.cleanup.error = 'Fixture database cleanup failed'; process.exitCode = 1; }
  try { if (uploadedFile) await unlink(uploadedFile); report.cleanup.removedFixtureFile = true; } catch { process.exitCode = 1; }
  try { if (work) await rm(work, { recursive: true, force: true }); report.cleanup.removedTemporaryArchive = true; } catch { process.exitCode = 1; }
  await client?.close();
  if (process.exitCode) report.outcome = 'blocked-or-failed';
  report.finishedAt = new Date().toISOString();
  if (output && isAbsolute(output)) { await mkdir(dirname(output), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2)); }
  console.log(JSON.stringify({ kind: report.kind, outcome: report.outcome, checks: report.checks, error: report.error }));
}
