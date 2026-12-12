# HighStyle repository migration — 2 December 2026

## Source provenance
- Original: `SmartUIAB/HighStyle`, repository ID `854271547`
- New: `baraabd/HighStyle`, repository ID `1480482443`
- Original validated source commit: `64f0a7c75662d3149520bb8b20526ea3fb1c740a`
- Imported snapshot commit: `842d23b1e2f5a2ba378688760b23d3385e83da80`
- Exact original/source tree (matched on both repositories): `cc364c7bdd391950638383308448f4f942c3e5b9`
- Main baseline (not changed by import): `daa2c570aa864f153ed0ecd93ceb8efa0ab61b52`
- 182 imported files: 74 additions, 108 modifications; one JPEG imported as a binary Git blob.
- The previous 55-commit lineage and closed PR discussion remain in the original repository. The import preserves the source tree, not the original commit IDs/review metadata.

## CI/CD reconciliation
- GitHub Actions and protected release scripts now target `baraabd/HighStyle` and the migration branch.
- Full hosted Stripe purchase acceptance remains required and fail-closed. It may not be marked green when skipped.
- Reviewers and credentials for the new GitHub repository must be recreated as protected environment settings, not copied into source.
- No production release or live-payment enablement is implied by successful staging infrastructure tests.
- Preserve MongoDB volumes, Mailpit, uploads, private networking, service IDs and staging domain during Railway source migration.
- Confirm Vercel staging app roots `frontend` and `backend`, environment variables and project link before promoting traffic.
