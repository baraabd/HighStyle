import { gql } from "graphql-tag";

const permissionsTypeDef = gql`
  type Permission {
    id: ID!
    name: String!
    description: String!
    module: String!
  }

  type Query {
    permissions: [Permission]
  }
`;

export = permissionsTypeDef;
