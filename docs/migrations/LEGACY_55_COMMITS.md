# Original HighStyle Git history preservation

Original repository: `SmartUIAB/HighStyle`, repository ID `854271547`.

Target repository: `baraabd/HighStyle`, repository ID `1480482443`.

Original 55-commit PR lineage was based on `daa2c570aa864f153ed0ecd93ceb8efa0ab61b52` and ends at `64f0a7c75662d3149520bb8b20526ea3fb1c740a`.

Exact final source-tree SHA: `cc364c7bdd391950638383308448f4f942c3e5b9`.

The read-only workflow `.github/workflows/import-legacy-history.yml` verifies original public PR ref, exact head/tree and 55-commit ancestry, creates a portable `.bundle`, and uploads it as an artifact for 90 days. It does **not** create any Git refs or modify `main`. Publishing the original commit IDs as a branch was attempted, but GitHub rejected the push because the provided GitHub App credential lacks Workflows permission for historical workflow files.

Verified artifact: https://github.com/baraabd/HighStyle/actions/runs/47286713821/artifacts/15816853639 (expires 2027-03-04). Verified bundle SHA256: `795398ad7d313beff78f550b13c7889024c65eb22976880cdc5d5b89f40699c9`. The uploaded checksum file stores its original runner absolute path; use `sha256sum HighStyle-55-commit-history.bundle` on downloaded files, or a normalized SHA256SUMS in the downloadable verification archive.

This manifest preserves publicly visible original commit IDs, author dates, and subjects. The CI artifact contains the original Git commit objects (verify SHA256 after download) and is suitable for later restoration with an owner-controlled credential that can push workflow files. No claim is made that the original 55 commits are present as a Git branch in the destination until that separate authenticated push succeeds.

