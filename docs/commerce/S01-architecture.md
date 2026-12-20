# S01 — Commerce contracts and ownership

The API exposes one Apollo schema through Express at `/graphql`. The two Next.js
clients use `/api/graphql`. The opt-in Gulf services use the existing Nest
application context inside that API. Both clients import the public journey
shape from `shared/gulf.ts`. Customer queries never need staff evidence, supplier
references, reconciliation history or internal refund identifiers.

## Stable ownership

The 25 model registrations and their domain owners are listed in
[entity-ownership.json](entity-ownership.json). A sellable supplier variant is
one PhysicalProduct SKU with its own reservation counters. Transaction is the
financial ledger and PaymentEvent records webhook replay state. Shipment,
ReturnRequest and SyncRun store independent lifecycles. An order snapshot
records what was purchased and does not become a second catalog.

Persisted vocabulary comes from `API/Domain/commerceContracts.ts`. The executable
GraphQL schema is checked against the legacy fixtures and an independent hash of
the sorted public schema, including the Gulf extension. A deliberate contract
change needs a compatibility review and a new fingerprint. Tenant permissions
remain at the schema boundary. External effects must not run inside retryable
MongoDB transaction callbacks. Reconcile uncertain external outcomes before
retrying them.

## Acceptance and recovery

Use `npm run lint` for the repository's TypeScript AST and project coverage
checks. Use `npm run typecheck`, `npm run test:graphql --prefix API` and
`npm run verify:local` for compiler, schema, client, test and build evidence.
An isolated MongoDB replica set is required for index and transaction acceptance.
A normal test run with skipped database cases cannot certify those paths.

S02 covers variant reservations. S03 covers supplier sync. S04 covers quotes
and addresses. S05 covers settlement and refunds. S06 covers supplier dispatch.
S07 covers parcel tracking. S08 covers returns. S09 covers accessible customer,
merchant and admin journeys. S10 integrates the local checks. The notes in
[S01-2026-12-17.md](S01-2026-12-17.md) describe the earlier draft only.

Revert the contract change together with its client imports. No database or
provider rollback is needed for this sprint.
