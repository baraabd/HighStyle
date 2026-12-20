# Storefront cart

The enhanced storefront keeps the existing checkout and payment gates. Its same-origin routes under `/api/storefront/cart` authenticate the storefront cookie and verify that the expected customer still owns this session. The standard GraphQL cart and Gulf checkout remain available.

## Public offers

Set `HIGHSTYLE_AUTOMATIC_COUPONS` in the API environment to a comma-separated list of up to 100 public coupon codes that may be shown to every eligible customer, then restart the API. For example, `HIGHSTYLE_AUTOMATIC_COUPONS=SPRING10,WEEKEND` enables two existing codes. The default list is empty to keep private codes private. No coupon is created by the feature. Remove the setting to stop new automatic redemptions.

The best single eligible discount wins. Ties use lexical code order. This cart charges in USD without a separate freight line. Free shipping alone therefore has no monetary effect. A product restriction requires every line to qualify. The service checks the active time window, spend bounds, quantity, usage caps and payment minimum. Open reservations and committed orders both count. Released reservations no longer count. The payment transaction rechecks the quote and serializes claims on the selected coupon. A changed price, product, offer or cart revision requires a new review. Original unit amounts and net line totals are retained for audit.

## Delivery and offline use

Local physical products are grouped by their catalog company. Group zero denotes digital delivery. The cart has no independent warehouse or carrier tariff source. Grouping adds no freight fee, and individual parcels can arrive separately. The Gulf path retains its own supplier and shipping rules.

With a signed-in cart already open, quantity and removal edits survive connectivity loss. A per-customer draft contains cart and line IDs, the base revision and intended quantities. It never contains a password, token, address or payment method. Browser storage failures show a warning and keep changes in memory. Loading a new authenticated session, adding products and checking out require a connection. With drafts pending or prices unavailable the checkout button stays disabled.

The active cart view listens for changes using a bounded server wait backed by one MongoDB change stream per API process. No cart contents travel over the notification channel. The browser reloads an authenticated snapshot after changes, visibility restoration, reconnect and a 20-second fallback interval. Invisible tabs suspend requests. Changes that conflict with an updated server revision are never applied automatically.

## Check locally

- Run `npm run test:store` and `npm run test:api`. The cart transaction test also requires the repository's isolated replica-set runner and `RUN_DB_TESTS=true`.
- Open the cart as the same customer in two browsers. Change a quantity and verify that the second cart refreshes. Go offline, remove a line and reconnect. Repeat while the second device has edited the cart and verify the conflict message.
- Check mixed merchant and digital products in Arabic and English with keyboard navigation. Verify that local edits cannot start a payment. Use only the isolated fake Stripe test for discount settlement.
- Confirm that the control cohort still uses GraphQL and that disabling the experiment never activates checkout or changes payment credentials.
