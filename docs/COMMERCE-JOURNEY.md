# HighStyle Commerce — funnel, consent and reminders

## Architecture
- Storefront uses an original, responsive four-stage checkout progress UI with existing server-pricing and Stripe-hosted checkout. Card details never pass through the HighStyle browser or API.
- API `recordCheckoutStep` records only five allowed stages for authenticated customers who have opted in. Daily deduplication and a 90-day TTL prevent unbounded behavioral histories.
- `checkoutFunnel` is available only to configured **platform administrators**. It returns stage customer counts and independent provider-confirmed paid order counts; it never exposes email, address, visitor fingerprints or browsing identity to the dashboard.
- Preferences are opt-in, off by default, can be changed in the account page and in the delivery step. Disabling analytics deletes the customer's saved journey events.

## Optional email reminders
- `CART_REMINDERS_ENABLED=false` by default. An operator must enable it intentionally after acceptance and verified email configuration.
- Eligible customer: explicitly consented, cart with at least one product inactive for >=24 hours, no newer pending/paid/reserved order; at most one reminder in 7 days.
- Staging safeguard: only `@example.invalid` recipients are eligible even if operator enables reminders; Mailpit can capture test messages. Never email real addresses from staging.
- Atomic DB lease guards parallel dispatchers. Unsubscribe link is HMAC-signed and expires after 30 days. GET is inert (safe for email scanners); POST disables reminders. Supports list unsubscribe headers for compatible mail clients.
- Required environment values: `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `FRONTEND_URL`, `REMINDER_PUBLIC_ORIGIN` (exact HTTPS API origin) and a 32+ character `REMINDER_UNSUBSCRIBE_SECRET` stored **only in the Railway secrets manager**. No values should be copied to GitHub source.
- No SMTP dispatch or reminders are activated by merging code to `develop`. Production marketing messages require a separate authorization and legal/compliance review.

## Engineering acceptance
- `npm test --prefix API` including reminder token/eligibility/default-off negative tests.
- `node --test frontend/test/*.test.mjs`, storefront/admin production builds and six GitHub security/build jobs.
- Keep production deployment and real Stripe payments separately gated. UI reference screenshots inform layout patterns only; brand, copyrighted images and website code are not copied.

## Retention index verification
On every API startup, `ensureCheckoutJourneyIndexes()` explicitly creates and inspects MongoDB indexes before accepting traffic: the `expiresAt` single-field TTL with `expireAfterSeconds:0`, and the unique `customer/stage/day` index. Deployment fails closed if either is missing. A CI MongoDB replica-set test uses an isolated localhost database with `autoIndex:false`, verifies duplicate-key rejection and idempotent index initialization, and destroys its test database. MongoDB TTL deletion is asynchronous and is not an instantaneous erasure guarantee; voluntary opt-out uses explicit record deletion.
