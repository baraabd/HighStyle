import { gql, type TypedDocumentNode } from "@apollo/client";

export type CartItem = {
  _id: string;
  ProductID: string;
  price: number;
  quantity: number;
  color: string | null;
  size: string | null;
  totalAmount: number;
  title: string;
  image: string | null;
};
export type Cart = {
  id: string;
  userId: string;
  products: CartItem[];
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
};

export function cartQuantity(lines: readonly CartItem[]) {
  return lines.reduce((sum, item) => sum + item.quantity, 0);
}

export const GET_CART: TypedDocumentNode<{ getCart: Cart | null }, { userId: string }> = gql`
  query GetCart($userId: ID!) {
    getCart(userId: $userId) {
      id
      userId
      products {
        ProductID
        price
        quantity
        color
        size
        totalAmount
        image
        title
        _id
      }
      totalAmount
      createdAt
      updatedAt
    }
  }
`;
