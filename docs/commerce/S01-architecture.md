# S01 — canonical commerce ownership and contracts

## Scope and compatibility

The active system remains Express/Apollo/Mongoose in `API/`, the Next.js storefront
in `frontend/`, and the Next.js administration app in `backend/`. This change does
not introduce NestJS, a second API, a new product collection, or a parallel payment
ledger. A future framework migration requires its own parity tests and cutover.

`API/Domain/commerceContracts.js` is the canonical, immutable vocabulary consumed
by the existing Order and Transaction schemas and the fulfillment resolver. It is
strictly checked JavaScript with JSDoc type aliases (`API/tsconfig.domain.json`),
not a claim that the legacy API has been converted to strict TypeScript. Persisted
values and the public GraphQL argument types are preserved. Unknown and prototype
property names fail closed in the fulfillment transition check. That function is
not authorization: existing payment, inventory and schema-boundary permissions
remain mandatory.

## Zero-duplication decision

See `entity-ownership.json` for the reviewed active model inventory. Product is
owned by PhysicalProduct/DigitalProduct; payment accounting is owned by
Transaction; PaymentEvent records processing/replay, not a second payment ledger.
Order owns its historical purchase snapshot. Embedded historical line/address
values are not live duplicate Product or Customer models and are not flattened
in this change. A migration must never remove historical evidence just to make a
schema appear flat.

Variant, Shipment, ReturnRequest and SyncRun are separate prospective identities;
none is introduced until the owning sprint implements its invariants and tests.
Pricing is a pure calculation over versioned configuration, not a shadow catalog.
The inventory test detects literal Mongoose model registrations in `API/Model`;
it is a change-review guard, not a proof against every dynamic registration.

## Dependency and mutation boundaries

GraphQL authenticates/authorizes and validates inputs. Services orchestrate one
local database transaction for related durable changes. Domain functions are
side-effect-free. Provider adapters validate external responses. No HTTP, SMTP
or provider payment call may be placed inside a retryable database callback.
External results with an unknown outcome require reconciliation before a retry.
Tenant identity comes from the authenticated record, never a request company ID.
Supplier inventory snapshots do not prove an external reservation.

## Sprint gates

S02 owns variants and atomic stock; S03 supplier contracts and sync; S04 currency,
shipping/tax policy and quote snapshots; S05 provider payment/refund operations;
S06 durable supplier dispatch; S07 shipments/tracking; S08 returns/RMA; S09
accessible RTL/LTR user journeys; S10 integrated local acceptance. A source change
or a unit-test pass is not acceptance of these downstream sprints.

## Verification

Run `node --test API/test/commerce-contracts.test.js` and
`node backend/node_modules/typescript/bin/tsc -p API/tsconfig.domain.json` from the
root after installing locked dependencies. The regular API test glob includes
these contract tests. Also run the complete local tests/builds and real disposable
replica-set suite before merge. No cloud workflow, deployment, live-payment flag,
secret, dependency lockfile or database has been changed. Roll back by reverting
this source change; there is no data migration.
