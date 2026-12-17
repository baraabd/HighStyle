import { gql, type TypedDocumentNode } from "@apollo/client";

type ReviewInput = { userId: string; productId: string; rating: number; comment: string };
type ReviewResponse = { message: string } | null;

export const WRITE_REVIEW: TypedDocumentNode<{ writeReview: ReviewResponse }, ReviewInput> = gql`
  mutation WriteReview(
    $productId: ID!
    $userId: ID!
    $rating: Int!
    $comment: String!
  ) {
    writeReview(
      productId: $productId
      userId: $userId
      rating: $rating
      comment: $comment
    ) {
      message
    }
  }
`;

export const UPDATE_REVIEW: TypedDocumentNode<{ updateReview: ReviewResponse }, Pick<ReviewInput, "userId" | "productId"> & Partial<ReviewInput>> = gql`
  mutation UpdateReview(
    $productId: ID!
    $userId: ID!
    $rating: Int
    $comment: String
  ) {
    updateReview(
      productId: $productId
      userId: $userId
      rating: $rating
      comment: $comment
    ) {
      message
    }
  }
`;
