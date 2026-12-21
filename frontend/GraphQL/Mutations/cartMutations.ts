import { gql, type TypedDocumentNode } from "@apollo/client";
import type { CartItem } from "../Queries/cartQueries";

type ItemInput = Omit<CartItem, "_id" | "image" | "productType" | "categoryId" | "cjCountryCode">;
type CartInput = { userId: string; products: ItemInput[] };
type CartSelection = { cartId: string; productId: string };
type CartReference = { id: string } | null;

export function cartLine(product: { id: string; title: string }, minor: number, quantity = 1, color = "", size = ""): ItemInput {
  return {
    ProductID: product.id, title: product.title, price: minor / 100,
    totalAmount: minor * quantity / 100, quantity, color, size,
  };
}

// The active cart is refetched after writes. Avoid transferring every line twice.
export const CREATE_ADD_TO_CART: TypedDocumentNode<{ createCart: CartReference }, { input: CartInput }> = gql`
  mutation CreateCart($input: CartInput!) {
    createCart(input: $input) { id }
  }
`;

export const DELETE_CART_ITEM: TypedDocumentNode<{ updated: CartReference }, CartSelection> = gql`
  mutation DeleteCart($cartId: ID!, $productId: ID!) {
    updated: deleteCart(cartId: $cartId, productId: $productId) { id }
  }
`;

export const UPDATE_CART_ITEM: TypedDocumentNode<{ updated: CartReference }, CartSelection & { newQuantity: number }> = gql`
  mutation UpdateCart($cartId: ID!, $productId: ID!, $newQuantity: Int!) {
    updated: updateCart(cartId: $cartId, productId: $productId, newQuantity: $newQuantity) { id }
  }
`;

export const SAVE_CART_ITEM: TypedDocumentNode<{ updated: CartReference }, CartSelection> = gql`
  mutation SaveCartItem($cartId: ID!, $productId: ID!) {
    updated: saveCartItem(cartId: $cartId, productId: $productId) { id }
  }
`;

export const RESTORE_CART_ITEM: TypedDocumentNode<{ updated: CartReference }, CartSelection> = gql`
  mutation RestoreCartItem($cartId: ID!, $productId: ID!) {
    updated: restoreCartItem(cartId: $cartId, productId: $productId) { id }
  }
`;

export const DELETE_SAVED_ITEM: TypedDocumentNode<{ updated: CartReference }, CartSelection> = gql`
  mutation DeleteSavedItem($cartId: ID!, $productId: ID!) {
    updated: deleteSavedItem(cartId: $cartId, productId: $productId) { id }
  }
`;
