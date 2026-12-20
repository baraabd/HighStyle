import { gql, type TypedDocumentNode } from "@apollo/client";

export type Customer = { isGuest?: boolean; id: string; email: string; firstname: string | null; lastname: string | null };
type Registration = { firstname: string; lastname: string; email: string };

export const REGISTER_USER: TypedDocumentNode<{ createCustomer: Customer }, { input: Registration; password: string }> = gql`
  mutation CreateCustomer($input: CustomerInput!, $password: String!) {
    createCustomer(input: $input, password: $password) {
      id
      firstname
      lastname
      email
    }
  }
`;

export const LOGIN_USER: TypedDocumentNode<{ loginCustomer: { customer: Customer } }, { email: string; password: string }> = gql`
  mutation LoginCustomer($email: String!, $password: String!) {
    loginCustomer(email: $email, password: $password) {
      customer {
        id
        email
        firstname
        lastname
      }
    }
  }
`;

export const LOGOUT_USER: TypedDocumentNode<{ logout: boolean }> = gql`
  mutation Logout {
    logout
  }
`;

export const FORGET_PASSWORD: TypedDocumentNode<{ forgetPassword: { message: string } | null }, { email: string }> = gql`
  mutation ForgetPassword($email: String!) {
    forgetPassword(email: $email) {
      message
    }
  }
`;

export const RESET_PASSWORD: TypedDocumentNode<{ resetPassword: { message: string } | null }, { token: string; newPassword: string }> = gql`
  mutation ResetPassword($token: String!, $newPassword: String!) {
    resetPassword(token: $token, newPassword: $newPassword) {
      message
    }
  }
`;
