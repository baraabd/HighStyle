# Local-only development and testing

Effective 12 December 2026 for PR #1 and branch
`migration/highstyle-staging-20261202`.

## Scope

Develop and test the API, storefront and administration app locally. Do not
deploy, promote, run hosted acceptance or dispatch GitHub Actions during this
phase. Pushing code for review is not an instruction to publish services.

This document supersedes historical statements in the Windows guide and migration
reports that made hosted acceptance a prerequisite for local development or local
code review. It does not declare any hosted gate passed. No merge is performed
by this change, and independent code review remains necessary.

## Install and verify

Use Node.js in the repository's supported range (`>=22.16 <25`). From the
repository root in PowerShell:

```powershell
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd ci --legacy-peer-deps --prefix frontend
npm.cmd run setup:local
npm.cmd run verify:local:tests
npm.cmd run verify:local
```

The second verification command repeats the tests and then builds both web apps;
normally choose the test-only command for a quick iteration and the complete
command before review. Installation may access the public package registry; no
deployment account or paid hosted test service is needed. Use `npm` instead of
`npm.cmd` on macOS/Linux.

| Command | Scope |
| --- | --- |
| `test:policy` | Reject automatic workflow triggers or Git-enabled Vercel configs; preserve real validation and hosted payment gates. |
| `test:local` | Existing local setup, diagnostics, admin UI boundary and fixture tests. |
| `test:api` | API tests; database suites require the explicit isolated test profile below. |
| `test:store` | Storefront pricing, stock and checkout safety unit tests. |
| `test:release` | Release/acceptance rejection-path tests, not a deployment. |
| `verify:local:tests` | All five groups above, stopping on failure. |
| `verify:local` | All five groups, then local admin and storefront builds. |

A zero exit code does not imply that skipped tests ran. Record pass, failure and
skip counts separately. Unit tests use test fixtures/mocks, not genuine hosted
Stripe checkout or provider acceptance.

### Optional real MongoDB integration

Use only a disposable local MongoDB replica set named `rs0`, listening on
`127.0.0.1:27017`, with database `highstyle_ci`. Never point these commands at
`highstyle_dev`, shared data, staging or production: integration tests drop and
replace their test data. Follow the Windows guide for local MongoDB prerequisites,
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

The existing local-demo CLI integration case additionally requires the disposable
GitHub Actions profile and remains skipped in an ordinary local run. Do not
pretend to be GitHub Actions or weaken its database ownership checks to remove
that skip. It needs a separately reviewed local harness before local execution.

## Start the applications

Follow `LOCAL_WINDOWS_DEVELOPMENT.md` for the isolated development MongoDB
database (`highstyle_dev`), local environment files and initial admin setup.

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
