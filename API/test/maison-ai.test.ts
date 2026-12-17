import { z } from "zod";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { aiEnabled, suggestProduct, validateDraft, readImage, MAX_BYTES } from "../Services/maisonProductAi";
const env = { MAISON_PRODUCT_AI_ENABLED: "true", OPENAI_API_KEY: "unit-test-only-placeholder" };
const input = { consent: true, language: "ar", notes: "معطف أسود" };
const draft = { title: "معطف", description: "معطف بقصة كلاسيكية", metaTitle: "معطف", metaDescription: "تفاصيل القطعة", colors: ["أسود"], tags: ["معطف"] };
const image = (mimetype: string, bytes: Buffer) => Promise.resolve({ mimetype, createReadStream: () => Readable.from([bytes]) });
const jpeg = Buffer.from([255,216,255,224,1,2,3,4,5,6,7,8]);
test("AI disabled by default even if a key exists", async () => {
  assert.equal(aiEnabled({ OPENAI_API_KEY: "placeholder" }), false);
  await assert.rejects(suggestProduct(input, null, { env: {}, fetchImpl: () => assert.fail("network called") }), { statusCode: 503 });
});
test("explicit consent and bounded input required before paid request", async () => {
  for (const value of [{ ...input, consent: false }, { ...input, language: "xx" }, { ...input, notes: "x".repeat(2001) }, { ...input, notes: "" }]) await assert.rejects(suggestProduct(value, null, { env, fetchImpl: () => assert.fail("network called") }), { statusCode: 400 });
});
test("photo bytes and size checked before provider request", async () => {
  for (const file of [image("image/svg+xml", jpeg), image("image/png", jpeg), image("image/jpeg", Buffer.alloc(MAX_BYTES + 1))]) await assert.rejects(readImage(file), { statusCode: 400 });
  assert.match((await readImage(image("image/jpeg", jpeg))) ?? "", /^data:image\/jpeg;base64,/);
});
test("structured draft is bounded, no prices or stock, no publication", async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async (url, options) => {
    assert.ok(options && typeof options.body === "string");
    calls++;
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    assert.equal(options.redirect, "error");
    const body = z.object({
      response_format: z.object({ json_schema: z.object({ strict: z.boolean() }) }),
      messages: z.tuple([z.object({ role: z.literal("system") }), z.object({
        role: z.literal("user"), content: z.array(z.object({ type: z.string() })),
      })]),
    }).parse(JSON.parse(options.body));
    assert.equal(body.response_format.json_schema.strict, true);
    assert.ok(body.messages[1].content.some(c => c.type === "image_url"));
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(draft) } }] });
  };
  assert.deepEqual(await suggestProduct(input, image("image/jpeg", jpeg), { env, fetchImpl }), draft);
  assert.equal(calls, 1);
  assert.equal(Object.hasOwn(draft, "price"), false);
});
test("rejects malformed or additional draft properties; strips markup", () => {
  assert.throws(() => validateDraft({ ...draft, price: 99 }), { statusCode: 503 });
  assert.throws(() => validateDraft({ ...draft, colors: [3] }), { statusCode: 503 });
  assert.equal(validateDraft({ ...draft, title: "<coat>" }).title, "coat");
});
test("provider errors never expose raw provider message or key", async () => {
  await assert.rejects(suggestProduct(input, null, { env, fetchImpl: async () => { throw Error(env.OPENAI_API_KEY); } }), e => e instanceof Error && "statusCode" in e && e.statusCode === 503 && !e.message.includes(env.OPENAI_API_KEY));
  await assert.rejects(suggestProduct(input, null, { env, fetchImpl: async () => Response.json({ choices: [{ finish_reason: "length", message: { content: JSON.stringify(draft) } }] }) }), { statusCode: 503 });
});
