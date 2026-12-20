import type { Product } from "./commerce";
import ProductGallery from "./ProductGallery";
import ProductPurchase from "./ProductPurchase";

export default function ProductSurface({ product, preview = false }: { product: Product; preview?: boolean }) {
  return <div className="hs-detail-grid">
    <ProductGallery key={product.id + ":" + product.images?.[0]} title={product.title}
      images={product.images} discount={product.discount} />
    <ProductPurchase key={product.id} item={product} preview={preview} />
  </div>;
}
