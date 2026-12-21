# HighStyle

HighStyle contains the storefront (`frontend`), Next.js administration app
(`backend`), and GraphQL/MongoDB API (`API`).

## Current mode: local development and testing

For the optional CJ European catalog, Stripe test checkout, fulfillment workers,
and Slack confirmations, follow the [Arabic sandbox guide](docs/CJ_SANDBOX_AR.md).
The regular local launcher keeps this integration disabled.

Automatic CI/CD is paused. All six retained GitHub workflows require manual
dispatch; none run on pushes or pull requests in this development source.
Do not dispatch cloud workflows or publish to Vercel/Railway during this phase.

The integrated S01–S10 changes build on `refactor/strict-typescript-commerce` at `da1076c`.
That baseline extends `feat/gulf-commerce` at `aaf9087`. Read the
[Arabic audit, configuration and acceptance guide](docs/commerce/GULF_COMMERCE_AR.md)
before enabling the optional modules. This branch builds on the commerce contracts
from PR #32 at `681101a`. The two Next.js apps now use React 19 and the
admin theme uses the Sass module system. Install without peer overrides.
Run `npm run test:isolated -- all` for the integrated local gate after installing the locked dependencies and setting up the test binaries in the local workflow below.
Hosted payment acceptance remains a future release requirement, not a prerequisite
for working locally.

See [the current local-only workflow](docs/LOCAL_ONLY_WORKFLOW.md) for the scope,
verification commands, deferred release requirements and cloud pause settings.
The [Windows development guide](docs/LOCAL_WINDOWS_DEVELOPMENT.md) remains the
reference for MongoDB, environment setup and admin provisioning; the current
local-only workflow supersedes its historical cloud-CI/merge policy statements.

Use Node.js 26.15.1 LTS and npm 12.2.3. Install all four lockfiles
from the repository root. The root package supplies TypeScript and the local
browser driver.

```powershell
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --prefix frontend
npm.cmd ci --prefix backend
npm.cmd run setup:local
npm.cmd run verify:local
```

The full check starts with `npm.cmd run typecheck`, which validates the source
policy, root scripts, API, storefront and admin.
`verify:local:tests` runs policy, local tooling, API, storefront and release-guard
tests. The API test hooks compile TypeScript into `API/dist`. The full
`verify:local` also runs the admin suite and builds both Next.js applications locally.
Use `npm.cmd run test:graphql --prefix API` for focused schema and client checks.
Database-dependent tests report skips unless an isolated test replica set is
explicitly configured. A local pass is not production certification.

With the local development MongoDB running, use `npm.cmd run dev:local`.
In another terminal use `npm.cmd run smoke:local` for read-only connectivity and
access-denial checks, or `npm.cmd run doctor:local` for startup diagnostics.
On macOS/Linux use `npm` in place of `npm.cmd`.

`setup:local` creates missing local environment files without overwriting existing
ones. Keep payments disabled and credentials out of Git. No staging, Railway,
Vercel or real Stripe credentials are needed for ordinary local verification.

For the first local administrator, follow the password-prompted
procedure in the Windows guide. Build `API/scripts/bootstrap-local-admin.ts`
with `npm.cmd run build:api` before piping the local credentials to
`node .\API\dist\scripts\bootstrap-local-admin.js`.
No default administrator password is bundled.
