import { gql } from "@apollo/client";

export const LOGIN_USER = gql`
  mutation Login($email: String!, $rememberMe: Boolean!, $password: String!) {
    login(email: $email, rememberMe: $rememberMe, password: $password) {
      user { id }
    }
  }
`;

export const LOGOUT_USER = gql`
  mutation Logout {
    logout
  }
`;
