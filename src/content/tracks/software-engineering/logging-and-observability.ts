import type { Lesson } from "../../types";

export const loggingAndObservability: Lesson = {
  id: "logging-and-observability",
  title: "Logging and observability",
  summary:
    "Logs, metrics and traces answer different questions; structured logs, correlation IDs and the RED/USE methods turn them into something you can debug production with.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "observability",
    "o11y",
    "logging",
    "structured logging",
    "metrics",
    "tracing",
    "distributed tracing",
    "opentelemetry",
    "otel",
    "correlation id",
    "trace id",
    "cardinality",
    "red method",
    "use method",
    "prometheus",
    "monitoring",
  ],
  concepts: [
    {
      id: "obs-three-signals",
      name: "Logs, metrics and traces",
      summary: "Logs record discrete events, metrics are aggregated numbers over time, traces follow one request across services.",
    },
    {
      id: "obs-structured-logging",
      name: "Structured logging and correlation IDs",
      summary: "Emitting logs as key-value records that share a request or trace ID so events can be filtered and joined.",
    },
    {
      id: "obs-metric-cardinality",
      name: "Metric cardinality",
      summary: "Each unique combination of metric labels is a separate time series, so unbounded label values explode cost.",
    },
    {
      id: "obs-red-use-methods",
      name: "RED and USE methods",
      summary: "RED (rate, errors, duration) for request-driven services; USE (utilisation, saturation, errors) for resources.",
    },
  ],

  intro: `**Observability** is how well you can work out what a running system is doing from the data it emits, including for problems you didn't predict. In practice that data comes as three signals: **logs** (individual events), **metrics** (numbers aggregated over time) and **traces** (the path and timing of one request through many components).

Each answers a different question. Metrics tell you *that* something is wrong and how big it is. Traces tell you *where* in the request path. Logs tell you *what exactly* happened in a specific case. Good instrumentation links them, typically through a shared request or trace ID.`,

  why: `When an alert fires at 3 a.m., the time to resolution is mostly the time to find the cause. Unstructured \`console.log("error!!")\` lines, metrics without the right dimensions, or services that don't propagate a request ID turn a ten-minute diagnosis into hours of guessing.

Observability also has a real bill: log ingestion and metric series are typically priced by volume. Knowing what to emit, and what not to, is part of the job.`,

  explanation: `### Three signals, three questions

| | Logs | Metrics | Traces |
| --- | --- | --- | --- |
| Unit | One event | Counter, gauge or histogram sampled over time | A tree of timed spans for one request |
| Good for | Details of a specific failure | Alerting, dashboards, trends, SLOs | Latency breakdown across services |
| Cost driver | Volume (bytes per event × events) | Number of unique time series | Number of spans kept (often sampled) |
| Weakness | Expensive to aggregate at scale | No per-request detail | Usually sampled; may miss the one bad request |

### Structured logging

Emit logs as key-value records (usually JSON), not prose:

\`\`\`text
# Unstructured: hard to filter or aggregate
Payment failed for user 812 after 3 retries: card_declined

# Structured
{"ts":"2025-03-04T10:15:02.114Z","level":"warn","msg":"payment failed",
 "user_id":"812","attempts":3,"reason":"card_declined",
 "trace_id":"4bf92f3577b34da6a3ce929d0e0e4736","service":"billing"}
\`\`\`

Now you can query \`reason="card_declined" AND service="billing"\` and count by \`reason\`. Guidelines:

- Keep \`msg\` a constant string; put variables in fields.
- Use levels consistently: \`error\` for things someone should look at, \`warn\` for degraded-but-handled, \`info\` for significant business events, \`debug\` off in production by default.
- Never log secrets, tokens or full card numbers; be deliberate about personal data.

### Correlation IDs and context propagation

A single user action may touch an API gateway, three services and a queue worker. Generate (or accept) an ID at the edge and pass it along on every hop, typically in an HTTP header. The W3C **Trace Context** standard defines the \`traceparent\` header, which OpenTelemetry uses:

\`\`\`http
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
\`\`\`

(version, 16-byte trace ID, 8-byte parent span ID, flags). Attach the trace ID to every log line, and you can jump from a slow trace to its logs and back. For async work, put the ID in the message metadata so consumers continue the same trace.

### Metrics and cardinality

A metric like \`http_requests_total{method="GET", route="/orders/:id", status="500"}\` is one **time series** per unique label combination. Labels with a small, bounded set of values are cheap. Labels like \`user_id\`, \`request_id\` or a raw URL path (\`/orders/123\`) create a new series per value; with a million users, that's a million series, and systems like Prometheus slow down or run out of memory. Use the route *template*, not the path; put per-user detail in logs or traces.

Use **histograms** for latency, not averages: averages hide tail latency. Alert on percentiles such as p95 or p99, or better, on SLO error budgets.

### What to measure: RED and USE

- **RED** (Tom Wilkie), for request-driven services: **R**ate (requests per second), **E**rrors (failed requests per second or ratio), **D**uration (latency distribution).
- **USE** (Brendan Gregg), for resources like CPU, disk, connection pools, queues: **U**tilisation (fraction of time busy), **S**aturation (queued work that can't be served yet), **E**rrors.

RED tells you users are hurting; USE helps explain why (e.g. the DB connection pool is saturated). Google SRE's "four golden signals" (latency, traffic, errors, saturation) cover similar ground.`,

  deepDives: [
    {
      title: "Sampling traces without losing the interesting ones",
      body: `Tracing every request at high traffic is expensive, so traces are usually sampled.

- **Head-based sampling** decides at the start of the request (e.g. keep 5%), and the decision propagates via the \`sampled\` flag in \`traceparent\`. Cheap and simple, but the decision is made before you know whether the request will be slow or fail, so rare errors are often dropped.
- **Tail-based sampling** buffers all spans of a trace (for example in an OpenTelemetry Collector) and decides after completion: keep all errors, all requests over 2 s, and 1% of the rest. Much better signal, but it needs the buffering infrastructure and all spans of a trace must reach the same collector instance.

A pragmatic combination: metrics on 100% of traffic for alerting, logs at \`info\`+ for every request, tail-sampled traces for diagnosis.`,
    },
  ],

  example: {
    title: "Structured, correlated logging in a Node.js service",
    body: `\`\`\`ts
import pino from "pino";
import { trace } from "@opentelemetry/api";

const base = pino({ level: process.env.LOG_LEVEL ?? "info" });

export function requestLogger() {
  const span = trace.getActiveSpan();
  const ctx = span?.spanContext();
  return base.child({ trace_id: ctx?.traceId, span_id: ctx?.spanId, service: "billing" });
}

// in a handler
const log = requestLogger();
const started = performance.now();
let outcome = "error";
try {
  await chargeCard(order);
  outcome = "ok";
  log.info({ order_id: order.id, amount_cents: order.totalCents }, "charge succeeded");
} catch (err) {
  log.error({ order_id: order.id, err }, "charge failed");
  throw err;
} finally {
  // prom-client Histogram with labelNames: ["outcome"]
  chargeDuration.observe({ outcome }, (performance.now() - started) / 1000);
}
\`\`\`

Note the split: the metric \`chargeDuration\` (a histogram) carries only a bounded \`outcome\` label; the high-cardinality \`order_id\` goes in the log line, which carries \`trace_id\` so it can be joined to the trace.`,
  },

  scenario: {
    title: "The metrics bill that tripled overnight",
    body: `After a release, a team's Prometheus server began running out of memory and its managed-metrics bill jumped. Dashboards loaded slowly and some alerts stopped evaluating.

**What happened:** a new middleware recorded \`http_request_duration_seconds\` with a \`path\` label set to \`req.url\`. Every \`/users/<id>\` and every query string became a distinct label value, and each multiplied by the histogram's buckets. Active series went from tens of thousands to millions.

**The fix:** they changed the label to the matched route template (\`/users/:id\`), dropped query strings, and added a relabelling rule to discard unknown labels at scrape time. They also added an alert on the number of active series per job so the next cardinality explosion pages someone before it takes down monitoring.`,
  },

  misconceptions: [
    {
      myth: "Observability just means having logs, metrics and traces.",
      reality:
        "Having the three signals is necessary but not sufficient. Observability is whether you can answer new questions about system behaviour, which depends on structure, context and correlation between them.",
    },
    {
      myth: "Adding a `user_id` label to a metric is a cheap way to get per-user insight.",
      reality:
        "Each unique label value creates a new time series. Unbounded labels like user IDs cause cardinality explosions; put per-entity detail in logs or traces.",
    },
    {
      myth: "Average latency is a good health indicator.",
      reality:
        "Averages hide the tail. A service can have a healthy mean while 1% of requests take ten seconds; use histograms and percentiles.",
    },
  ],

  questions: [
    {
      id: "logging-and-observability-q1",
      type: "mcq",
      conceptId: "obs-three-signals",
      prompt: "p99 latency for `/checkout` has doubled. Which signal best shows *which downstream call* is responsible?",
      options: [
        {
          text: "A counter of total checkout requests.",
          explanation:
            "Request rate tells you about traffic volume, not where time is spent within a request.",
        },
        {
          text: "CPU utilisation of the checkout service host.",
          explanation:
            "Useful context, but it can't attribute latency to a specific downstream dependency.",
        },
        {
          text: "Distributed traces of slow checkout requests.",
          explanation:
            "Correct. A trace breaks one request into timed spans across services, showing exactly which call grew.",
        },
        {
          text: "The error log of the checkout service.",
          explanation:
            "Slow requests often succeed without logging errors, and logs alone don't give a timing breakdown.",
        },
      ],
      answer: 2,
    },
    {
      id: "logging-and-observability-q2",
      type: "truefalse",
      conceptId: "obs-metric-cardinality",
      prompt: "Using the raw request path (e.g. `/orders/8812`) as a metric label is fine as long as the service has low traffic.",
      answer: false,
      explanation:
        "False. Cardinality depends on the number of distinct values, not request rate. Even modest traffic over days produces many unique paths; use the route template instead.",
    },
    {
      id: "logging-and-observability-q3",
      type: "scenario",
      conceptId: "obs-red-use-methods",
      prompt:
        "RED dashboards for an API show error rate rising and duration spiking. Which USE-style measurement is most likely to explain it quickly if the service talks to PostgreSQL through a pool?",
      options: [
        {
          text: "Saturation of the DB connection pool: how many requests are waiting for a connection.",
          explanation:
            "Correct. If all connections are busy, requests queue for a connection and time out, which shows up as both latency and errors in RED.",
        },
        {
          text: "The number of log lines per second.",
          explanation:
            "Log volume may correlate with errors but doesn't explain the cause.",
        },
        {
          text: "The total number of rows in the database.",
          explanation:
            "Table size changes slowly and is not a resource saturation signal.",
        },
        {
          text: "The deploy frequency of the service.",
          explanation:
            "A useful delivery metric, but not a resource measurement that explains a live latency spike.",
        },
      ],
      answer: 0,
    },
    {
      id: "logging-and-observability-q4",
      type: "short",
      conceptId: "obs-structured-logging",
      prompt: "Why should services log a shared correlation or trace ID, and how does it get from one service to the next?",
      reference:
        "A single user action spans several services and async jobs, so without a shared ID you cannot join their logs into one story. The ID is generated or accepted at the edge and propagated on every outbound call, usually in an HTTP header such as W3C `traceparent` or in message metadata for queues. Each service attaches it to every log line and span.",
      keyPoints: [
        "Joins events from multiple services for one request",
        "Created at the edge and propagated on every hop",
        "Carried in headers or message metadata",
        "Included as a field on every log line",
      ],
    },
  ],

  takeaways: [
    "Metrics tell you something is wrong, traces tell you where, logs tell you exactly what happened.",
    "Log structured key-value records with a constant message and a trace or request ID on every line.",
    "Every unique label combination is a time series: keep metric labels bounded and put per-entity detail in logs.",
    "Measure services with RED (rate, errors, duration) and resources with USE (utilisation, saturation, errors).",
    "Alert on percentiles or SLOs from histograms, not on averages.",
  ],
};
