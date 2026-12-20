import test from "node:test";
import assert from "node:assert/strict";
import { stageProductImages } from "../Services/productImages";
test("old product images survive until the database save has committed", async () => {
  const deleted: string[] = [];
  const staged = await stageProductImages(["/uploads/old.jpg"], ["new"], ["/uploads/old.jpg"], "test", { upload: async () => "/uploads/new.jpg", remove: async (value: string) => { deleted.push(value); } });
  assert.deepEqual(deleted, []); assert.deepEqual(staged.images, ["/uploads/new.jpg"]);
  await staged.committed(); assert.deepEqual(deleted, ["/uploads/old.jpg"]);
});
test("failed product saves clean up only staged files, preserving existing photos", async () => {
  const deleted: string[] = [];
  const staged = await stageProductImages(["old"], ["file"], ["old"], "test", { upload: async () => "new", remove: async (value: string) => { deleted.push(value); } });
  await staged.rollback(); assert.deepEqual(deleted, ["new"]);
});
test("a partial upload failure rolls back only completed new files", async () => {
  const deleted: string[] = []; let uploads = 0;
  await assert.rejects(stageProductImages(["old"], [1, 2], ["old"], "test", { upload: async () => { if (++uploads === 2) throw Error("fixture failure"); return "new"; }, remove: async (value: string) => { deleted.push(value); } }), /fixture failure/);
  assert.deepEqual(deleted, ["new"]);
});
test("image ownership and total count are checked before I/O", async () => {
  const io = { upload: async () => assert.fail("must not upload"), remove: async () => assert.fail("must not delete") };
  await assert.rejects(stageProductImages(["own"], [], ["foreign"], "test", io), { statusCode: 400 });
  await assert.rejects(stageProductImages(["own"], [1,2,3,4,5], [], "test", io), { statusCode: 400 });
});
