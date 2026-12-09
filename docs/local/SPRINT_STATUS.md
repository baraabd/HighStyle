# Ten-sprint implementation matrix — local-first checkpoint

Baseline: `00758cff87b4149d2a46c51d7b21f07ac4a10eb0` (PR #19). This matrix replaces
hosted-staging prerequisites for development with local gates; it does not waive release gates.

| Sprint | Source now present | Still required before acceptance |
|---|---|---|
| 01 Architecture/local operation | Additive pnpm/Turbo workspaces; old npm apps remain; local environment generator, doctor, Docker and no-auto-deploy configs | Install exact dependencies, review generated lockfile, run Windows/Linux startup and stop/restart |
| 02 Identity/tenancy | Legacy read-only identity projection; permission-checked merchant; local OTP, JWT, refresh CAS, logout/session checks | Full negative role/tenant matrix against both live local APIs; company transfer and disabled-account regression |
| 03 Product contracts | Zod fulfillment/gender/category/requests; Prisma new tables; bridge catalog query | Legacy catalog metadata/variant migration is NOT implemented; no duplicate source-of-truth claim |
| 04 Merchant workspace | Arabic/English draft wizard, existing staff connection, company-scoped drafts, review/publish through legacy mutation | Public vendor onboarding, invitations, per-store teams and end-to-end live legacy publication proof |
| 05 Media | Private owned presigned uploads, magic/size/pixel validation, WebP/metadata sanitization, temp lifecycle | Run actual S3/MinIO browser upload/cleanup, malware-scanning policy, storage failure/backup tests |
| 06 AI | Rules default; opt-in structured OpenAI image/text intake; rate quota; human draft review and version checks | No paid AI call executed; tenant cost budgets, real provider smoke, prompt/security evaluation; synthetic multi-angle generation NOT implemented |
| 07 Fulfillment | Private requests, sharing consent, provider opportunity/assignment API, quotes, accept, local deposit state machine | Per-variant atomic stock/checkout migration, carrier integration and sourcing procurement NOT implemented |
| 08 Admin/finance | Local simulation ledger/holds, disputes/QC, fenced transactional outbox and oversight UI | This is NOT a regulated escrow/payment gateway; real provider checkout/webhook/refund/receipt acceptance required separately |
| 09 UX/messaging | Editorial Vite companion UIs; bilingual merchant; Arabic concierge; reduced motion; realtime Redis adapter; mail/WhatsApp adapters | Full English concierge/admin translation, real mobile/a11y/browser tests, WhatsApp approved-provider delivery; no universal shipping promise |
| 10 Release | Manual self-hosted CI, release Docker candidate, health/metrics, guarded isolated local acceptance runner | Lockfile/audit, dependency-supported MinIO alternative, TLS/secrets, load/backup restore, monitoring, independent review and protected merge |

## Implemented code is not an acceptance certificate

Node-only tests exercise domain primitives and static policy contracts. NestJS, Prisma, real
PostgreSQL/Redis/S3, Playwright and production Docker have not been executed in the authoring
environment. Do not mark the ten sprints closed or the product production-ready from this file.

## Source preservation

No mass conversion of HighStyle to Vite/Nest/PostgreSQL. Existing Next.js/GraphQL/MongoDB
paths, npm lockfiles and checkout logic remain authoritative. The only modified legacy API
file mounts a new read-only session projection. Existing content/upload authorization is reused.

## Review and merge

Use a feature branch based on PR #19; do not overwrite main or force-push any existing branch.
Keep the work Draft until the same exact tree passes local installation, typecheck, tests, builds,
tenant-security review and recoverability checks. No cloud deployment is needed for local review.
Production promotion is a separate explicit decision; live finance remains disabled.
