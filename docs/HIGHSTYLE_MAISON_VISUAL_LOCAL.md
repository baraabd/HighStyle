# HighStyle — Maison visual identity + Merchant Portal (local only)

## Scope (2026-12-09)

The correction is based on the actual migration tree `a4538e66983212f38d40e8bede77b87a19044b89` (PR #17), not the separate Concierge workspaces from #28. The original storefront `frontend/`, administration `backend/`, and GraphQL/Express/MongoDB `API/` remain the only runtime stack. The previous `apps/` and `packages/` Vite/Nest/Prisma overlay is NOT needed for this correction. No migration of customers, payment, checkout, inventory, order lifecycle, or database is introduced. No dependency change, separate merchant login, or cloud runtime.

## Merchant workspace

- `/ar/merchant` and `/en/merchant` inside the existing authenticated Next.js administration. Existing `/merchant-studio` also points to the workspace.
- Navigation entry in original storefront (when a safe admin origin is configured; localhost in dev), administration header and Products sidebar.
- Real company-scoped GraphQL catalog, paginated and searchable. Existing company staff identity and Products permissions are required. No fabricated analytics; available counts for current page are explicitly labelled.
- Use existing add/edit product routes. `?mode=ai` is an optional UI on the existing Add Product form; normal form and existing create/update mutations unchanged.
- AI accepts merchant notes and optional product image; review suggested title, description, colors, tags, SEO; explicit copy into original form, then complete manual price, category, stock, SKU, sizes and save. No automatic publication, synthetic product images, brand authenticity certification, or separate vendor authentication. Existing vendor records are not a login mechanism; provision an authorized company staff account under current HighStyle rules.

## Windows / PowerShell

For the current TypeScript branch use Node.js 22.16 through 24 (`>=22.16 <25`).
These commands install the root tools and each application from their lockfiles.
The dated scope and validation notes refer to the original Maison correction.

Preserve the previous checkout and all database volumes. Do not copy its `node_modules`, `.next`, Vite outputs, or unreviewed .env files into the new checkout.

```powershell
cd C:\HighStyleApp
git clone --branch refactor/strict-typescript-commerce --single-branch https://github.com/baraabd/HighStyle.git HighStyle-Maison
cd HighStyle-Maison
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --legacy-peer-deps --prefix backend
npm.cmd ci --legacy-peer-deps --prefix frontend
npm.cmd run setup:local
npm.cmd run typecheck
```

Start the existing local MongoDB container, if it is stopped. Do not recreate it or reinitialize an existing replica set. See `docs/LOCAL_WINDOWS_DEVELOPMENT.md`. The user may already be using port 27018; if so set only the `MONGODB_ATLAS` entry in `API/.env` to `mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0`. Preserve the existing accounts; no default password. If this is an empty local database, follow the existing safe first-admin bootstrap in the Windows guide. Do not use a production database.

Identify port conflicts before running any app:
```powershell
Get-NetTCPConnection -State Listen -LocalPort 2024,3000,3001,5173,5174,4100 -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess
```
For a PID you recognize, inspect it with `Get-Process -Id <PID>`. Stop your own prior dev terminal using Ctrl+C. Do not blindly kill other processes.

```powershell
npm.cmd run check:local-start
npm.cmd run dev:local
```

The pre-script builds the API into `API/dist`. The launcher validates the documented loopback database, local API configuration, disabled payments and free ports. It starts only the original API (2024), storefront (3000), admin (3001). The browser links are printed after API readiness and page HTML checks. This is not a full browser hydration or authenticated acceptance check.

| Application | URL |
|---|---|
| Storefront | http://localhost:3000/ar |
| Administration login | http://localhost:3001/auth/login |
| Merchant portal (sign in first) | http://localhost:3001/ar/merchant |
| AI-assisted product form (requires Add Products) | http://localhost:3001/ar/products/physical/add-product?mode=ai |
| Existing GraphQL health | http://localhost:2024/health/ready |

In a second terminal, run `npm.cmd run smoke:local` and `npm.cmd run doctor:local`.
Stop the development servers before reusing their build directories. Run the
following checks from the repository root.

```powershell
npm.cmd run build:api
if ($LASTEXITCODE -ne 0) { throw "API build failed." }
node --test API/dist/test/maison-ai.test.js
npm.cmd run verify:local
```

Existing DB integration tests must use an isolated loopback `highstyle_ci` database, not the development or production catalog. If the normal local unit suite reports skipped integration tests, it does not prove MongoDB acceptance. See [the local test profile](LOCAL_ONLY_WORKFLOW.md) for the disposable replica-set setup.

## AI opt-in and cost controls

Default: manual creation works and AI is off. In the **local server file** `API/.env` (never commit, never paste key into a chat), optionally set:
```dotenv
MAISON_PRODUCT_AI_ENABLED=true
MAISON_PRODUCT_AI_MODEL=gpt-4o-mini
OPENAI_API_KEY=your-own-key
```
Restart the API. An explicit consent checkbox must be selected for each generation. The browser sends a resized/re-encoded product image, bounded server upload and type checks apply. The authenticated server uses a fixed OpenAI HTTPS endpoint, timeout, schema validation, per-process hourly limits (6/user, 24/company, 60 total), two concurrent requests. Never send customer images or private data. This may incur API usage charges; API model access and real provider execution are unverified. A failure never publishes a product. Keep off unless ready to use the provider.

## Validation / boundaries (2026-12-09)

- Six dependency-free mocked AI tests and four local launcher tests executed successfully in the authoring environment; matching Git blob SHA for each tested file.
- Added real GraphQL authorization and isolated MongoDB integration regression tests. Those, dependency installation, production build and actual browser/database acceptance are not executed in this environment (no npm/GitHub network in the local container and no Docker). Run locally before merge.
- Automatic Vercel Git deployment disabled in root and both Next.js app directories; no Vercel/Railway operations performed. Existing provider connections/subscriptions and deployments are not canceled by this code. Do not merge this branch into a cloud-tracked branch without confirming provider settings.
- No `main` merge and no live payments. Existing migration release gates remain unchanged.
