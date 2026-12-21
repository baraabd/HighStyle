import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";

export const testHost = "127.0.0.1:27017";
export const CI_URI = `mongodb://${testHost}/highstyle_ci?replicaSet=rs0`;
export const DEMO_URI = `mongodb://${testHost}/highstyle_dev?replicaSet=rs0`;
export const browserUri = `mongodb://${testHost}/highstyle_browser_ci?replicaSet=rs0`;
export const ownerFile = ".highstyle-test-owner";

// Never pass a developer's credentials, provider flags, proxies or Node hooks
// to isolated processes. Explicit defaults also take precedence over dotenv.
export function isolatedEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const allowed = [
    "PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "COMSPEC",
    "PATHEXT", "TMPDIR", "TMP", "TEMP", "LANG", "CHROME_BIN", "MONGODUMP_BIN", "MONGORESTORE_BIN", "REDIS_SERVER_BIN",
  ];
  return {
    ...Object.fromEntries(allowed.map(key => [key, source[key]])),
    npm_config_offline: "true", npm_config_update_notifier: "false",
    RUN_DB_TESTS: "true", MONGODB_TEST_URI: CI_URI, MONGODB_ATLAS: CI_URI,
    PAYMENTS_ENABLED: "false", LIVE_PAYMENTS_APPROVED: "false", STRIPE_MODE: "test",
    STRIPE_SECRET_KEY: "sk_test_local_offline", STRIPE_WEBHOOK_SECRET: "", TAP_SECRET_KEY: "",
    BG_WRITES_APPROVED: "false", BG_API_TOKEN: "", BG_FEED_URL: "",
    CJ_ENABLED: "false", CJ_API_KEY: "", CJ_OPEN_ID: "", SLACK_WEBHOOK_URL: "", NEXT_PUBLIC_CJ_ENABLED: "true",
    GULF_ENABLED: "false", GULF_AUTO_SYNC: "false", GULF_DISPATCH_ENABLED: "false",
    GULF_TRACKING_ENABLED: "false", GULF_CUSTOM_LABELS_ENABLED: "false", GULF_TAP_ENABLED: "false",
    SMTP_HOST: "", USER_EMAIL: "", USER_EMAIL_PASSWORD: "", OPENAI_API_KEY: "", MAISON_PRODUCT_AI_ENABLED: "false",
    NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_CHECKOUT_ENABLED: "false", NEXT_PUBLIC_PAYMENT_MODE: "test",
    NEXT_PUBLIC_GULF_ENABLED: "true", NEXT_PUBLIC_MERCHANT_ORIGIN: "http://localhost:3001",
    API_ORIGIN: "http://127.0.0.1:2024", NEXT_PUBLIC_GRAPHQL_ENDPOINT: "/api/graphql",
  };
}

type Proof = { path: string; pid: number };
type Database = { command(command: Record<string, number>): Promise<unknown> };

// The environment selects a private marker. Only the server can confirm the PID,
// temporary data directory and bind options. A boolean flag cannot grant access.
function localProof(env: NodeJS.ProcessEnv): Proof | undefined {
  const { HIGHSTYLE_ISOLATED_PATH: path, HIGHSTYLE_ISOLATED_NONCE: nonce } = env;
  if (path === undefined && nonce === undefined) return;
  if (env.CI === "true" || env.GITHUB_ACTIONS === "true" || env.RUN_DB_TESTS !== "true" ||
      env.MONGODB_TEST_URI !== CI_URI || !path || !nonce || !/^[a-f0-9]{64}$/.test(nonce) ||
      dirname(path) !== realpathSync(tmpdir()) || !/^highstyle-mongo-[a-zA-Z0-9]{6}$/.test(basename(path)) ||
      resolve(path) !== path || realpathSync(path) !== path || !lstatSync(path).isDirectory()) {
    throw new Error("Invalid isolated test profile");
  }
  const marker = join(path, ownerFile);
  const info = lstatSync(marker);
  if (!info.isFile() || info.size > 96) throw new Error("Invalid isolated test marker");
  const [rawPid, token, extra] = readFileSync(marker, "utf8").split("\n");
  const pid = Number(rawPid);
  if (token !== nonce || extra !== undefined || !Number.isSafeInteger(pid) || pid <= 1) {
    throw new Error("Invalid isolated test ownership");
  }
  return { path, pid };
}

type Scope = "demo" | "browser";

function profile(env: NodeJS.ProcessEnv, scope: Scope) {
  const github = env.GITHUB_ACTIONS === "true" && env.CI === "true" && (scope === "browser" || env.RUN_DB_TESTS === "true");
  const local = localProof(env);
  if (!local && !github) return null;
  if (env.MONGODB_TEST_URI !== CI_URI) throw new Error("Demo integration requires the exact disposable CI replica set");
  return { target: scope === "demo" ? DEMO_URI : browserUri, local };
}

export function demoCiTarget(env: NodeJS.ProcessEnv, scope: Scope = "demo") {
  return profile(env, scope)?.target ?? null;
}

const options = z.object({
  parsed: z.object({
    net: z.object({ bindIp: z.literal("127.0.0.1"), port: z.literal(27017) }),
    replication: z.object({ replSet: z.literal("rs0") }),
    storage: z.object({ dbPath: z.string() }),
  }),
});

// Repeat this check at the point of use before taking a lease or dropping a database.
export async function assertTestServer(admin: Database, env: NodeJS.ProcessEnv, scope: Scope = "demo") {
  const selected = profile(env, scope);
  if (!selected) throw new Error("A disposable test profile is required");
  const proof = selected.local;
  if (!proof) return; // GitHub provisions its own isolated replica set.
  const status = z.object({ pid: z.number().int(), version: z.string().min(1) }).safeParse(await admin.command({ serverStatus: 1 }));
  const args = options.safeParse(await admin.command({ getCmdLineOpts: 1 }));
  if (!status.success || !args.success || status.data.pid !== proof.pid ||
      args.data.parsed.storage.dbPath !== proof.path) {
    throw new Error("Refusing a foreign MongoDB process or data directory");
  }
  return status.data.version;
}
