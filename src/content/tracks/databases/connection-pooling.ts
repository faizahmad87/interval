import type { Lesson } from "../../types";

export const connectionPooling: Lesson = {
  id: "connection-pooling",
  title: "Connection pooling",
  summary:
    "Why PostgreSQL connections are expensive, how PgBouncer's modes trade features for scale, and how to size a pool without guessing.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "connection pool",
    "pgbouncer",
    "transaction pooling",
    "session pooling",
    "max_connections",
    "pool size",
    "hikaricp",
    "rds proxy",
    "serverless",
    "lambda",
    "too many clients",
    "little's law",
    "postgres",
  ],
  concepts: [
    {
      id: "pg-connection-cost",
      name: "Cost of a PostgreSQL connection",
      summary: "Each PostgreSQL connection is a separate OS process with its own memory, and opening one costs several network round trips.",
    },
    {
      id: "pgbouncer-pool-modes",
      name: "PgBouncer pooling modes",
      summary: "Session, transaction and statement modes decide how long a client keeps a server connection.",
    },
    {
      id: "db-pool-sizing",
      name: "Pool sizing",
      summary: "Size pools from the concurrency the database can actually execute, not from the number of clients.",
    },
    {
      id: "serverless-db-connections",
      name: "Serverless connection pitfalls",
      summary: "Every function instance holds its own connections, so scale-out multiplies connections faster than the database can accept them.",
    },
  ],

  intro: `A **connection pool** keeps a set of open database connections and lends them to requests, so each request doesn't pay to open and close its own. In PostgreSQL this matters more than in most databases: every connection is a **separate server process**, and opening one involves TCP, usually TLS, authentication and a process fork.

Pools exist at two layers: inside each application process (HikariCP, \`pgxpool\`, node-postgres \`Pool\`), and as a separate proxy such as **PgBouncer** that many application instances share. Large deployments typically need both.`,

  why: `"FATAL: sorry, too many clients already" during a traffic spike or autoscaling event is one of the most common PostgreSQL outages, and it is almost always a pooling problem rather than a capacity problem.

The counter-intuitive part: a database with **fewer** active connections often has **higher** throughput and lower latency. Knowing why lets you size pools deliberately instead of raising \`max_connections\` until something else breaks.`,

  explanation: `### Why PostgreSQL connections are expensive

- **Process per connection.** The postmaster forks a backend process for each connection. Each costs a few MB at baseline and grows with per-query memory (\`work_mem\` is per sort/hash operation, not per connection) and cached catalog data.
- **Setup latency.** TCP handshake, TLS handshake, and SCRAM authentication (which is deliberately CPU-expensive) add up to several milliseconds on a local network and tens of milliseconds across regions — often more than the query itself.
- **Contention when busy.** With hundreds of *active* backends, the CPUs context-switch constantly and backends contend on shared locks and buffers. Throughput plateaus and latency climbs.

\`max_connections\` defaults to 100. Raising it to thousands is possible, but idle connections still cost memory and active ones still contend.

### Where the pool sits

\`\`\`mermaid
graph LR
  A1["App instance 1 (pool: 10)"] --> P["PgBouncer"]
  A2["App instance 2 (pool: 10)"] --> P
  A3["App instance N (pool: 10)"] --> P
  P -->|"~40 server connections"| DB[("PostgreSQL")]
\`\`\`

The application-side pool saves setup latency. The external pooler **multiplexes** many client connections onto a small number of server connections, so total database connections no longer grow with the number of app instances.

### PgBouncer pooling modes

| Mode | Server connection is held for | Breaks |
| --- | --- | --- |
| \`session\` | The whole client connection | Nothing — but no multiplexing gain while clients stay connected |
| \`transaction\` | One transaction | Session state: \`SET\` (use \`SET LOCAL\`), session advisory locks, \`LISTEN\`, \`WITH HOLD\` cursors, temp tables across transactions |
| \`statement\` | One statement | Multi-statement transactions entirely |

**Transaction mode** is the common choice: between transactions, the server connection goes back to the pool for another client. Protocol-level prepared statements historically broke in this mode; PgBouncer 1.21+ can track them when \`max_prepared_statements\` is set.

### Sizing the pool

The database can only do as much work at once as it has CPU cores and I/O to serve. A common starting point is **(cores × 2) + effective spindle count** for the number of *actively working* connections — for an 8-core server on SSDs, a few dozen at most. Measure and adjust from there.

To check what the app needs, use Little's law: **connections busy ≈ requests per second × time each request holds a connection**. Then make sure the sum across instances stays under the database limit:

\`instances × pool size per instance ≤ server connections available\`

### Serverless and autoscaling pitfalls

Each Lambda/Cloud Run instance has its own pool. Scale-out from 10 to 500 instances multiplies connections by 50, all opened at once — a *connection storm*. Frozen or idle instances keep their connections open.

Use a pool size of 1–2 per function instance, put an external pooler in front of the database (PgBouncer, RDS Proxy, or your provider's built-in pooler), and avoid session state that forces the proxy to pin a connection to one client.`,

  deepDives: [
    {
      title: "Why fewer connections can be faster",
      body: `Consider a 16-core database server receiving queries that each need about 2 ms of CPU.

With 16 active connections, each core runs one query at a time, finishing ~8,000 queries per second with ~2 ms latency.

With 400 active connections, the same cores still finish at most ~8,000 queries per second — CPU is the limit — but each query now waits behind roughly 25 others, so latency rises to ~50 ms. On top of that, context switching, cache misses and contention on shared structures (lock manager, buffer mapping, WAL insertion) *reduce* total throughput.

A pool that queues excess requests **in the application** keeps the database at its efficient concurrency. The queue wait shows up in pool metrics (HikariCP's \`pending\` threads, PgBouncer's \`cl_waiting\` in \`SHOW POOLS\`), where it is visible and bounded, instead of inside the database as general slowness.

Set a pool **acquire timeout** (e.g. 1–5 s) so requests fail fast under overload rather than piling up indefinitely.`,
    },
  ],

  example: {
    title: "Sizing pools for a real service",
    body: `A service handles **1,500 requests/s** at peak. Each request runs 2 queries in one transaction, holding a connection for about **8 ms** in total.

\`\`\`text
busy connections ≈ 1,500 req/s × 0.008 s = 12
add headroom for bursts (×2–3)          ≈ 30 server connections
\`\`\`

It runs on 20 pods. Giving each pod a direct pool of 20 would mean 400 connections — far more than needed, and over the default \`max_connections\`. With PgBouncer in transaction mode:

\`\`\`ini
; pgbouncer.ini
[databases]
app = host=10.0.0.5 port=5432 dbname=app

[pgbouncer]
pool_mode = transaction
max_client_conn = 2000       ; client connections from all pods
default_pool_size = 30       ; server connections per user/database pair
reserve_pool_size = 5
server_idle_timeout = 60
\`\`\`

Each pod keeps a small client-side pool (say 10) pointed at PgBouncer, so the 200 client connections share 30 real backends.

\`\`\`text
$ psql -p 6432 pgbouncer -c "SHOW POOLS;"
 database | user | cl_active | cl_waiting | ... | sv_active | sv_idle | ...
----------+------+-----------+------------+-----+-----------+---------+----
 app      | app  |       200 |          0 | ... |        11 |      19 | ...
\`\`\`

\`cl_waiting\` > 0 for sustained periods means the server pool is too small or transactions are too long.`,
  },

  scenario: {
    title: "The autoscaler that took down the database",
    body: `During a marketing launch, an API's CPU rose and the autoscaler grew it from 12 to 60 pods. Each pod's pool was configured with 20 connections, opened eagerly at startup. Within a minute the database hit \`max_connections = 500\`, new pods logged \`FATAL: sorry, too many clients already\`, failed their readiness checks and were restarted — reconnecting again.

**What happened:** \`60 × 20 = 1,200\` potential connections against a limit of 500, with every new pod opening its full pool at once. The database itself had spare capacity; it was rejecting connections, not running out of CPU.

**The fix:**

1. Put PgBouncer (transaction mode, \`default_pool_size = 40\`) between the pods and the database.
2. Cut per-pod pools to 5, with lazy creation and a 2 s acquire timeout.
3. Move two places that used session \`SET search_path\` to \`SET LOCAL\` inside the transaction, since transaction pooling doesn't preserve session state.
4. Alert on connection count at 80% of \`max_connections\`.`,
  },

  misconceptions: [
    {
      myth: "More connections in the pool means more database throughput.",
      reality:
        "Throughput is bounded by the server's cores and I/O. Beyond that, extra active connections add contention and latency.",
    },
    {
      myth: "PgBouncer in transaction mode is transparent to the application.",
      reality:
        "Session state doesn't survive between transactions: session `SET`, advisory locks, `LISTEN` and temp tables can behave unexpectedly.",
    },
    {
      myth: "Idle PostgreSQL connections are free.",
      reality:
        "Each one is a server process holding memory, and it counts against `max_connections`.",
    },
  ],

  questions: [
    {
      id: "connection-pooling-q1",
      type: "mcq",
      conceptId: "pgbouncer-pool-modes",
      prompt: "Your app uses `SET search_path = tenant_42` once after connecting, then runs queries. What breaks behind PgBouncer in transaction mode?",
      options: [
        {
          text: "Nothing — PgBouncer replays session settings on each server connection.",
          explanation:
            "PgBouncer only tracks a small set of startup parameters. An arbitrary `SET` after connecting is not replayed.",
        },
        {
          text: "The connection is rejected because `SET` is not allowed in transaction mode.",
          explanation:
            "`SET` is allowed; it just affects whichever server connection ran it, which is then shared.",
        },
        {
          text: "Only prepared statements break; `SET` works normally.",
          explanation:
            "Prepared statements had their own problems in transaction mode, but session `SET` is affected too.",
        },
        {
          text: "Later transactions may run on a server connection with a different tenant's `search_path`.",
          explanation:
            "Correct. The `SET` stays on the server connection that ran it, which other clients then use. Use `SET LOCAL` inside each transaction.",
        },
      ],
      answer: 3,
    },
    {
      id: "connection-pooling-q2",
      type: "scenario",
      conceptId: "db-pool-sizing",
      prompt:
        "A service does 800 requests/s; each holds a database connection for 25 ms. It runs on 8 instances. Roughly how large should each instance's pool be?",
      options: [
        {
          text: "About 5–8 per instance",
          explanation:
            "Correct. 800 × 0.025 = 20 busy connections in total, about 2.5 per instance; 2–3× headroom gives roughly 5–8.",
        },
        {
          text: "About 100 per instance, one per concurrent request the instance might accept",
          explanation:
            "That's 800 connections — mostly idle, and enough to exceed `max_connections` and cause contention when busy.",
        },
        {
          text: "1 per instance",
          explanation:
            "Too small: 2.5 connections' worth of work per instance would queue constantly and add latency.",
        },
        {
          text: "Equal to the database's `max_connections` divided by 2",
          explanation:
            "Pool size should come from the workload, not from the server's limit; this ignores the number of instances entirely.",
        },
      ],
      answer: 0,
    },
    {
      id: "connection-pooling-q3",
      type: "truefalse",
      conceptId: "pg-connection-cost",
      prompt: "In PostgreSQL, each client connection is served by its own operating-system process.",
      answer: true,
      explanation:
        "True. The postmaster forks a backend process per connection, which is why connection setup and idle connections are relatively expensive.",
    },
    {
      id: "connection-pooling-q4",
      type: "short",
      conceptId: "serverless-db-connections",
      prompt: "Why do serverless functions connecting directly to PostgreSQL often exhaust connections, and what is the usual fix?",
      reference:
        "Each function instance keeps its own connections, and the platform can create hundreds of instances quickly, so connections scale with instance count instead of with the work the database can do. Idle or frozen instances also keep connections open. The usual fix is a tiny per-instance pool plus an external pooler such as PgBouncer or RDS Proxy that multiplexes them onto a few server connections.",
      keyPoints: [
        "Connections multiply with instance count",
        "Scale-out opens many at once (connection storm)",
        "Idle/frozen instances hold connections",
        "External pooler multiplexes onto few server connections",
      ],
    },
  ],

  takeaways: [
    "Each PostgreSQL connection is a forked process; opening one costs several round trips and idle ones still use memory.",
    "Size pools from work: busy connections ≈ request rate × time each request holds a connection, plus headroom.",
    "Keep active database connections near what the cores can run; queue in the app, not in the database.",
    "PgBouncer transaction mode gives the most multiplexing but drops session state — use `SET LOCAL` and avoid session features.",
    "Serverless and autoscaled fleets need small per-instance pools and an external pooler.",
  ],
};
