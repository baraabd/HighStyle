# HighStyle protected release — owner-only administrative actions

> Last verified 2026-12-12 for PR state, CI results and main protection. Secret values and hosted provider configuration were not re-read. This is an administrative checklist, not proof that settings have been applied. Do not copy secret values into source, CI logs, issues or ChatGPT.

## Repository authority
- Target repository: `baraabd/HighStyle`, repo ID `1480482443`.
- Branch `main` was observed `protected=false`. The current GitHub connector can inspect code but cannot modify branch protection or protected environment secrets via its available actions (protection read returned HTTP 403).
- Open [repository branch settings](https://github.com/baraabd/HighStyle/settings/branches) as a repository administrator. Configure branch protection / ruleset for exact `main`: require at least one independent approving review, dismiss stale reviews, require approval of the most recent reviewable push (`require_last_push_approval=true`), require up-to-date status checks, enforce for administrators, require resolved conversations, and disable force pushes and branch deletion. Leave review-bypass users, teams and apps empty. These settings must satisfy `scripts/release/main-protection.mjs`; enabling only basic branch protection is insufficient.
- Required status check names: `API security, HTTP and MongoDB transactions`, `Build frontend`, `Build backend`, `Dependency security API`, `Dependency security frontend`, `Dependency security backend`, `Hosted purchase acceptance gate`, and `Connected storefront admin and API browser journeys`. Do **not** substitute a skipped acceptance job with a green check. Ensure at least one eligible reviewer exists before requiring review.

## Environments and secret inputs
Configure [GitHub environments](https://github.com/baraabd/HighStyle/settings/environments), named exact `staging` and `production`, with required independent reviewers and no self-approval. Restrict production branches to exact `main`; staging to exact `main` and `migration/highstyle-staging-20261202`. Do not permit wildcard branch policies.
- Staging protected secrets: `RELEASE_GUARD_TOKEN` (Administration **read** + Actions read + Contents read, repository-scoped), `STAGING_STRIPE_SECRET_KEY` (new rotated test-only key), `STAGING_STRIPE_WEBHOOK_SECRET` (signing key issued by the **test-mode** webhook endpoint), `STAGING_MONGODB_URI` (isolated test database with private access), `STAGING_VERCEL_AUTOMATION_BYPASS_SECRET` only if applicable, and `STAGING_SMTP_API_TOKEN` only if using an authenticated receipt gateway.
- Staging variables: `STAGING_API_ORIGIN`, `STAGING_STOREFRONT_ORIGIN`, `STAGING_SMTP_API_ORIGIN`, and repository `HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED=true` only once prerequisites are ready.
- Railway `highstyle-staging/staging/highstyle-api`: add `STRIPE_WEBHOOK_SECRET` for the *same* Stripe test-mode destination `https://highstyle-api-staging.up.railway.app/webhook`. This variable was absent in the 2026-12-04 audit; its present value or presence was not checked during the 2026-12-12 PR verification. Keep `STRIPE_MODE=test` and `PAYMENTS_ENABLED=false` until the controlled end-to-end test has begun under an approved test-mode setup.
- Production protected secrets/variables: populate the entries documented in [PROTECTED_CD.md](../PROTECTED_CD.md), including exact Railway production project/environment/service IDs, Vercel production project IDs and scoped provider tokens. Provision isolated production storage, database and SMTP; do not repoint production to staging resources.

## Exact-source purchase acceptance
Connect **Stripe test/sandbox** account access (the Stripe connection inspected on 2026-12-04 advertised live mode only; verify the current connection rather than assuming it supports test mode). From the protected staging runner prove signed automatic provider webhook delivery, duplicate handling, cancellation, concurrent holds, refunds, receipt and storefront browser tests. Maintain append-only financial records. The owner must use protected direct secret-entry flows; do not paste keys in discussions.

Only after current acceptance passes on the exact reviewed tree: review and merge [migration PR #1](https://github.com/baraabd/HighStyle/pull/1), rerun all required checks on new `main`, and invoke the existing protected production-release workflow with payments disabled. Enable live payment separately only with explicit authorization and a live-mode acceptance plan.

## Repair the skipped hosted-acceptance job before merging

On 2026-12-12, PR #1 was conflict-free but still a draft. At source commit `dd04b97d72d33cd90f4b42e8e83794c560c7d2b9`, run `48884951768` failed because `Verify hosted test checkout and browsers` was **skipped** and the gate received `ACCEPTANCE_RESULT=skipped`, `ACCEPTANCE_MODE=full`. This is not a failed checkout or a merge conflict: no hosted checkout ran in that attempt.

1. Complete and independently approve the protected `staging` configuration above. Never paste secret values into a PR or chat.
2. Set `HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED=true` as a **repository Actions variable**, not only as a staging environment variable. The job-level `if` must be able to read it before the environment is entered. Enable it only once the protected credentials and isolated deployed source are ready.
3. Re-run **all jobs** in the hosted-acceptance push run for the current PR head. Re-running only `Hosted purchase acceptance gate` does not execute its previously skipped prerequisite. A manual full-mode dispatch may also be used when the workflow is available for dispatch.
4. Check that the acceptance job actually executed, its source SHA matches the reviewed deployment, the full provider evidence was uploaded, and the gate succeeded. Browser-only smoke is not an alternative to purchase acceptance.
5. Obtain the required independent review, mark the PR ready and merge only after every required check succeeds on the current head. Re-read the head SHA immediately before merging; do not force-push or disable the failing check.

The connected GitHub integration returned HTTP 403 for `branches/main/protection` during this verification. Its available actions do not expose writes for protected environments, repository variables or secrets. Those administrative steps require an appropriately authorized owner interface. This checklist is not proof that they were performed.

## Legacy original 55 commits
The source's exact 55 commits were verified and archived in [GitHub Actions run 47286713821](https://github.com/baraabd/HighStyle/actions/runs/47286713821) as a Git Bundle (SHA256 `795398ad7d313beff78f550b13c7889024c65eb22976880cdc5d5b89f40699c9`). The GitHub Actions App could not push these historical commits under a branch because they include GitHub workflow files and its credential lacks Workflows permission. An owner with a workflow-authorized GitHub credential can import the bundle and push `history/smartuiab-original-pr1` after inspecting it; never force-push `main`.
