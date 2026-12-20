# HighStyle — local Windows development (API, storefront, admin)

Use `main` for the TypeScript workflow.
This branch includes the Gulf commerce implementation. Cloud workflows, publishing
and commercial payments remain paused during local development.

## 1. Check out the correct code in VS Code / PowerShell

From `C:\HighStyle`:

```powershell
git status                 # Save or stash any local changes before switching
git fetch origin refs/heads/main:refs/remotes/origin/main
git switch --no-track -c main origin/main
```

The explicit fetch also works with a previous single-branch clone.
If the local branch already exists, use these commands after saving edits and
fetching the branch.

```powershell
git switch main
git pull --ff-only origin main
```

Verify with `git branch --show-current` and `git log -1 --oneline`.
Do not use `git reset --hard`, `git clean -fd`, or overwrite your local secrets.

## 2. Prerequisites and clean dependency installation

- Windows with PowerShell, Git, VS Code, and Node.js 26.15.1 LTS and npm 12.2.3.
- npm matching your Node installation; `npm.cmd` avoids PowerShell `npm.ps1` policy errors.
- Docker Desktop for a *local-only* MongoDB replica set, or an already configured
  isolated development MongoDB instance. Never point development scripts at production.

Run from the root `C:\HighStyle`:

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd run typecheck
npm.cmd run test:local
```

The root installation includes TypeScript and the browser driver. Install both Next.js
apps with peer dependency checks enabled.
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

Use the pinned MongoDB 8 image below for a **new** instance only.
For an existing development container, keep its data and current MongoDB version.
Do not attach an older data directory to a new container.

If port `27017` is free, start an isolated HighStyle container:

```powershell
$mongoImage = (Get-Content -Raw .mongo-image).Trim()
docker run -d --name highstyle-dev-mongo -p 127.0.0.1:27017:27017 $mongoImage --replSet rs0 --bind_ip_all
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
$mongoImage = (Get-Content -Raw .mongo-image).Trim()
docker run -d --name highstyle-dev-mongo -p 127.0.0.1:27018:27018 $mongoImage --replSet rs0 --bind_ip_all --port 27018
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

- `npm ci` shows `ERESOLVE`: check the Node.js and npm versions and verify
  that the manifest and lockfile come from the same commit.
- `'next' is not recognized`: the installation failed; fix `npm ci` first.
- `EADDRINUSE`: another process owns the requested port; identify it before
  changing ports or stopping anything.
- GraphQL cannot connect: inspect `API/.env` locally, MongoDB health, and the
  configured replica-set name. Do not paste passwords or tokens into chat logs.
- A CORS error: access frontend using `localhost` (not mixed `127.0.0.1` hostnames),
  and inspect `CORS_ALLOWED_ORIGINS` in `API/.env`. Normal browser GraphQL requests
  should use `/api/graphql` rather than direct cross-origin calls.
- Next.js 16 may update `frontend/tsconfig.json` and `backend/tsconfig.json` on first boot. Inspect `git diff` and commit or save deliberate local changes before pulling from GitHub.
- The root `Test-Path .env` returning `False` is expected; use `Test-Path API/.env`,
  `Test-Path backend/.env.local`, and `Test-Path frontend/.env.local`.

## Admin login and notification checks

Stop the running web apps before installing dependencies. React 19 and
React-Toastify 11 use the client-only `ClientToastContainer`. After changing
branches, install the matching locks and verify the toast boundary.

```powershell
npm.cmd ci --prefix backend
npm.cmd run test:toast --prefix backend
npm.cmd run dev --prefix backend -- -p 3001
```

With local services running, open a second terminal and run
`npm.cmd run doctor:local`. It compares the checked-out branch with the
fetched remote branch and checks the exact React-Toastify pin, lockfile,
installed package, payment settings and local services. Test hydration and
the password visibility control in Chromium as well.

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
