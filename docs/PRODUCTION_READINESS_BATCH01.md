# HighStyle readiness — implementation batch 01

Date: 2026-12-10. Baseline: `4376fc2abfda9c29d4c4908b88e4f63b05e2f423` (PR #29), already based on migration PR #1 at `a4538e66983212f38d40e8bede77b87a19044b89`.

## Implemented

- Development/test API startup binds to `127.0.0.1` by default, rather than all network interfaces. Explicit local binding may be `127.0.0.1` or `::1`; wildcard/non-loopback binding is rejected before connecting to MongoDB. Hosted default binding is unchanged. `API_BIND_HOST` optionally selects an IP address for hosted environments.
- Added eight dependency-free listener/startup tests, including a real HTTP listener and the actual server startup module with mocked database/services.
- Added two dependency-free tests for the disposable CI database guard.
- Added an actual MongoDB integration scenario for the existing demo CLI. It verifies one dedicated admin, bcrypt verification, permissions, 50 products and their image files, the real login resolver/token authentication, company-scoped catalog reads, idempotent reruns, preserved edits/stock, explicit password rotation/token revocation, transaction rollback on a foreign-company SKU collision, refusal to take over an unmarked admin, and refusal of production configuration.
- Added `npm run test:readiness`; the new unit tests also join `test:local`. The integration scenario is automatically discovered by the existing API security job (`test/*.test.js`). No workflow, dependency or lockfile changes.

## Test isolation

The database scenario only runs with `GITHUB_ACTIONS=true`, `CI=true`, `RUN_DB_TESTS=true`, and the existing exact `mongodb://127.0.0.1:27017/highstyle_ci?replicaSet=rs0` test profile. It uses a separate `highstyle_dev` database on that disposable single-member CI replica set because the real CLI deliberately refuses other database names. It refuses any pre-existing collections and acquires an ownership marker before writing. Cleanup drops only the database owned by that invocation. Configuration and image writes are confined to a temporary checkout. Credentials are captured in memory and never included in test diagnostics.

Outside that environment the database test is explicitly **skipped**, not reported as completed acceptance. Do not set CI variables on a developer or hosted database merely to bypass this safeguard.

## Verification evidence and limits

The baseline's GitHub Actions run `48489650484` completed eight jobs successfully, including API security/transactions, both Next.js builds, three dependency audits, admin browser login-page regression, and local diagnostics. That is baseline evidence, not proof for this new commit.

The authoring environment could not clone GitHub directly or install/run MongoDB. Ten new dependency-free tests ran successfully there; the database scenario was explicitly skipped. Check the new commit's GitHub Actions result and its API test diagnostics before claiming the database scenario passed. This scenario uses the actual login resolver and token verification, not a fully authenticated browser journey; that journey remains separate acceptance work.

## Run on the user's existing local checkout

Stop only the HighStyle application launcher with Ctrl+C; leave the local MongoDB replica set running. Do not discard local changes.

```powershell
cd C:\HighStyleApp\HighStyle-Maison
git status --short
git branch --show-current
# Continue only on fix/highstyle-maison-visual-merchant-local-20261209 with no conflicting local edits.
git pull --ff-only
npm.cmd run test:readiness
npm.cmd run demo:local -- --confirm-local-demo
npm.cmd run dev:local
```

The demo login email is `admin@highstyle.test`. The generated local password appears once in the user's own terminal. An existing marked account keeps its password. Rotate it explicitly with `npm.cmd run demo:local -- --confirm-local-demo --reset-password`; then restart the API. No account or data on the user's computer is changed by editing this repository.

Open `http://localhost:3001/auth/login` for the admin and `http://localhost:3000/ar` for the storefront. In a separate terminal run `npm.cmd run smoke:local`.

## Release remains blocked

Keep PR #29 and PR #1 as Draft until same-source CI and required acceptance are verified. No merge to main, deployment, provider setting change, live payment, production seed, or paid AI request is part of this batch. Remaining gates include authenticated browser acceptance, hosted test checkout/signed webhook/refund/receipt acceptance, branch/environment protections, production identity and secret verification, backup restoration and rollback evidence.
