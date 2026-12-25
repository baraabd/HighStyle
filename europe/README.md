# Maison Damas Europe
Run on Node 24 from europe/ with `npm ci && npm test && npm start`. Open http://127.0.0.1:4070 on the same machine. This is a local operator console for a trusted single-user workstation. Never expose the port. PostgreSQL runs embedded via PGlite in .store/ independently of the MongoDB storefront. Back up the directory with the process stopped. SQL lives in src/schema.sql. Use a fresh database for development.

Ad archive accepts arrays of normalized exports. Example:
```json
[{"source":"minea","externalId":"sample","platform":"meta","euMarketCode":"SE","adLifespanDays":30,"hookText":"A gift","creativeUrl":"https://example.org/ad","estimatedSpendEur":200,"capturedAtIso":"2026-12-01T10:00:00Z","hookRetentionRatio":0.65}]
```
