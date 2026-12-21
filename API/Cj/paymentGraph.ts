import { gql } from "graphql-tag";
import type { Identity } from "../Security/access";
import { requireCjAdmin, requireCjCustomer } from "./access";
import { customerCjReturns, listCjReturns, requestCjReturn, reviewCjReturn } from "./paymentReturns";

export const cjReturnTypes = gql`
  type CjReturn {
    id: ID!
    orderId: ID!
    lineIndex: Int!
    title: String!
    quantity: Int!
    reason: String!
    status: String!
    refundMinor: Int!
    note: String
    reviewNote: String
    evidence: [String!]!
    supplierReview: Boolean!
    createdAt: String!
  }
  input CjReturnInput {
    orderId: ID!
    lineIndex: Int!
    quantity: Int!
    reason: String!
    note: String
    evidence: [String!]
  }
  input CjReturnReviewInput {
    returnId: ID!
    action: String!
    note: String
  }
  extend type Query {
    myCjReturns(orderId: ID!): [CjReturn!]!
    cjReturns(page: Int, limit: Int): [CjReturn!]!
  }
  extend type Mutation {
    requestCjReturn(input: CjReturnInput!): CjReturn!
    reviewCjReturn(input: CjReturnReviewInput!): CjReturn!
  }
`;

export const cjReturnQueries = {
  myCjReturns: (_: unknown, { orderId }: { orderId: string }, context: Identity) =>
    customerCjReturns(requireCjCustomer(context), orderId),
  cjReturns: (_: unknown, args: { page?: number | null; limit?: number | null }, context: Identity) =>
    listCjReturns(requireCjAdmin(context).companyId, args.page ?? 1, args.limit ?? 25),
};

export const cjReturnMutations = {
  requestCjReturn: (_: unknown, { input }: { input: unknown }, context: Identity) =>
    requestCjReturn(requireCjCustomer(context), input),
  reviewCjReturn: (_: unknown, { input }: { input: unknown }, context: Identity) => {
    const { companyId, staffId } = requireCjAdmin(context);
    return reviewCjReturn(companyId, staffId, input);
  },
};
