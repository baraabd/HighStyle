# HighStyle

HighStyle contains the storefront (`frontend`), Next.js administration app
(`backend`), and GraphQL/MongoDB API (`API`).

## Current mode: local development and testing

Automatic CI/CD is paused. All six retained GitHub workflows require manual
dispatch; none run on pushes or pull requests in this development source.
Do not dispatch cloud workflows or publish to Vercel/Railway during this phase.

For Gulf commerce, use `feat/gulf-commerce`. Read the
[Arabic audit, configuration and acceptance guide](docs/commerce/GULF_COMMERCE_AR.md)
before enabling the optional modules. This branch builds on the commerce contracts
from PR #32 at `681101a`.
Review and acceptance for this phase are based on local test/build evidence.
Hosted payment acceptance remains a future release requirement, not a prerequisite
for working locally.

See [the current local-only workflow](docs/LOCAL_ONLY_WORKFLOW.md) for the scope,
verification commands, deferred release requirements and cloud pause settings.
The [Windows development guide](docs/LOCAL_WINDOWS_DEVELOPMENT.md) remains the
reference for MongoDB, environment setup and admin provisioning; the current
local-only workflow supersedes its historical cloud-CI/merge policy statements.

From the repository root, after installing each application's locked dependencies:

```powershell
npm.cmd run setup:local
npm.cmd run verify:local:tests
npm.cmd run verify:local
```

`verify:local:tests` runs policy, local tooling, API, storefront and release-guard
tests. `verify:local` also builds both Next.js applications locally; it does not
deploy them. Database-dependent tests report skips unless an isolated test
replica set is explicitly configured. A local pass is not production certification.

With the local development MongoDB running, use `npm.cmd run dev:local`.
In another terminal use `npm.cmd run smoke:local` for read-only connectivity and
access-denial checks, or `npm.cmd run doctor:local` for startup diagnostics.
On macOS/Linux use `npm` in place of `npm.cmd`.

`setup:local` creates missing local environment files without overwriting existing
ones. Keep payments disabled and credentials out of Git. No staging, Railway,
Vercel or real Stripe credentials are needed for ordinary local verification.

For the first local administrator, follow the password-prompted
`API/scripts/bootstrap-local-admin.js` procedure in the Windows guide.
No default administrator password is bundled.
