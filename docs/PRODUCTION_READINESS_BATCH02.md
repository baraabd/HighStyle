# HighStyle connected lifecycle integration — batch 02

## Scope
This change preserves the original Next.js storefront, Next.js administration/merchant portal, Express/GraphQL API, MongoDB transactions, separate lockfiles and protected-release gates. It does not create a separate representative application or authorize production/live payment activation.

## Implemented
- Separate HttpOnly staff/customer session cookies, explicitly selected by each application transport and verified against JWTs and live database records. Legacy bearer/API sessions remain supported; ambiguous cookies do not grant identity.
- Server-verified current-customer and staff session boundaries, cache cleanup on staff login/logout and refreshed permission navigation.
- Company-scoped physical/digital product lists and editor reads, server pagination/status/counts, and public visibility restricted to published products.
- Product image staging preserves existing files until a successful version-checked database save; failed new uploads/saves roll back new files. Cleanup failures are reported without falsely undoing a committed product mutation.
- Price/discount constraints, correct controlled stock quantity in the editor, numeric discount validation, duplicate-submit lock and removal of the invalid post-create detail refetch.
- Legacy incompatible catalog/product templates now use the canonical connected pages; public URLs remain. Template-specific layouts, fake currency APIs and nonexistent blog/Instagram operations are not presented as implemented integrations. Blog/gallery components only display explicitly supplied content.
- Automated scan of every static gql document under both application source trees against the executable schema; no allowlist of invalid operations.

## Reproducible verification
- API suite: `RUN_DB_TESTS=true MONGODB_TEST_URI=mongodb://127.0.0.1:27017/highstyle_ci?replicaSet=rs0 npm test --prefix API` on a disposable MongoDB rs0.
- Release guard suite: `node --test scripts/release/test/*.test.mjs`.
- Storefront pure tests: `npm test --prefix frontend`.
- Connected browser workflow starts the three original applications and an isolated leased database. It exercises staff login, product editing, customer registration/login, public product and cart synchronization, session coexistence/recovery/logout, and Arabic mobile rendering. Payments are disabled in this browser test.
- The new HTTP lifecycle scenario uses actual HTTP GraphQL authorization, MongoDB transactions and signed webhook verification; only Stripe network transport and email transport are fakes. It covers draft/publication, tenant isolation, server repricing, repeated checkout, signed payment/replay, receipt outbox, sequential fulfillment, refund without automatic physical restocking, cancellation and logout.

Local authoring verification before committing: 80 GraphQL documents validated; API 133 passed, zero failed, one existing GitHub-only demo test skipped; release guards 46 passed; storefront pure tests 15 passed. The root local suite could not complete its React runtime test without the admin dependency installation. CI results for the committed tree, including actual browser execution, must be checked separately; these local results are not a production certificate.

## Release blockers remain
No hosted test Stripe purchase/automatic webhook/refund/receipt acceptance, production-target identity, environment secrets/protection, independent review, backup restoration or production rollback exercise is certified here. The repository's existing fail-closed release gates remain unchanged. No general assertion that every legacy module or representative/native/digital-delivery function is complete is warranted. Keep the integration PR draft until required acceptance evidence is obtained. Never seed the test accounts or products into hosted production.
