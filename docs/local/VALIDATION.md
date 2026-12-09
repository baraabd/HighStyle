# Validation — local-first source checkpoint

Date: 2026-12-09. Baseline: HighStyle PR #19 head
`00758cff87b4149d2a46c51d7b21f07ac4a10eb0`.

## Executed in this authoring environment

- Node.js actually available: 22.16.0 (NOT the requested target Node 24.21.0).
- Dependency-free Node domain and local policy tests: see `validation-results.json`.
- TypeScript/TSX syntax parsing/transpile diagnostics only: see the same report. This does NOT
  resolve package types, execute decorators or validate Prisma-generated types.
- Original `API/app.js` content matched Git blob
  `e854fcefc4117f2c231215614d441e36c655b18d` before adding the single read-only bridge mount.
- Source/archive checksums are generated independently; inspect the manifest before applying.

## Not executed here — required locally

- `pnpm install`, exact dependency resolution, `pnpm-lock.yaml` creation and security audit.
- Prisma validate/generate/migration deploy against PostgreSQL; Nest dependency injection/startup.
- Full TypeScript typecheck, Vite builds, original Next.js builds and original MongoDB suites.
- Docker Compose startup, native image builds, PostgreSQL/Redis/S3/Mailpit acceptance.
- Jest/Supertest integration and concurrency, Playwright/axe/mobile runtime assertions.
- Live legacy-session exchange, product publication and reconciliation against a running HighStyle.
- Real OpenAI/WhatsApp/SMTP providers, payment gateway, recovery/load/security review.

Reason: local container has no Docker and public GitHub/npm network/DNS access failed.
The GitHub connector can inspect/write repository resources but does not execute this code.
No Vercel/Railway paid environment or build was used as a substitute.

## Known limitations and release blockers

1. No reviewed pnpm lockfile yet. Docker release builds intentionally refuse to run without one.
2. New companion catalog has demonstration seed products; the legacy catalog remains authoritative.
3. Per-variant checkout, full merchant onboarding/teams, synthetic image generation and logistics
   are pending; see `SPRINT_STATUS.md` for precise scope.
4. MinIO community source and mc are archived; local builds are pinned but unexecuted. Review
   licensing/patch maintenance and select a supported S3 implementation before production.
5. Financial balance operations are local simulation only and are blocked in production.
6. Multi-provider delivery is at-least-once; clients must deduplicate event IDs. Email delivery is
   not exactly-once. No secrets or measurement payloads should be logged.
7. Some Playwright scenarios use mocked API responses. They do not prove full end-to-end payment,
   merchant onboarding or cloud deployment acceptance.
8. Vercel branch configs disable future Git deployments for this branch. Existing subscriptions,
   domains, stored volumes and deployments were not cancelled or deleted by this work.

## Upstream references used for implementation decisions

- Vercel Git configuration: https://vercel.com/docs/project-configuration/git-configuration
- OpenAI structured outputs: https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat
- MinIO source distribution: https://github.com/minio/minio/blob/master/README.md
- MinIO releases: https://github.com/minio/minio/releases
- MinIO mc releases: https://github.com/minio/mc/releases

These references are technical context, not evidence that package installation or deployment passed.
