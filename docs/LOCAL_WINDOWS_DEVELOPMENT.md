# HighStyle — local Windows development (API, storefront, admin)

Use `refactor/strict-typescript-commerce` for the TypeScript workflow.
This branch includes the Gulf commerce implementation. The dated regression
notes below retain the original migration evidence. Cloud workflows, publishing
and commercial payments remain paused during local development.

## 1. Check out the correct code in VS Code / PowerShell

From `C:\HighStyle`:

```powershell
git status                 # Save or stash any local changes before switching
git fetch origin refs/heads/refactor/strict-typescript-commerce:refs/remotes/origin/refactor/strict-typescript-commerce
git switch --no-track -c refactor/strict-typescript-commerce origin/refactor/strict-typescript-commerce
```

The explicit fetch also works with a previous single-branch clone.
If the local branch already exists, use these commands after saving edits and
fetching the branch.

```powershell
git switch refactor/strict-typescript-commerce
git pull --ff-only origin refactor/strict-typescript-commerce
```

Verify with `git branch --show-current` and `git log -1 --oneline`.
Do not use `git reset --hard`, `git clean -fd`, or overwrite your local secrets.

## 2. Prerequisites and clean dependency installation

- Windows with PowerShell, Git, VS Code, and Node.js **22.16 through 24** (`>=22.16 <25`).
- npm matching your Node installation; `npm.cmd` avoids PowerShell `npm.ps1` policy errors.
- Docker Desktop for a *local-only* MongoDB replica set, or an already configured
  isolated development MongoDB instance. Never point development scripts at production.

Run from the root `C:\HighStyle`:

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd ci --legacy-peer-deps --prefix frontend
npm.cmd run typecheck
npm.cmd run test:local
```

The root installation includes TypeScript and the browser driver. Both Next.js
apps use `--legacy-peer-deps` for peer metadata compatibility. Avoid `--force`.
The root `typecheck` command checks all four packages. The `test:local` and
`dev:local` pre-scripts compile the complete API into `API/dist`.

## 3. Generate safe, local-only environment files

```powershell
npm.cmd run setup:local
```

The generator creates only missing files; it **never replaces an existing file**:

- `API/.env` from the reviewed example, with a newly generated random local
  `JWT_SECRET`, local MongoDB URL and `PAYMENTS_ENABLED=false`.
- `backend/.env.local` and `frontend/.env.local`, each pointing `API_ORIGIN`
  to `http://127.0.0.1:2024` and using the relative browser endpoint
  `NEXT_PUBLIC_GRAPHQL_ENDPOINT=/api/graphql`.

Do **not** create a root `.env`: the three applications read settings from their
own directories. Do **not** commit `.env` / `.env.local` / `.env.production`.
The generator does not log the JWT secret or configure Stripe/SMTP credentials.

If files already exist, inspect their **nonsecret settings** rather than deleting
them. Keep `PAYMENTS_ENABLED=false`, `STRIPE_MODE=test`,
`LIVE_PAYMENTS_APPROVED=false`, `PORT=2024` and the local MongoDB URI for this guide.
If you require a nondefault port, update `API_ORIGIN` and the API's `PORT`
consistently, then restart all three processes. Do not copy production keys.

## 4. Start an isolated MongoDB replica set

Ensure Docker Desktop is running. First inspect existing MongoDB
containers and host-port listeners; **do not stop another project's database**:

```powershell
docker ps --format "table {{.Names}}\t{{.Ports}}\t{{.Status}}"
Get-NetTCPConnection -LocalPort 27017,27018 -State Listen -ErrorAction SilentlyContinue
```

If port `27017` is free, start an isolated HighStyle container:

```powershell
docker run -d --name highstyle-dev-mongo -p 127.0.0.1:27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec highstyle-dev-mongo mongosh --port 27017 --quiet --eval 'db.adminCommand({ping:1})'
# Run exactly once, only on the fresh instance:
'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})' | docker exec -i highstyle-dev-mongo mongosh --port 27017 --quiet
docker exec highstyle-dev-mongo mongosh --port 27017 --quiet --eval 'db.hello().isWritablePrimary'
```

