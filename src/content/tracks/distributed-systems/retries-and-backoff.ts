import type { Lesson } from "../../types";

export const retriesAndBackoff: Lesson = {
  id: "retries-and-backoff",
  title: "Retries, backoff and jitter",
  summary:
    "How to retry failed calls without turning a brief blip into an outage: what to retry, how long to wait, and how to cap the total.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "retry",
    "exponential backoff",
    "jitter",
    "full jitter",
    "retry budget",
    "retry storm",
    "thundering herd",
    "timeout",
    "deadline",
    "circuit breaker",
    "429",
    "503",
    "Retry-After",
    "transient errors",
  ],
  concepts: [
    {
      id: "retryable-errors",
      name: "Which errors to retry",
      summary: "Retry transient failures (timeouts, 503, 429, connection resets) only for idempotent operations; never retry client errors.",
    },
    {
      id: "exponential-backoff-jitter",
      name: "Exponential backoff with jitter",
      summary: "Wait exponentially longer between attempts, randomised so clients don't retry in synchronised waves.",
    },
    {
      id: "retry-storms-budgets",
      name: "Retry storms and retry budgets",
      summary:
        "Retries multiply load on a struggling service, especially across layers; cap them with a budget so they can't amplify an outage.",
    },
    {
      id: "timeouts-deadlines",
      name: "Timeouts and deadlines",
      summary: "Every remote call needs a timeout, and the total time across retries must fit inside the caller's deadline.",
    },
  ],

  intro: `Remote calls fail for transient reasons: a dropped connection, a pod restarting, a brief overload. Retrying often turns those failures into successes. But naive retries — immediately, in a tight loop, at every layer — make things worse: a struggling service gets hit with two or three times its normal traffic exactly when it can least handle it.

Good retry policy has four parts: retry only **transient errors** on **idempotent** operations; wait using **exponential backoff with jitter**; cap retries with a **budget**; and bound everything with **timeouts**.`,

  why: `Retry logic is in every HTTP client, SDK and queue consumer you write or configure. It is also one of the most common reasons a small incident becomes a big one: many large outages include a phase where retries kept an overloaded service from recovering. Getting retries right is cheap; getting them wrong is how a 30-second database failover becomes a 30-minute outage.`,

  explanation: `### What to retry

| Retry | Don't retry |
| --- | --- |
| Connection refused / reset, DNS timeouts | \`400\`, \`401\`, \`403\`, \`404\`, \`422\` — the request is wrong |
| Request timeouts (if the operation is idempotent) | Validation or business-rule failures |
| \`503 Service Unavailable\`, \`502\`, \`504\` | \`500\` from a deterministic bug (retry once at most) |
| \`429 Too Many Requests\` — honouring \`Retry-After\` | Non-idempotent operations without an idempotency key |
| gRPC \`UNAVAILABLE\`; \`RESOURCE_EXHAUSTED\` when it signals throttling | gRPC \`INVALID_ARGUMENT\`, \`PERMISSION_DENIED\` |

A timeout is ambiguous: the server may have done the work. Only retry it if the operation is idempotent or carries an idempotency key.

### Exponential backoff

Wait longer after each failure so a struggling dependency gets room to recover:

\`\`\`text
delay = min(cap, base * 2^attempt)
base = 100 ms, cap = 10 s  →  100, 200, 400, 800, 1600 ms ...
\`\`\`

### Why jitter matters

If 10,000 clients fail at the same moment (say, the database failed over), pure exponential backoff makes all of them retry at exactly +100 ms, then +300 ms, then +700 ms. Each wave is a synchronised spike — a **thundering herd**.

**Jitter** randomises the delay to spread retries out. The widely used "full jitter" variant (described in an AWS Architecture Blog post on backoff) is:

\`\`\`text
delay = random_between(0, min(cap, base * 2^attempt))
\`\`\`

This turns spikes into a roughly even stream of retries and, in AWS's simulations, completes the work with far fewer total calls than un-jittered backoff.

### Retry storms and amplification

Retries multiply across layers. If a browser calls service A, which calls B, which calls C — and each layer makes up to 3 attempts — a failure in C can produce up to **3 × 3 × 3 = 27** calls to C for one user action.

Ways to keep retries from amplifying an outage:

- **Retry at one layer**, usually the one closest to the user or the one that knows the operation is idempotent. Inner layers fail fast.
- **Retry budgets.** Allow retries only up to a fraction of normal traffic — for example, retries may add at most 10% on top of first attempts. When the budget is exhausted, fail immediately. gRPC's retry throttling and Envoy's retry budgets implement this idea.
- **Circuit breakers.** After enough consecutive failures, stop calling the dependency for a cool-down period, then let a few probe requests through.
- **Respect server signals.** \`429\` and \`503\` with \`Retry-After\` mean "back off"; honour the header rather than your own schedule.

### Timeouts and deadlines

A call without a timeout can wait forever and tie up a thread, connection or goroutine. Every remote call needs one, set from the dependency's real latency (for example, a few times its p99), not a round default like 30 s.

The caller also has a **deadline** — the user won't wait forever. Retries must fit inside it: three attempts with a 2 s timeout plus backoff can't fit inside a 3 s request budget. Propagate the remaining deadline downstream (gRPC does this with deadlines; over HTTP, pass a header or a context) so inner services don't keep working on requests the caller has already given up on.`,

  deepDives: [
    {
      title: "Comparing jitter strategies",
      body: `The AWS Architecture Blog post "Exponential Backoff And Jitter" (Marc Brooker) compares several variants:

\`\`\`text
No jitter:     sleep = min(cap, base * 2^n)
Full jitter:   sleep = random(0, min(cap, base * 2^n))
Equal jitter:  t = min(cap, base * 2^n); sleep = t/2 + random(0, t/2)
Decorrelated:  sleep = min(cap, random(base, prev_sleep * 3))
\`\`\`

Full and decorrelated jitter performed best in its simulations of clients competing for the same resource; equal jitter guarantees a minimum wait at the cost of slightly more work. The no-jitter variant was clearly worst. In practice, any jitter is much better than none, and full jitter is a good default because it is simple.`,
    },
    {
      title: "Hedged requests: a different tool",
      body: `Retries respond to *failure*. **Hedged requests** respond to *slowness*: if a read hasn't returned by roughly the p95 latency, send a second copy to another replica and use whichever answers first. Described in Google's "The Tail at Scale" (Dean and Barroso, 2013), this cuts tail latency for idempotent reads at the cost of a few percent extra load.

Hedging is only safe for idempotent operations and needs the same discipline as retries — a cap on extra load, and cancellation of the losing request when possible.`,
    },
  ],

  example: {
    title: "A retry helper with full jitter, a deadline and error classification",
    body: `\`\`\`ts
const RETRYABLE = new Set([429, 502, 503, 504]);

async function callWithRetry(
  fn: (signal: AbortSignal) => Promise<Response>,
  { maxAttempts = 4, baseMs = 100, capMs = 5_000, deadlineMs = 8_000, perTryTimeoutMs = 2_000 } = {},
): Promise<Response> {
  const deadline = Date.now() + deadlineMs;

  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    const signal = AbortSignal.timeout(Math.min(perTryTimeoutMs, remaining));
    let res: Response | undefined;
    try {
      res = await fn(signal);
      if (!RETRYABLE.has(res.status)) return res; // success or non-retryable error
    } catch {
      // network error or timeout: retryable only because fn is idempotent
    }

    if (attempt + 1 >= maxAttempts) throw new Error("retries exhausted");

    const retryAfter = Number(res?.headers.get("retry-after")); // seconds form only
    const backoff = Math.random() * Math.min(capMs, baseMs * 2 ** attempt);
    const delay = retryAfter > 0 ? retryAfter * 1000 : backoff;

    if (Date.now() + delay >= deadline) throw new Error("deadline exceeded");
    await new Promise((r) => setTimeout(r, delay));
  }
}
\`\`\`

With \`baseMs = 100\`, the waits are drawn uniformly from \`[0, 100]\`, \`[0, 200]\`, \`[0, 400]\` ms — on average 50, 100 and 200 ms — and the whole thing gives up when the 8 s deadline can't be met.`,
  },

  scenario: {
    title: "A 20-second failover that caused a 25-minute outage",
    body: `A payments API's database failed over; writes were unavailable for about 20 seconds. The API's ORM retried failed queries 3 times with no delay; the API handler retried the whole request 3 times on 5xx; the mobile app retried 3 times with a fixed 1 s delay.

**What happened:** when the new primary came up, it received up to 27× the normal query rate from retries stacked on top of new traffic. Its connection pool saturated, queries timed out, which caused more retries. The database stayed overloaded long after the failover itself had finished. Recovery only came after the team scaled the API to zero and back up.

**The fix:**

- Retries removed from the ORM layer; the API handler is the single retrying layer, with full-jitter backoff and a retry budget of 10% of requests.
- The API returns \`503\` with \`Retry-After: 2\` when its database circuit breaker is open, and the mobile app honours it with jitter.
- Per-query timeouts set from observed p99 (about 200 ms) instead of the 30 s default.`,
  },

  misconceptions: [
    {
      myth: "More retries means more reliability.",
      reality:
        "Beyond a few attempts, retries mainly add load to a dependency that is already failing. Cap attempts, use a budget, and retry at one layer.",
    },
    {
      myth: "Exponential backoff alone prevents thundering herds.",
      reality:
        "Without jitter, clients that failed together retry together. Randomising the delay is what spreads the load.",
    },
    {
      myth: "It's always safe to retry a request that timed out.",
      reality:
        "A timeout doesn't mean the server didn't do the work. Only retry timeouts for idempotent operations or requests with an idempotency key.",
    },
  ],

  questions: [
    {
      id: "retries-and-backoff-q1",
      type: "mcq",
      conceptId: "retryable-errors",
      prompt: "Which response should a client generally **not** retry?",
      options: [
        {
          text: "`503 Service Unavailable` with `Retry-After: 5`",
          explanation: "A transient overload or maintenance signal. Retry after the indicated delay.",
        },
        {
          text: "A connection reset before any response arrived",
          explanation: "Usually transient. Safe to retry if the operation is idempotent.",
        },
        {
          text: "`429 Too Many Requests`",
          explanation: "You are being throttled. Retry, but back off, ideally honouring `Retry-After`.",
        },
        {
          text: "`422 Unprocessable Entity` for a failed validation",
          explanation:
            "Correct. The request itself is invalid; sending it again will produce the same error and only waste capacity.",
        },
      ],
      answer: 3,
    },
    {
      id: "retries-and-backoff-q2",
      type: "truefalse",
      conceptId: "exponential-backoff-jitter",
      prompt:
        "If 5,000 clients all fail at the same instant and use exponential backoff without jitter, their retries will arrive at the server spread evenly over time.",
      answer: false,
      explanation:
        "False. Identical deterministic delays mean all 5,000 retry at the same instants, producing synchronised spikes. Jitter is what spreads them out.",
    },
    {
      id: "retries-and-backoff-q3",
      type: "scenario",
      conceptId: "retry-storms-budgets",
      prompt:
        "A request flows gateway → orders → inventory → database. Each layer retries 3 times on any error. The database briefly slows down. What's the most effective change?",
      options: [
        {
          text: "Increase retries at the gateway to 5 so users see fewer errors.",
          explanation: "This raises the multiplier from 27 to 45 and makes overload worse.",
        },
        {
          text: "Retry at a single layer with jittered backoff and a retry budget; have inner layers fail fast.",
          explanation:
            "Correct. This removes the multiplicative amplification and caps extra load at a known fraction of normal traffic.",
        },
        {
          text: "Remove all timeouts so requests wait for the database instead of failing.",
          explanation:
            "Requests pile up, holding connections and threads; the services run out of resources and fail anyway, more slowly.",
        },
        {
          text: "Keep 3 retries per layer but add a fixed 1-second delay.",
          explanation:
            "Still up to 27 calls per request, and a fixed delay synchronises the retries into waves.",
        },
      ],
      answer: 1,
    },
    {
      id: "retries-and-backoff-q4",
      type: "short",
      conceptId: "timeouts-deadlines",
      prompt: "Why should a service propagate the caller's remaining deadline to the services it calls?",
      reference:
        "Once the caller's deadline has passed, it has given up and will discard any result. If downstream services don't know the deadline, they keep working and retrying on a request nobody is waiting for, wasting capacity during exactly the overload that caused the delay. Propagating the remaining time lets each layer set its timeouts and stop early.",
      keyPoints: [
        "Work after the caller's deadline is wasted",
        "Downstream retries on abandoned requests add load",
        "Each layer can size its timeout to the remaining budget",
      ],
    },
  ],

  takeaways: [
    "Retry only transient errors, and only for idempotent operations or requests with an idempotency key.",
    "Use exponential backoff with jitter; backoff without jitter still produces synchronised retry waves.",
    "Retries multiply across layers — retry at one layer and cap extra load with a retry budget.",
    "Every remote call needs a timeout, and all attempts must fit within the caller's deadline.",
    "Honour `Retry-After` on `429` and `503` responses.",
  ],
};
