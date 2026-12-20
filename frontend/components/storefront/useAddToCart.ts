import { useRef, useState } from "react";
import { useApolloClient, useMutation } from "@apollo/client/react";
import { useRouter } from "next/router";
import { toast } from "react-toastify/unstyled";
import { CREATE_ADD_TO_CART } from "../../GraphQL/Mutations/cartMutations";
import { discountedMinor } from "../../../API/shared/catalogMoney.ts";
import { availableUnits, type Product, type ProductKind } from "./commerce";
import { beginGuest } from "../checkout/guestSession";
import useCustomer, { CUSTOMER_CHANGED, refreshCart } from "./useCustomer";
import useStoreText from "./useStoreText";

type Selection = { quantity?: number; color?: string; size?: string; checkout?: boolean; kind?: ProductKind };

export default function useAddToCart() {
  const client = useApolloClient();
  const [createCart] = useMutation(CREATE_ADD_TO_CART);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const router = useRouter();
  const { customer, ready } = useCustomer();
  const { text, locale } = useStoreText();
  const add = async (product: Product, { quantity = 1, color = "", size = "", checkout = false, kind = "physical" }: Selection = {}) => {
    if (pending.current || !ready) return false;
    setError("");
    const minor = discountedMinor(product.price, product.discount ?? 0);
    if (minor === null || !Number.isInteger(quantity) || quantity < 1 || quantity > availableUnits(product, kind)) { setError(text("unavailable")); return false; }
    if ((product.colors?.length && !product.colors.includes(color)) || (product.sizes?.length && !product.sizes.includes(size))) { setError(text("selectOptions")); return false; }
    pending.current = true;
    setBusyId(product.id);
    try {
      const userId = customer?.id ?? await beginGuest(client);
      if (!customer) window.dispatchEvent(new Event(CUSTOMER_CHANGED));
      const line = {
        ProductID: product.id, title: product.title, price: minor / 100,
        totalAmount: minor * quantity / 100, quantity, color, size,
      };
      const { data } = await createCart({ variables: { input: { userId, products: [line] } } });
      if (!data?.createCart?.id) throw new Error("Missing cart reference");
      refreshCart();
      toast.success(text("added"));
      if (checkout) router.push(`/${locale}/page/account/cart`);
      return true;
    } catch (_) {
      setError(text("addError"));
      return false;
    } finally {
      pending.current = false;
      setBusyId(null);
    }
  };
  return { add, busyId, error };
}
