import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Favourite } from "../Queries/favouriteQueries";

type Selection = { userId: string; productId: string; productType: Favourite["productType"] };

export const REMOVE_FAVOURITE: TypedDocumentNode<{ removeFromFavourite: string | null }, Selection> = gql`
  mutation RemoveFromFavourite(
    $userId: ID!
    $productId: ID!
    $productType: FavouriteItemType!
  ) {
    removeFromFavourite(
      userId: $userId
      productId: $productId
      productType: $productType
    )
  }
`;

export const ADD_TO_FAVOURITE: TypedDocumentNode<{ addToFavourite: Favourite | null }, Selection> = gql`
  mutation AddToFavourite(
    $userId: ID!
    $productId: ID!
    $productType: FavouriteItemType!
  ) {
    addToFavourite(
      userId: $userId
      productId: $productId
      productType: $productType
    ) {
      _id
      userId
      productId {
        _id
        title
        price
        images
        colors
        sizes
        status
      }
      productType
      createdAt
      updatedAt
    }
  }
`;
