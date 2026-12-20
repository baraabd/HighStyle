# Local-only development and testing

Effective 12 December 2026 for PR #1 and branch
`migration/highstyle-staging-20261202`.

## Scope

Develop and test the API, storefront and administration app locally. Do not
deploy, promote, run hosted acceptance or dispatch GitHub Actions during this
phase. Pushing code for review is not an instruction to publish services.

This document supersedes historical statements in the Windows guide and migration
reports that made hosted acceptance a prerequisite for local development or local
code review. It does not declare any hosted gate passed. A code merge does not
authorize deployment or commercial activation.

## Install and verify

The TypeScript instructions below apply to `main`.
Use Node.js 26.15.1 LTS and npm 12.2.3. From the repository root in PowerShell,
install the toolchain and the three application dependency trees.

```powershell
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd run setup:local
npm.cmd run verify:local
```

The full verification starts with `npm.cmd run typecheck`, runs the test groups,
then runs the complete admin suite and both Next.js builds. During development,
use `npm.cmd run verify:local:tests` to run just the five test groups. Dependency installation may use the public package registry. Use `npm` instead of
`npm.cmd` on macOS/Linux.

| Command | Scope |
| --- | --- |
| `typecheck` | Source policy and strict TypeScript checks for root, API, storefront and admin. |
| `build:api` | Compile the API, NestJS Gulf module, scripts and tests to `API/dist`. |
| `test:graphql --prefix API` | Compile the API and check schema compatibility, model ownership, resolver assembly and client documents. |
| `test:admin` | Complete admin UI suite, also run by the admin build. |
| `test:policy` | Reject automatic workflow triggers or Git-enabled Vercel configs; preserve real validation and hosted payment gates. |
| `test:local` | Existing local setup, diagnostics, admin UI boundary and fixture tests. |
| `test:api` | API tests; database suites require the explicit isolated test profile below. |
| `test:store` | Storefront pricing, stock and checkout safety unit tests. |
| `test:release` | Release/acceptance rejection-path tests, not a deployment. |
| `verify:local:tests` | Policy, local tools, API, storefront and release tests. |
| `verify:local` | Type checking, five test groups, admin tests and both web builds. |
| `test:isolated` | Start a fresh owned replica set and run one of the local acceptance targets below. |

A zero exit code does not imply that skipped tests ran. Record pass, failure and
skip counts separately. Unit tests use test fixtures/mocks, not genuine hosted
Stripe checkout or provider acceptance.

### Isolated local acceptance with a fresh MongoDB process

From a clean checkout, install the four lockfiles as above. Use MongoDB Server
8.0.40 as a local executable. The CI and new Docker development instances share
the exact image digest in `.mongo-image`. Supply the executable's absolute path. Leave
`127.0.0.1:27017` free. Keep a separate development database on 27018.
Do not start a development server or a second acceptance runner on the same ports.
For example, in Windows PowerShell with the tools on PATH:

```powershell
$env:MONGOD_BIN = (Get-Command mongod.exe -ErrorAction Stop).Source
npm.cmd run test:isolated -- test:readiness
if ($LASTEXITCODE -ne 0) { throw "Local readiness failed." }
npm.cmd run test:isolated -- verify:local
```

With a local Chrome or Chromium executable and the MongoDB Database Tools
installed, run the combined check instead of the two commands above:

```powershell
$env:MONGOD_BIN = (Get-Command mongod.exe -ErrorAction Stop).Source
$env:CHROME_BIN = (Get-Command chrome.exe -ErrorAction Stop).Source
$env:MONGODUMP_BIN = (Get-Command mongodump.exe -ErrorAction Stop).Source
$env:MONGORESTORE_BIN = (Get-Command mongorestore.exe -ErrorAction Stop).Source
npm.cmd run test:isolated -- all
```

Native MongoDB is the default. In a Linux x64 sandbox without
`/sys/devices/system/cpu/possible`, MongoDB 8 can exit in
`NumPossibleCPUsNoCache` before listening. In that case, keep `MONGOD_BIN`
pointing to the official MongoDB executable and opt into a locally installed
QEMU user-mode binary for the test process only.

```bash
MONGOD_QEMU_BIN="$(command -v qemu-x86_64)" npm run test:isolated -- all
```

The runner supplies the current CPU affinity from `/proc/self/status` in a
private guest directory and removes it with the test database. It checks the
same PID, binding, data path and replica set as a native run. The verified
server version and launch mode appear in the log. Emulated timings are for
functional checks only. Windows, ordinary Linux hosts and the pinned CI
containers do not need QEMU.

The full run starts both freshly built Next apps locally. It checks session separation,
a merchant edit, storefront cart and images through the API. The recovery drill
verifies the document and index hashes on restored collections and rejects replayed
events, parcels and returns. Its 960 requests cover the catalog and readiness endpoint.
This proves local fixture recovery only. For a code rollback, stop new dispatches and
syncs first, reconcile uncertain provider writes, then revert dependent review
commits in reverse order. Keep the financial event history and shipment IDs intact.
Repeat the local gate on the version selected for rollback.

If a binary is installed outside PATH, set the corresponding variable to its
full executable path. The browser uses ports 2024, 3000 and 3001.

| Target | Runs on the disposable instance |
| --- | --- |
| `verify:local` (default) | Full local verification and builds, including all database suites. |
| `test:api` | API suite only, including the actual local demo CLI. |
| `test:readiness` | Focused demo CLI, fixture, network and isolation checks. |
| `connected-browser` | API build followed by connected admin, merchant and storefront Chromium checks. |
| `operations` | API build followed by synthetic database and file restoration plus a bounded loopback load test. |
| `all` | Full local verification, then connected Chromium, then operations. Stops on failure. |

