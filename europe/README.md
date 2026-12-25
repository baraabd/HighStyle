# Maison Damas Europe
Run on Node 24 from europe/ with `npm ci && npm test && npm start`. Open http://127.0.0.1:4070 on the same machine. This is a local operator console for a trusted single-user workstation. Never expose the port. PostgreSQL runs embedded via PGlite in .store/ independently of the MongoDB storefront. Back up the directory with the process stopped. SQL lives in src/schema.sql. Use a fresh database for development.

Ad archive accepts arrays of normalized exports. Example:
```json
[{"source":"minea","externalId":"sample","platform":"meta","euMarketCode":"SE","adLifespanDays":30,"hookText":"A gift","creativeUrl":"https://example.org/ad","estimatedSpendEur":200,"capturedAtIso":"2026-12-01T10:00:00Z","hookRetentionRatio":0.65}]
```

## Local storefront
Install the root and frontend dependencies separately. Start the operator console as above. In a second PowerShell window at the repository root run

```powershell
$env:NEXT_PUBLIC_EU_STUDIO="true"
npm.cmd run dev --prefix frontend
```

Open [the Arabic studio](http://localhost:3000/ar/jewelry), [Swedish studio](http://localhost:3000/sv/jewelry) or [English studio](http://localhost:3000/en/jewelry). Set the flag before building if using Next start. The page reads published reviews from the server on loopback. Existing MongoDB orders, carts, CJ and sessions stay separate. This does not migrate existing customers.

## Local order walkthrough
1. Open workspace 13. Preview the sample and then put `["BB1"]` in the approve array in advanced input. For CSV use the JSON record field names as column headers. XML uses a feed root containing item elements. Pass CSV or XML as the feed string. Treat stock as the total before outstanding local reservations. Reconcile held quantities against supplier confirmations before any commercial use.
2. Open 08. Preview the proposed price and approve with the current price in expectedCents, or null for a new SKU. The calculator uses a pre-tax floor. Review additional costs before approval.
3. Restart the console with EU_MARKETS set to test values. For example `$env:EU_MARKETS='{"ES":{"vatBasisPoints":2000,"minorPerEuro":100,"shippingMinor":500}}'`. These fictional rates are for arithmetic testing. Open 18 to preview the R1 order. The expected total using this example is 6000 minor units. An unapproved SKU must fail.
4. Only for provider testing, configure EU_STRIPE_TEST_KEY and EU_STRIPE_WEBHOOK_SECRET outside Git. Explicit createTestIntent calls Stripe test mode. Complete confirmation separately in the test integration. Forward signed payment_intent.succeeded events to /hooks/stripe. A different amount, currency, unknown intent or live payment cannot settle. No confirmation form or live payments are enabled here.
5. The process polls the embedded queue. Inspect 03 for failed or dead work and 14 for shipments. Configure EU_BRIDGE_URL and EU_BRIDGE_TOKEN only for a trusted HTTPS test workflow. Each request carries a bearer token, Idempotency-Key and either a dispatch batch or mail with a customer reference. The receiving workflow must deduplicate before side effects, resolve recipient and shipping details privately, and return a success status only after durable acceptance.
6. Send a shipping envelope with unique id, type and data.object containing orderId, supplierCode (for example bigbuy_ES), tracking_number and optionally deliveredAtIso. For /hooks/shipping configure EU_SHIPPING_SECRET and X-Signature with t=unixSeconds,v1=lowercaseHexHmacSha256 over the timestamp, a dot and exact UTF-8 request body. Use the actual signature value in place of the description. Maximum clock skew is five minutes.
7. For a paid piece, use advanced input in 06 with `{"action":"issue","orderId":"demo-1","sku":"R1","unit":1}`. Deliver the edit key privately once. The NFC tag gets only the storefront URL ending in /en/jewelry#gift=PUBLIC_SLUG. Never put ownerKey on the tag. Anyone holding the URL can read the message. An operator must verify NFC eligibility before issuing. No physical tag writer is included.
8. Save an explicit customer preference in 09 before delivery. The last delivered parcel schedules one review request five days later. The worker checks marketing consent again before dispatch. In 20 publish only a permitted photo for a delivered SKU. The latest twenty approved photos appear in the storefront. Revoke publication manually in the local database if needed.

## Boundaries for evaluation
- 01, 11 and 12 accept normalized exports and supplied technology signals. No competitor crawling, licensed ad API accounts or provider-specific ingestion credentials are bundled.
- 02, 03, 13 and 14 use local allocations. External supplier reservations, stock reconciliation, order cancellation, tracking escalation and n8n workflows require provider-specific integration and testing.
- 04 and 15 implement a consent preview and a gated event builder. EU_METRICS_URL and EU_METRICS_TOKEN enable the optional HTTPS relay. Configure a first-party receiver with separate destination credentials. No browser pixels, consent ledger, consent withdrawal propagation to queued events or production marketing campaigns are enabled. Test with synthetic events only.
- 05, 16 and 17 operate on supplied figures. No VAT filings, ledger synchronization, multi-touch attribution or real visitor recording. 07 ranks supplied search hits without a hosted search index. 08 writes only the local price table.
- 09 and 20 need a configured delivery workflow. Abandonment and winback triggers are manual. The 10 dashboard reports local queue and database measurements. The batch utility has no warehouse connection. The 19 edge handler is undeployed. Use versioned paths in the static asset directories. No live performance, accessibility or regulatory certification is implied.
- Before a shared deployment replace the single-user console with authenticated, audited access, an independently managed database, media storage and retention controls. Keep the loopback service private.
