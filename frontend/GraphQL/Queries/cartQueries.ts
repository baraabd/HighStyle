import { gql, type TypedDocumentNode } from "@apollo/client";
import type { ProductType } from "../../../API/Domain/commerceContracts";
import type { Product } from "./productQueries";

export type CartItem = {
  _id: string;
  ProductID: string;
  productType: ProductType | null;
  cjCountryCode?: string | null;
  categoryId: string | null;
  price: number;
  quantity: number;
  color: string | null;
  size: string | null;
  totalAmount: number;
  title: string;
  image: string | null;
};
export type SavedProduct = CartItem & {
  currentPrice: number | null;
  available: boolean;
};
export type Cart = {
  id: string;
  userId: string;
  products: CartItem[];
  savedProducts: SavedProduct[];
  totalAmount: number;
};

type Owner = { userId: string };
type Count = { id: string; products: Pick<CartItem, "_id" | "quantity">[] };

export function cartQuantity(lines: readonly Pick<CartItem, "quantity">[]) {
  return lines.reduce((sum, item) => sum + item.quantity, 0);
}

// A closed header never needs saved-item price lookups or product details.
export const GET_CART_COUNT: TypedDocumentNode<{ getCart: Count | null }, Owner> = gql`
  query CartCount($userId: ID!) {
    getCart(userId: $userId) { id products { _id quantity } }
  }
`;

export const GET_CART: TypedDocumentNode<{ getCart: Cart | null }, Owner> = gql`
  query GetCart($userId: ID!) {
    getCart(userId: $userId) {
      id userId totalAmount
      products {
        _id ProductID productType categoryId cjCountryCode title image price quantity size color totalAmount
      }
      savedProducts {
        _id ProductID productType categoryId cjCountryCode title image price quantity size color totalAmount currentPrice available
      }
    }
  }
`;

export const CART_COMPLEMENTS: TypedDocumentNode<{
  physicalProducts: { products: Product[] | null } | null;
}> = gql`
  query CartComplements {
    physicalProducts(pagination: { page: 1, limit: 24 }, inStock: true, sort: featured) {
      products {
        id title description price discount availableQuantity status colors sizes images cjCountryCode
        category { id name }
        subcategory { id name }
      }
    }
  }
`;