The runner never sets `CI` or `GITHUB_ACTIONS`. It rejects active CI flags.
It starts its own loopback-only process on a new temporary directory and
checks the PID, private run marker, database path, binding and replica set
before initiating the replica set. The demo and browser repeat these checks
before taking a lease and before cleanup. Both refuse a nonempty target.
The demo CLI's fixed database name `highstyle_dev` is used exclusively within
that disposable server in this profile. Existing servers are never adopted or
stopped. The launcher removes its own temporary directory after the process
exits. It retains browser evidence in `test-results/highstyle-connected-browser/`
and the restoration report in `test-results/isolated-recovery.json`. These
outputs are local-only and do not authorize deployment or real payments.

Child processes receive only selected system and tool paths and a fresh test
configuration. Payments, SMTP, AI, supplier credentials and automated Gulf
jobs are disabled. The Gulf user interface is included for build coverage.
Package execution uses npm offline mode. The browser and recovery stages
preload a Node TCP guard to block remote hosts, including the Next development
server's registry version check. Browser requests are limited to the two
local application origins. This guard is scoped to the isolated runner.

### Optional manually managed MongoDB integration

Use only a disposable local MongoDB replica set named `rs0`, listening on
`127.0.0.1:27017`, with database `highstyle_ci`. Never point these commands at
`highstyle_dev`, shared data, staging or production: integration tests drop and
replace their test data. The suite helper creates a separate `highstyle_ci_<uuid>`
database, checks ownership and drops only its own leased database. Follow the Windows guide for local MongoDB prerequisites,
but use a separate disposable test instance, not the development dataset.

Once that isolated test instance is running:

```powershell
$env:RUN_DB_TESTS = "true"
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/highstyle_ci?replicaSet=rs0"
try {
    npm.cmd run test:api
    if ($LASTEXITCODE -ne 0) { throw "API integration tests failed." }
} finally {
    Remove-Item Env:RUN_DB_TESTS -ErrorAction SilentlyContinue
    Remove-Item Env:MONGODB_TEST_URI -ErrorAction SilentlyContinue
}
```

This manually managed profile skips the local demo CLI integration and
does not authorize browser acceptance. Only the verified local launcher
and the existing disposable GitHub Actions profile are eligible. Do not
set CI flags manually or reuse a developer database.

## Start the applications

Follow `LOCAL_WINDOWS_DEVELOPMENT.md` for the isolated development MongoDB
database (`highstyle_dev`), local environment files and initial admin setup.
The `dev:local` pre-script compiles the API. Before directly running a file in
`API/dist`, compile the current source with `npm.cmd run build:api`.

```powershell
npm.cmd run check:local-start
npm.cmd run dev:local
```

The local API uses port 2024, storefront 3000 and admin 3001. In a separate
terminal, `npm.cmd run smoke:local` checks read-only API/proxy connectivity and
access denial; `npm.cmd run doctor:local` diagnoses startup problems.
Keep `PAYMENTS_ENABLED=false`, `LIVE_PAYMENTS_APPROVED=false` and the local
checkout flag disabled. Do not commit generated `.env` files or real secrets.

The hosted variables `HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED`, `STAGING_API_ORIGIN`,
`STAGING_STOREFRONT_ORIGIN`, `STAGING_SMTP_API_ORIGIN`, `RELEASE_GUARD_TOKEN` and
the staging Stripe/database secrets are not required for this local workflow.
Do not fill them with fake values to make a hosted gate appear successful.

## What was paused

All six workflows are retained with `workflow_dispatch` as their only trigger.
Five previously automatic workflows were changed; production release was already
manual. Jobs, release-protection checks and the fail-closed hosted payment gate
remain intact. No dummy success status replaces missing evidence.

All four Vercel configuration files (root, `frontend`, `backend`, `API`) contain
`git.deploymentEnabled=false`. The API configuration was the missing guard.

The connected projects `highstyle-github-staging-admin` and
`highstyle-github-staging-web` also received
`previewDeploymentsDisabled=true` and ignored-build command `exit 0`.

For Railway `highstyle-staging` / `staging` / `highstyle-api`, the watch paths were
set to `/__HIGHSTYLE_CLOUD_DEPLOYMENTS_PAUSED__/**`. That reserved path does not
exist in the repository; do not create it. This suppresses ordinary source-change
autodeploys without redeploying or deleting the service. It is a watch-path guard,
not the provider's native autodeploy-disable switch; manual deployments remain
possible. The native switch can also be disabled in the service's Source settings.

These settings do not stop existing services or eliminate storage/subscription
charges. Databases, volumes, current deployments and secrets were not deleted.
Stopping existing hosted resources is a separate, explicitly authorized operation
with data-preservation planning.

## Review and eventual return to hosting

Keep local evidence with the reviewed source revision. Do not rerun paid/cloud
checks merely to make historical PR indicators green. Required branch checks, if
configured, remain separate repository settings; a paused or skipped workflow is
not proof that those checks passed. This change does not bypass branch protection.

Before returning to hosted operation, explicitly approve that phase, review and
restore workflow triggers/provider settings, retain protected environments and
independent reviewers, and run exact-source hosted acceptance with genuine test
provider evidence. Only then consider a separately authorized production release.
Local tests and builds do not certify live payments, real-device journeys, hosted
backup restoration, load capacity or production rollback.
