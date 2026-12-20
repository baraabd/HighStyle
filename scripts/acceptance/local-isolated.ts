/** Local acceptance runner. Never reuse an existing server, credentials or application database. */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { assertTestServer, isolatedEnvironment, ownerFile, testHost } from "../../API/shared/demo-ci-target.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { MongoClient }: typeof import("mongodb") = createRequire(join(root, "API/package.json"))("mongodb");
const target = process.argv[2] ?? "verify:local";
const targets = ["verify:local", "test:api", "test:readiness", "connected-browser", "operations", "all"];
if (process.argv.length > 3 || !targets.includes(target)) throw Error(`Select exactly one of ${targets.join(", ")}`);
if (process.env.GITHUB_ACTIONS === "true" || process.env.CI === "true") throw Error("Run this local harness outside CI");
const mongod = process.env.MONGOD_BIN;
if (!mongod || !isAbsolute(mongod)) throw Error("MONGOD_BIN must point to a local mongod executable");
const qemu = process.env.MONGOD_QEMU_BIN;
if (qemu && (process.platform !== "linux" || process.arch !== "x64" || !isAbsolute(qemu))) {
  throw Error("MONGOD_QEMU_BIN requires an absolute qemu-x86_64 path on Linux x64");
}
const npm = process.env.npm_execpath;
if (!npm || !isAbsolute(npm)) throw Error("Use npm run test:isolated");
const operations = target === "operations" || target === "all";
if (operations && ![process.env.MONGODUMP_BIN, process.env.MONGORESTORE_BIN].every(path => path && isAbsolute(path))) {
  throw Error("Supply absolute paths for MONGODUMP_BIN and MONGORESTORE_BIN");
}

async function startReplica(profile: NodeJS.ProcessEnv) {
  const client = new MongoClient(`mongodb://${testHost}/?directConnection=true`, { serverSelectionTimeoutMS: qemu ? 30000 : 10000 });
  try {
    await client.connect();
    const admin = client.db().admin();
    await assertTestServer(admin, profile);
    await admin.command({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: testHost }] } });
    for (let i = 0; i < 80; i++) {
      const hello = await admin.command({ hello: 1 });
      if (hello.isWritablePrimary === true && hello.setName === "rs0" && hello.hosts?.length === 1 && hello.hosts[0] === testHost) {
        const version = await assertTestServer(admin, profile);
        if (!version) throw Error("Expected an owned local MongoDB server");
        return version;
      }
      await sleep(250);
    }
    throw Error("Disposable MongoDB primary did not become ready");
  } finally { await client.close(); }
}

const path = await mkdtemp(join(await realpath(tmpdir()), "highstyle-mongo-"));
const original = await lstat(path);
const nonce = randomBytes(32).toString("hex");
const output = join(root, "test-results");
const clean = isolatedEnvironment(process.env);
const profile: NodeJS.ProcessEnv = {
  ...clean,
  // Pass only a binary, local test choice. Never inherit provider credentials.
  NEXT_PUBLIC_MAISON_ROLLOUT: process.env.HIGHSTYLE_TEST_MAISON === "true" ? "100" : "0",
  HIGHSTYLE_MAISON_ENABLED: process.env.HIGHSTYLE_TEST_MAISON === "true" ? "true" : "false",
  HIGHSTYLE_PASSKEYS_ENABLED: "false", HIGHSTYLE_AUTOMATIC_COUPONS: "",
  HIGHSTYLE_ISOLATED_PATH: path, HIGHSTYLE_ISOLATED_NONCE: nonce,
  JWT_SECRET: randomBytes(48).toString("hex"),
  RUNNER_TEMP: output, LOCAL_OPERATIONS_OUTPUT: join(output, "isolated-recovery.json"),
};
let active: ChildProcess | undefined;
let aborted = false;
function abort() {
  aborted = true;
  active?.kill("SIGTERM");
}
process.once("SIGINT", abort);
process.once("SIGTERM", abort);
let db: ChildProcess | undefined;

async function run(...args: string[]) {
  if (aborted) throw Error("Interrupted or lost the owned database");
  active = spawn(process.execPath, args, { cwd: root, env: profile, stdio: "inherit" });
  const [code] = await once(active, "exit");
  active = undefined;
  if (code !== 0 || aborted) throw Error("Local test stage failed or was interrupted");
}

try {
  const args = [
    "--dbpath", path, "--replSet", "rs0", "--bind_ip", "127.0.0.1", "--port", "27017",
    "--wiredTigerCacheSizeGB", "0.3", "--oplogSize", "50", "--setParameter", "diagnosticDataCollectionEnabled=false",
    ...(process.platform === "win32" ? [] : ["--nounixsocket"]),
  ];
  if (qemu) {
    // MongoDB 8's allocator reads sysfs before startup. Only this guest sees the
    // CPU affinity file, under the same disposable directory as its database.
    const status = await readFile("/proc/self/status", "utf8");
    const cpus = /^Cpus_allowed_list:\s*([0-9,-]+)$/m.exec(status)?.[1];
    if (!cpus) throw Error("Missing CPU affinity for the isolated MongoDB guest");
    const guest = join(path, ".guest");
    const cpu = join(guest, "sys/devices/system/cpu");
    await mkdir(cpu, { recursive: true, mode: 0o700 });
    await writeFile(join(cpu, "possible"), cpus + "\n", { flag: "wx", mode: 0o600 });
    args.unshift("-L", guest, mongod);
  }
  db = spawn(qemu || mongod, args, { stdio: "ignore", env: clean });
  db.once("exit", abort);
  await once(db, "spawn");
  if (!db.pid) throw Error("No local mongod process");
  await writeFile(join(path, ownerFile), `${db.pid}\n${nonce}`, { mode: 0o600, flag: "wx" });
  const version = await startReplica(profile);
  console.log(`Verified disposable loopback MongoDB ${version} (${qemu ? "QEMU" : "native"}) for ${target}. Cloud services disabled.`);
  const web = target === "connected-browser" || target === "all";
  const script = target === "all" ? "verify:local" : web || operations ? "build:api" : target;
  await run(npm, "run", script);
  profile.NODE_OPTIONS = "--experimental-strip-types --import=" + new URL("./loopback-only.ts", import.meta.url).href;
  // The full gate drives precisely the Next builds produced by verify:local.
  if (target === "all") profile.HIGHSTYLE_ISOLATED_BUILT = "true";
  if (web) await run("--experimental-strip-types", "scripts/check-connected-browser.ts");
  if (operations) {
    profile.LOCAL_OPERATIONS_ACK = "disposable-loopback-only";
    await run("--experimental-strip-types", "scripts/acceptance/local-operations.ts");
  }
} finally {
  db?.off("exit", abort);
  if (db?.pid && db.exitCode === null && db.signalCode === null) {
    const stopped = once(db, "exit");
    db.kill("SIGTERM");
    const timeout = setTimeout(() => db?.kill("SIGKILL"), 15000);
    try { await stopped; } finally { clearTimeout(timeout); }
  }
  const current = await lstat(path);
  if (!current.isDirectory() || current.dev !== original.dev || current.ino !== original.ino) {
    throw Error("Refusing to remove a replaced data directory");
  }
  await rm(path, { recursive: true, maxRetries: 3 });
  process.off("SIGTERM", abort);
  process.off("SIGINT", abort);
}
