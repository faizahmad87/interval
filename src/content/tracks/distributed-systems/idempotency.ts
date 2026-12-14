import type { Lesson } from "../../types";

export const idempotency: Lesson = {
  id: "idempotency",
  title: "Idempotency",
  summary:
    "Making an operation safe to run twice, so retries and duplicate deliveries don't charge a customer twice.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "idempotent",
    "idempotency key",
    "Idempotency-Key header",
    "duplicate messages",
    "at-least-once delivery",
    "exactly-once",
    "deduplication",
    "webhooks",
    "unique constraint",
    "upsert",
    "ON CONFLICT",
  ],
  concepts: [
    {
      id: "idempotent-operation",
      name: "Idempotent operation",
      summary: "An operation whose effect is the same whether it is applied once or many times.",
    },
    {
      id: "idempotency-key",
      name: "Idempotency key",
      summary:
        "A client-chosen unique ID sent with a request so the server can recognise a retry and return the original result.",
    },
    {
      id: "at-least-once-dedup",
      name: "At-least-once delivery and deduplication",
      summary:
        "Reliable delivery over an unreliable network means duplicates; consumers must deduplicate, typically with a unique constraint.",
    },
  ],

  intro: `An operation is **idempotent** if doing it twice has the same effect as doing it once. "Set the user's email to a@b.com" is idempotent; "add $10 to the balance" is not.

In distributed systems, duplicates are normal: a client times out and retries a request that actually succeeded, or a queue redelivers a message because the acknowledgement was lost. Since you can't stop duplicates from arriving, you make the *handler* idempotent — usually by attaching a unique ID to each logical operation and recording which IDs you've already processed.`,

  why: `Every retry, every webhook and every message queue consumer in your system can see the same request more than once. If the handler isn't idempotent, you get double charges, duplicate orders, two welcome emails, or an inventory count that drifts. These bugs are rare enough to escape testing and common enough to hit production weekly at scale — and they're painful to clean up after the fact.`,

  explanation: `### Why duplicates are unavoidable

When a client sends a request and the response never arrives, it can't tell which of these happened:

1. The request was lost before reaching the server.
2. The server processed it, and the *response* was lost.
3. The server is still processing it.

The only way to make sure the operation happens is to retry — which, in case 2 or 3, sends it twice. The same applies to message brokers: if a consumer processes a message but crashes before acknowledging, the broker redelivers it. This is **at-least-once delivery**, and it is what SQS standard queues, RabbitMQ with manual acks, Kafka consumers committing offsets after processing, and virtually every webhook provider give you.

"Exactly-once delivery" across a network isn't achievable in general. What you *can* build is **exactly-once effect**: at-least-once delivery plus an idempotent handler.

### Naturally idempotent vs. not

| Idempotent | Not idempotent |
| --- | --- |
| \`UPDATE users SET email = 'a@b.com' WHERE id = 7\` | \`UPDATE accounts SET balance = balance + 10\` |
| \`DELETE FROM sessions WHERE id = 'abc'\` | \`INSERT INTO orders (...) VALUES (...)\` with a generated ID |
| HTTP \`PUT\`, \`DELETE\` (by spec) | HTTP \`POST\` (by default) |
| "Mark invoice 42 as paid" | "Charge the card $50" |

You can often redesign an operation to be idempotent: replace "increment by 10" with "record payment \`pay_123\` of $10" and derive the balance from recorded payments.

### Idempotency keys

For operations that are inherently not idempotent (creating a charge, placing an order), the client generates a unique **idempotency key** for each *logical* operation and sends it with every attempt. Stripe's API popularised this with the \`Idempotency-Key\` header:

\`\`\`http
POST /v1/charges HTTP/1.1
Idempotency-Key: 9f1c2e4a-6b7d-4c1e-8a2f-0d3b5e7c9a11
Content-Type: application/x-www-form-urlencoded

amount=5000&currency=usd&customer=cus_123
\`\`\`

The server:

1. Looks up the key. If it has a stored result, it returns that result without doing the work again.
2. If the key is **in progress** (another attempt is running), it returns a conflict (409) rather than running in parallel.
3. Otherwise it records the key, does the work, and stores the response against the key.

Two rules matter: the key must be generated **once per logical operation, before the first attempt** (not per retry), and the server should reject reuse of a key with a different request body.

### Use the database to enforce it

Checking "have I seen this ID?" with a \`SELECT\` and then inserting is a race: two concurrent deliveries can both see "not seen". Let a **unique constraint** do the arbitration, ideally in the **same transaction** as the side effect:

\`\`\`sql
BEGIN;
INSERT INTO processed_events (event_id) VALUES ('evt_1Nq...')
  ON CONFLICT (event_id) DO NOTHING;
-- If 0 rows were inserted, this is a duplicate: ROLLBACK and return 200.
UPDATE orders SET status = 'paid' WHERE id = 981;
COMMIT;
\`\`\`

Because the dedup record and the effect commit atomically, a crash between them can't leave you with "marked as processed but not actually done" or the reverse.`,

  deepDives: [
    {
      title: "When the side effect isn't in your database",
      body: `The transactional trick only works if the effect is in the same database as the dedup table. If the handler calls an external API (send an email, charge a card), you can't wrap both in one transaction.

Options:

- **Pass the key downstream.** If the external API supports idempotency keys (Stripe, Adyen, many payment and messaging APIs do), derive the key from your own event ID — e.g. \`charge-for-order-981\` — so even if your handler runs twice, the provider deduplicates.
- **Record intent, then act, then record completion.** Store a row with \`status = 'pending'\` and the key, call the provider, then mark it \`done\`. On retry, a \`pending\` row means "we may have called the provider" — reconcile by querying the provider rather than blindly calling again.
- **Transactional outbox.** Write the outgoing message to an \`outbox\` table in the same transaction as your state change; a separate relay publishes it (at-least-once). The receiver deduplicates by message ID.

There is no general way to make "call an external system exactly once" atomic with your database; you push idempotency to whichever side can enforce it.`,
    },
    {
      title: "How long to keep keys",
      body: `Dedup records can't be kept forever on a high-volume system. Keep them at least as long as the longest plausible redelivery window:

- Stripe documents that idempotency keys can be pruned after they are at least 24 hours old.
- Webhook providers typically retry for hours to days (Stripe retries live-mode webhooks for up to 3 days).
- SQS FIFO deduplication uses a fixed 5-minute window.

Pick a retention comfortably longer than your upstream's retry window and delete older rows with a scheduled job or a TTL index. If a key arrives after its record has been pruned, it will be processed again — so this is a deliberate trade-off, not a guarantee.`,
    },
  ],

  example: {
    title: "An idempotent payment webhook handler",
    body: `Payment providers deliver webhooks at least once and retry on any non-2xx response or timeout. Each event carries a unique ID.

\`\`\`ts
app.post("/webhooks/payments", async (req, res) => {
  const event = verifySignature(req); // reject forged requests first

  const inserted = await db.tx(async (tx) => {
    const r = await tx.query(
      \`INSERT INTO processed_events (event_id, received_at)
       VALUES ($1, now())
       ON CONFLICT (event_id) DO NOTHING\`,
      [event.id],
    );
    if (r.rowCount === 0) return false; // duplicate: already handled

    if (event.type === "payment_intent.succeeded") {
      await tx.query(
        "UPDATE orders SET status = 'paid' WHERE payment_intent_id = $1 AND status = 'pending'",
        [event.data.object.id],
      );
    }
    return true;
  });

  // Return 2xx for duplicates too, or the provider will keep retrying.
  res.status(200).json({ received: true, duplicate: !inserted });
});
\`\`\`

Two independent layers of protection: the unique \`event_id\` stops reprocessing the same event, and \`AND status = 'pending'\` makes the state transition itself idempotent.`,
  },

  scenario: {
    title: "The double-shipped orders",
    body: `A store's fulfilment service consumed \`payment.succeeded\` webhooks and created a shipment for each. A few times a week, customers received two identical parcels.

**What happened:** the handler created the shipment by calling the warehouse API, which sometimes took 8–12 seconds. The payment provider's webhook timeout was shorter than that, so it marked the delivery as failed and retried. The retry arrived while the first attempt was still running, and the handler — which checked \`SELECT ... WHERE event_id = ?\` before doing work — saw no record yet and created a second shipment.

**The fix:**

1. Acknowledge fast: the webhook endpoint now only inserts the event into an \`inbound_events\` table (unique on \`event_id\`) and returns 200. A worker processes events from that table.
2. The worker passes \`Idempotency-Key: shipment-<order_id>\` to the warehouse API, which supports it, so even a reprocessed event can't create a second shipment.
3. The check-then-insert race was removed by relying on the unique constraint instead of a prior \`SELECT\`.`,
  },

  misconceptions: [
    {
      myth: "Our message broker guarantees exactly-once delivery, so handlers don't need to be idempotent.",
      reality:
        "Exactly-once features (Kafka transactions, SQS FIFO dedup) are scoped to the broker. Once your consumer has side effects in another system, a crash between the effect and the ack still causes reprocessing.",
    },
    {
      myth: "Checking whether an ID exists before processing makes the handler idempotent.",
      reality:
        "Check-then-act is a race: two concurrent deliveries both see 'not processed'. Use a unique constraint or atomic insert as the arbiter.",
    },
    {
      myth: "The client should generate a new idempotency key on each retry.",
      reality:
        "The key identifies the logical operation. It must be created once before the first attempt and reused for every retry, or the server will see each retry as new.",
    },
  ],

  questions: [
    {
      id: "idempotency-q1",
      type: "mcq",
      conceptId: "idempotent-operation",
      prompt: "Which of these operations is idempotent as written?",
      options: [
        {
          text: "`UPDATE stock SET qty = qty - 1 WHERE sku = 'A1'`",
          explanation: "Each run decrements again. Running it twice removes two units.",
        },
        {
          text: "`INSERT INTO orders (id, ...) VALUES (gen_random_uuid(), ...)`",
          explanation: "Each run generates a new ID, so each run creates a new order.",
        },
        {
          text: "`UPDATE orders SET status = 'shipped' WHERE id = 42`",
          explanation:
            "Correct. Setting a field to an absolute value leaves the same end state no matter how many times it runs.",
        },
        {
          text: "`POST /emails/send` with the same body",
          explanation: "Unless the server deduplicates, each request sends another email.",
        },
      ],
      answer: 2,
    },
    {
      id: "idempotency-q2",
      type: "scenario",
      conceptId: "idempotency-key",
      prompt:
        "A mobile app calls `POST /orders`. On a flaky connection it retries after a 10 s timeout. Some users end up with two orders. What's the right fix?",
      options: [
        {
          text: "Increase the client timeout to 60 seconds.",
          explanation:
            "Fewer retries, but any lost response still causes a duplicate. The underlying problem remains.",
        },
        {
          text: "Have the client generate a UUID when the user taps 'Place order', send it as an `Idempotency-Key` on every attempt, and have the server store and replay the result per key.",
          explanation:
            "Correct. The key identifies the logical operation, so retries map to the same order and get the original response back.",
        },
        {
          text: "Have the server reject a second order from the same user within 60 seconds.",
          explanation:
            "This blocks legitimate back-to-back orders and still doesn't return the original result to the retrying client.",
        },
        {
          text: "Disable retries on the client.",
          explanation:
            "Then a lost response leaves the user not knowing whether the order went through. Retries are needed; they just need to be safe.",
        },
      ],
      answer: 1,
    },
    {
      id: "idempotency-q3",
      type: "truefalse",
      conceptId: "at-least-once-dedup",
      prompt:
        "A webhook handler that detects a duplicate event should return an error status so the sender knows it was a duplicate.",
      answer: false,
      explanation:
        "False. Senders treat any non-2xx as a failed delivery and retry. Return 2xx for duplicates; the event has, in effect, been handled.",
    },
    {
      id: "idempotency-q4",
      type: "short",
      conceptId: "at-least-once-dedup",
      prompt: "Why is recording the processed event ID in the same database transaction as the state change important?",
      reference:
        "If the dedup record and the state change commit separately, a crash between them leaves an inconsistent pair: either the event is marked processed but its effect was never applied (lost), or the effect applied but the event isn't marked (applied twice on redelivery). Committing both atomically means they either both happen or neither does.",
      keyPoints: [
        "Crash between two separate writes",
        "Marked-but-not-applied loses the effect",
        "Applied-but-not-marked causes reprocessing",
        "One transaction makes both atomic",
      ],
    },
  ],

  takeaways: [
    "Retries and at-least-once delivery make duplicates normal; design every handler to tolerate them.",
    "Exactly-once *effect* comes from at-least-once delivery plus an idempotent handler.",
    "Use an idempotency key per logical operation, created before the first attempt and reused on every retry.",
    "Let a unique constraint arbitrate duplicates, in the same transaction as the side effect — not a check-then-insert.",
    "Return 2xx for duplicate webhooks, or the sender will keep retrying.",
  ],
};
