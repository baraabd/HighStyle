import { formatMoney, type Product } from "./commerce";
import useStoreText from "./useStoreText";

type Price = { product: Pick<Product, "price" | "discount">; amount: number | null };

export default function ProductPrice({ product, amount }: Price) {
  const { locale } = useStoreText();
  return <div className="hs-product-price">
    <strong><bdi>{formatMoney(amount, locale)}</bdi></strong>
    {(product.discount ?? 0) > 0 && <del><bdi>{formatMoney(product.price, locale)}</bdi></del>}
  </div>;
}
