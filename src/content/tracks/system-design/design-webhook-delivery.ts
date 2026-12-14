import type { Lesson } from "../../types";

export const designWebhookDelivery: Lesson = {
  id: "design-webhook-delivery",
  title: "Design a webhook delivery system",
  summary:
    "Deliver events to thousands of customer endpoints reliably: queue-based delivery, retries with backoff, HMAC signatures, receiver idempotency, isolation and replay.",
  minutes: 6,
  level: "advanced",
  tags: [
    "webhooks",
    "callbacks",
    "event delivery",
    "HMAC",
    "signature verification",
    "at-least-once",
    "retries",
    "exponential backoff",
    "dead letter queue",
    "DLQ",
    "replay",
    "outbox pattern",
    "noisy neighbor",
    "SSRF",
  ],
  concepts: [
    {
      id: "sd-webhook-queue-delivery",
      name: "Queue-based webhook delivery",
      summary:
        "Events are recorded durably and delivered by background workers, decoupling the producer from slow or failing customer endpoints.",
    },
    {
      id: "sd-webhook-hmac-signing",
      name: "HMAC webhook signing",
      summary:
        "The sender signs a timestamp plus the raw body with a per-endpoint secret so receivers can verify authenticity and reject replays.",
    },
    {
      id: "sd-webhook-receiver-idempotency",
      name: "Receiver-side idempotency",
      summary:
        "Because delivery is at-least-once, receivers deduplicate on the event id before applying side effects.",
    },
    {
      id: "sd-webhook-endpoint-isolation",
      name: "Per-endpoint isolation",
      summary:
        "Limiting concurrency and backlog per endpoint so one slow or failing customer cannot delay everyone else's deliveries.",
    },
  ],

  intro: `A **webhook** is an HTTP POST your system sends to a customer-supplied URL when something happens — \`invoice.paid\`, \`order.shipped\`. A webhook delivery system turns internal events into those requests, reliably, for thousands of endpoints you don't control and many of which are slow, flaky or down.

The core design: record each event durably, deliver it from **background workers via a queue**, **retry with exponential backoff** for hours or days, **sign** each request so receivers can verify it came from you, and **isolate endpoints** so one broken customer can't stall the rest. Delivery is **at-least-once**, so receivers must be idempotent, and failures that exhaust retries go somewhere they can be inspected and **replayed**.`,

  why: `Webhooks are how most SaaS and payment platforms integrate with their customers, and they fail in the open: endpoints time out, return 500s during deploys, or vanish. A naive "POST inline when the event happens" design loses events, slows your own requests, and lets one customer's broken endpoint consume all your workers. On the receiving side, unsigned or non-idempotent handlers lead to spoofed events and double-shipped orders.`,

  explanation: `### Architecture

\`\`\`mermaid
graph LR
  P["Product service"] --> O["Outbox table"]
  O --> R["Relay"]
  R --> Q["Delivery queue"]
  Q --> W["Delivery workers"]
  W --> E["Customer endpoint"]
  W --> L["Attempt log"]
  W --> D["Failed / DLQ"]
\`\`\`

1. **Capture** — the product service writes the event in the same database transaction as the business change (the **transactional outbox**), so an event exists if and only if the change committed.
2. **Fan out** — a relay reads the outbox, finds subscribed endpoints, and enqueues one delivery job per (event, endpoint).
3. **Deliver** — workers POST the payload with a short timeout (typically 5–30 s). Any 2xx is success; everything else, including timeouts, is a failure to retry. Every attempt is logged with status, latency and response snippet so customers can debug.

### Retries with backoff

Retry failed deliveries on an exponential schedule with jitter, e.g. 1 min, 5 min, 30 min, 2 h, 6 h, then every 12 h, for a total window of about 1–3 days. Stripe, for example, documents retrying live-mode webhooks for up to three days. Long windows let customers survive an outage or a bad deploy without losing events.

Treat 4xx carefully: \`410 Gone\` can mean "stop sending"; most other 4xx are still retried because a misconfigured receiver often gets fixed.

### Per-endpoint isolation

One endpoint that takes 30 s to time out on every request can occupy every worker. Defences:

- **Concurrency caps per endpoint** (e.g. at most 10 in-flight requests), with excess jobs waiting in that endpoint's own backlog.
- **Circuit breaking** — after many consecutive failures, pause the endpoint and probe periodically instead of attempting every event.
- **Auto-disable and notify** after days of failures, so dead endpoints stop consuming resources.

### Signing with HMAC

Each endpoint gets a random secret. The sender computes \`HMAC-SHA256(secret, timestamp + "." + raw_body)\` and sends the timestamp and signature in a header. The receiver recomputes it over the **exact raw bytes** received, compares in constant time, and rejects timestamps older than a few minutes to block replays of captured requests. Support two active secrets during rotation.

### Ordering and idempotency

Retries and parallel workers mean events can arrive **out of order** and **more than once**. Include a unique event id and a creation timestamp in every payload. Receivers should:

- Record processed event ids (a unique constraint is enough) and skip duplicates.
- Treat the event as a notification and, where order matters, fetch the current state from your API rather than trusting the payload's snapshot.
- Return 2xx quickly and do the real work asynchronously.

### Dead letters and replay

When retries are exhausted, mark the delivery as failed and keep it. Expose failed and recent deliveries in a dashboard and API with a **replay** action, so a customer who fixes their endpoint can resend a day's events.`,

  deepDives: [
    {
      title: "Webhook URLs are an SSRF risk",
      body: `Customers choose the URL your workers will request, from inside your network. Without care, \`http://169.254.169.254/latest/meta-data/\` (a cloud metadata service) or \`http://10.0.0.5:6379/\` becomes a request your infrastructure makes on an attacker's behalf — **server-side request forgery**.

Defences:

- Resolve the hostname and reject private, loopback, link-local and other reserved ranges (IPv4 and IPv6).
- Check the IP **at connection time**, not only at registration: DNS can change after validation (DNS rebinding). Pin the resolved IP for the request.
- Don't follow redirects, or re-validate each hop.
- Run delivery workers in an isolated network segment with egress only to the public internet.
- Require HTTPS for production endpoints.`,
    },
  ],

  example: {
    title: "Signing and verifying a webhook (Node.js)",
    body: `Sender:

\`\`\`ts
import { createHmac } from "node:crypto";

function signatureHeader(secret: string, rawBody: string, now = Date.now()): string {
  const t = Math.floor(now / 1000);
  const sig = createHmac("sha256", secret).update(t + "." + rawBody).digest("hex");
  return "t=" + t + ",v1=" + sig;
}
\`\`\`

Receiver — note it verifies the **raw** body, before any JSON parsing:

\`\`\`ts
import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_S = 300;

export function verify(secret: string, rawBody: Buffer, header: string): boolean {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=", 2)));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return false;

  const expected = createHmac("sha256", secret)
    .update(t + ".")
    .update(rawBody)
    .digest();
  const given = Buffer.from(parts.v1 ?? "", "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
\`\`\`

\`timingSafeEqual\` throws on buffers of different length, hence the length check first. Then deduplicate:

\`\`\`sql
INSERT INTO processed_webhooks (event_id) VALUES ($1)
ON CONFLICT (event_id) DO NOTHING;
-- 0 rows inserted => duplicate delivery: return 200 and do nothing else
\`\`\`

Do the insert in the same transaction as the side effect, so a crash can't record the event as processed without the work being done.`,
  },

  scenario: {
    title: "One customer's endpoint delayed everyone's webhooks",
    body: `A platform ran 200 delivery workers pulling from one shared queue, with a 30-second timeout. A large customer's endpoint started hanging on every request after a bad deploy. That customer generated about 15% of events, and each of their deliveries held a worker for the full 30 s while other events took well under a second.

Within minutes nearly all workers were stuck waiting on that one endpoint. Queue latency for **every** customer went from seconds to over an hour, and retries for the failing endpoint added still more jobs.

**Fix:**

1. Per-endpoint concurrency caps (default 10 in-flight), enforced with a Redis counter; jobs over the cap are deferred to that endpoint's backlog rather than blocking a worker.
2. Timeout lowered to 10 s, with documentation telling receivers to acknowledge fast and process asynchronously.
3. A circuit breaker that pauses an endpoint after 20 consecutive failures and probes every minute.
4. Alerting on per-endpoint backlog age, not just total queue depth.

A later incident with a different customer affected only that customer.`,
  },

  misconceptions: [
    {
      myth: "If the sender retries correctly, each webhook is delivered exactly once.",
      reality:
        "A receiver can process the request but time out before responding; the sender must retry. Delivery is at-least-once, so receivers must deduplicate by event id.",
    },
    {
      myth: "It's fine to verify the signature against `JSON.stringify(req.body)`.",
      reality:
        "Re-serialised JSON can differ from the bytes that were signed (key order, whitespace, number formatting). Verify against the raw request body.",
    },
    {
      myth: "Webhooks arrive in the order the events happened.",
      reality:
        "Retries and parallel workers reorder deliveries. Use event timestamps or fetch current state from the API when order matters.",
    },
  ],

  questions: [
    {
      id: "design-webhook-delivery-q1",
      type: "mcq",
      conceptId: "sd-webhook-hmac-signing",
      prompt: "Why does a webhook signature typically cover a **timestamp** as well as the body?",
      options: [
        {
          text: "So the receiver can sort events into the order they occurred.",
          explanation:
            "The timestamp is the signing time, not necessarily event time, and ordering isn't its purpose.",
        },
        {
          text: "So a captured request can't be replayed later, because the receiver rejects stale timestamps.",
          explanation:
            "Correct. Including the timestamp in the signed data means an attacker can't change it, and old requests fall outside the tolerance window.",
        },
        {
          text: "Because HMAC-SHA256 requires a nonce to be secure.",
          explanation: "HMAC needs no nonce; the timestamp is there for replay protection.",
        },
        {
          text: "So the receiver can tell which signing secret was used.",
          explanation: "Secret selection is usually by endpoint, or by trying each active secret during rotation.",
        },
      ],
      answer: 1,
    },
    {
      id: "design-webhook-delivery-q2",
      type: "scenario",
      conceptId: "sd-webhook-receiver-idempotency",
      prompt:
        "Your `order.paid` handler ships goods, then returns 200. Occasionally customers get two shipments. Logs show the sender delivered the same event id twice, 1 minute apart. What should you change?",
      options: [
        {
          text: "Ask the sender to stop retrying.",
          explanation:
            "Retries are how at-least-once delivery survives failures; without them you'd lose events instead of duplicating them.",
        },
        {
          text: "Increase your handler's timeout so it always responds before the sender gives up.",
          explanation:
            "This reduces duplicates but can't eliminate them; network failures can still lose the 200 response.",
        },
        {
          text: "Record the event id under a unique constraint in the same transaction as creating the shipment, and skip events already recorded.",
          explanation:
            "Correct. Deduplicating on the event id makes the handler idempotent, so duplicate deliveries are harmless.",
        },
        {
          text: "Ignore any event received less than 5 minutes after one with the same type.",
          explanation: "This drops legitimate distinct events of the same type and still misses duplicates arriving later.",
        },
      ],
      answer: 2,
    },
    {
      id: "design-webhook-delivery-q3",
      type: "truefalse",
      conceptId: "sd-webhook-endpoint-isolation",
      prompt:
        "With a single shared worker pool and no per-endpoint limits, one endpoint that hangs until timeout can delay deliveries to all other customers.",
      answer: true,
      explanation:
        "True. Its requests hold workers for the full timeout, so they consume a disproportionate share of capacity and the shared queue backs up.",
    },
    {
      id: "design-webhook-delivery-q4",
      type: "short",
      conceptId: "sd-webhook-queue-delivery",
      prompt:
        "Why use a transactional outbox rather than publishing the webhook event to a queue directly after committing the business change?",
      reference:
        "Committing to the database and publishing to the queue are two separate systems, so a crash between them either loses the event or publishes one for a change that rolled back. Writing the event to an outbox table in the same transaction makes it atomic with the change. A relay then publishes outbox rows, retrying until it succeeds.",
      keyPoints: [
        "DB commit and queue publish are not atomic",
        "Crash between them loses or invents events",
        "Outbox row commits with the business change",
        "Relay publishes with retries (at-least-once)",
      ],
    },
  ],

  takeaways: [
    "Record webhook events durably (transactional outbox) and deliver them from background workers, never inline with the user's request.",
    "Retry with exponential backoff and jitter over hours to days, and log every attempt for customer debugging.",
    "Sign `timestamp.raw_body` with a per-endpoint HMAC secret; receivers verify the raw bytes in constant time and reject stale timestamps.",
    "Delivery is at-least-once and unordered, so receivers deduplicate by event id and fetch current state when order matters.",
    "Isolate endpoints with concurrency caps and circuit breakers, and keep failed deliveries replayable.",
  ],
};
