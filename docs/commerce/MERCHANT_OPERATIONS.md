# Merchant operations

The admin dashboard and merchant catalog share checkout alerts and the shortage queue.
Both are available under the existing English and Arabic routes. The two applications use their existing GraphQL endpoints and sessions.

| Task | Route | Required company permission |
| --- | --- | --- |
| Preview and publish a physical catalog page | `/{en,ar}/merchant` | Products / Edit Products |
| Review checkout exit increases | `/{en,ar}/dashboard` or `/{en,ar}/merchant` | Sales / View Sales |
| Report a shortage or confirm the original item is available | Same as alerts | Sales / View Sales and Products / Edit Products |
| Review suggestions and request a replacement | Existing storefront order detail link | Authenticated owner of that order |

## Product editor

Open **Edit & preview** on a product. Change the cover, title, description or discount. Switch between Arabic and English and compare both the draft and original at 390 or 1280 CSS pixels. Empty localized fields fall back to the catalog text. The cover and discount apply across languages. Pricing uses the same rounding rule as checkout. The minimum cart value is USD 0.50.

The storefront renders the same gallery and purchase controls as the product page. Cart and purchase actions are disabled in preview. Draft values live in memory. Publication checks company, product permission and the loaded revision, then saves the changes in one versioned document write. It never changes the price before discount, publication status, stock or reservations. Supplier-managed and digital records remain outside this physical catalog editor.

Use the same loopback hostname for both apps on ports 3000 and 3001. Other environments need exact trusted HTTPS origins at build time. Set `NEXT_PUBLIC_STOREFRONT_ORIGIN` on the admin app and `NEXT_PUBLIC_MERCHANT_ORIGIN` on the storefront, without a path or trailing slash. The receiver checks the origin and window. The preview does not send an order, password or staff token. A failed frame connection blocks publication.

## Reading alerts

The server compares two adjacent 24-hour windows by reservation time, dropping the most recent hour. It counts only finalized payment outcomes. A failed reservation with no linked gateway session contributes a setup exit. A failure after linking the session contributes a payment exit. Refunded orders count as completed payments. These measurements do not include visitors who leave before reserving inventory.

Each segment requires at least 20 attempts and five distinct customers in each window. An increase of at least 15 percentage points triggers an alert. The board displays up to 12, sorted by increase. It refreshes every five minutes while visible. Alerts appear in the board only. Postal segments require a two-letter country code and a normalized postal code. Dashboard data excludes mixed-company orders and orders with unresolved catalog ownership.

## Shortage workflow

A sold-out listing alone does not mean a paid order lacks stock. A merchant can enter the paid order ID and report the affected line. A confirmed stock failure during the supplier preflight also opens an incident, before the supplier order is sent. Open incidents block shipment.

Suggestions require the same company, category or current supplier family, sufficient unreserved units, and a compatible size. Matching colors rank first. A customer can request one of up to three suggestions. The server rechecks options on submission. It records a preference for staff review and leaves the paid SKU, reservations and money untouched. The queue and open order details refresh every two minutes while visible. Use **Original item available** only when original fulfillment is possible and the customer has agreed. This clears the preference. A replacement order or financial adjustment requires separate handling.

## Local verification

Follow the [local workflow](../LOCAL_ONLY_WORKFLOW.md) and run `npm run test:isolated -- all` with the project toolchain and disposable local database. The API suites cover revision races, company isolation, fulfillment holds, supplier preflight, eligibility and checkout cohorts. The connected browser suite exercises the two preview widths, both directions, draft isolation and public Arabic copy. This document describes the test plan and does not certify a run.