**Windows PowerShell quoting:** The replica-set initialization JavaScript is
piped into `mongosh` using `docker exec -i`. Do **not** substitute the earlier
`--eval 'rs.initiate({... "rs0" ...})'` form: PowerShell can remove its embedded
double quotes when forwarding native command arguments, causing a JavaScript
`SyntaxError`. Expect `true` from the last command after election completes.

If `27017` is occupied (for example by `hsm-mongo`), use **27018 on both host
and container**, provided `27018` is free:

```powershell
docker run -d --name highstyle-dev-mongo -p 127.0.0.1:27018:27018 mongo:7 --replSet rs0 --bind_ip_all --port 27018
docker exec highstyle-dev-mongo mongosh --port 27018 --quiet --eval 'db.adminCommand({ping:1})'
# Run exactly once on this fresh, uninitiated instance:
'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})' | docker exec -i highstyle-dev-mongo mongosh --port 27018 --quiet
docker exec highstyle-dev-mongo mongosh --port 27018 --quiet --eval 'db.hello().isWritablePrimary'
```

Then update **only** the `MONGODB_ATLAS` line in the existing `API/.env`
(which `setup:local` deliberately preserves), without printing any secrets:

```dotenv
MONGODB_ATLAS=mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0
```

If `highstyle-dev-mongo` already exists and is running, **do not** issue
`docker run` again; use the existing container and check
`db.hello().isWritablePrimary`. If it already reports `true`, do not repeat
`rs.initiate()`. A failed, never-started container with this exact name can
be inspected and removed with `docker rm highstyle-dev-mongo`; this does
**not** authorize removing other containers or database volumes.

For persistence across container recreation, create a named Docker volume and
mount it at `/data/db` **before** creating the initial container. Never remove
an existing volume while diagnosing a boot error.

## 5. Start three terminals in VS Code

From the repository root, run `npm.cmd run check:local-start` and then
`npm.cmd run dev:local` to launch all three services. For independent logs,
use the three commands below in separate terminals instead. `npm.cmd start --prefix API`
also compiles the API before starting `API/dist/server.js`.

**Terminal A — GraphQL API:**

```powershell
npm.cmd start --prefix API
```

The API listens on `http://localhost:2024/graphql` after it connects to MongoDB.
Check the unauthenticated health endpoints:

```powershell
Invoke-RestMethod http://localhost:2024/health/live
Invoke-RestMethod http://localhost:2024/health/ready
```

**Terminal B — administration:**

```powershell
npm.cmd run dev --prefix backend -- -p 3001
```

Visit `http://localhost:3001/auth/login`.

**Terminal C — storefront:**

```powershell
npm.cmd run dev --prefix frontend -- -p 3000
```

Visit `http://localhost:3000/en` or `http://localhost:3000/ar`.
Browser GraphQL calls use the Next.js `/api/graphql` same-origin rewrite, which
forwards to `API_ORIGIN`. A successful page render **does not** prove database
reads, user authorization, checkout or email delivery.

## 6. Verify real GraphQL integration (read-only)

With all three local processes running and MongoDB ready, execute from the root:

```powershell
npm.cmd run smoke:local
```

This performs **eight read-only checks**: both API health routes, both web
pages, physical-product catalog reads through the API and **both** Next.js
`/api/graphql` rewrites, plus a negative anonymous staff query. An empty
catalog is a valid response for a newly created development database; no
customers, products, credentials, purchases or payments are created. A broken
rewrite or incorrectly permitted anonymous staff query fails the command.

```powershell
npm.cmd run test:local
```

These are offline unit tests for the environment initializer and smoke tester;
they do not replace the live smoke command, manual login checks, or browser E2E.

## 7. Confirm and troubleshoot

```powershell
npm.cmd run typecheck
npm.cmd run test:graphql --prefix API
npm.cmd test --prefix API
npm.cmd test --prefix frontend
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
```

The API tests may require a running local MongoDB replica set or their test
fixture settings. Run them **only** against an isolated test database; do not
run destructive database tests on a production or shared dataset. Existing CI
provides the isolated MongoDB test harness.

