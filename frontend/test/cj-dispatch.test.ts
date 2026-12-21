import test from "node:test";
import assert from "node:assert/strict";
import { isValidAddress, normalizeAddress } from "../../API/shared/checkoutAddress.ts";
import { cjDestinations, cjSandboxAddress } from "../../API/shared/cjCountries.ts";
import { accountPath, sectionOf, sectionsFor } from "../components/account/presentation.ts";
import { readReturnDetails } from "../components/account/returnDetails.ts";
import { checkoutAllowed, destination, dispatchFor, dispatchLabel, warehouse } from "../components/dispatch/policy.ts";
import { returnWindow } from "../components/dispatch/returns.ts";
import { filterChips, removeChip } from "../components/storefront/discovery/filterLabels.ts";

const berlin = { cjCountryCode: "DE" };
const paris = { cjCountryCode: "FR" };

test("ordinary checkout and a single sandbox warehouse have independent payment gates", () => {
  const ordinary = dispatchFor([{}, { cjCountryCode: null }]);
  assert.equal(ordinary.kind, "regular");
  assert.equal(checkoutAllowed(ordinary, true, false, "live"), true);
  assert.equal(checkoutAllowed(ordinary, false, true, "test"), false);
  const sandbox = dispatchFor([berlin, berlin]);
  assert.deepEqual(sandbox, { kind: "sandbox", country: "DE" });
  assert.equal(checkoutAllowed(sandbox, true, true, "test"), true);
  assert.equal(checkoutAllowed(sandbox, true, true), false);
  assert.equal(checkoutAllowed(sandbox, true, true, "live"), false);
  assert.equal(checkoutAllowed(sandbox, false, true, "test"), false);
  assert.equal(checkoutAllowed(sandbox, true, false, "test"), false);
});

test("unknown, mixed and cross-warehouse lines never fall through to ordinary checkout", () => {
  for (const lines of [[berlin, {}], [{}, paris], [paris, berlin], [{ cjCountryCode: "SE" }], [{ cjCountryCode: "" }]]) {
    const dispatch = dispatchFor(lines);
    assert.deepEqual(dispatch, { kind: "blocked", reason: "mixed" });
    assert.equal(checkoutAllowed(dispatch, true, true, "test"), false);
  }
});

test("the supplier limit counts distinct variants and keeps identical lines together", () => {
  const full = Array.from({ length: 20 }, (_, id) => ({ ...berlin, ProductID: String(id) }));
  assert.equal(dispatchFor([...full, full[0]]).kind, "sandbox");
  const extra = dispatchFor([...full, { ...berlin, ProductID: "another" }]);
  assert.deepEqual(extra, { kind: "blocked", reason: "limit" });
  assert.equal(checkoutAllowed(extra, true, true, "test"), false);
});

test("sandbox destinations yield valid synthetic checkout inputs without supplier-only fields", () => {
  assert.equal(warehouse("SE"), undefined);
  assert.equal(destination("Sweden"), "SE");
  assert.equal(destination("GB"), undefined);
  assert.equal(destination(""), undefined);
  for (const code of cjDestinations) {
    const address = normalizeAddress(cjSandboxAddress(code));
    assert.equal(isValidAddress(address), true);
    assert.equal("countryName" in address, false);
    assert.equal(destination(address.country), code);
  }
});

test("a dispatch country is distinct from a delivery estimate and removable independently", () => {
  const filters = { ...berlin, maxPrice: 40, below: true, colors: ["ochre"] };
  const origin = filterChips(filters, "ar").find(chip => chip.field === "cjCountryCode");
  assert.ok(origin);
  assert.equal(origin.label, "الشحن من ألمانيا");
  assert.equal(dispatchLabel("PL", "en"), "Ships from Poland");
  assert.deepEqual(removeChip(filters, origin), { maxPrice: 40, below: true, colors: ["ochre"] });
  assert.equal(filterChips({ cjCountryCode: "US" }, "en").length, 0);
});

test("sandbox tracking and returns replace exchanges, receipts and reorder schedules", () => {
  assert.deepEqual(sectionsFor(true), ["tracking", "returns"]);
  assert.equal(sectionOf("returns"), "tracking");
  assert.equal(sectionOf("returns", true), "returns");
  assert.equal(sectionOf("exchange", true), "tracking");
  assert.equal(accountPath("returns", "123"), "/page/account/orders?section=returns&order=123");
});

test("only paid sandbox deliveries can open a return, with an exclusive server deadline", () => {
  const deadline = "2026-03-30T13:00:00Z";
  const before = Date.parse(deadline) - 1;
  const order = { isCjSandbox: true, orderStatus: "DELIVERED", paymentStatus: "PAID", cjReturnUntil: deadline } as const;
  assert.equal(returnWindow(order, before), "open");
  assert.equal(returnWindow({ ...order, orderStatus: "COMPLETED", paymentStatus: "PARTIALLY_REFUNDED" }, before), "open");
  assert.equal(returnWindow(order, before + 1), "expired");
  assert.equal(returnWindow({ ...order, orderStatus: "SHIPPED" }, before), "pendingDelivery");
  assert.equal(returnWindow({ ...order, isCjSandbox: false }, before), "unavailable");
  assert.equal(returnWindow({ ...order, paymentStatus: "REFUNDED" }, before), "unavailable");
  for (const cjReturnUntil of ["invalid", "2029-01-03T08:00:00Z", null]) {
    assert.equal(returnWindow({ ...order, cjReturnUntil }, before), "unavailable");
  }
});

test("quantity and issue evidence are bounded and checked before submission", () => {
  const data = new FormData();
  data.set("quantity", "2");
  assert.equal(readReturnDetails(data, "SIZE", 1), null);
  assert.equal(readReturnDetails(data, "DEFECT", 2), null);
  data.set("note", "  Incorrect colour  ");
  assert.equal(readReturnDetails(data, "WRONG", 2), null);
  for (const url of ["https://user@images.example.org", "http://images.example.org", "javascript:void(0)"]) {
    data.set("photo", url);
    assert.equal(readReturnDetails(data, "WRONG", 2), null);
  }
  const link = "https://images.example.org/item.png";
  data.set("photo", link);
  assert.deepEqual(readReturnDetails(data, "WRONG", 2), {
    reason: "WRONG", quantity: 2, note: "Incorrect colour", evidence: [link],
  });
  for (let i = 0; i < 3; i++) data.append("photo", link);
  assert.equal(readReturnDetails(data, "DEFECT", 2), null);
  assert.deepEqual(readReturnDetails(data, "CHANGE", 2)?.evidence, []);
  data.set("quantity", "0.5");
  assert.equal(readReturnDetails(data, "SIZE", 2), null);
});
