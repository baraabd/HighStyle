import { Injectable } from "@nestjs/common";
import { Readable } from "node:stream";
import { parse } from "csv-parse";
import { SaxesParser } from "saxes";
import { parseFeedRow, vendorIds } from "./products";
import { BrandsGatewayClient, bytes } from "./supplier";

type Feed = "CSV" | "XML";
const fieldName = /^[a-z][a-z0-9_]{0,40}$/;
const maxRecord = 32_768;

function csvRows(data: AsyncIterable<Uint8Array>): AsyncIterable<unknown> {
  const parser = parse({
    bom: true, skip_empty_lines: true, max_record_size: maxRecord,
    columns: (names: string[]) => {
      if (new Set(names).size !== names.length || names.some(name => !fieldName.test(name))) {
        throw new Error("BG_CSV_COLUMNS");
      }
      return names;
    },
  });
  return Readable.from(data, { objectMode: false }).compose(parser);
}

async function* xmlRows(data: AsyncIterable<Uint8Array>) {
  const parser = new SaxesParser();
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const ready: Record<string, string>[] = [];
  let depth = 0;
  let row: Record<string, string> = Object.create(null);
  let length = 0;
  let field = "";

  function invalid(): never { throw new Error("BG_INVALID_XML"); }
  function append(text: string) {
    if (depth !== 3) {
      if (text.trim()) invalid();
      return;
    }
    length += text.length;
    if (length > maxRecord) invalid();
    row[field] += text;
  }

  parser.on("doctype", invalid);
  parser.on("opentag", ({ name, attributes }) => {
    depth++;
    if (Object.keys(attributes).length || depth > 3) invalid();
    if (depth === 1 && name !== "products") invalid();
    if (depth === 2 && name !== "product") invalid();
    if (depth === 3) {
      if (!fieldName.test(name) || Object.hasOwn(row, name) || Object.keys(row).length >= 64) invalid();
      field = name;
      row[field] = "";
    }
  });
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => {
    if (depth === 2) {
      ready.push(row);
      row = Object.create(null);
      length = 0;
    }
    depth--;
  });
  for await (const chunk of data) {
    parser.write(utf8.decode(chunk, { stream: true }));
    yield* ready;
    ready.length = 0;
  }
  parser.write(utf8.decode()).close();
  yield* ready;
}

async function download(url: URL): Promise<Response> {
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error("BG_INVALID_FEED_URL");
  // Deliberately never forward the Shopwoo bearer token to a feed/CDN.
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000), redirect: "error" });
  if (!response.ok) throw new Error("BG_FEED_UNAVAILABLE");
  return response;
}

@Injectable()
export class FeedService {
  constructor(private readonly client: BrandsGatewayClient) {}

  private async open(source: Feed): Promise<Response> {
    if (process.env.BG_FEED_URL) return download(new URL(process.env.BG_FEED_URL));
    if (source !== "CSV") throw new Error("BG_FEED_URL_REQUIRED");
    const response = await this.client.csv();
    if (response.status !== 302) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) throw new Error("BG_FEED_REDIRECT");
    const target = new URL(location, "https://nova.shopwoo.com");
    if (target.hostname !== (process.env.BG_FEED_HOST || "nova.shopwoo.com")) throw new Error("BG_FEED_REDIRECT");
    return download(target);
  }

  async *read(source: Feed) {
    const allowed = vendorIds();
    const data = bytes(await this.open(source), 128 * 1024 * 1024);
    const rows = source === "CSV" ? csvRows(data) : xmlRows(data);
    for await (const input of rows) {
      const row = parseFeedRow(input, allowed);
      if (row) yield row;
    }
  }
}
