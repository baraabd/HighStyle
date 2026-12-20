import { z } from "zod";

// Validate GraphQL framing before each assertion narrows its own selection.
export const graphqlResponse = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z.array(z.object({ extensions: z.object({ code: z.string() }) })).optional(),
});
