import type { Lesson } from "../../types";

export const messageQueues: Lesson = {
  id: "message-queues",
  title: "Message queues and logs",
  summary:
    "Queues like SQS and RabbitMQ versus logs like Kafka: how each delivers, orders and retains messages, and how to handle the ones that fail.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "message queue",
    "message broker",
    "kafka",
    "sqs",
    "rabbitmq",
    "log",
    "stream",
    "consumer group",
    "partition",
    "offset",
    "dead letter queue",
    "dlq",
    "visibility timeout",
    "at-least-once",
    "at-most-once",
    "exactly-once",
    "ordering",
    "fifo",
    "pub/sub",
  ],
  concepts: [
    {
      id: "queue-vs-log",
      name: "Queues vs logs",
      summary:
        "A queue hands each message to one consumer and deletes it on ack; a log retains an ordered sequence that consumers read by offset.",
    },
    {
      id: "mq-delivery-semantics",
      name: "Delivery semantics",
      summary:
        "At-most-once, at-least-once or exactly-once, determined by when the consumer acknowledges relative to doing the work.",
    },
    {
      id: "kafka-consumer-groups",
      name: "Consumer groups and partitions",
      summary:
        "Kafka assigns each partition to one consumer in a group, giving ordering per partition and parallelism up to the partition count.",
    },
    {
      id: "dead-letter-queue",
      name: "Dead-letter queues",
      summary:
        "A side queue where messages go after repeatedly failing, so one bad message can't block or loop forever.",
    },
  ],

  intro: `A **message broker** lets one service hand work or events to another without calling it directly. The producer writes a message; the broker stores it; consumers process it when they're ready. This decouples services in time (the consumer can be down or slow) and in load (bursts are absorbed into a backlog).

Brokers come in two shapes. A **queue** (SQS, RabbitMQ) distributes messages to competing workers and deletes each one once it's acknowledged. A **log** (Kafka, Kinesis, Redpanda) appends messages to an ordered, retained sequence that any number of consumers read independently by position. Which one you pick shapes ordering, replay and scaling.`,

  why: `You'll reach for a broker whenever work is slow, bursty or needs to fan out: sending emails, processing uploads, propagating events between services. Most of the bugs come from assumptions about the broker: that messages arrive once, that they arrive in order, or that a failing message will go away by itself. Knowing exactly what your broker guarantees tells you what your consumer has to handle.`,

  explanation: `### Queues vs logs

| | Queue (SQS, RabbitMQ) | Log (Kafka, Kinesis) |
| --- | --- | --- |
| After a message is processed | Deleted | Retained until a time/size limit |
| Multiple independent readers | Need one queue per reader (fan-out via exchanges or SNS) | Built in: each consumer group has its own position |
| Replay old messages | No (once acked, gone) | Yes: reset the offset |
| Unit of parallelism | Individual messages; add workers freely | Partitions; at most one consumer per partition per group |
| Ordering | None (SQS standard), or per queue/group (SQS FIFO, single RabbitMQ consumer) | Strict within a partition |
| Per-message failure handling | Natural: nack/retry one message, others continue | Harder: the offset is a single position per partition |

Rule of thumb: use a **queue** for *tasks* ("resize this image") where each should be done once by some worker. Use a **log** for *events* ("order 42 was placed") that several systems consume, that you may want to replay, or where per-key ordering matters.

### How a queue delivers (SQS as the example)

A consumer receives a message, which becomes **invisible** to other consumers for the *visibility timeout* (default 30 s). If the consumer deletes it in time, it's done. If the consumer crashes or takes too long, the message reappears and is delivered again. That redelivery is what makes delivery **at-least-once**.

### How a log delivers (Kafka as the example)

A topic is split into **partitions**. Producers choose a partition, usually by hashing a key (e.g. \`order_id\`), so all events for one key land in one partition, in order. Each consumer in a **consumer group** is assigned some partitions and tracks its **offset** — the position of the next message to read — and periodically commits it.

\`\`\`mermaid
graph LR
  P["Producer (key = order_id)"] --> P0["Partition 0"]
  P --> P1["Partition 1"]
  P --> P2["Partition 2"]
  P0 --> C1["Consumer A"]
  P1 --> C1
  P2 --> C2["Consumer B"]
\`\`\`

Within a group, each partition goes to exactly one consumer, so a group can't usefully have more active consumers than partitions. A different consumer group (say, analytics) reads the same partitions independently with its own offsets.

### Delivery semantics come from when you acknowledge

- **At-most-once:** ack (or commit the offset) *before* processing. A crash mid-processing loses the message.
- **At-least-once:** ack *after* processing. A crash after the work but before the ack causes a redelivery. This is the usual choice.
- **Exactly-once:** brokers offer it only within their own boundaries — Kafka transactions for read-process-write between Kafka topics, SQS FIFO deduplication within a 5-minute window. As soon as the consumer writes to an external database or calls an API, you're back to at-least-once plus an **idempotent consumer**.

### Ordering

Ordering is only ever guaranteed within some scope, and parallelism works against it:

- **SQS standard:** best-effort ordering, occasional duplicates.
- **SQS FIFO:** ordered within a *message group ID*; different groups are processed in parallel.
- **RabbitMQ:** a queue is FIFO, but with several consumers, or after a requeue, processing order isn't preserved.
- **Kafka:** ordered within a partition. Choose the key so events that must stay in order share it.

### Dead-letter queues

Some messages will never succeed: malformed payloads, references to deleted data, a bug. Without a limit they're retried forever — in a queue, wasting capacity; in a log, **blocking the partition** behind them. A **dead-letter queue (DLQ)** catches them after N failed attempts (SQS: a redrive policy with \`maxReceiveCount\`; RabbitMQ: a dead-letter exchange; Kafka: no built-in DLQ — consumers or frameworks like Kafka Connect and Spring Kafka publish failures to a separate topic). Alert on DLQ depth, fix the cause, then replay.`,

  deepDives: [
    {
      title: "Kafka rebalances and committing offsets",
      body: `When consumers join or leave a group (deploys, crashes, scaling), Kafka **rebalances**: partitions are reassigned. Any messages a consumer processed but whose offsets it hadn't committed will be processed again by the new owner — another source of duplicates.

Offset commit strategies:

- **Auto-commit** (\`enable.auto.commit=true\`, every 5 s by default): commits happen on a timer during \`poll()\`. Since the Java client commits offsets returned by earlier polls, processing synchronously inside the poll loop gives at-least-once; processing asynchronously in other threads can commit offsets for messages not yet processed, which risks loss.
- **Manual commit after processing**: explicit at-least-once. Commit per batch rather than per message for throughput.

Since Kafka 2.4, the *cooperative sticky* assignor rebalances incrementally, so consumers keep most of their partitions instead of stopping everything. And \`max.poll.interval.ms\` (default 5 minutes) is the trap to know: if processing one batch takes longer, the consumer is considered dead and its partitions are reassigned while it's still working.`,
    },
    {
      title: "Head-of-line blocking in a partitioned log",
      body: `Because a Kafka consumer tracks one offset per partition, it can't skip a failing message and come back to it later without extra machinery. Options when message 1,042 in partition 3 keeps failing:

1. **Retry in place** a few times with backoff — the whole partition stalls meanwhile.
2. **Publish to a retry topic** (e.g. \`orders.retry.1m\`, \`orders.retry.10m\`) and move on; a separate consumer re-attempts later, eventually sending to a DLQ topic. This unblocks the partition but **breaks ordering** for that key.
3. **Pause the key**: park all subsequent messages with the same key until the failing one is resolved, preserving per-key order. More complex, but needed when order matters (e.g. account balance events).

Pick based on whether per-key order or throughput matters more for that topic.`,
    },
  ],

  example: {
    title: "An at-least-once SQS worker with a DLQ",
    body: `Queue configuration (CloudFormation-style), sending messages to a DLQ after 5 failed receives:

\`\`\`yaml
ResizeQueue:
  Type: AWS::SQS::Queue
  Properties:
    VisibilityTimeout: 120          # longer than the slowest job
    RedrivePolicy:
      deadLetterTargetArn: !GetAtt ResizeDLQ.Arn
      maxReceiveCount: 5
ResizeDLQ:
  Type: AWS::SQS::Queue
  Properties:
    MessageRetentionPeriod: 1209600 # 14 days, the maximum
\`\`\`

The worker deletes the message only after the work succeeds:

\`\`\`python
while True:
    resp = sqs.receive_message(QueueUrl=URL, MaxNumberOfMessages=10, WaitTimeSeconds=20)
    for msg in resp.get("Messages", []):
        job = json.loads(msg["Body"])
        try:
            resize_image(job["image_id"])          # must be idempotent
        except Exception:
            log.exception("resize failed", extra={"image_id": job["image_id"]})
            continue                               # no delete: redelivered after 120 s
        sqs.delete_message(QueueUrl=URL, ReceiptHandle=msg["ReceiptHandle"])
\`\`\`

\`WaitTimeSeconds=20\` enables long polling, which cuts empty responses and cost. A message that fails 5 times lands in \`ResizeDLQ\`, where an alarm on \`ApproximateNumberOfMessagesVisible > 0\` pages someone.`,
  },

  scenario: {
    title: "Account events processed out of order",
    body: `A fintech team moved balance updates from direct API calls to Kafka events: \`deposit\`, \`withdrawal\`, \`hold\`. They keyed messages by a random UUID "to spread load evenly across partitions". Occasionally a withdrawal was rejected for insufficient funds right after a deposit that should have covered it.

**What happened:** with random keys, a deposit and the withdrawal that followed it could land in different partitions, consumed by different consumers at different speeds. The withdrawal was processed first.

**The fix:** key every event by \`account_id\`, so all events for an account go to the same partition and are consumed in order. Load is still spread because there are millions of accounts. They also made each event carry a per-account sequence number, and the consumer rejects (and sends to the DLQ for investigation) any event whose sequence number skips ahead — turning a silent ordering bug into a visible one.`,
  },

  misconceptions: [
    {
      myth: "Kafka guarantees messages are consumed in the order they were produced.",
      reality:
        "Only within a single partition. Across partitions there is no ordering; you get per-key ordering by keying related messages to the same partition.",
    },
    {
      myth: "Adding more consumers to a Kafka group always increases throughput.",
      reality:
        "Each partition is consumed by at most one consumer in a group. With 6 partitions, a 7th consumer sits idle; you need more partitions to scale further.",
    },
    {
      myth: "Enabling exactly-once in the broker means my consumer never sees duplicates.",
      reality:
        "Broker exactly-once covers the broker's own boundaries. Side effects in your database or external APIs still need an idempotent consumer.",
    },
  ],

  questions: [
    {
      id: "message-queues-q1",
      type: "mcq",
      conceptId: "queue-vs-log",
      prompt:
        "Three teams (billing, analytics and search) all need every `order.placed` event, and analytics wants to reprocess last week's events after a bug fix. Which fits best?",
      options: [
        {
          text: "A single SQS standard queue that all three teams' workers read from.",
          explanation:
            "Competing consumers: each message goes to only one worker, so each team would see only a fraction of events. And acked messages can't be replayed.",
        },
        {
          text: "A RabbitMQ work queue with three consumers.",
          explanation: "Same problem: a work queue distributes messages among consumers rather than copying them to each.",
        },
        {
          text: "A Kafka topic with one consumer group per team and retention of at least a week.",
          explanation:
            "Correct. Each group reads every event at its own pace, and analytics can reset its offsets to replay retained data.",
        },
        {
          text: "Direct HTTP calls from the order service to each team's API.",
          explanation:
            "Couples the order service to every consumer's availability and gives no replay. This is what a broker is meant to replace.",
        },
      ],
      answer: 2,
    },
    {
      id: "message-queues-q2",
      type: "truefalse",
      conceptId: "mq-delivery-semantics",
      prompt:
        "A consumer that commits its Kafka offset before processing each message, and crashes mid-processing, will see that message again after restarting.",
      answer: false,
      explanation:
        "False. The offset already points past the message, so it's skipped — that's at-most-once delivery. To get at-least-once, commit after processing.",
    },
    {
      id: "message-queues-q3",
      type: "scenario",
      conceptId: "dead-letter-queue",
      prompt:
        "An SQS queue's age-of-oldest-message metric keeps climbing. Logs show the same few message IDs failing with a JSON parse error every 30 seconds. There's no redrive policy. What should you do?",
      options: [
        {
          text: "Add a DLQ with a redrive policy (e.g. `maxReceiveCount: 5`), alert on its depth, and fix the producer sending bad payloads.",
          explanation:
            "Correct. Poison messages get set aside after a bounded number of attempts, and the alert makes sure someone looks at them.",
        },
        {
          text: "Increase the visibility timeout to 1 hour.",
          explanation: "The bad messages would just fail less often. They'd still never succeed and never leave the queue.",
        },
        {
          text: "Purge the queue.",
          explanation: "This deletes all the valid messages too, and the next bad payload will cause the same problem.",
        },
        {
          text: "Catch the parse error and delete the message silently.",
          explanation:
            "Stops the loop but loses data without a trace. A DLQ keeps the message for inspection and replay.",
        },
      ],
      answer: 0,
    },
    {
      id: "message-queues-q4",
      type: "short",
      conceptId: "kafka-consumer-groups",
      prompt: "A Kafka topic has 4 partitions and your consumer group has 8 instances. What happens, and how do you get more parallelism?",
      reference:
        "Each partition is assigned to exactly one consumer in the group, so only 4 instances get partitions and the other 4 sit idle. To scale further you must increase the partition count. Adding partitions changes which partition a key hashes to for new messages, which can break per-key ordering during the transition.",
      keyPoints: [
        "One consumer per partition within a group",
        "Extra consumers are idle",
        "Increase partitions to scale",
        "Repartitioning changes key-to-partition mapping",
      ],
    },
  ],

  takeaways: [
    "Queues hand each message to one worker and delete it on ack; logs retain an ordered sequence that many consumer groups read independently.",
    "Ack after processing for at-least-once delivery, and make consumers idempotent — broker exactly-once doesn't cover your side effects.",
    "Kafka orders messages only within a partition; key related events to the same partition.",
    "A consumer group's parallelism is capped by the partition count.",
    "Use a dead-letter queue so poison messages are set aside, alerted on and replayed instead of retried forever.",
  ],
};
