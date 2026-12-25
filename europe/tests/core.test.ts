import { it, expect } from "vitest";
import { connect } from "../src/core.ts";
import archive from "../src/features/01.ts";
it("archives valid records once and isolates malformed rows", async () => {
  const db = await connect();
  try {
    const record = {
      source: "minea",
      externalId: "a",
      platform: "meta",
      euMarketCode: "se",
      adLifespanDays: 2,
      hookText: "A gift",
      creativeUrl: "https://example.org/",
      estimatedSpendEur: 9,
      capturedAtIso: "2026-01-01T00:00:00Z",
    };
    expect(
      (
        await archive.run(
          [record, record, { ...record, creativeUrl: "javascript:void(0)" }],
          db,
        )
      )[0],
    ).toEqual({ inserted: 1, rejected: 1 });
  } finally {
    await db.close();
  }
}, 20000);
