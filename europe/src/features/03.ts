import { z } from "zod";
import { type Feature, RuleError } from "../core.ts";
export default {
  title: "Execution queue",
  description: "Last 100 jobs. Enter a failed or dead job ID to requeue it.",
  example: { retryId: "", hours: 168 },
  async run(input, db) {
    const { retryId, hours } = z
      .object({
        retryId: z.string().max(300),
        hours: z.int().positive().max(8760),
      })
      .parse(input);
    if (retryId) {
      const result = await db.query(
        "UPDATE jobs SET status='queued',due=now(),attempts=0 WHERE id=$1 AND status IN ('failed','dead') RETURNING id",
        [retryId],
      );
      if (!result.rows.length) throw new RuleError("Job is not retryable");
    }
    return (
      await db.query(
        "SELECT id,kind,status,attempts,due,last_error FROM jobs WHERE due>=now()-$1 * interval '1 hour' ORDER BY due DESC LIMIT 100",
        [hours],
      )
    ).rows;
  },
} satisfies Feature;
