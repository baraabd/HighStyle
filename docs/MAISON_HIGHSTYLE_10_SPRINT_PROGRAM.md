# MAISON DAMAS × HighStyle — 10 engineering sprints (2027)

## Verified source baseline — 2026-12-09
- Repository: `baraabd/HighStyle`, real stack Next.js storefront + Next.js admin + Apollo GraphQL/Express + Mongoose/MongoDB.
- Open Draft PR #1: `migration/highstyle-staging-20261202` -> `main`; open Draft PR #17: `feature/highstyle-maison-editorial-20261209` -> migration branch. Never merge against stale `main`.
- Vercel source deployment inventories: storefront, merchant studio, photo AI and product wizard are single-file HTML demos. Admin/merchant previews include Vercel functions, but admin health explicitly reports `databaseConnected:false` and `mode:protected-live-ai-demo`.
- None of the preview URLs is an authentication, data ownership, Stripe or publication authority. All can be linked as design references only until integrated.
- Railway highstyle-staging currently has no active deployments; /health/ready returned 404 Application not found (2026-12-09). Do not claim hosted acceptance.

## Architecture and security invariants
1. Single HighStyle product/catalog/order source of truth; never publish from a standalone preview's localStorage or anonymous AI endpoint.
2. All merchant mutations are authenticated, permission-checked, company-scoped on the server and audited. Vendors do NOT inherit global Admin privileges.
3. No AI text or image is automatically published. Structured drafts require human verification of brands, fabric, authenticity, stock, price, descriptions and licensing.
4. Image imports use authenticated uploads, MIME sniffing, size limits, malware checks, ownership-linked media and metadata cleaning. Never arbitrary server-side URL fetching.
5. Inventory holds/payment records remain atomic, idempotent and server-priced. Existing checkout and release guards stay fail-closed.
6. Browser previews and staging are not production. Avoid exposing API credentials, JWTs, payment data, personal details or customer measurements to demo projects.
7. Every PR must have an exact base/head SHA, scope, threat model, tests, rollback instructions, and green same-tree CI. Any production release additionally requires independent review and protected environments.

## Sprint 01 — Inventory, architecture, reference hub
- Deliver: 6-project Vercel inventory, technical ownership matrix, 10-sprint program, safe non-SSO reference hub in the existing admin shell; map existing HighStyle catalog/auth/checkout endpoints.
- Acceptance: six HTTPS references labelled `reference-only`, no cross-app tokens or secrets, Arabic RTL mobile/a11y, CI/build.
- PR base: #17 design branch (not `main`).

## Sprint 02 — Identity, RBAC and tenancy
- Deliver: staff/admin/vendor capability matrix, explicit merchant scope, invite/disable workflow, revocable sessions and anti-CSRF. Validate company membership on every mutation and query, not just navigation.
- Acceptance: negative 401/403 matrix, no cross-company read/write, no role escalation, session invalidation, security tests.
- Rollback: disable merchant endpoints while leaving catalog checkout untouched.

## Sprint 03 — Unified catalog and contracts
- Deliver: typed versioned product input/output, catalog data adapters, READY_TO_SHIP/ON_DEMAND_IMPORT/BESPOKE_TAILORED classification, server-owned attributes and compatibility migration.
- Acceptance: no duplicate catalog records, accurate counts/pagination, existing product/checkout tests pass, backward-compatible GraphQL.

## Sprint 04 — Merchant workspace and onboarding
- Deliver: real merchant portal inside HighStyle with server-verified company affiliation, scoped dashboards and product list, submit/approve merchant onboarding, audit trail.
- Acceptance: confirmed tenant isolation, no public previews impersonating merchant, verified staff and admin UAT.
- Rollback: feature flag hides merchant dashboard while keeping existing staff workflows.

## Sprint 05 — Safe media ingest
- Deliver: S3/MinIO owned uploads, presigned PUT/GET, size/type/provenance validation, moderation and object lifecycle, rich image gallery.
- Acceptance: rejects SSRF, oversized/invalid/foreign files, no orphan public object exposure; test upload/cleanup on staging.

## Sprint 06 — AI product creation (draft-only)
- Deliver: `AiIntakeService` for descriptions/images; schema-validated Arabic/English titles, fabric suggestions, source disclaimers, review/edit drafts, AI quota/rate limits/cost logs. AI must never invent verified brand identity.
- Acceptance: authenticated merchant only, fail-closed without key, deterministic mocked tests, real test-key staging smoke, owner confirmation before publish.
- Rollback: `MAISON_AI_ENABLED=false`, preserve drafts.

## Sprint 07 — Inventory variants, fulfilment and sourcing
- Deliver: per-variant size/color inventory, atomic reservations, available/unavailable state machine, requests/quotes and tailor specifications; migrate aggregates without corrupting existing orders.
- Acceptance: parallel checkout under concurrency, oversell prevention, reversal/idempotency and rollback tests.

## Sprint 08 — Admin, payments and disputes
- Deliver: centralized audit/approval/moderation, trusted quotes, deposit/payment ledger, dispute workflow, notification outbox. No unlicensed claim of regulated escrow.
- Acceptance: RBAC, financial reconciliation, Stripe test checkout + signed webhook + refund + receipts, no skipped acceptance gate.
- Rollback: payment feature flag remains disabled until independent acceptance.

## Sprint 09 — Multichannel UX and operations
- Deliver: shared 2027 Arabic RTL design tokens across storefront/admin/merchant/studio, localization, responsive accessibility, search, WhatsApp/email and Socket.IO notifications.
- Acceptance: real-device mobile, WCAG AA with axe, full customer/merchant/admin E2E and reduced-motion verification.

## Sprint 10 — Staging hardening and protected release
- Deliver: restored isolated MongoDB/Railway staging, dedicated preview domains, protected CI/CD, backups and recovery drills, metrics/alerts, threat model, load tests, disaster rollback runbook.
- Acceptance: 100% required checks green on exact tree, independent reviewer, security audit, backup restore, test payment proof, hosted UAT. Deploy to production only after explicit go/no-go.
- NO-GO if: no active API, branch unprotected, unverified webhook/receipts, missing secrets, draft PR chain unresolved, or any payment/tenant-isolation failure.

## PR dependency and merge discipline
- Parent: PR #1 (migration) is Draft -> main.
- Design: PR #17 (Maison editorial) is Draft -> migration.
- New Sprint PRs are stacked onto reviewed feature work, each focused and testable; do not merge any into `main` before protected acceptance.
- Preferred order after acceptance: merge Sprint PRs (10 back to 01) into their immediate parent where applicable, then #17 into migration, then #1 into protected main. Re-run checks on each new head.
- For any new feature, a green static preview or passing local tests are **not** substitute for staging/production release proof.

