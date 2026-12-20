# Storefront catalog discovery

The home collection, shop and subcategory routes use `discoverCatalog`. The original product lookups and merchant listing operations keep their existing contracts. The Gulf supplier feed and regional quote flow remain separate.

## Behavior

- The Arabic and English parser handles USD bounds, Arabic digits, sizes, colors, exclusions, rain protection and calendar deadlines. A search for “حذاء جري مقاوم للمطر تحت 120 دولار يصل قبل الجمعة” on a Sunday requests two terms, rain protection, a discounted price below $120 and delivery in at most four days. A request by Friday includes Friday. The date comes from the shopper's local clock.
- The parser uses deterministic phrase rules. It sends structured data to GraphQL without an external AI service. Unknown words remain searchable. The editor accepts comma-separated terms and independent constraints. The free-text query can be shared in the URL. Manual refinements and comparisons stay in the current view.
- Merchants may supply `rainproof` and `deliveryDays` on physical products. The latter is the merchant's estimated upper bound in calendar days, with zero meaning today. Missing values are unknown. Neither value is inferred from reviews or treated as a carrier guarantee. Existing products require no migration.
- Availability, explicit exclusions, publication, product type and the current subcategory are hard constraints. Only published products in the regular catalog are eligible. A search requires available stock after reservations. If nothing eligible remains, clear filters or change the search.
- The API ranks products before counting and paginating. Minimize unmatched terms first, then the number of unmet optional constraints. Keep only the best tier, so alternatives disappear whenever there is an exact match. The default sort favors smaller price or delivery deviations within the tier. Each alternative lists all differences. An explicit sort orders the same tier.
- Two to four items can be compared across pages of the same kind. The bar omits equivalent values and marks missing data with a dash.
- Repurchase rate is the percentage of distinct buyers who placed at least two eligible orders containing a paid line for the same product and kind in the past 365 days. It requires at least 20 buyers. Only live, paid, completed orders with committed inventory count. Disputes, refunds, repeated variants on one order and free lines cannot inflate it. One aggregate covers the requested page. Only the rounded percentage leaves the server.

## Local verification

Run the repository's isolated local harness with MongoDB 8 and Chromium configured, using `npm run test:isolated -- all`. The connected browser journey checks merchant edits, the Arabic query, manual refinement, explanations, RTL layout and the comparison limit. Use `npm run test:admin` for the separate administration suite. No hosted services or payment credentials are required.
