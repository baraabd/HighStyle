import test from "node:test";
import assert from "node:assert/strict";
import { ApolloClient, InMemoryCache } from "@apollo/client";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import UploadHttpLink from "apollo-upload-client/UploadHttpLink.mjs";
import { isAccessDenied } from "../src/GraphQL/Queries/userQueries.ts";
import { UPLOAD_MEDIA } from "../src/GraphQL/Mutations/mediaMutations.ts";

test("staff access checks distinguish Apollo authorization failures from transport and validation errors", () => {
  const failure = (code: string) => new CombinedGraphQLErrors({
    errors: [{ message: "Other error" }, { message: "Request failed", extensions: { code } }],
  });
  assert.equal(isAccessDenied(failure("UNAUTHENTICATED")), true);
  assert.equal(isAccessDenied(failure("FORBIDDEN")), true);
  assert.equal(isAccessDenied(failure("BAD_USER_INPUT")), false);
  assert.equal(isAccessDenied(new Error("network unavailable")), false);
  assert.equal(isAccessDenied(undefined), false);
});

test("media mutation sends a multipart file through Apollo and reads the successful response", async () => {
  const image = new File(["test"], "sample.png", { type: "image/png" });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new UploadHttpLink({
      fetch: async (_url, init) => {
        const body = init?.body;
        assert.ok(body instanceof FormData);
        const file = body.get("1");
        assert.ok(file instanceof File);
        assert.equal(file.name, image.name);
        assert.equal(file.type, image.type);
        assert.equal(await file.text(), "test");
        assert.deepEqual(JSON.parse(String(body.get("map"))), { "1": ["variables.images.0"] });
        const operation = JSON.parse(String(body.get("operations")));
        assert.equal(operation.operationName, "UploadImages");
        assert.deepEqual(operation.variables.images, [null]);
        return Response.json({ data: { uploadImages: { success: true } } });
      },
    }),
  });
  const result = await client.mutate({
    mutation: UPLOAD_MEDIA,
    variables: { images: [image] },
  });
  assert.deepEqual(result.data, { uploadImages: { success: true } });
});
