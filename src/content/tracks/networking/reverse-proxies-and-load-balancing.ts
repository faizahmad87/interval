import type { Lesson } from "../../types";

export const reverseProxiesAndLoadBalancing: Lesson = {
  id: "reverse-proxies-and-load-balancing",
  title: "Reverse proxies and load balancing",
  summary:
    "What sits between clients and your servers: L4 vs L7 balancing, balancing algorithms, health checks, and why sticky sessions are a trade-off.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "reverse proxy",
    "forward proxy",
    "load balancer",
    "lb",
    "l4",
    "l7",
    "layer 4",
    "layer 7",
    "nginx",
    "haproxy",
    "envoy",
    "alb",
    "nlb",
    "round robin",
    "least connections",
    "consistent hashing",
    "health check",
    "sticky sessions",
    "session affinity",
    "x-forwarded-for",
    "tls termination",
  ],
  concepts: [
    {
      id: "net-reverse-proxy",
      name: "Reverse proxy",
      summary: "A server that accepts client connections on behalf of backends and forwards requests to them.",
    },
    {
      id: "net-l4-vs-l7-lb",
      name: "L4 vs L7 load balancing",
      summary: "L4 balancers forward TCP/UDP connections by address and port; L7 balancers parse HTTP and route each request.",
    },
    {
      id: "net-lb-algorithms",
      name: "Load-balancing algorithms",
      summary: "Round robin, least connections, power of two choices and consistent hashing decide which backend gets the next connection or request.",
    },
    {
      id: "net-lb-health-checks",
      name: "Health checks",
      summary: "Active probes and passive error tracking remove failing backends from rotation.",
    },
    {
      id: "net-sticky-sessions",
      name: "Sticky sessions",
      summary: "Routing a client to the same backend each time, usually via a cookie, at the cost of uneven load and fragile failover.",
    },
  ],

  intro: `A **reverse proxy** sits in front of your servers and accepts client connections on their behalf. Clients talk only to the proxy; the proxy forwards each connection or request to a backend. (A *forward* proxy is the opposite: it acts for clients, e.g. a corporate egress proxy.)

A **load balancer** is a reverse proxy whose main job is spreading traffic across backends and steering it away from unhealthy ones. The key distinction is the layer: an **L4** balancer forwards TCP/UDP connections without understanding them; an **L7** balancer speaks HTTP and makes a decision **per request**.`,

  why: `Almost every production request passes through at least one of these — a CDN, a cloud load balancer, nginx, Envoy, an ingress controller. Their behaviour explains real problems: new instances that receive no traffic, uneven load, every user losing their session after a deploy, or one failing dependency taking all instances out of rotation at once.

Choosing between L4 and L7, and configuring health checks and algorithms well, is everyday infrastructure work.`,

  explanation: `### What a reverse proxy does

- **TLS termination** — decrypts once at the edge, centralising certificates.
- **Routing** — by host, path or header to different services.
- **Load balancing and health checking** across backend instances.
- **Buffering** slow clients so application workers aren't tied up by a slow upload or download.
- **Caching, compression, rate limiting**, request size limits.
- **Hiding topology** — clients see one address.

Because backends now see the proxy's IP, the proxy passes the client's address along: \`X-Forwarded-For\` / \`Forwarded\` headers at L7, or the **PROXY protocol** at L4. Only trust these headers when they were set by your own proxy.

\`\`\`mermaid
graph LR
  C["Clients"] --> LB["Load balancer (TLS termination)"]
  LB --> A["app-1"]
  LB --> B["app-2"]
  LB --> D["app-3 (failing health check)"]
\`\`\`

### L4 vs L7

| | L4 (transport) | L7 (application) |
| --- | --- | --- |
| Sees | IPs, ports, TCP/UDP | Full HTTP: host, path, headers, cookies |
| Balances | Each **connection** | Each **request** |
| TLS | Usually passed through | Usually terminated |
| Can do | Very high throughput, any protocol | Path routing, retries, header rewriting, per-request metrics |
| Examples | AWS NLB, Linux IPVS, HAProxy \`mode tcp\` | AWS ALB, nginx, Envoy, HAProxy \`mode http\` |

The per-connection vs per-request difference matters most for **long-lived connections**. With HTTP/2, gRPC or WebSockets, one connection can carry thousands of requests, so an L4 balancer pins all of them to whichever backend received the connection.

### Algorithms

- **Round robin** (optionally weighted) — simple and fine when requests cost about the same.
- **Least connections / least outstanding requests** — sends work to the least-busy backend; better when request costs vary.
- **Power of two choices** — pick two backends at random, send to the less loaded. Nearly as good as least-connections and works well when many balancers each have only a partial view.
- **Hashing** (client IP, header, or consistent hashing such as ring hash or Maglev) — the same key goes to the same backend, useful for cache locality. Consistent hashing moves only about 1/N of keys when a backend is added or removed.

### Health checks

- **Active** — the balancer probes each backend (e.g. \`GET /healthz\` every 2–5 s) and removes it after N consecutive failures, re-adding it after M successes.
- **Passive** (outlier detection) — watches real traffic and ejects backends returning errors or timing out.

Design the endpoint carefully. A **liveness**-style check ("this process can serve requests") should not depend on shared downstreams: if every instance's health check queries the database and the database blips, the balancer removes *every* instance and turns a partial degradation into a full outage.

### Sticky sessions

**Session affinity** sends a client back to the same backend, usually via a cookie the balancer sets. It's needed when servers keep session state in memory. The costs: load becomes uneven, scale-out helps only new clients, and when an instance dies or is deployed, its users lose their sessions. Prefer stateless backends with sessions in a shared store (Redis, the database, or a signed token), and use affinity only as an optimisation.`,

  deepDives: [
    {
      title: "Connection draining and zero-downtime deploys",
      body: `When an instance is removed — scale-in, deploy, failing health check — in-flight requests on it shouldn't be cut off. **Connection draining** (AWS: *deregistration delay*; Kubernetes: the gap between endpoint removal and \`SIGTERM\` handling) stops sending *new* requests to the instance while letting existing ones finish, up to a timeout.

A common Kubernetes pitfall: the pod receives \`SIGTERM\` and exits immediately, but load balancers and kube-proxy haven't yet observed the endpoint removal, so they keep sending requests for a few seconds and clients see connection resets or 502s. The usual fix is to keep serving for a short period after \`SIGTERM\` (a \`preStop\` sleep of a few seconds), stop accepting new connections, finish in-flight requests, then exit.

For HTTP keep-alive connections, the server should also send \`Connection: close\` (HTTP/1.1) or \`GOAWAY\` (HTTP/2) so clients move their next requests elsewhere.`,
    },
  ],

  example: {
    title: "An HAProxy configuration, annotated",
    body: `\`\`\`text
frontend https_in
    bind :443 ssl crt /etc/haproxy/certs/site.pem alpn h2,http/1.1
    mode http
    option forwardfor                      # add X-Forwarded-For
    default_backend app

backend app
    mode http
    balance leastconn
    option httpchk
    http-check send meth GET uri /healthz
    cookie SRV insert indirect nocache     # sticky sessions via cookie
    server app1 10.0.1.11:8080 check inter 2s fall 3 rise 2 cookie app1
    server app2 10.0.1.12:8080 check inter 2s fall 3 rise 2 cookie app2
    server app3 10.0.1.13:8080 check inter 2s fall 3 rise 2 cookie app3
\`\`\`

- \`mode http\` makes this an **L7** balancer: it terminates TLS and routes per request. \`mode tcp\` would make it L4.
- \`balance leastconn\` — each request goes to the server with the fewest active connections.
- \`check inter 2s fall 3 rise 2\` — probe every 2 s; mark down after 3 failures (~6 s), up again after 2 successes.
- \`cookie SRV insert\` — HAProxy sets \`SRV=app2\` on the first response and routes later requests carrying it to \`app2\`, falling back to another server if \`app2\` is down.

If \`app2\` starts failing its checks:

\`\`\`text
Server app/app2 is DOWN, reason: Layer7 wrong status, code: 503, check duration: 3ms.
2 active and 0 backup servers left.
\`\`\`

Its new requests go to \`app1\` and \`app3\`; users pinned to \`app2\` are re-pinned to a healthy server, losing any in-memory session state.`,
  },

  scenario: {
    title: "Scaled out, but the new pods sat idle",
    body: `A gRPC service behind a cloud **L4** network load balancer was running hot on 3 pods. The team scaled to 6. CPU on the original 3 stayed at 85%; the new 3 sat near 0% for hours.

**What happened:** gRPC uses long-lived HTTP/2 connections. Each client opened a few connections at startup and multiplexed every request over them. The L4 balancer only makes a choice when a *connection* is opened, so existing connections — and all their requests — stayed on the original pods. Only clients that restarted ever reached the new ones.

**The fix (options considered):**

1. Put an **L7** proxy that understands HTTP/2 (Envoy, or a cloud application load balancer with gRPC support) in front, so each *request* is balanced across pods.
2. Use client-side load balancing in the gRPC clients, resolving all pod addresses and spreading requests.
3. As a quick mitigation, set a server-side maximum connection age (gRPC's \`MaxConnectionAge\`) so connections are periodically closed with \`GOAWAY\` and reopened, rebalancing gradually.

They applied (3) immediately and moved to (1), which also gave them per-request metrics and retries.`,
  },

  misconceptions: [
    {
      myth: "Adding instances behind a load balancer immediately spreads the load.",
      reality:
        "L4 balancers place connections, not requests. Long-lived connections (HTTP/2, gRPC, WebSockets) stay where they are until they reconnect.",
    },
    {
      myth: "A thorough health check that verifies the database and every dependency is safest.",
      reality:
        "If a shared dependency fails, every instance fails its check and the balancer removes them all. Keep routing health checks about the instance itself.",
    },
    {
      myth: "Sticky sessions are required for logged-in users.",
      reality:
        "Only if session state lives in server memory. With a shared session store or signed tokens, any backend can serve any request.",
    },
    {
      myth: "`X-Forwarded-For` always contains the real client IP.",
      reality:
        "Clients can send their own value. Trust only the entries appended by proxies you control.",
    },
  ],

  questions: [
    {
      id: "reverse-proxies-and-load-balancing-q1",
      type: "mcq",
      conceptId: "net-l4-vs-l7-lb",
      prompt: "Which requirement forces you to use an L7 load balancer rather than an L4 one?",
      options: [
        {
          text: "Balancing millions of TCP connections with minimal latency",
          explanation:
            "That favours L4, which does less work per packet and doesn't need to parse the protocol.",
        },
        {
          text: "Spreading traffic across backends in several availability zones",
          explanation: "Both L4 and L7 balancers can spread connections across zones.",
        },
        {
          text: "Routing `/api/*` and `/static/*` to different backend pools",
          explanation:
            "Correct. The path is inside the HTTP request, which only an L7 balancer parses — and, with HTTPS, only after terminating TLS.",
        },
        {
          text: "Removing backends that stop accepting TCP connections",
          explanation: "L4 balancers can do TCP-level health checks; this doesn't require HTTP awareness.",
        },
      ],
      answer: 2,
    },
    {
      id: "reverse-proxies-and-load-balancing-q2",
      type: "scenario",
      conceptId: "net-lb-health-checks",
      prompt:
        "Each instance's `/healthz` endpoint runs `SELECT 1` against the primary database. During a 20-second database failover, what happens, and what should you change?",
      options: [
        {
          text: "Nothing notable; the balancer keeps routing to instances that respond quickly.",
          explanation:
            "Every instance's check fails at once, so after a few failed probes they are all marked down.",
        },
        {
          text: "All instances fail health checks and are removed, so the LB returns 503s for everything; make the check reflect only the instance's own ability to serve.",
          explanation:
            "Correct. A shared dependency in the routing health check turns a partial outage into a total one. Report dependency health separately and degrade gracefully.",
        },
        {
          text: "Only the instance connected to the failing database is removed; the rest absorb the load.",
          explanation:
            "All instances share the same primary, so they all fail together.",
        },
      ],
      answer: 1,
    },
    {
      id: "reverse-proxies-and-load-balancing-q3",
      type: "truefalse",
      conceptId: "net-lb-algorithms",
      prompt:
        "With consistent hashing, adding one backend to a pool of N remaps only about 1/(N+1) of the keys, whereas `hash(key) mod N` remaps most of them.",
      answer: true,
      explanation:
        "True. Consistent hashing moves only the keys the new node takes over. With modulo hashing, changing N changes the result for almost every key, which wipes out cache locality.",
    },
    {
      id: "reverse-proxies-and-load-balancing-q4",
      type: "short",
      conceptId: "net-sticky-sessions",
      prompt: "Give two drawbacks of cookie-based sticky sessions, and the usual alternative.",
      reference:
        "Load becomes uneven because heavy users stay pinned to one backend, and newly added instances only receive new clients. When an instance is removed or crashes, its users lose their in-memory session state. The usual alternative is stateless backends with sessions in a shared store or a signed token, so any instance can serve any request.",
      keyPoints: [
        "Uneven load and slow rebalancing on scale-out",
        "Session loss when an instance dies or is deployed",
        "Alternative: shared session store or signed tokens",
      ],
    },
  ],

  takeaways: [
    "A reverse proxy terminates client connections and forwards to backends; a load balancer is one focused on spreading traffic.",
    "L4 balances connections; L7 parses HTTP and balances each request — crucial for HTTP/2, gRPC and WebSockets.",
    "Prefer least-outstanding-requests or power-of-two-choices when request costs vary; use consistent hashing for cache locality.",
    "Keep routing health checks about the instance itself, so a shared dependency failure can't eject every backend.",
    "Sticky sessions trade even load and resilience for in-memory state; prefer stateless backends.",
  ],
};
