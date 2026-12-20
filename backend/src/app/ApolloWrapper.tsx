"use client";
import { useState, type PropsWithChildren } from "react";
import { ApolloClient, InMemoryCache } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import UploadHttpLink from "apollo-upload-client/UploadHttpLink.mjs";
export function ApolloWrapper({ children }: PropsWithChildren) {
  const [client] = useState(() => new ApolloClient({
    cache: new InMemoryCache(),
    link: new UploadHttpLink({ uri: process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT || "/api/graphql", credentials: "include", headers: { "Apollo-Require-Preflight": "true", "X-HighStyle-Client": "admin" } }),
  }));
  return <ApolloProvider client={client}>{children}</ApolloProvider>;
}
