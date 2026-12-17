import { gql, type TypedDocumentNode } from "@apollo/client";
import type { CartItem } from "../Queries/cartQueries";

type ItemInput = Omit<CartItem, "_id" | "image">;
type CartInput = { userId: string; products: ItemInput[] };
type CartSelection = { cartId: string; productId: string };
type CartReference = { id: string } | null;

// The active cart is refetched after writes. Avoid transferring every line twice.
export const CREATE_ADD_TO_CART: TypedDocumentNode<{ createCart: CartReference }, { input: CartInput }> = gql`
  mutation CreateCart($input: CartInput!) {
    createCart(input: $input) { id }
  }
`;

export const DELETE_CART_ITEM: TypedDocumentNode<{ deleteCart: CartReference }, CartSelection> = gql`
  mutation DeleteCart($cartId: ID!, $productId: ID!) {
    deleteCart(cartId: $cartId, productId: $productId) { id }
  }
`;

export const UPDATE_CART_ITEM: TypedDocumentNode<{ updateCart: CartReference }, CartSelection & { newQuantity: number }> = gql`
  mutation UpdateCart($cartId: ID!, $productId: ID!, $newQuantity: Int!) {
    updateCart(cartId: $cartId, productId: $productId, newQuantity: $newQuantity) { id }
  }
`;