- `npm ci` shows `ERESOLVE`: confirm that you switched to `refactor/strict-typescript-commerce` and
  used `--legacy-peer-deps` for **both** Next.js applications.
- `'next' is not recognized`: the installation failed; fix `npm ci` first.
- `EADDRINUSE`: another process owns the requested port; identify it before
  changing ports or stopping anything.
- GraphQL cannot connect: inspect `API/.env` locally, MongoDB health, and the
  configured replica-set name. Do not paste passwords or tokens into chat logs.
- A CORS error: access frontend using `localhost` (not mixed `127.0.0.1` hostnames),
  and inspect `CORS_ALLOWED_ORIGINS` in `API/.env`. Normal browser GraphQL requests
  should use `/api/graphql` rather than direct cross-origin calls.
- Next.js 16 may update `frontend/tsconfig.json` and `backend/tsconfig.json` on first boot. Inspect `git diff` and commit or save deliberate local changes before pulling from GitHub.
- React 18 deprecation remains a separate compatibility migration, not a local boot failure.
- The root `Test-Path .env` returning `False` is expected; use `Test-Path API/.env`,
  `Test-Path backend/.env.local`, and `Test-Path frontend/.env.local`.

## Admin login React runtime regression (Next.js 16)

If `http://localhost:3001/auth/login` shows `Element type is invalid` and
points to `<ToastContainer />` in the server `RootLayout`, update the
TypeScript development branch. React-Toastify 10.0.5 is mounted through the
`ClientToastContainer` client-only boundary in the fixed version. Do **not**
remove toast notifications or disable the admin login authorization checks.

```powershell
# Save local changes before updating; stop running Next.js processes first.
git status --short
git switch refactor/strict-typescript-commerce
git pull --ff-only origin refactor/strict-typescript-commerce
npm.cmd run test:toast --prefix backend
npm.cmd run dev --prefix backend -- -p 3001
```

Open the login page in a normal browser and verify that the email/password
inputs render and the password-visibility icon changes the input type. An
HTTP 200 alone does **not** prove successful React hydration. This boundary
regression test is a static safeguard; it is **not** a browser acceptance test
or a successful staff login. If a browser retains a stale client bundle, stop
the dev server and clear only the generated `backend/.next` build directory
before restarting; do not remove secrets or data volumes.

## Security and release notes

`main` is an older snapshot; the migration PR carries separate security fixes,
web builds, guarded payment flows and acceptance tests. It must remain unmerged
until the documented protected-release gates pass. This guide deliberately keeps
all Stripe payments off; it does not simulate or authorize payments. CI's six
security/build jobs and the hosted purchase acceptance gate are distinct.

## Next.js 16 admin notification compatibility (7 Dec 2026)

A successful HTTP 200 on `/auth/login` did **not** prevent the React runtime
from crashing inside `ToastContainer` / `getToastToRender` with
`Check the render method of N`. The client-only wrapper from PR #12
was necessary but insufficient: `react-toastify@9.1.3` itself was incompatible
with the modern React/Next runtime. This follow-up pins `react-toastify@10.0.5`
with the corresponding committed lockfile and retains the client-only wrapper.

Upgrade **from the HighStyle repository root** after saving local changes:

```powershell
git status --short
git fetch origin refs/heads/refactor/strict-typescript-commerce:refs/remotes/origin/refactor/strict-typescript-commerce
git switch refactor/strict-typescript-commerce
git pull --ff-only origin refactor/strict-typescript-commerce
# Make sure all three local services have been stopped before reinstalling.
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd run test:toast --prefix backend
```

Check the version without printing secrets:

```powershell
npm.cmd ls react-toastify --prefix backend
```

The expected installed version is exactly `react-toastify@10.0.5`.
Restart the admin process (`npm.cmd run dev --prefix backend -- -p 3001`)
and open `http://localhost:3001/auth/login` in the browser. Confirm that
email/password inputs and the notification container render without a client
runtime error, and that toasts still display when appropriate. HTTP checks
and server rendering unit tests **do not substitute for a browser render test**.

