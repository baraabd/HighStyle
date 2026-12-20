import { gql, type TypedDocumentNode } from "@apollo/client";

export type Review = {
  id: string;
  productId: string;
  userId: { id: string; firstname: string; lastname: string };
  rating: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
};

export const GET_REVIEWS: TypedDocumentNode<{ getReviews: Review[] }, { productId: string }> = gql`
  query GetReviews($productId: ID!) {
    getReviews(productId: $productId) {
      id
      productId
      userId {
        id
        firstname
        lastname
      }
      rating
      comment
      createdAt
      updatedAt
    }
  }
`;
