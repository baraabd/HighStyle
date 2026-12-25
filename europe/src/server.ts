import { startWorker } from "./worker.ts";
import { receive } from "./queue.ts";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { ZodError } from "zod";
import { connect, RuleError, type Feature } from "./core.ts";
const db = await connect(".store");
const features = new Map<string, Feature>();
for (const file of (await readdir("src/features")).sort()) {
  if (/^\d\d\.ts$/.test(file))
    features.set(
      file.slice(0, 2),
      (await import("./features/" + file)).default,
    );
}
const host = "127.0.0.1:4070";
const files = new Map([
  ["/", ["text/html", await readFile("public/index.html", "utf8")]],
  ["/app.css", ["text/css", await readFile("public/app.css", "utf8")]],
  [
    "/app.js",
    [
      "text/javascript",
      stripTypeScriptTypes(await readFile("src/client.ts", "utf8")),
    ],
  ],
]);
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== host) return res.writeHead(403).end();
  const path = req.url ?? "";
  if (req.method === "GET" && path === "/published-reviews") {
    try {
      const rows = await db.query(
        "SELECT sku,material,size,stars,alt,photo FROM reviews ORDER BY published_at DESC LIMIT 20",
      );
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(rows.rows));
    } catch {
      return res.writeHead(503).end();
    }
  }
  const asset = files.get(path);
  if (asset && req.method === "GET")
    return res
      .writeHead(200, { "Content-Type": asset[0] + "; charset=utf-8" })
      .end(asset[1]);
  res.setHeader("Content-Type", "application/json");
  if (path === "/tools" && req.method === "GET")
    return res.end(JSON.stringify(Object.fromEntries(features)));
  if (
    req.method === "POST" &&
    (path === "/hooks/stripe" || path === "/hooks/shipping")
  ) {
    const stripe = path.endsWith("/stripe");
    const signature = req.headers[stripe ? "stripe-signature" : "x-signature"];
    const secret =
      process.env[stripe ? "EU_STRIPE_WEBHOOK_SECRET" : "EU_SHIPPING_SECRET"];
    if (typeof signature !== "string" || !secret)
      return res.writeHead(403).end();
    try {
      let raw = "";
      for await (const part of req.setEncoding("utf8")) {
        raw += part;
        if (raw.length > 500000) return res.writeHead(413).end();
      }
      return res.end(
        JSON.stringify(
          await receive(
            db,
            stripe ? "stripe" : "shipping",
            raw,
            signature,
            secret,
          ),
        ),
      );
    } catch {
      return res.writeHead(400).end();
    }
  }
  const tool = features.get(path.slice(1));
  if (
    !tool ||
    req.method !== "POST" ||
    req.headers.origin !== "http://" + host ||
    req.headers["content-type"] !== "application/json"
  )
    return res.writeHead(403).end();
  try {
    let body = "";
    for await (const part of req.setEncoding("utf8")) {
      body += part;
      if (body.length > 500000) return res.writeHead(413).end();
    }
    const result = await tool.run(JSON.parse(body), db);
    res.end(JSON.stringify(result));
  } catch (error) {
    const message =
      error instanceof ZodError
        ? error.issues
            .slice(0, 5)
            .map((i) => i.path.join(".") + " " + i.message)
            .join(" · ")
        : error instanceof RuleError
          ? error.message
          : "Operation failed. Check input and local storage.";
    res.writeHead(422).end(JSON.stringify({ message }));
  }
}).listen(4070, "127.0.0.1", () => console.log("http://" + host));
startWorker(db);
