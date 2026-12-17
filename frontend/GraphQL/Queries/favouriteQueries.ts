import { gql, type TypedDocumentNode } from "@apollo/client";

export type Favourite = {
  _id: string;
  userId: string;
  productId: {
    _id: string;
    title: string | null;
    price: number | null;
    images: string[] | null;
    status: string | null;
    colors: string[] | null;
    sizes: string[] | null;
  };
  productType: "PhysicalProduct" | "DigitalProduct";
  createdAt: string;
  updatedAt: string;
};

export const GET_FAVOURITE_PRODUCT: TypedDocumentNode<{ getFavourites: Favourite[] | null }, { userId: string }> = gql`
  query GetFavourites($userId: ID!) {
    getFavourites(userId: $userId) {
      _id
      userId
      productId {
        _id
        title
        price
        images
        status
        colors
        sizes
      }
      productType
      createdAt
      updatedAt
    }
  }
`;
