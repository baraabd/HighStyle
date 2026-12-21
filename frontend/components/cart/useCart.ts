import { useEffect, useRef, useState } from "react";
import { useApolloClient, useQuery } from "@apollo/client/react";
import { GET_CART, type CartItem } from "../../GraphQL/Queries/cartQueries";
import {
  cartLine, CREATE_ADD_TO_CART, DELETE_CART_ITEM, DELETE_SAVED_ITEM, RESTORE_CART_ITEM,
  SAVE_CART_ITEM, UPDATE_CART_ITEM,
} from "../../GraphQL/Mutations/cartMutations";
import { CANCEL_CHECKOUT, CREATE_ORDER, type CheckoutDetails } from "../../GraphQL/Mutations/orderMutations";
import { isValidAddress } from "../../../API/shared/checkoutAddress.ts";
import { checkoutDestination, type Product } from "../storefront/commerce";
import { validId } from "../storefront/checkoutRecovery";
import useRecovery from "../storefront/useRecovery";
import useStoreText from "../storefront/useStoreText";
import { checkoutAllowed, dispatchFor } from "../dispatch/policy";
import { cartCopy } from "./copy";

const changes = {
  save: SAVE_CART_ITEM,
  restore: RESTORE_CART_ITEM,
  dismiss: DELETE_SAVED_ITEM,
  remove: DELETE_CART_ITEM,
};
type Change = keyof typeof changes | number;
type Action = "checkout" | "cancel" | "edit" | "add";
export type CartState = ReturnType<typeof useCart>;

export default function useCart(customerId: string) {
  const { locale, text } = useStoreText();
  const copy = cartCopy(locale);
  const client = useApolloClient();
  const recovery = useRecovery(customerId);
  const [busy, setBusy] = useState<Action | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const pending = useRef(false);
  const { data, error, loading, refetch } = useQuery(GET_CART, {
    variables: { userId: customerId }, fetchPolicy: "network-only", notifyOnNetworkStatusChange: true,
  });
  const cart = data?.getCart;
  const dispatch = dispatchFor(cart?.products ?? []);
  const checkoutEnabled = checkoutAllowed(dispatch, process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true",
    process.env.NEXT_PUBLIC_CJ_ENABLED === "true", process.env.NEXT_PUBLIC_PAYMENT_MODE);

  useEffect(() => {
    const refresh = () => {
      if (!pending.current && !document.hidden) void refetch().catch(() => undefined);
    };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      pending.current = false;
      setBusy(null);
      setFailure("");
      setCheckoutError("");
      refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [refetch]);

  // A single gate covers the line controls, suggestions and checkout. Keep it
  // closed during the redirect so a second click cannot create a reservation.
  async function run(action: Action, operation: () => Promise<string>) {
    if (pending.current || (action !== "cancel" && (loading || error || recovery.blocked))) return;
    pending.current = true;
    setBusy(action);
    setFailure("");
    setNotice("");
    setCheckoutError("");
    try {
      const message = await operation();
      if (action === "checkout") return;
      await refetch();
      setNotice(message);
    } catch {
      const key = { cancel: "cancelError", checkout: "checkoutError", edit: "updateError", add: "addError" };
      if (action === "checkout") setCheckoutError(text(key[action]));
      else setFailure(text(key[action]));
      if (action === "cancel") void recovery.refetch().catch(() => undefined);
      if (action === "edit" || action === "add") void refetch().catch(() => undefined);
    }
    pending.current = false;
    setBusy(null);
  }

  function change(item: CartItem, action: Change) {
    if (!cart) return;
    const variables = { cartId: cart.id, productId: item._id };
    return run("edit", async () => {
      const result = typeof action === "number"
        ? await client.mutate({ mutation: UPDATE_CART_ITEM, variables: { ...variables, newQuantity: action } })
        : await client.mutate({ mutation: changes[action], variables });
      if (result.data?.updated?.id !== cart.id) throw new Error("Missing cart confirmation");
      if (action === "save") return copy.savedNotice;
      if (action === "restore") return text("added");
      return text(typeof action === "number" ? "cartUpdated" : "itemRemoved");
    });
  }

  function add(product: Product, priceMinor: number) {
    return run("add", async () => {
      const input = { userId: customerId, products: [cartLine(product, priceMinor)] };
      const result = await client.mutate({ mutation: CREATE_ADD_TO_CART, variables: { input } });
      if (!result.data?.createCart?.id) throw new Error("Missing cart reference");
      return text("added");
    });
  }

  async function checkout(details: CheckoutDetails) {
    if (!checkoutEnabled || !cart?.products.length) return;
    if (!isValidAddress(details.shippingAddress)) {
      setFailure(text("addressRequired"));
      return;
    }
    return run("checkout", async () => {
      const variables = { customerId, cartId: cart.id, ...details, locale };
      const result = await client.mutate({ mutation: CREATE_ORDER, variables });
      const order = result.data?.startCartCheckout;
      if (!validId(order?.order)) throw new Error("Missing order reference");
      await recovery.persist(order.order);
      const destination = checkoutDestination(order.paymentIntentClientSecret);
      if (!destination) throw new Error("Invalid checkout destination");
      window.location.assign(destination);
      return "";
    });
  }

  function cancel() {
    const { orderId, active, checking, failed } = recovery;
    if (!orderId || !active || checking || failed) return;
    return run("cancel", async () => {
      const result = await client.mutate({ mutation: CANCEL_CHECKOUT, variables: { orderId } });
      const order = result.data?.cancelCheckout;
      if (order?.id !== orderId || order.paymentStatus !== "FAILED") throw new Error("Cancellation not confirmed");
      await recovery.clear();
      return text("checkoutCancelled");
    });
  }

  return {
    cart, dispatch, customerId, loading, error, refetch, recovery, notice, failure, checkoutError, busy,
    disabled: !!busy || loading || recovery.blocked, checkoutEnabled, checkout, cancel, change, add,
  };
}
