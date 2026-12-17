// schema.js
import { gql } from "graphql-tag";

const comingsoonTypeDef = gql`
  type ComingSoon {
    id: ID!
    email: String!
    createdAt: String!
  }

  type Query {
    getAllEmails: [ComingSoon!]!
  }

  type Mutation {
    notifyMe(email: String!): String
  }
`;

export = comingsoonTypeDef;
