import { gql, type TypedDocumentNode } from "@apollo/client";

export const NOTIFY_ME: TypedDocumentNode<{ notifyMe: string | null }, { email: string }> = gql`
  mutation NotifyMe($email: String!) {
    notifyMe(email: $email)
  }
`;
