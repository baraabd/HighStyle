# Customer account and post-purchase operations

The customer account and order history share a responsive order centre. Open `/ar/page/account/orders` or `/en/page/account/profile`. The chosen order and service are URL parameters. All reads and writes take the customer identity from the authenticated storefront session. Order IDs are selectors only.

## Delivery

The platform administrator can publish up to eight UTC intervals per physical order. The first is the current booking. The others are customer choices. Send an empty list to withdraw the schedule. Intervals must be non-overlapping, start in the future, last from 15 minutes to 24 hours, and end within 90 days. The browser displays the customer's local time zone. A stale revision or slot is rejected. Out-for-delivery, delivered and closed orders no longer offer changes.

The timeline combines recorded order milestones and parcel observations. Supplier parcels use the existing integration. For local shipments, the platform team records the carrier and tracking events. Dispatch must honour the selected interval or coordinate a change with the carrier. The schedule is an internal booking and does not rebook an external carrier. The active view checks every 30 seconds, pauses when hidden or offline and refreshes on return.

## Exchanges

A customer can register a return and request one different size or colour of the same product per purchased line, within 14 days of confirmed delivery. They must confirm the item is unused, with tags and original packaging. This applies to paid, committed, undisputed direct orders with complete delivery data. Supplier orders keep the existing supplier return process. Consumables, non-returnable items, final sale, no-exchange items, replacements and unavailable variants are excluded.

The transaction commits stock for a zero-balance replacement and records the return together. A unique order/line index guards against double fulfilment. The platform team can dispatch immediately through ordinary order fulfilment, then record receipt of the original item independently. Receipt does not automatically add the returned item to sellable stock. The replacement uses the original address. No refund or second payment is issued.

## Repeat orders

Mark eligible physical products with the `consumable` tag. Customers can reorder a delivered selection or schedule it every 14, 30, 60 or 90 days. Skip advances one period and defer adds seven days. The account lists active plans across orders.

Run the API server against a MongoDB replica set or sharded cluster. The worker checks due plans every minute. It revalidates the purchase, current options, stock and price before preparing the cart. It preserves unrelated lines, avoids stacking a repeat quantity and respects checkout in progress. The shopper must approve each purchase through checkout before dispatch. No payment mandate is created.

## Documents

Set warranty duration and plain-text instructions in the product editor before checkout. New orders retain those snapshots even after catalog changes. Physical coverage starts at delivery and digital coverage starts at payment commitment. Missing historical information remains unknown.

Configure `INVOICE_ISSUER_NAME`, `INVOICE_ISSUER_ADDRESS` and `INVOICE_ISSUER_TAX_ID` on the API for the issuing seller. Only reconciled purchases with an issuer snapshot and recorded tax are labelled tax invoices. Estimates payable to the carrier are excluded. Other reconciled orders receive purchase receipts. Review the invoice format for the target jurisdiction before commercial use. Customers can print or save a PDF using the browser's print dialogue. The manual is downloaded separately as a text file on demand.

## Verification

Use the isolated runner in [Local workflow](LOCAL_ONLY_WORKFLOW.md) with the locked dependencies installed. Run `npm run test:isolated -- verify:local`, `npm run test:admin` and `npm run test:isolated -- connected-browser`. The browser journey uses real local customer and staff sessions and disposable purchases. It runs without contacting payment processors, carriers or hosted services.
