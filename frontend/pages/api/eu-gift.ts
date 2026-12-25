import type { NextApiRequest, NextApiResponse } from "next";
export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };
export default async function gift(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.NEXT_PUBLIC_EU_STUDIO !== "true")
    return res.status(404).end();
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !["read", "update"].includes(req.body?.action)
  )
    return res.status(400).end();
  const { action, ownerKey, publicSlug, gift, lock } = req.body;
  if (!/^[a-zA-Z0-9_-]{43}$/.test(publicSlug)) return res.status(400).end();
  try {
    const result = await fetch("http://127.0.0.1:4070/06", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://127.0.0.1:4070",
      },
      body: JSON.stringify({ action, ownerKey, publicSlug, gift, lock }),
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (!result.ok) return res.status(422).end();
    const data = await result.json();
    if (action === "read") {
      if (!data[0]?.content) return res.status(404).end();
      return res.json(JSON.parse(data[0].content));
    }
    return res.json({ locked: data.locked });
  } catch {
    return res.status(503).end();
  }
}
