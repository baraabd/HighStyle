import {
  PAYMENT_STATUSES, ORDER_STATUSES, canTransitionOrder, type PaymentStatus, type OrderStatus,
  type ProductStatus, type LicenseType,
} from "../../Domain/commerceContracts";
import { availableQuantity } from "../../Domain/inventory";

// Negative assertions must break the typecheck if a persisted domain widens.
type Reject<T extends false> = T;
type Accept<T extends true> = T;
export type ContractAssertions = [
  Accept<"PAID" extends PaymentStatus ? true : false>,
  Accept<"SHIPPED" extends OrderStatus ? true : false>,
  Accept<"Available" extends ProductStatus ? true : false>,
  Accept<"single_use" extends LicenseType ? true : false>,
  Reject<"AUTHORIZED" extends PaymentStatus ? true : false>,
  Reject<"Delivered" extends OrderStatus ? true : false>,
  Reject<"Draft" extends ProductStatus ? true : false>,
  Reject<"trial" extends LicenseType ? true : false>,
  Reject<typeof PAYMENT_STATUSES extends unknown[] ? true : false>,
  Reject<typeof ORDER_STATUSES extends unknown[] ? true : false>,
];

const transition: boolean = canTransitionOrder("PENDING", "SHIPPED");
const available: number = availableQuantity({ stockQuantity: 3, reservedQuantity: 1 });
void [transition, available];
