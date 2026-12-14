import type { Lesson } from "../../types";

export const requirementsAndEstimation: Lesson = {
  id: "requirements-and-estimation",
  title: "Requirements and back-of-envelope estimation",
  summary:
    "Pin down what the system must do and how well, then turn user counts into QPS, storage and bandwidth before drawing a single box.",
  minutes: 6,
  level: "foundation",
  tags: [
    "functional requirements",
    "non-functional requirements",
    "NFR",
    "capacity planning",
    "back of the envelope",
    "QPS",
    "RPS",
    "throughput",
    "storage estimate",
    "bandwidth",
    "SLO",
    "system design interview",
  ],
  concepts: [
    {
      id: "sd-functional-vs-nonfunctional",
      name: "Functional vs non-functional requirements",
      summary:
        "Functional requirements say what the system does; non-functional requirements say how well it must do it (latency, availability, durability, scale, cost).",
    },
    {
      id: "sd-qps-estimation",
      name: "QPS estimation",
      summary:
        "Convert daily activity into average requests per second (divide by roughly 10^5 seconds per day), then apply a peak factor.",
    },
    {
      id: "sd-storage-bandwidth-estimation",
      name: "Storage and bandwidth estimation",
      summary:
        "Multiply write rate by object size and retention for storage; multiply read rate by response size for egress bandwidth.",
    },
  ],

  intro: `Before designing anything, answer two questions: **what must the system do** (functional requirements) and **how well must it do it** (non-functional requirements — latency, availability, durability, consistency, scale, cost). The second list is what actually shapes the architecture: "store photos" is easy; "store photos, serve them in under 200 ms at p99 worldwide, never lose one" is a design problem.

Then do a **back-of-envelope estimate**: turn user numbers into requests per second, bytes stored and bytes served. You only need to be right within a factor of a few. The goal is to learn whether you need one database or fifty, and whether bandwidth or storage is the thing that will hurt.`,

  why: `Most over- and under-engineering comes from skipping this step. Teams shard a database that would comfortably fit on one machine for five years, or ship a "simple" design that needs 10 Gbps of egress nobody budgeted for.

Five minutes of arithmetic tells you which component is the bottleneck, which numbers to put in a design doc, and which questions to ask the product owner before you commit to anything.`,

  explanation: `### Functional requirements

What users and other systems can do. Keep them as a short list of verbs, and explicitly mark what is **out of scope**:

- Users upload a photo with a caption.
- Users view a feed of photos from accounts they follow.
- Out of scope (v1): comments, video, search.

### Non-functional requirements

How the system must behave. Make each one **measurable**:

| Quality | Vague | Measurable |
| --- | --- | --- |
| Latency | "fast" | feed loads in < 300 ms at p99 |
| Availability | "always up" | 99.9% monthly (roughly 43 minutes of downtime) |
| Durability | "don't lose data" | an acknowledged upload is never lost |
| Consistency | "correct" | a user sees their own upload immediately; followers within seconds is fine |
| Scale | "big" | 10M daily active users, growing 2x per year |

Non-functional requirements often conflict. Strong consistency across regions costs latency; extra durability costs write latency and money. Writing them down forces the trade-off into the open.

### Questions worth asking

- How many users, and how active? Daily active users (DAU) matter more than sign-ups.
- What is the **read:write ratio**? Most consumer systems read far more than they write.
- How big is a typical object, and how long do we keep it?
- What happens at peak — a daily cycle, a launch, a Super Bowl ad?

### Estimation toolkit

| Fact | Approximate value |
| --- | --- |
| Seconds in a day | 86,400 ≈ **10^5** |
| 1 million requests/day | ≈ 12 per second |
| Peak vs average | typically 2–5x for daily cycles; more for spiky events |
| Main memory reference | ~100 ns |
| SSD random read | ~100 µs |
| Round trip within a datacenter | ~0.5 ms |
| Round trip across a continent/ocean | ~50–150 ms |

The method is always the same: **activity per user × users ÷ seconds**, then **× object size** for bytes, then **× retention** for storage. Round aggressively and state your assumptions so others can challenge them.`,

  deepDives: [
    {
      title: "Turning estimates into capacity",
      body: `An estimate becomes a capacity plan once you divide by what one unit of hardware can do. Measure your own numbers where possible; as rough orders of magnitude:

- A single well-tuned PostgreSQL or MySQL primary on modern hardware handles thousands to tens of thousands of simple indexed queries per second.
- A single Redis instance handles on the order of 100,000 simple operations per second.
- A stateless API server handles hundreds to a few thousand requests per second, depending entirely on the work per request.

Then add **headroom**. Plan to run at 50–70% of measured capacity at peak so that one node failing, a deploy, or a cache miss storm doesn't push you over the edge. With N nodes, ask whether N−1 can carry peak load.

Finally, project **growth**. If data doubles yearly, a 2 TB database today is 16 TB in three years — that, not today's size, decides whether you need to plan for sharding.`,
    },
  ],

  example: {
    title: "Worked estimate: a photo-sharing service",
    body: `**Assumptions:** 10M DAU. Each user uploads 0.2 photos/day and views 50 photos/day. Stored photo ≈ 2 MB; the feed-sized image served ≈ 200 KB. Metadata ≈ 1 KB per photo. Peak = 3x average.

**Write QPS**

\`\`\`text
10M users × 0.2 uploads   = 2M uploads/day
2M / 10^5 s               ≈ 20 uploads/s average
× 3 peak                  ≈ 60 uploads/s
\`\`\`

**Read QPS**

\`\`\`text
10M users × 50 views      = 500M views/day
500M / 10^5 s             ≈ 5,000 views/s average
× 3 peak                  ≈ 15,000 views/s
Read:write                ≈ 250:1
\`\`\`

**Storage**

\`\`\`text
Photos:   2M × 2 MB   = 4 TB/day   ≈ 1.5 PB/year
Metadata: 2M × 1 KB   = 2 GB/day   ≈ 730 GB/year
\`\`\`

**Egress bandwidth**

\`\`\`text
5,000 views/s × 200 KB = 1 GB/s ≈ 8 Gbps average, ~24 Gbps at peak
\`\`\`

**What this tells you:** the metadata fits on one database (with replicas) for a couple of years. Photo bytes belong in **object storage**, not the database. Bandwidth is the dominant cost and latency driver, so a **CDN** is mandatory. And the 250:1 read ratio says the feed path deserves aggressive caching, while 60 writes/s is not a scaling problem at all.`,
  },

  scenario: {
    title: "The sharding project that didn't need to happen",
    body: `A team planning an audit-log service assumed "every API call is logged, so this will be huge" and started designing a sharded Cassandra cluster.

A reviewer asked for the numbers. 2,000 API calls/s at peak, roughly 600/s average, ≈ 50M events/day. At ~300 bytes per event that is ≈ 15 GB/day, ≈ 5.5 TB/year, with a 90-day retention requirement nobody had mentioned until asked: **≈ 1.4 TB live**.

**Decision:** a single PostgreSQL instance with time-partitioned tables (one partition per day, old partitions dropped instead of \`DELETE\`d) and a read replica. 600 inserts/s average is comfortable for that setup, especially with batched inserts. The team shipped in two weeks instead of two months and kept the sharded design as a documented "if we 10x" plan.

The requirement that changed everything — 90-day retention — only surfaced because someone asked "how long do we keep it?".`,
  },

  misconceptions: [
    {
      myth: "Back-of-envelope estimates need to be accurate to be useful.",
      reality:
        "They need to be within a factor of a few. Their job is to tell you the order of magnitude — one machine or a hundred — and which resource dominates.",
    },
    {
      myth: "Non-functional requirements are nice-to-haves you sort out after the design.",
      reality:
        "They drive the design. A 99.99% availability target or a cross-region consistency requirement changes the architecture far more than adding a feature does.",
    },
    {
      myth: "Average QPS is the number to design for.",
      reality:
        "Capacity must cover **peak** load plus headroom for failures and deploys. Peaks are typically several times the daily average.",
    },
  ],

  questions: [
    {
      id: "requirements-and-estimation-q1",
      type: "mcq",
      conceptId: "sd-functional-vs-nonfunctional",
      prompt: "Which of these is a **non-functional** requirement?",
      options: [
        {
          text: "Users can reset their password via an emailed link.",
          explanation: "This describes behaviour the system offers — a functional requirement.",
        },
        {
          text: "Admins can export all orders for a date range as CSV.",
          explanation: "Another capability the system provides, so it is functional.",
        },
        {
          text: "Checkout completes in under 500 ms at p99 during peak.",
          explanation:
            "Correct. It constrains how well the system performs, not what it does, and it is measurable.",
        },
        {
          text: "Customers can apply one discount code per order.",
          explanation: "This is a business rule about behaviour — functional.",
        },
      ],
      answer: 2,
    },
    {
      id: "requirements-and-estimation-q2",
      type: "mcq",
      conceptId: "sd-qps-estimation",
      prompt:
        "A service receives 300 million requests per day, with a peak of roughly 3x average. What peak QPS should you plan for?",
      options: [
        {
          text: "About 3,500 QPS",
          explanation: "That is the average (300M / 86,400 ≈ 3,500). Peak is about three times higher.",
        },
        {
          text: "About 10,000 QPS",
          explanation: "Correct. 300M / ~10^5 s ≈ 3,000–3,500 average, × 3 ≈ 10,000 at peak.",
        },
        {
          text: "About 1,000 QPS",
          explanation: "This divides by roughly 3 × 10^5 seconds — too many seconds for one day.",
        },
        {
          text: "About 100,000 QPS",
          explanation: "An order of magnitude too high; it would imply 3 billion requests per day at 3x peak.",
        },
      ],
      answer: 1,
    },
    {
      id: "requirements-and-estimation-q3",
      type: "truefalse",
      conceptId: "sd-storage-bandwidth-estimation",
      prompt:
        "For a read-heavy media service, egress bandwidth is often a bigger design driver than storage capacity.",
      answer: true,
      explanation:
        "True. Each stored object may be served thousands of times; read rate × response size quickly reaches many Gbps, which is why CDNs are standard for media.",
    },
    {
      id: "requirements-and-estimation-q4",
      type: "short",
      conceptId: "sd-storage-bandwidth-estimation",
      prompt:
        "A chat app stores 1 billion messages per day at about 200 bytes each and keeps them for 1 year. Roughly how much storage is that, and what would you check next?",
      reference:
        "1B × 200 B = 200 GB/day, × 365 ≈ 73 TB/year before replication and indexes. With 3x replication and index overhead it is a few hundred TB, so it will not fit on one database node and needs partitioning, likely by conversation. Next I would check the read pattern (mostly recent messages?) and whether old messages can move to cheaper storage.",
      keyPoints: [
        "About 200 GB/day, roughly 70 TB/year raw",
        "Replication and index overhead multiply it",
        "Too big for one node — partition by a key such as conversation id",
        "Check access pattern and tiering of old data",
      ],
    },
  ],

  takeaways: [
    "Functional requirements say what the system does; non-functional requirements say how well, and they shape the architecture.",
    "Make non-functional requirements measurable: p99 latency, availability percentage, durability guarantees, target scale.",
    "One day is about 10^5 seconds, so 1M requests/day is about 12 QPS.",
    "Estimate QPS, storage and bandwidth, design for peak plus headroom, and let the dominant number pick the architecture.",
    "Always ask about read:write ratio, object size and retention — each can change the answer by orders of magnitude.",
  ],
};
