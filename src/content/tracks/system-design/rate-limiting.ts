import type { Lesson } from "../../types";

export const rateLimiting: Lesson = {
  id: "rate-limiting",
  title: "Rate limiting",
  summary:
    "Token bucket, leaky bucket and window counters, how to enforce a limit across many servers with Redis, and how to tell clients to back off.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "rate limiter",
    "throttling",
    "token bucket",
    "leaky bucket",
    "fixed window",
    "sliding window",
    "sliding log",
    "redis",
    "lua",
    "429",
    "Too Many Requests",
    "Retry-After",
    "quota",
    "API gateway",
  ],
  concepts: [
    {
      id: "sd-token-bucket",
      name: "Token bucket",
      summary:
        "A bucket of capacity B refills at r tokens per second; each request spends a token, allowing bursts up to B and a sustained rate of r.",
    },
    {
      id: "sd-leaky-bucket",
      name: "Leaky bucket",
      summary:
        "Requests enter a bounded queue that drains at a constant rate, smoothing bursty input into steady output.",
    },
    {
      id: "sd-window-rate-limits",
      name: "Fixed and sliding windows",
      summary:
        "Counting requests per time window: fixed windows are cheap but allow double bursts at boundaries; sliding windows smooth that out.",
    },
    {
      id: "sd-distributed-rate-limiting",
      name: "Distributed rate limiting",
      summary:
        "Enforcing one limit across many servers by keeping counters in a shared store such as Redis, updated atomically.",
    },
  ],

  intro: `A **rate limiter** caps how many requests a client — identified by API key, user, IP or tenant — may make in a period. Requests over the limit are rejected, usually with HTTP **429 Too Many Requests** and a \`Retry-After\` header telling the client when to try again.

The algorithms differ in how they treat bursts. A **token bucket** allows short bursts up to a fixed size while enforcing an average rate. A **leaky bucket** smooths traffic into a constant flow. **Window counters** simply count requests per minute or hour. In a fleet of servers the counts must live in a shared store, typically Redis, so that ten servers enforce one limit rather than ten.`,

  why: `Rate limits protect shared capacity from one noisy client, a retry loop gone wrong, scraping, or credential-stuffing attacks. They also enforce pricing tiers. Get the algorithm wrong and you either reject legitimate bursts (a mobile app syncing on launch) or let a client send double its quota at a window boundary. Get the distributed part wrong and the limit silently becomes "limit × number of servers".`,

  explanation: `### Token bucket

Each client has a bucket holding up to **B** tokens, refilled at **r** tokens per second. A request takes one token; if the bucket is empty, it is rejected. You don't need a timer: on each request, compute the refill since the last request.

\`\`\`text
tokens = min(B, tokens + (now - last) * r)
if tokens >= 1: tokens -= 1; allow
else: reject
\`\`\`

With B = 20 and r = 5/s, a client can fire 20 requests instantly, then sustain 5/s. Two numbers per client, O(1) work. This is the most widely used algorithm for API limits.

### Leaky bucket

Requests join a bounded **queue** that a worker drains at a fixed rate; when the queue is full, new requests are dropped. Output is perfectly smooth, which suits protecting a downstream that can't handle bursts, but queued requests wait. (A "leaky bucket as a meter" variant, without the queue, behaves essentially like a token bucket.)

### Fixed window

Count requests in \`key:{client}:{minute}\`; reject when the count exceeds the limit. Cheap and simple, but a client can send the full limit at 12:00:59 and again at 12:01:00 — **twice the limit in two seconds**.

### Sliding window

- **Sliding log:** store a timestamp per request (e.g. a Redis sorted set), drop entries older than the window, count the rest. Exact, but memory grows with the limit.
- **Sliding window counter:** keep the current and previous fixed-window counts and weight the previous one by how much of it still overlaps the window:

\`\`\`text
estimate = prev_count * (1 - elapsed_in_current / window) + curr_count
\`\`\`

Constant memory and a close approximation — a good default when you want windowed semantics.

| Algorithm | Bursts | Memory per client | Notes |
| --- | --- | --- | --- |
| Token bucket | Up to B | 2 values | Best general-purpose choice |
| Leaky bucket (queue) | Smoothed out | Queue | Adds latency; protects fragile downstreams |
| Fixed window | Up to 2x at boundaries | 1 counter | Simplest |
| Sliding log | None beyond limit | 1 entry per request | Exact, memory-heavy |
| Sliding window counter | Small | 2 counters | Good approximation |

### Distributed limits with Redis

Each check is a read-modify-write, so it must be **atomic**. For a fixed window, \`INCR\` is atomic; set the expiry in the same step so a crash can't leave a counter that never expires. For token buckets, run the whole calculation in a **Lua script**, which Redis executes atomically. One Redis round trip adds roughly a millisecond inside a datacenter.

Decide what happens when Redis is unavailable: **fail open** (allow traffic, risk overload) is usual for general APIs; **fail closed** suits abuse-sensitive endpoints like login.

### Telling clients what happened

\`\`\`http
HTTP/1.1 429 Too Many Requests
Retry-After: 12
Content-Type: application/json

{"error": "rate_limited", "message": "Limit of 100 requests per minute exceeded"}
\`\`\`

\`Retry-After\` is either seconds or an HTTP date. Many APIs also send headers such as \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` and \`X-RateLimit-Reset\` (de facto conventions; an IETF draft standardises \`RateLimit\` fields) so well-behaved clients can slow down before being rejected.`,

  deepDives: [
    {
      title: "Where to enforce limits, and on what key",
      body: `Limits usually live at several layers:

- **Edge / load balancer** — coarse per-IP limits against floods, before requests cost you anything.
- **API gateway or middleware** — per API key or user, matching your pricing tiers.
- **Per expensive operation** — e.g. 5 password attempts per account per 15 minutes, or 10 exports per hour.

The key matters as much as the algorithm. Per-IP limits punish everyone behind one corporate NAT or mobile carrier gateway and barely slow attackers with many IPs. Per-account limits don't help on unauthenticated endpoints. Login protection typically combines per-account and per-IP limits.

For very high traffic, a central Redis check on every request can become the bottleneck. Options: shard counters across Redis nodes by client key, or let each server keep a **local** token bucket with a share of the global limit and sync periodically — accepting some inaccuracy in exchange for no network hop.`,
    },
  ],

  example: {
    title: "An atomic token bucket in Redis (Lua)",
    body: `\`\`\`lua
-- KEYS[1] = bucket key, e.g. "rl:api_key:abc123"
-- ARGV: capacity, refill rate (tokens/s), now (ms), cost
local capacity = tonumber(ARGV[1])
local rate     = tonumber(ARGV[2])
local now      = tonumber(ARGV[3])
local cost     = tonumber(ARGV[4])

local state  = redis.call("HMGET", KEYS[1], "tokens", "ts")
local tokens = tonumber(state[1]) or capacity
local ts     = tonumber(state[2]) or now

local elapsed = math.max(0, now - ts) / 1000
tokens = math.min(capacity, tokens + elapsed * rate)

local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end

redis.call("HSET", KEYS[1], "tokens", tokens, "ts", now)
-- Idle buckets expire once they would be full again anyway.
redis.call("PEXPIRE", KEYS[1], math.ceil(capacity / rate * 1000))

local retry_ms = 0
if allowed == 0 then
  retry_ms = math.ceil((cost - tokens) / rate * 1000)
end
return { allowed, retry_ms }
\`\`\`

Call it with \`EVALSHA\` from the API middleware. With capacity 20 and rate 5, the 21st request in the same instant returns \`{0, 200}\`: rejected, one token available in 200 ms — so respond 429 with \`Retry-After: 1\` (rounded up to whole seconds).

The script takes \`now\` from the caller, so app servers need reasonably synchronised clocks; \`math.max(0, …)\` stops a server with a slow clock from producing negative refill.`,
  },

  scenario: {
    title: "The limit that was ten times too generous",
    body: `A public API advertised 100 requests/minute per key. Each of the 10 API servers kept its own in-memory fixed-window counter. A scraper discovered the load balancer used round-robin and got roughly **1,000 requests/minute** through before anyone noticed — and the database bill showed it.

A first fix moved counters to Redis using \`INCR\` followed by a separate \`EXPIRE\`. During a deploy, some processes were killed between the two commands, leaving counters with **no expiry**; those keys were stuck over the limit and their customers were rejected indefinitely.

**Final design:** a token-bucket Lua script in Redis (atomic, sets its own expiry), capacity 100 and refill 100/60 per second, fail-open if Redis is unreachable, plus a coarse per-IP limit at the load balancer. Responses include \`Retry-After\` and remaining-quota headers, and support tickets about "random 429s" dropped because clients could now see their budget.`,
  },

  misconceptions: [
    {
      myth: "A fixed window of 100 requests per minute guarantees no client exceeds 100 requests in any 60-second span.",
      reality:
        "A client can send 100 at the end of one window and 100 at the start of the next — up to 200 in a couple of seconds. Sliding windows or token buckets avoid this.",
    },
    {
      myth: "Running the same in-memory rate limiter on every server enforces the limit.",
      reality:
        "Each server counts only its own traffic, so the effective limit becomes roughly limit × number of servers. Shared state (e.g. Redis) or per-server shares are needed.",
    },
    {
      myth: "Token bucket and leaky bucket are the same thing.",
      reality:
        "A token bucket permits bursts up to its capacity; a queue-based leaky bucket emits at a constant rate and delays or drops bursts.",
    },
  ],

  questions: [
    {
      id: "rate-limiting-q1",
      type: "mcq",
      conceptId: "sd-token-bucket",
      prompt:
        "A token bucket has capacity 10 and refills at 2 tokens/s. It is full. A client sends 16 requests instantly, then 4 more exactly 1 second later. How many of the 20 are allowed?",
      options: [
        {
          text: "10",
          explanation: "This forgets the refill: after 1 second, 2 new tokens are available.",
        },
        {
          text: "16",
          explanation: "Only 10 tokens exist at the start, so 6 of the first 16 are rejected.",
        },
        {
          text: "12",
          explanation:
            "Correct. 10 of the first 16 succeed (bucket empties). One second later 2 tokens have refilled, so 2 of the next 4 succeed.",
        },
        {
          text: "20",
          explanation: "The sustained rate is 2/s and the burst is 10, so 20 requests in 1 second far exceeds it.",
        },
      ],
      answer: 2,
    },
    {
      id: "rate-limiting-q2",
      type: "truefalse",
      conceptId: "sd-window-rate-limits",
      prompt:
        "With a fixed-window limit of 60 requests per minute, a client can get about 120 requests accepted within a few seconds.",
      answer: true,
      explanation:
        "True. 60 at the very end of one window and 60 at the start of the next are both within their window's limit.",
    },
    {
      id: "rate-limiting-q3",
      type: "scenario",
      conceptId: "sd-distributed-rate-limiting",
      prompt:
        "Your Redis-based limiter does `INCR key` and then, if the result is 1, `EXPIRE key 60` as a second command. Some users are permanently rate-limited. What is the likely cause and fix?",
      options: [
        {
          text: "A process died between `INCR` and `EXPIRE`, leaving a counter with no TTL; make it atomic with a Lua script or `MULTI`/`EXEC`.",
          explanation:
            "Correct. The two commands aren't atomic, so a crash or timeout between them leaves a key that never expires and keeps growing.",
        },
        {
          text: "Redis evicted the keys under memory pressure; switch to `noeviction`.",
          explanation:
            "Eviction would *remove* counters and let users through, not lock them out. `noeviction` would make writes fail instead.",
        },
        {
          text: "Clock skew between app servers; synchronise clocks with NTP.",
          explanation:
            "This scheme relies on Redis's own TTL, not app server clocks, so skew wouldn't cause permanent blocking.",
        },
        {
          text: "`INCR` isn't atomic under concurrent access; add a distributed lock.",
          explanation: "`INCR` is atomic in Redis. The problem is the gap between two separate commands.",
        },
      ],
      answer: 0,
    },
    {
      id: "rate-limiting-q4",
      type: "short",
      conceptId: "sd-leaky-bucket",
      prompt:
        "When would you choose a queue-based leaky bucket over a token bucket?",
      reference:
        "When the downstream needs a steady rate and can't absorb bursts, for example a legacy system or a third-party API with a strict per-second limit. The leaky bucket queues requests and releases them at a constant rate, trading added latency for smooth output. A token bucket would let a burst of up to its capacity through at once.",
      keyPoints: [
        "Downstream cannot tolerate bursts",
        "Constant output rate",
        "Cost: queueing latency and dropped requests when full",
        "Token bucket permits bursts up to capacity",
      ],
    },
  ],

  takeaways: [
    "Token bucket is the default: capacity sets the allowed burst, refill rate sets the sustained rate.",
    "Fixed windows are cheap but allow up to twice the limit across a window boundary; sliding window counters fix that cheaply.",
    "In a fleet, keep counters in a shared store and update them atomically — a Lua script in Redis is the usual tool.",
    "Reject with `429 Too Many Requests` and `Retry-After` so clients know when to retry.",
    "Choose the limiting key and the fail-open or fail-closed behaviour deliberately.",
  ],
};
