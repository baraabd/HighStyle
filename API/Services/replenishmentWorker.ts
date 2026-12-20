import Replenishment = require("../Model/replenishmentModel");
import { runCycle } from "./replenishment";

export async function processDue(now = new Date()) {
  const due = await Replenishment.find({ status: "ACTIVE", nextAt: { $lte: now } })
    .select("_id").sort({ nextAt: 1, _id: 1 }).limit(50).lean();
  let processed = 0;
  let failed = 0;
  for (const plan of due) {
    try {
      if (await runCycle(String(plan._id), now)) processed++;
    } catch {
      // A transient failure leaves the plan due for the next run.
      failed++;
    }
  }
  return { processed, failed };
}

export function startReplenishments() {
  let running: Promise<void> | undefined;
  function tick() {
    if (running) return;
    running = processDue().then(({ failed }) => {
      if (failed) console.error("Replenishment cycles awaiting retry", failed);
    }).catch(() => console.error("Replenishment scheduler unavailable")).finally(() => { running = undefined; });
  }
  const timer = setInterval(tick, 60_000);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
