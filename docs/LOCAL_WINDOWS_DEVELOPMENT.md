# HighStyle — local Windows development (API, storefront, admin)

This guide applies to the **validated development source** on branch
`migration/highstyle-staging-20261202` of `baraabd/HighStyle`, **not** to the old
`main` snapshot. The migration pull request remains a draft while hosted payment
acceptance, independent release approval and branch protection are incomplete.
Running locally does not authorize merging that pull request or enabling payments.

## 1. Check out the correct code in VS Code / PowerShell

From `C:\HighStyle`:

```powershell
git status                 # Save or stash any local changes before switching
git fetch origin --prune
git switch -c highstyle-staging --track origin/migration/highstyle-staging-20261202
```

If you have previously created `highstyle-staging`, instead run:

```powershell
git switch highstyle-staging
git pull --ff-only
```

Verify with `git branch --show-current` and `git log -1 --oneline`.
Do not use `git reset --hard`, `git clean -fd`, or overwrite your local secrets.

## 2. Prerequisites and clean dependency installation

- Windows with PowerShell, Git, VS Code, and Node.js **22.16+ (Node 22 or 24)**.
- npm matching your Node installation; `npm.cmd` avoids PowerShell `npm.ps1` policy errors.
- Docker Desktop for a *local-only* MongoDB replica set, or an already configured
  isolated development MongoDB instance. Never point development scripts at production.

Run from the root `C:\HighStyle`:

```powershell
node --version
npm.cmd --version
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd ci --legacy-peer-deps --prefix frontend
npm.cmd run test:local
```

The `--legacy-peer-deps` switches are **documented compatibility workarounds for
remaining peer metadata**, not a claim that the entire dependency graph is fixed.
The migration CI uses the same flags and has validated production web builds. Do
not use `--force` or `npm audit fix --force` as an installation shortcut.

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

Ensure Docker Desktop is running and local TCP port `27017` is free. If you have
an existing development replica set, configure `MONGODB_ATLAS` to use that instead.
To provision a fresh local container:

```powershell
docker run -d --name highstyle-dev-mongo -p 127.0.0.1:27017:27017 mongo:7 --replSet rs0 --bind_ip_all
# Run only once, after MongoDB starts responding:
docker exec highstyle-dev-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
# Confirm the local instance is primary:
docker exec highstyle-dev-mongo mongosh --quiet --eval 'db.hello().isWritablePrimary'
```

If the container already exists, use `docker start highstyle-dev-mongo` instead
of `docker run`; **do not** call `rs.initiate()` again. A port-in-use error means
another process owns `27017`: inspect it before stopping or replacing anything.
The container keeps a local development database; no production DB is touched.
For persistence across container recreation, create a named Docker volume and
mount it at `/data/db` **before** creating the initial container. Never remove an
existing volume while diagnosing a boot error.

## 5. Start three terminals in VS Code

All commands below are run from `C:\HighStyle`, in three **separate** terminals.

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

## 6. Confirm and troubleshoot

```powershell
npm.cmd test --prefix API
npm.cmd test --prefix frontend
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
```

The API tests may require a running local MongoDB replica set or their test
fixture settings. Run them **only** against an isolated test database; do not
run destructive database tests on a production or shared dataset. Existing CI
provides the isolated MongoDB test harness.

- `npm ci` shows `ERESOLVE`: confirm that you switched to `highstyle-staging` and
  used `--legacy-peer-deps` for **both** Next.js applications.
- `'next' is not recognized`: the installation failed; fix `npm ci` first.
- `EADDRINUSE`: another process owns the requested port; identify it before
  changing ports or stopping anything.
- GraphQL cannot connect: inspect `API/.env` locally, MongoDB health, and the
  configured replica-set name. Do not paste passwords or tokens into chat logs.
- A CORS error: access frontend using `localhost` (not mixed `127.0.0.1` hostnames),
  and inspect `CORS_ALLOWED_ORIGINS` in `API/.env`. Normal browser GraphQL requests
  should use `/api/graphql` rather than direct cross-origin calls.
- The root `Test-Path .env` returning `False` is expected; use `Test-Path API/.env`,
  `Test-Path backend/.env.local`, and `Test-Path frontend/.env.local`.

## Security and release notes

`main` is an older snapshot; the migration PR carries separate security fixes,
web builds, guarded payment flows and acceptance tests. It must remain unmerged
until the documented protected-release gates pass. This guide deliberately keeps
all Stripe payments off; it does not simulate or authorize payments. CI's six
security/build jobs and the hosted purchase acceptance gate are distinct.
