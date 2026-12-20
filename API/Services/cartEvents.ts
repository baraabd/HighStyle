import type { Response } from "express";
import Cart = require("../Model/cartModel");

// One stream per server process. A change carries no cart data to the browser.
// Clients reauthenticate when taking a snapshot or renewing the short wait.
const listeners = new Map<string, Set<(changed: boolean) => void>>();
let stream: { close(): unknown } | undefined;
let idle: NodeJS.Timeout | undefined;
let retryAt = 0;
let count = 0;

function start() {
  if (stream) return;
  const connection = Cart.watch();
  stream = connection;
  connection.on("change", (event: unknown) => {
    if (!event || typeof event !== "object" || !("documentKey" in event)) return;
    const key = event.documentKey;
    if (!key || typeof key !== "object" || !("_id" in key)) return;
    listeners.get(String(key._id))?.forEach(notify => notify(true));
  });
  const interrupted = () => {
    if (stream !== connection) return;
    stream = undefined;
    retryAt = Date.now() + 60_000;
    listeners.forEach(group => group.forEach(notify => notify(false)));
    void Promise.resolve(connection.close()).catch(() => undefined);
  };
  connection.on("error", interrupted);
  connection.on("close", interrupted);
}

export function waitForCart(cartId: string, response: Response) {
  const group = listeners.get(cartId) ?? new Set<(changed: boolean) => void>();
  if (count >= 2_000 || group.size >= 8 || Date.now() < retryAt) {
    response.status(204).end();
    return;
  }
  clearTimeout(idle);
  start();
  const finish = (changed: boolean) => {
    if (!group.delete(finish)) return;
    clearTimeout(deadline);
    count--;
    if (!group.size) listeners.delete(cartId);
    if (!count) idle = setTimeout(() => {
      const current = stream;
      stream = undefined;
      void Promise.resolve(current?.close()).catch(() => undefined);
    }, 15_000).unref();
    if (!response.destroyed) response.status(changed ? 200 : 204).end();
  };
  const deadline = setTimeout(() => finish(false), 20_000);
  group.add(finish);
  count++;
  listeners.set(cartId, group);
  response.once("close", () => finish(false));
}
