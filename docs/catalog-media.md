# Catalog previews and search

The storefront experience flag controls the extra search form and card controls. The original storefront search, product links and checkout remain available. On a device using data saver the photo button stays hidden. Speech requires a supported browser in a secure context and starts only on request. The browser may use its own speech service. The shopper can correct the transcript before submitting it.

## Product data

A physical product can carry seller estimates in the existing tags field. For example, `eta:SA:3` means an estimate of up to three days to Saudi Arabia. Use one tag per destination and a whole number from 1 to 90. The first valid tag for the selected country wins. Products without a matching estimate sort last. This value never creates a shipping quote. The demo catalog includes synthetic estimates for SA, AE and SE. The separate Gulf catalog uses the existing carrier quote for the specific item, destination and a quantity of one.

The public search field accepts optional `size:"M"` or `system:"Windows 11"`, `max:95.50` in discounted USD, and `fast:SA` for physical products. The server applies stock, exact size or platform and budget before counting, then ranks and paginates. Queries stay within the existing 120-character limit. Merchant searches remain literal. An explicit image search reorders the current page locally by color and spatial layout. It uses only the first readable cover of each result and three concurrent image loads at most. CORS-blocked images remain in the list after matches. Choosing the next page applies the same sample again. No external vision service receives a customer image.

## Local checks

With the experience enabled, try the Arabic and English shop pages with a keyboard. Choose a destination and fastest delivery, enter a budget and size, then apply. Confirm that page two retains the selection. Compare the synthetic estimates using the seeded catalog. Select a color and size on a card, add it and verify both options in the bag. For speech, deny access once and check that typing still works. For photo matching, select an existing product image as the sample, then try a screenshot, remove the sample and check that the original order returns. Compare the Gulf estimate to the available checkout lanes if a supplier feed and regional rates are configured.

The unit tests run under `npm run test:store` and `npm run test:api`. The catalog integration test uses the project's isolated MongoDB replica set and runs when `RUN_DB_TESTS=true`. No test changes a merchant database.
