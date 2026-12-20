import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { upload } from "../Utilities/upload";
import { UPLOAD_ROOT, beneath, storedPath, deleteImageFromStorage } from "../Security/storage";
const directory = `ci-images-${randomUUID()}`;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32)]);
let external: string;
before(async () => { await fs.mkdir(path.join(UPLOAD_ROOT, directory), { recursive: true }); external = await fs.mkdtemp(path.join(os.tmpdir(), "highstyle-storage-")); });
after(async () => { await fs.rm(path.join(UPLOAD_ROOT, directory), { recursive: true, force: true }); await fs.rm(external, { recursive: true, force: true }); });
const file = (buffer: Buffer, mimetype = "image/png") => ({ filename: "untrusted-name.html", mimetype, createReadStream: () => Readable.from([buffer]) });

test("safe uploads use server-generated names, extension and a contained path", async () => {
  const url = await upload(Promise.resolve(file(png)), directory);
  assert.match(url, /^\/uploads\/ci-images-[^/]+\/[a-f0-9-]+\.png$/);
  assert.deepEqual(await fs.readFile(storedPath(url)), png);
  await deleteImageFromStorage(url);
  await deleteImageFromStorage(url); // idempotent cleanup
});
test("HTML/SVG and mismatched content types are refused", async () => {
  await assert.rejects(upload(file(Buffer.from("<html>bad content</html>")), directory), { statusCode: 400 });
  await assert.rejects(upload(file(Buffer.from("<svg></svg>"), "image/svg+xml"), directory), { statusCode: 400 });
});
test("path traversal and absolute paths are rejected", () => {
  for (const value of ["../secret", "company/../../secret", "/etc/passwd", "company\\secret", "x\0y"]) assert.throws(() => beneath(UPLOAD_ROOT, value));
  assert.throws(() => storedPath("/uploads/../server.js"));
  assert.throws(() => storedPath("/server.js"));
});
test("oversized and broken streams leave no partial files", async () => {
  const before = await fs.readdir(path.join(UPLOAD_ROOT, directory));
  await assert.rejects(upload(file(Buffer.concat([png, Buffer.alloc(8 * 1024 * 1024)])), directory), { statusCode: 413 });
  const broken = { filename: "broken.png", mimetype: "image/png", createReadStream: () => Readable.from((async function* () { yield png; throw new Error("stream failed"); })()) };
  await assert.rejects(upload(broken, directory));
  assert.deepEqual(await fs.readdir(path.join(UPLOAD_ROOT, directory)), before);
});
test("symlinks cannot move upload writes or deletions outside storage", async () => {
  const link = path.join(UPLOAD_ROOT, directory, "outside");
  await fs.symlink(external, link, "dir");
  await fs.writeFile(path.join(external, "protected.png"), png);
  await assert.rejects(upload(file(png), `${directory}/outside`), { statusCode: 400 });
  await assert.rejects(deleteImageFromStorage(`/uploads/${directory}/outside/protected.png`), { statusCode: 400 });
  assert.deepEqual(await fs.readFile(path.join(external, "protected.png")), png);
});