| # | Original commit SHA | Date (UTC) | Subject |
|---:|---|---|---|
| 1 | `8510a1bd9ba646ede2530f530ee3875d10d08e6a` | 2026-11-17T08:56:57Z | ci: establish isolated API security validation and web build gates |
| 2 | `476050d7c7bf20089a6e1e0e293ef79703d95606` | 2026-11-17T09:02:14Z | test(security): add explicit identity and ownership guards with negative tests |
| 3 | `cc00a5194c91752a8e3a73c443b1c3d331d47179` | 2026-11-17T09:44:57Z | chore: stage one-time verified security source import on isolated branch |
| 4 | `b43198edbd6771d7eb6f8b7b6355afa3d9c8cdd8` | 2026-11-17T09:45:07Z | fix(security): enforce ownership, server pricing and atomic signed payment settlement |
| 5 | `ae11b0345ee208bb0d652f7568f9b00357f9ea8e` | 2026-11-17T09:45:51Z | ci: enforce MongoDB integration and dependency security gates; remove import helper |
| 6 | `20b05cbf3e53dbf5676567e881f0df9c3be4b0a8` | 2026-11-17T12:21:05Z | chore: capture reproducible source and registry metadata for dependency remediation |
| 7 | `1e7bdf9084fa139cfdea345b2987152e9906a7fd` | 2026-11-17T12:27:42Z | refactor: prepare supported Apollo and Next runtime migration with dependency pruning |
| 8 | `10f6465e48fe58fcc93d34b2c4b50a53fb5d93fa` | 2026-11-17T12:28:27Z | chore: resolve reviewed dependency migration on isolated feature branch |
| 9 | `086edf8abb2246fedb46560696ebd89b2495c86f` | 2026-11-17T12:28:58Z | refactor: migrate Apollo 5 and Next 16; regenerate pruned dependency locks |
| 10 | `304381e5472c1f40a687fee6a7f876f9c2ae2a5a` | 2026-11-17T14:35:45Z | fix(deps): pin patched GraphQL Tools utility against prototype pollution |
| 11 | `593e7cd0a22dc394f9f66898fd2b4088458240a3` | 2026-11-17T14:36:10Z | ci: one-time targeted GraphQL dependency lock reconciliation |
| 12 | `9be9a66c0fc210b6e101eaf02c36dfe85e21b2c6` | 2026-11-17T14:36:37Z | fix(deps): regenerate patched GraphQL Tools lockfile |
| 13 | `f524e12d1eecf388bbfc80f7f8a64475e0c0b9af` | 2026-11-17T14:37:34Z | chore(ci): remove temporary privileged migration tooling |
| 14 | `e6939de6b0c892c1934f69d7ec5a9383509b7a61` | 2026-11-17T14:37:37Z | chore(ci): remove temporary privileged migration tooling |
| 15 | `b56d365eb3aae79b830ab4d8680a58e6415ec3e3` | 2026-11-17T14:37:39Z | chore(ci): remove temporary privileged migration tooling |
| 16 | `5a7e78bd2c10bcbcd48ea2b30396f15066690827` | 2026-11-17T14:37:43Z | chore(ci): remove temporary privileged migration tooling |
| 17 | `f77aeff4ad31eca2c60c1d47dbe5fc63d6887835` | 2026-11-17T14:39:42Z | feat(store): introduce accessible responsive live GraphQL catalog with authenticated cart actions |
| 18 | `291830f3eaa39c57525789ae6691d787555a9eac` | 2026-11-17T14:40:07Z | fix(store): replace incompatible template product queries with live catalog |
| 19 | `ad151191c315a5c20c19d4825bf4544252456fcf` | 2026-11-17T14:40:10Z | fix(store): replace incompatible template product queries with live catalog |
| 20 | `721527284d84b378575990188e7950da11f20eca` | 2026-11-17T14:41:37Z | fix(store): render authenticated cart on SSR safely and display trusted USD totals |
| 21 | `5d6e2dd6fd8d9b477136a2225054cd9195162986` | 2026-11-17T14:41:50Z | fix(store): remove embedded Stripe publishable key and artificial loading delay |
| 22 | `47f4cde12182a59a5818690e713bc21f3aada838` | 2026-11-17T14:42:58Z | fix(store): repair cart dropdown removal and eliminate browser currency API key |
| 23 | `572caea44e4be38026daedb99d48513d894db91e` | 2026-11-17T14:43:21Z | fix(store): make cart preview SSR-safe and use trusted cart totals |
| 24 | `b41029b6c98c1b0bd2aff4cb36b21ae46a286f0c` | 2026-11-17T14:43:50Z | fix(store): remove exposed exchange API key and correct product price calculation |
| 25 | `3b4030d58bed6b22c38f41008802e7bf348e0d89` | 2026-11-17T14:44:44Z | fix(config): eliminate hardcoded public localhost API endpoint and enable strict mode |
| 26 | `2f205b481b56d38fbfdc5308fee08276157c1ff4` | 2026-11-17T14:46:42Z | fix(store): initialize Apollo HTTP link correctly for SSR and Next 16 |
| 27 | `33d8b2bbacacaa884ecb898c7e2590250314ddd6` | 2026-11-17T14:46:56Z | fix(store): prevent footer window access during SSR and keep mobile collapse responsive |
| 28 | `be6e7aac7b5e44f84782f112e903898fdc80d023` | 2026-11-17T14:48:02Z | fix(store): eliminate SSR browser-global access in account and detail screens |
| 29 | `a3cd61f2e0d16730cdbf25d71dcc308ecdfcf00d` | 2026-11-17T14:48:05Z | fix(store): eliminate SSR browser-global access in account and detail screens |
| 30 | `42653f83bf053fcb1c6f440b554715ac2dfb2abd` | 2026-11-17T14:48:09Z | fix(store): eliminate SSR browser-global access in account and detail screens |
| 31 | `17bae7d7c7fd61e7bef0593fe225617ff5c53c99` | 2026-11-17T14:48:12Z | fix(store): eliminate SSR browser-global access in account and detail screens |
| 32 | `3c0770e87fe44fa1d7d83b11f4a03c3bbc1f5d07` | 2026-11-17T14:48:15Z | fix(store): eliminate SSR browser-global access in account and detail screens |
| 33 | `1237189e1525e12ed2ee50c92cd72a2ca3ecdb21` | 2026-11-17T14:50:10Z | fix(store): remove undefined vendor cover image reference breaking prerender |
| 34 | `b2548672cd9c918859f4a321253e0d386f72f8b6` | 2026-11-17T14:51:46Z | fix(store): guard missing product props in component-only route and restore quantity setter |
| 35 | `3fe4d34b5abe2b69fda8b83973fcbfb287efedaf` | 2026-11-17T14:53:35Z | fix(store): guard product detail component route and remove unsupported security claim |
| 36 | `a2f7af28432683002df621d29e7014c9358929ca` | 2026-11-17T14:55:10Z | fix(store): protect swatch detail route from missing product and restore quantity input |
| 37 | `fd2cb8ae3bedb7d75282a5f86bc2cc2f2189c162` | 2026-11-17T14:56:41Z | fix(store): null-safe image zoom rendering with accessible image text |
| 38 | `4b8ccf43b896f7a6bed528914711e12885cd4d29` | 2026-11-17T14:58:01Z | fix(store): guard optional product props on standalone template routes |
| 39 | `c70def9427e06038cfa74cf4864c43768f929225` | 2026-11-17T14:58:05Z | fix(store): guard optional product props on standalone template routes |
| 40 | `5d119b9ff5522245cb054037b6f30a7c2c550015` | 2026-11-17T15:02:20Z | ci: enforce security and builds on future main pushes and feature PRs |
| 41 | `cf71ef5c39d0310ca49598a2cccb69e9d4936d8d` | 2026-11-17T15:03:29Z | docs(release): define verifiable Vercel, Railway and Stripe production acceptance gates |
| 42 | `6a4bd9e5f780bea2eaddd5f7b5fa9430b6051083` | 2026-11-18T07:17:34Z | feat(commerce): reserve inventory atomically and modernize hosted checkout UX |
| 43 | `c86a50cafde13b05cafe9e1008c167edc65e1b77` | 2026-11-18T07:38:57Z | feat(release): protect production delivery and harden checkout recovery |
| 44 | `e931e9359769f30d9cf63216ce7f7d9359772ad4` | 2026-11-18T07:51:18Z | fix(storefront): protect early auth submissions and prerender Arabic home |
| 45 | `953ce08b6ca3f099775fd7a49c57f03384afa181` | 2026-11-18T08:01:19Z | fix(ci): validate workflow contexts and initialize runner paths safely |
| 46 | `efa856039b76e25ff4f39fc315c3981e803eee3e` | 2026-11-23T06:33:17Z | fix(acceptance): validate replica-set fixture URIs with the MongoDB driver |
| 47 | `9f31770d015f31a6f8e317f5163faa3a2efa88d2` | 2026-11-23T06:33:30Z | test(acceptance): cover replica-set URIs and fail-closed staging database isolation |
| 48 | `c95e4974871a999e98b0cfb41f5c802cedce0cd4` | 2026-11-23T06:39:23Z | fix(ci): pin supported Node 24 actions without changing application Node 22 |
| 49 | `b9d170360cf2e6f1196bf18586bae3a25a944fa5` | 2026-11-23T06:39:57Z | fix(ci): modernize acceptance actions and isolate secret-bearing jobs from caches |
| 50 | `12fcf7570938c43b510df624fe1583b439903fb9` | 2026-11-23T06:40:26Z | fix(ci): pin Node 24 release actions and disable automatic deployment caching |
| 51 | `7b3e2f11279cba0fcee4238a328a2cc4212b3ee7` | 2026-11-23T06:42:01Z | fix(staging): accept valid replica-set seed URIs without weakening database isolation |
| 52 | `4979e44d04c68b8fc483c04cfda4c21e1efb7591` | 2026-11-23T06:42:20Z | test(staging): cover seed URI parsing, exact database restrictions and secret-safe errors |
| 53 | `89e749b4a676b2d74d06018d00c256bfab0e6bb5` | 2026-11-24T05:44:43Z | fix(storefront): preserve SSR locale and RTL on account pages |
| 54 | `fa1995991655b0039a9650cf553eb0a6c51d2fff` | 2026-11-24T05:54:12Z | fix(storefront): server-render localized account forms for correct initial HTML |
| 55 | `64f0a7c75662d3149520bb8b20526ea3fb1c740a` | 2026-11-24T05:58:48Z | fix(ci): pin hosted Playwright runner to Ubuntu 24.04 |
