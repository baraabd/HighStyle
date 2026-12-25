import { it, expect } from "vitest";
import tool, { analyzeCroFriction as analyze } from "../src/features/17.ts";
it("classifies page friction and removes sensitive paths", () => {
  const row = { ...tool.example[0], route: "/products/private" };
  expect(analyze(row)).toMatchObject({ severity: "high", route: "/products" });
  expect(analyze({ ...row, rageClicks: 2, deadClicks: 2 }).severity).toBe(
    "medium",
  );
  expect(
    analyze({ ...row, sessions: 0, rageClicks: 0, deadClicks: 0 }).severity,
  ).toBe("low");
  expect(() => analyze({ ...row, route: "/checkout?token=abc" })).toThrow();
});
