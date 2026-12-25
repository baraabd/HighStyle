import { z } from "zod";
import { type Feature, https, RuleError } from "../core.ts";
import { buildServerConversionPayload, conversion, denied } from "./04.ts";
import { enqueue } from "../queue.ts";
type Input = z.infer<typeof conversion> & { endpointHost: string };
export function buildFirstPartyDispatch({ endpointHost, ...data }: Input) {
  const event = buildServerConversionPayload(data);
  if (!event) return [];
  z.hostname().parse(endpointHost);
  const {
    eventName,
    eventId,
    eventTimeUnix,
    valueEur,
    currency,
    hashedEmail,
    hashedPhone,
    personalized,
  } = event;
  const common = {
    endpointHost,
    eventId,
    eventName,
    valueEur,
    currency,
    personalized,
  };
  const value = { currency, value: valueEur };
  return [
    {
      ...common,
      platform: "meta_capi",
      body: {
        event_name: eventName,
        event_id: eventId,
        event_time: eventTimeUnix,
        action_source: "website",
        custom_data: value,
        user_data: {
          em: hashedEmail ? [hashedEmail] : undefined,
          ph: hashedPhone ? [hashedPhone] : undefined,
        },
      },
    },
    {
      ...common,
      platform: "tiktok_events_api",
      body: {
        event: eventName,
        event_id: eventId,
        event_time: eventTimeUnix,
        properties: value,
        user: { email: hashedEmail, phone: hashedPhone },
      },
    },
  ];
}
export default {
  title: "First-party events",
  description:
    "Use the browser event ID. Preview by default. Queue requires a configured server endpoint and explicit permissions.",
  example: {
    eventId: "evt-1",
    eventName: "AddToCart",
    valueEur: 59.555,
    consent: denied,
    queue: false,
  },
  async run(input, db) {
    const data = conversion.extend({ queue: z.boolean() }).parse(input);
    const url = process.env.EU_METRICS_URL;
    if (data.queue && (!url || !process.env.EU_METRICS_TOKEN))
      throw new RuleError("Metrics bridge is disabled");
    const endpointHost = url
      ? new URL(https.parse(url)).hostname
      : "metrics.example.eu";
    const events = buildFirstPartyDispatch({ ...data, endpointHost });
    if (!events.length) return { blocked: true };
    if (!data.queue) return events;
    return db.transaction(async (tx) => {
      const result = [];
      for (const event of events) {
        const id = [event.platform, event.eventName, event.eventId].join(":");
        result.push({ id, queued: await enqueue(tx, id, "metrics", event) });
      }
      return result;
    });
  },
} satisfies Feature;
