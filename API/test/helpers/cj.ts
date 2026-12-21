import assert from "node:assert/strict";
import type { CjApiError } from "../../Cj/client";

export function provider(id: string) {
  const state = {
    orderId: "SD" + id, orderNum: "HS-" + id, isSandbox: 1, orderStatus: "UNPAID", subStatus: "", trackNumber: "",
  };
  const writes: string[] = [];
  let beforeCreation: (() => Promise<void>) | undefined;
  let error: CjApiError | undefined;
  let missing = false;
  const client = {
    async get(path: string) {
      assert.equal(path, "/shopping/order/getOrderDetail");
      return missing ? null : { ...state };
    },
    async post(path: string, input: object, guard?: () => Promise<void>) {
      assert.doesNotMatch(JSON.stringify(input), /Private|Not shared/);
      if (path === "/logistic/freightCalculate") return [{ logisticName: "Local", logisticPrice: 1 }];
      await beforeCreation?.();
      await guard?.();
      writes.push(path);
      if (error) throw error;
      if (path === "/shopping/order/createOrderV2") return { orderId: state.orderId, orderNumber: state.orderNum };
      if (path === "/shopping/sandbox/simulatePay") {
        state.orderStatus = "UNSHIPPED";
        state.subStatus = "PENDING";
      } else if (path === "/shopping/sandbox/updateStatus" && "targetStatus" in input) {
        switch (input.targetStatus) {
          case 400: state.subStatus = "PROCESSING"; break;
          case 500: state.orderStatus = "SHIPPED"; break;
          case 600: state.orderStatus = "DELIVERED"; break;
          case 700: state.orderStatus = "CLOSED"; break;
          default: assert.fail("Invalid simulation step");
        }
      } else if (path === "/shopping/sandbox/updateTrackNumber" && "trackNumber" in input) {
        state.trackNumber = String(input.trackNumber);
      } else assert.fail("Unexpected CJ write");
      return true;
    },
  };
  return {
    client, state, writes,
    hook(value?: () => Promise<void>) { beforeCreation = value; },
    failure(value?: CjApiError) { error = value; },
    absent(value: boolean) { missing = value; },
  };
}
