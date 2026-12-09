# HIGHSTYLE × Maison editorial — 2027 design migration

## Source of truth and release policy

This branch is based on \`migration/highstyle-staging-20261202\` (not old \`main\`). Existing Next.js storefront/admin, GraphQL contracts, MongoDB documents, Stripe protections, payments and staging deployments remain the source of truth. This is **not** a production release. The upstream migration PR #1 remains Draft, and its payment/branch-protection gates remain in force.

The reference is the user's MAISON DAMAS 2027 design direction: warm ivory \`#FAF9F6\`, obsidian \`#0E0E0E\`, sand \`#EFECE6\`, muted champagne \`#C5A059\`, and strong text contrast. Arabic UI uses Cairo/Tajawal, English editorial treatments use Cormorant Garamond/DM Sans. Keep the **HighStyle** brand rather than claiming Maison Damas brand ownership.

## Adapted in this PR

- Customer storefront: responsive editorial hero, accessible wordmark, stronger photography, calm trust strip, collection cards, catalog search/stock sorting and product detail presentation. Retained existing Apollo cart, checkout and locale routing.
- Product detail: size/color selection and purchase actions retain their original semantics. The new design layer only overrides visual presentation.
- Admin: ivory/obsidian theme, headings, cards, tables, forms and RTL wrapper for Arabic navigation; HighStyle branding replaces visually prominent legacy Multikart image.
- Catalog Studio inside the existing authenticated admin application: read-only operational indicators from the existing GraphQL catalog, searchable table, status filters and links to the existing manual product create/edit screens. No fabricated sales metrics.
- Product creation: manual multi-size choice writes to the existing comma-delimited \`product_size\` form field, which maps to the existing \`sizes\` array. Existing aggregate \`stockQuantity\` semantics are unchanged.
- Reduced-motion preferences, visible focus rings and mobile layouts are preserved.

## Important features **not** transplanted into live commerce

The MAISON DAMAS standalone preview used separate assumptions (NestJS/Prisma/PostgreSQL/S3). HIGHSTYLE currently uses Express 4 + Apollo GraphQL + Mongoose + Next.js 16. Directly copying preview API handlers or attempting to replace the database would break established payment and order workflows.

The following require separate reviewed implementation and acceptance:

1. **Tenant-scoped merchant identity**: vendor authentication/authorization must be enforced server-side for every query and mutation. The Catalog Studio in this PR is an *admin-side merchandising workspace*, not a new independent merchant login.
2. **Per-size/color SKU inventory**: introduce \`variants: [{sku,size,color,stock,reserved}]\` with unique indexes, migration from existing \`sizes/colors/stockQuantity\`, conditional atomic reservations and updates throughout checkout/refund lifecycle. Do not treat per-size UI stock as available until backend stock invariants and integration tests pass.
3. **AI import**: authenticated, throttled server-side image URL/upload pipeline; DNS-rebinding/SSRF protection, source provenance and human review. Keep OpenAI keys only in server environment variables. Persist merchant drafts in MongoDB with optimistic concurrency.
4. **Image generation and Lookbook**: permissions and IP/rate limits, image editing with reviewed reference, content moderation, object storage, explicit AI image labels, consent, quota and expiry cleanup. Do not store large data URIs in MongoDB.
5. **Sourcing and bespoke order lifecycle**: quotes, measurements and seller acceptance must map to existing HighStyle order model in a new reviewed domain module; no side effects on Stripe until signed test checkout/webhook/refund acceptance is green.

## Integration and verification gates

- \`npm ci && npm run test && npm run typecheck && npm run build\` in \`frontend/\`.
- \`npm ci && npm run typecheck && npm run test:toast && npm run build\` in \`backend/\`.
- \`npm ci && npm test\` in \`API/\`.
- Inspect RTL/LTR in browser, keyboard/focus, small devices, product purchase and empty/error/loading states.
- Do not merge to \`main\` or enable live payments until PR #1 protected release gates and tenant data-model tests pass.

No API keys, test cards, private images or secrets should be committed to this repository.
