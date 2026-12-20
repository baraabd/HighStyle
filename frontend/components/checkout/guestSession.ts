import { gql, type ApolloClient, type TypedDocumentNode } from "@apollo/client";

const BEGIN_GUEST: TypedDocumentNode<{ beginGuestCheckout: { id: string } }> = gql`
  mutation BeginGuestCheckout { beginGuestCheckout { id } }
`;

// Multiple product cards can be used before the first session cookie arrives.
const pending = new WeakMap<ApolloClient, Promise<string>>();
export function beginGuest(client: ApolloClient) {
  const active = pending.get(client);
  if (active) return active;
  const session = client.mutate({ mutation: BEGIN_GUEST, fetchPolicy: "no-cache" }).then(result => {
    const id = result.data?.beginGuestCheckout.id;
    if (!id) throw new Error("Missing guest reference");
    return id;
  }).finally(() => pending.delete(client));
  pending.set(client, session);
  return session;
}
