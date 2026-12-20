import { gql, type TypedDocumentNode } from "@apollo/client";
import { cleanCopy, localizePage, orderedPhotos, type PageCopy, type PageEdit } from "../../../../API/shared/productPage";
import type { PreviewLocale, PreviewProduct } from "../../../../shared/productPreview";

export type Edition = Omit<PreviewProduct, "discount" | "sizes" | "images" | "colors"> & {
  images: (string | null)[] | null;
  sizes: (string | null)[] | null;
  colors: (string | null)[] | null;
  discount: number | null;
  pageCopy: PageCopy | null;
  pageRevision: number;
};

export const editionQuery: TypedDocumentNode<{ merchantPhysicalProduct: Edition | null }, { id: string }> = gql`
  query MerchantEdition($id: ID!) {
    merchantPhysicalProduct(id: $id) {
      id title SKU price discount availableQuantity status description images sizes colors
      category { id name }
      pageRevision pageCopy { titleAr titleEn storyAr storyEn }
    }
  }
`;

export const publishEdition: TypedDocumentNode<
  { publishProductPage: Pick<Edition, "id" | "pageRevision" | "discount" | "images" | "pageCopy"> },
  { id: string; input: PageEdit }
> = gql`
  mutation PublishEdition($id: ID!, $input: ProductPageEdit!) {
    publishProductPage(id: $id, input: $input) {
      id pageRevision discount images pageCopy { titleAr titleEn storyAr storyEn }
    }
  }
`;

export function initialEdit(product: Edition): PageEdit {
  const copy = product.pageCopy;
  return {
    revision: product.pageRevision, cover: 0, discount: product.discount ?? 0,
    titleAr: copy?.titleAr ?? "", titleEn: copy?.titleEn ?? "",
    storyAr: copy?.storyAr ?? "", storyEn: copy?.storyEn ?? "",
  };
}

export function previewProduct(item: Edition, edit: PageEdit, locale: PreviewLocale): PreviewProduct {
  const localized = localizePage({ ...item, pageCopy: cleanCopy(edit) }, locale);
  // Only public PDP properties may cross the frame boundary.
  return {
    id: item.id, SKU: item.SKU, price: item.price, discount: edit.discount,
    title: localized.title, description: localized.description,
    category: item.category && { id: item.category.id, name: item.category.name },
    availableQuantity: item.availableQuantity, status: item.status,
    images: orderedPhotos((item.images ?? []).map(photo => photo ?? ""), edit.cover),
    colors: (item.colors ?? []).filter(value => value !== null),
    sizes: (item.sizes ?? []).filter(value => value !== null),
  };
}
