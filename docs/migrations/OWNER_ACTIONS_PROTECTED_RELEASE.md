# HighStyle protected release — owner-only administrative actions

> Last verified 2026-12-04. This is an administrative checklist, not proof that settings have been applied. Do not copy secret values into source, CI logs, issues or ChatGPT.

## Repository authority
- Target repository: `baraabd/HighStyle`, repo ID `1480482443`.
- Branch `main` was observed `protected=false`. The current GitHub connector can inspect code but cannot modify branch protection or protected environment secrets via its available actions (protection read returned HTTP 403).
- Open [repository branch settings](https://github.com/baraabd/HighStyle/settings/branches) as a repository administrator. Configure branch protection / ruleset for exact `main`: require at least one independent approving review, dismiss stale reviews, require up-to-date status checks, and enforce for administrators.
- Required status check names: `API security, HTTP and MongoDB transactions`, `Build frontend`, `Build backend`, `Dependency security API`, `Dependency security frontend`, `Dependency security backend`, and `Hosted purchase acceptance gate`. Do **not** substitute a skipped acceptance job with a green check. Ensure at least one eligible reviewer exists before requiring review.

## Environments and secret inputs
Configure [GitHub environments](https://github.com/baraabd/HighStyle/settings/environments), named exact `staging` and `production`, with required independent reviewers and no self-approval. Restrict production branches to exact `main`; staging to exact `main` and `migration/highstyle-staging-20261202`. Do not permit wildcard branch policies.
- Staging protected secrets: `RELEASE_GUARD_TOKEN` (Administration **read** + Actions read + Contents read, repository-scoped), `STAGING_STRIPE_SECRET_KEY` (new rotated test-only key), `STAGING_STRIPE_WEBHOOK_SECRET` (signing key issued by the **test-mode** webhook endpoint), `STAGING_MONGODB_URI` (isolated test database with private access), `STAGING_VERCEL_AUTOMATION_BYPASS_SECRET` only if applicable, and `STAGING_SMTP_API_TOKEN` only if using an authenticated receipt gateway.
- Staging variables: `STAGING_API_ORIGIN`, `STAGING_STOREFRONT_ORIGIN`, `STAGING_SMTP_API_ORIGIN`, and repository `HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED=true` only once prerequisites are ready.
- Railway `highstyle-staging/staging/highstyle-api`: add `STRIPE_WEBHOOK_SECRET` for the *same* Stripe test-mode destination `https://highstyle-api-staging.up.railway.app/webhook`. As observed in the latest read-only audit, this variable was absent. Keep `STRIPE_MODE=test` and `PAYMENTS_ENABLED=false` until the controlled end-to-end test has begun under an approved test-mode setup.
- Production protected secrets/variables: populate the entries documented in [PROTECTED_CD.md](../PROTECTED_CD.md), including exact Railway production project/environment/service IDs, Vercel production project IDs and scoped provider tokens. Provision isolated production storage, database and SMTP; do not repoint production to staging resources.

## Exact-source purchase acceptance
Connect **Stripe test/sandbox** account access (the currently connected Stripe account advertises live mode only). From the protected staging runner prove signed automatic provider webhook delivery, duplicate handling, cancellation, concurrent holds, refunds, receipt and storefront browser tests. Maintain append-only financial records. The owner must use protected direct secret-entry flows; do not paste keys in discussions.

Only after current acceptance passes on the exact reviewed tree: review and merge [migration PR #1](https://github.com/baraabd/HighStyle/pull/1), rerun all required checks on new `main`, and invoke the existing protected production-release workflow with payments disabled. Enable live payment separately only with explicit authorization and a live-mode acceptance plan.

## Legacy original 55 commits
The source's exact 55 commits were verified and archived in [GitHub Actions run 47286713821](https://github.com/baraabd/HighStyle/actions/runs/47286713821) as a Git Bundle (SHA256 `795398ad7d313beff78f550b13c7889024c65eb22976880cdc5d5b89f40699c9`). The GitHub Actions App could not push these historical commits under a branch because they include GitHub workflow files and its credential lacks Workflows permission. An owner with a workflow-authorized GitHub credential can import the bundle and push `history/smartuiab-original-pr1` after inspecting it; never force-push `main`.
