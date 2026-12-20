import fs = require("node:fs");
import fsp = require("node:fs/promises");
import path = require("node:path");
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform, type Readable } from "node:stream";
import { UPLOAD_ROOT, beneath, realStoragePath } from "../Security/storage";
import CustomError = require("./CustomError");
type ImageType = { extension: string; matches: (bytes: Buffer) => boolean };
type Upload = { mimetype: string; createReadStream: () => Readable };
const types: Record<string, ImageType> = {
  "image/jpeg": { extension: ".jpg", matches: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { extension: ".png", matches: b => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  "image/gif": { extension: ".gif", matches: b => ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("ascii")) },
  "image/webp": { extension: ".webp", matches: b => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
};

function isUpload(value: unknown): value is Upload {
  return !!value && typeof value === "object" && "mimetype" in value && typeof value.mimetype === "string" &&
    Object.hasOwn(types, value.mimetype) && "createReadStream" in value && typeof value.createReadStream === "function";
}

export function matchesImage(mime: string, bytes: Buffer) {
  return bytes.length >= 12 && Object.hasOwn(types, mime) && types[mime].matches(bytes);
}

export async function resolveImage(value: unknown) {
  const resolved = await value;
  const file = resolved && typeof resolved === "object" && "file" in resolved ? resolved.file : resolved;
  if (!isUpload(file)) throw new CustomError("Only JPEG, PNG, GIF and WebP images are accepted", 400);
  return file;
}

export async function upload(value: unknown, subpath = "") {
  const file = await resolveImage(value);
  const type = types[file.mimetype];
  const directory = beneath(UPLOAD_ROOT, subpath);
  await fsp.mkdir(directory, { recursive: true });
  await realStoragePath(directory);
  const filename = `${randomUUID()}${type.extension}`;
  const destination = path.join(directory, filename);
  let bytes = 0;
  let prefix: Buffer = Buffer.alloc(0);
  let validated = false;
  const validate = new Transform({ transform(chunk: Buffer, _encoding, callback) {
    bytes += chunk.length;
    if (bytes > 8 * 1024 * 1024) return callback(new CustomError("Image exceeds the 8 MiB limit", 413));
    if (!validated) {
      prefix = prefix.length ? Buffer.concat([prefix, chunk]) : chunk;
      if (prefix.length < 12) return callback();
      if (!matchesImage(file.mimetype, prefix)) return callback(new CustomError("Image content does not match its declared type", 400));
      validated = true;
      callback(null, prefix);
      prefix = Buffer.alloc(0);
    } else callback(null, chunk);
  }, flush(callback) { callback(validated ? null : new CustomError("Invalid or empty image", 400)); } });
  try {
    await pipeline(file.createReadStream(), validate, fs.createWriteStream(destination, { flags: "wx" }));
    return `/uploads/${path.relative(UPLOAD_ROOT, destination).split(path.sep).join("/")}`;
  } catch (error) {
    await fsp.unlink(destination).catch(() => {});
    throw error;
  }
}