If `ECONNREFUSED 127.0.0.1:2024` appears independently, start the actual
GraphQL server (`npm.cmd start --prefix API`) in a separate terminal, then
check `http://localhost:2024/health/ready`. An offline API is unrelated to
React-Toastify and should not be hidden with mock authentication or disabled
requests. Do not copy production credentials or enable payments for a local
login check.

React 18 deprecation from Next.js 16 is separate; a React 19 major upgrade
requires a full dependency and browser compatibility review.

## Browser-level login regression gate (7 December 2026)

**Why this matters:** `GET /auth/login -> 200` and a successful Next.js
production build do **not** prove that React hydrated the page. The earlier
`react-toastify@9.1.3` issue crashed inside `getToastToRender`, even with
a client-only toast wrapper. PR #13 pins `react-toastify@10.0.5`. Before
attributing any further error to v10, verify the installed version and Git
head; old logs may have come from the earlier build.

This repository now includes a real Chromium regression that exercises the
admin login, React hydration (password show/hide), and error toast. It
intercepts **only the test login GraphQL mutation** with a controlled
unauthorized response so test credentials never reach a real API. It does
**not** log into a real account or validate production authentication.

On Windows (from `C:\HighStyle`, after saving edits and stopping Admin):

```powershell
git status --short
git fetch origin refs/heads/refactor/strict-typescript-commerce:refs/remotes/origin/refactor/strict-typescript-commerce
git switch refactor/strict-typescript-commerce
git pull --ff-only origin refactor/strict-typescript-commerce
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd ls react-toastify --prefix backend
npm.cmd run test:toast --prefix backend
```

The expected pinned version is `10.0.5`. Start the admin server in a separate
terminal:

```powershell
npm.cmd run dev --prefix backend -- -p 3001
```

For the optional Chromium test, use an installed Google Chrome. The root
`npm.cmd ci` already installs the locked `playwright-core` driver.

```powershell
$env:CHROME_BIN="C:\Program Files\Google\Chrome\Application\chrome.exe"
npm.cmd run smoke:admin:browser
```

If Chrome is installed somewhere else, update `CHROME_BIN` to that existing
`chrome.exe`; do not install an untrusted browser binary. The test records
its screenshot and JSON evidence under `test-results/highstyle-admin-browser`.
The GitHub Actions browser job uses a preinstalled Linux Chrome/Chromium and
the same read-only test script. It must pass **before** claiming a resolved
client-side rendering issue.

The separate `ECONNREFUSED 127.0.0.1:2024` error means the API is offline.
Start the API in its own terminal using `npm.cmd start --prefix API` and
check `http://localhost:2024/health/ready` before using real login. A mocked
browser regression must **never** be cited as proof of real account login,
database reads, or payment flows.

## Diagnose repeated old login logs and a stopped API (8 Dec 2026)

The exact repeated `ToastContainer -> getToastToRender -> N` stack in the
local PowerShell capture came from an older run; copying it again is not
evidence that `react-toastify@10.0.5` still fails in the updated checkout.
The admin login render and toast mutation were exercised in **real Chromium**
on the migration branch. To confirm the Windows checkout really has the
same dependency tree and its API is live, use this **read-only** command:

```powershell
cd C:\HighStyle
git fetch origin refs/heads/refactor/strict-typescript-commerce:refs/remotes/origin/refactor/strict-typescript-commerce
npm.cmd run doctor:local
```

The doctor compares local Git history to the **fetched** development branch;
checks installed/admin manifest/locked React-Toastify **all equal 10.0.5**;
checks local nonsecret connection settings with payments disabled; checks the
API readiness on `127.0.0.1:2024`, Admin HTML on `localhost:3001`, and
optionally Storefront HTML on `localhost:3000`. It never displays
credentials, edits files, or stops containers. A nonzero exit indicates a
required check failed. It does **not** substitute for the Chromium check.

If it reports **checkout behind fetched branch**, stop Next.js, save local
edits (Next 16 may have modified `backend/tsconfig.json`) and update:

