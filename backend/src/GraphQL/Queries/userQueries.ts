import { gql } from "@apollo/client";
import { CombinedGraphQLErrors } from "@apollo/client/errors";

export function isAccessDenied(error: unknown) {
  return CombinedGraphQLErrors.is(error) && error.errors.some(({ extensions }) =>
    extensions?.code === "UNAUTHENTICATED" || extensions?.code === "FORBIDDEN");
}

export const GET_ALL_PERMISSIONS = gql`
  query Permissions {
    permissions {
      id
      name
      description
      module
    }
  }
`;

export type Permission = { module: string; name: string; id: string };
export type Staff = {
  id: string;
  firstname: string | null;
  lastname: string | null;
  email: string;
  image: string | null;
  role: string | null;
  company: string | null;
  permissions: Permission[] | null;
};
export type Me = { me: Staff | null };

export function groupPermissions(permissions: Permission[] = []) {
  const groups: Record<string, Permission[]> = Object.create(null);
  for (const permission of permissions) {
    if (permission.module) (groups[permission.module] ??= []).push(permission);
  }
  return groups;
}

export const USER_LIST = gql`
  query Users($page: Int!, $limit: Int!) {
    users(page: $page, limit: $limit) {
      totalCount
      users { id email firstname lastname image }
    }
  }
`;

export const USER_BY_ID = gql`
  query UserById($userId: ID!) {
    userById(userId: $userId) {
      id
      email
      firstname
      lastname
      company
      image
      role
      permissions
    }
  }
`;

export const GET_USER = gql`
  query Me {
    me {
      id
      email
      firstname
      lastname
      company
      image
      role
      permissions {
        id
        module
        name
        description
      }
    }
  }
`;
