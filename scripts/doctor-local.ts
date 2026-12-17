/** 
 * Read-only Windows/local environment doctor for HighStyle development.
 * Never prints API secrets, starts containers, mutates Git, or installs packages.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");


function gitRead(root: string, args: string[]) {
  return execFileSync("git", args, {
    cwd: root, encoding: "utf8", timeout: 5000,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}
function readJSON(path: string) {
  return JSON.parse(readFileSync(path, "utf8"));
}
function envValue(file: string, name: string) {
  const pattern = new RegExp(`^${name}=(.*)$`, "m");
  return readFileSync(file, "utf8").match(pattern)?.[1]?.trim() ?? "";
}

export async function inspectLocal({
  root = defaultRoot,
  git = gitRead,
  request = fetch,
}: {root?: string; git?: typeof gitRead; request?: (url:string, init:RequestInit)=>Promise<Response>} = {}) {
  type Finding = {kind: "PASS"|"WARN"|"FAIL"|"INFO";message:string};
  const findings: Finding[] = [];
  const add = (kind: Finding["kind"], message: string) => { findings.push({ kind, message }); };
  try {
    const branch = git(root, ["branch", "--show-current"]);
    const remote = branch === "highstyle-staging" ? "origin/migration/highstyle-staging-20261202" : "origin/" + branch;
    if (branch && branch !== "main") {
      add("PASS", "Development branch selected");
    } else {
      add("FAIL", "Select a checked-out development branch before running local diagnostics");
    }
    const distance = git(root, ["rev-list", "--left-right", "--count", `HEAD...${remote}`])
      .split(/\s+/).map(Number);
    if (distance.length !== 2 || !distance.every(Number.isSafeInteger)) {
      add("FAIL", "Could not compare local and fetched development commits");
    } else {
      const [ahead, behind] = distance;
      if (behind > 0) add("FAIL", `Local checkout is behind the fetched development branch by ${behind} commit(s)`);
      else add("PASS", "Local checkout is not behind the fetched development branch");
      if (ahead > 0) add("WARN", "Local branch has additional commits: inspect before pulling");
    }
  } catch {
    add("FAIL", "Unable to inspect Git revisions: run git fetch origin --prune");
  }

  try {
    const manifest = readJSON(resolve(root, "backend/package.json"));
    const lock = readJSON(resolve(root, "backend/package-lock.json"));
    const installed = readJSON(resolve(root, "backend/node_modules/react-toastify/package.json"));
    const versions = [
      manifest.dependencies?.["react-toastify"],
      lock.packages?.["node_modules/react-toastify"]?.version,
      installed.version,
    ];
    if (versions.every(version => version === "10.0.5")) {
      add("PASS", "Admin React-Toastify manifest, lockfile and installed package all match 10.0.5");
    } else {
      add("FAIL", "Admin React-Toastify version mismatch: update branch and run npm.cmd ci --legacy-peer-deps --prefix backend");
    }
  } catch {
    add("FAIL", "Admin dependency installation is incomplete: npm.cmd ci --legacy-peer-deps --prefix backend");
  }

  try {
    if (
      envValue(resolve(root, "backend/.env.local"), "API_ORIGIN") === "http://127.0.0.1:2024" &&
      envValue(resolve(root, "backend/.env.local"), "NEXT_PUBLIC_GRAPHQL_ENDPOINT") === "/api/graphql" &&
      ["", "2024"].includes(envValue(resolve(root, "API/.env"), "PORT")) &&
      envValue(resolve(root, "API/.env"), "PAYMENTS_ENABLED") === "false"
    ) {
      add("PASS", "Local admin GraphQL connection and disabled-payment configuration match");
    } else {
      add("FAIL", "Local API/admin URL or payment-mode settings differ from the documented development profile");
    }
  } catch {
    add("FAIL", "Missing API/.env or backend/.env.local: run npm.cmd run setup:local");
  }

  async function check(url: string, label: string, { optional = false, expectReady = false } = {}) {
    try {
      const response = await request(url, {
        method: expectReady ? "GET" : "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
      });
      if (response.status !== 200) {
        add(optional ? "WARN" : "FAIL", `${label}: returned HTTP ${response.status} (expected 200)`);
        return;
      }
      if (expectReady) {
        const payload = await response.json();
        if (payload?.status !== "ready") {
          add("FAIL", `${label}: MongoDB or API is not ready`);
          return;
        }
      }
      add("PASS", `${label}: responding`);
    } catch {
      add(optional ? "WARN" : "FAIL",
        `${label}: unavailable (start its server in a separate VS Code terminal)`);
    }
  }
  await check("http://127.0.0.1:2024/health/ready", "GraphQL API readiness", { expectReady: true });
  await check("http://localhost:3001/auth/login", "Admin login HTML");
  await check("http://localhost:3000/en", "Storefront", { optional: true });
  add("INFO", "HTTP health does not prove browser hydration; run npm.cmd run smoke:admin:browser");
  return findings;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = await inspectLocal();
  for (const { kind, message } of findings) console.log(`${kind} ${message}`);
  if (findings.some(item => item.kind === "FAIL")) process.exitCode = 1;
}