```powershell
git status --short
git switch refactor/strict-typescript-commerce
git pull --ff-only origin refactor/strict-typescript-commerce
npm.cmd ci --legacy-peer-deps --prefix backend
```

Re-run the doctor and `npm.cmd run test:toast --prefix backend`. Clear
**only** the generated `backend/.next` directory while Admin is stopped
if the browser keeps serving an old compiled bundle. Restart Admin with
`npm.cmd run dev --prefix backend -- -p 3001`, then use a hard refresh.
Do not reset Git, remove MongoDB volumes, delete secrets, or change
production payment settings.

If it reports **API unavailable**, start it in a **second** VS Code terminal:

```powershell
cd C:\HighStyle
npm.cmd start --prefix API
```

Then check `Invoke-RestMethod http://localhost:2024/health/ready`.
`ECONNREFUSED` is a stopped/unreachable API process; changing
`ToastContainer` cannot solve that network error. Running the doctor after
both processes start distinguishes this from the old UI stack.


## First local administrator (highstyle_dev, port 27018 only)

When the following query returns `0`, there is no Admin in that **specific
local database** (not proof about any hosted database):

```powershell
'db.getSiblingDB("highstyle_dev").users.countDocuments({role:"Admin"})' | docker exec -i highstyle-dev-mongo mongosh --port 27018 --quiet
```

The validated development branch includes a one-time bootstrap helper. It
creates one administrator, its required company record, and local navigation /
GraphQL operation permissions within a MongoDB transaction. It requires the
actual `API/.env` to contain exactly:

```dotenv
NODE_ENV=development
APP_ENV=development
PAYMENTS_ENABLED=false
STRIPE_MODE=test
LIVE_PAYMENTS_APPROVED=false
MONGODB_ATLAS=mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0
```

`JWT_SECRET` must be a strong, existing secret generated by `setup:local`.
**Never copy a production database URL, password or JWT key here.**
The script rejects every other MongoDB host, port or database; it refuses to
run if *any* user account already exists or if it was previously executed.
It does not reset or overwrite an account, and there is no default password.

From `C:\HighStyle`, after fetching/pulling the validated branch, open
PowerShell and enter your own email and a fresh password **locally**, using
a hidden prompt (minimum 14 characters, maximum 72 UTF-8 bytes).
Build `API/scripts/bootstrap-local-admin.ts` before entering credentials.
The executable below is generated locally by the TypeScript compiler.

```powershell
npm.cmd run build:api
if ($LASTEXITCODE -ne 0) { throw "API build failed. Stop before entering credentials." }
$adminEmail = Read-Host "Local admin email (use lowercase)"
$securePassword = Read-Host "Choose a new local admin password" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $payload = @{ email = $adminEmail; password = $plain } | ConvertTo-Json -Compress
    $payload | node .\API\dist\scripts\bootstrap-local-admin.js
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Variable plain, payload, securePassword -ErrorAction SilentlyContinue
}
```

The password is passed to Node over stdin, not included in CLI arguments, Git,
GitHub Actions, browser URLs or output. Keep your password private and never
paste it into ChatGPT. Managed PowerShell strings hold the value briefly while
being piped; close that terminal afterward.

On success the script prints only confirmation and no credentials. Check that
the Admin count becomes **1** using the earlier MongoDB command; do not dump
password hashes or JWTs. With the API (`npm.cmd start --prefix API`) and admin
(`npm.cmd run dev --prefix backend -- -p 3001`) running, open
`http://localhost:3001/auth/login` and use **the exact email and password
you entered**. The account is restricted to this local development database.
It does not create hosted Staging or Production identities, enable live Stripe
payments, or bypass `PLATFORM_ADMIN_IDS` for platform-global operations.

If the bootstrap refuses because other users already exist, investigate the
correct ownership/provisioning path instead of deleting records or forcing a
second administrator. If the Admin count is 1 but login fails, verify that
the API's `MONGODB_ATLAS` targets the same database and that
`http://localhost:2024/health/ready` returns `ready`.
