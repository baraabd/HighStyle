# HighStyle

This repository contains the HighStyle storefront (`frontend`), Next.js
administration app (`backend`), and GraphQL/MongoDB API (`API`). Each application
has its own `package.json` and installation requirements.

**Windows / VS Code local development:** See
[`docs/LOCAL_WINDOWS_DEVELOPMENT.md`](docs/LOCAL_WINDOWS_DEVELOPMENT.md) for the
correct branch, locked installations, isolated MongoDB, environment setup and
commands to start all three servers. Once the API, store, and admin are running,\nuse `npm run smoke:local` for read-only GraphQL proxy and access-denial checks.

The actively validated development source lives on
`migration/highstyle-staging-20261202`. The `main` branch is an older snapshot.
The migration pull request remains **draft** pending hosted payment acceptance,
independent review and protected release readiness. Do not enable live payments
or merge the migration to `main` on the strength of local boot checks alone.

For a stale Windows login/error log, after fetching the development branch and starting the services run `npm run doctor:local` to check Git revision, installed toast dependency and API readiness without exposing secrets.
