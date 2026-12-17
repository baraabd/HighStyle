import {
  PAYMENT_STATUSES, ORDER_STATUSES, PRODUCT_STATUSES, LICENSE_TYPES,
  canTransitionOrder, type PaymentStatus, type OrderStatus,
  type ProductStatus, type LicenseType,
} from "../../Domain/commerceContracts";
import { availableQuantity } from "../../Domain/inventory";

const status: PaymentStatus = "PAID";
const next: OrderStatus = "SHIPPED";
const visibility: ProductStatus = "Available";
const license: LicenseType = "single_use";
void [status, next, visibility, license, canTransitionOrder("PENDING", next)];

// @ts-expect-error Provider vocabulary cannot silently expand persisted states.
const unsupported: PaymentStatus = "AUTHORIZED";
// @ts-expect-error Display labels are not persisted contract values.
const translated: OrderStatus = "Delivered";
// @ts-expect-error Frozen tuples cannot be mutated.
PAYMENT_STATUSES.push("FAILED");
// @ts-expect-error Frozen tuple entries cannot be reassigned.
ORDER_STATUSES[0] = "SHIPPED";
// @ts-expect-error New visibility values need an explicit contract review.
const draft: typeof PRODUCT_STATUSES[number] = "Draft";
// @ts-expect-error Licence types come from the canonical tuple.
const trial: typeof LICENSE_TYPES[number] = "trial";
void [unsupported, translated, draft, trial];

const available: number = availableQuantity({ stockQuantity: 3, reservedQuantity: 1 });
void available;
