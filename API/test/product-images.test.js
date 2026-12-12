"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { stageProductImages } = require("../Services/productImages");
test("old product images survive until the database save has committed", async () => {
  const deleted = [];
  const staged = await stageProductImages(["/uploads/old.jpg"], ["new"], ["/uploads/old.jpg"], "test", { upload: async () => "/uploads/new.jpg", remove: async value => deleted.push(value) });
  assert.deepEqual(deleted, []); assert.deepEqual(staged.images, ["/uploads/new.jpg"]);
  await staged.committed(); assert.deepEqual(deleted, ["/uploads/old.jpg"]);
});
test("failed product saves clean up only staged files, preserving existing photos", async () => {
  const deleted = [];
  const staged = await stageProductImages(["old"], ["file"], ["old"], "test", { upload: async () => "new", remove: async value => deleted.push(value) });
  await staged.rollback(); assert.deepEqual(deleted, ["new"]);
});
test("a partial upload failure rolls back only completed new files", async () => {
  const deleted = []; let uploads = 0;
  await assert.rejects(stageProductImages(["old"], [1, 2], ["old"], "test", { upload: async () => { if (++uploads === 2) throw Error("fixture failure"); return "new"; }, remove: async value => deleted.push(value) }), /fixture failure/);
  assert.deepEqual(deleted, ["new"]);
});
test("image ownership and total count are checked before any I/O", async () => {
  const io = { upload: async () => assert.fail("must not upload"), remove: async () => assert.fail("must not delete") };
  await assert.rejects(stageProductImages(["own"], [], ["foreign"], "test", io), e => e.statusCode === 400);
  await assert.rejects(stageProductImages(["own"], [1,2,3,4,5], [], "test", io), e => e.statusCode === 400);
});
