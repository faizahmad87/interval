import type { Lesson } from "../../types";

export const httpRequestLifecycle: Lesson = {
  id: "http-request-lifecycle",
  title: "The life of an HTTP request",
  summary:
    "Everything between typing a URL and getting a response: DNS, TCP, TLS, the request itself, connection reuse, and what HTTP/2 and HTTP/3 change.",
  minutes: 5,
  level: "foundation",
  tags: [
    "http",
    "https",
    "request lifecycle",
    "url",
    "keep-alive",
    "persistent connection",
    "http/1.1",
    "http/2",
    "http/3",
    "quic",
    "ttfb",
    "time to first byte",
    "latency",
    "round trip",
    "curl",
    "alpn",
  ],
  concepts: [
    {
      id: "http-lifecycle-phases",
      name: "Request phases",
      summary: "A cold HTTPS request pays for DNS, a TCP handshake, a TLS handshake and then the request/response round trip.",
    },
    {
      id: "http-keep-alive",
      name: "Connection reuse (keep-alive)",
      summary: "Reusing an open connection skips DNS, TCP and TLS setup for every request after the first.",
    },
    {
      id: "http-versions",
      name: "HTTP/1.1, HTTP/2 and HTTP/3",
      summary: "Same request semantics over different wire formats: text per connection, multiplexed binary streams over TCP, and streams over QUIC/UDP.",
    },
  ],

  intro: `An HTTPS request to a server you haven't talked to yet goes through four phases: **DNS** resolves the hostname, **TCP** sets up a connection (one round trip), **TLS** sets up encryption (one more round trip with TLS 1.3), and finally the **request** goes out and the **response** comes back (another round trip plus server time).

So a cold request costs roughly **three round trips** before the first byte of the response arrives — more if DNS isn't cached. A request on an already-open connection costs just one. That difference is why connection reuse is one of the most effective latency optimisations in HTTP.`,

  why: `When an API call is "slow", the question is *which part* is slow: name resolution, connection setup, the server, or the transfer. You can't fix latency you can't attribute.

And the protocol version matters: HTTP/1.1, HTTP/2 and HTTP/3 behave differently under packet loss and concurrency, which shows up in mobile clients, service-to-service calls and load balancer configuration.`,

  explanation: `### The phases

\`\`\`mermaid
sequenceDiagram
  participant C as Client
  participant D as DNS resolver
  participant S as Server
  C->>D: A api.example.com?
  D-->>C: 203.0.113.10
  C->>S: TCP SYN
  S-->>C: SYN-ACK
  C->>S: ACK + TLS ClientHello
  S-->>C: ServerHello ... Finished
  C->>S: TLS Finished + GET /v1/orders/42
  S-->>C: HTTP 200 + body
\`\`\`

1. **Parse the URL** — scheme, host, port (default 443 for https), path and query. Browsers also check HSTS (forcing https), their HTTP cache and any service worker; a cache hit can end here.
2. **DNS** — resolve the host. Often served from a local cache in well under a millisecond; a cold lookup can take tens of milliseconds or more.
3. **TCP handshake** — one round trip.
4. **TLS handshake** — one round trip in TLS 1.3 (two in TLS 1.2). **ALPN** in the handshake picks the HTTP version (\`h2\` or \`http/1.1\`).
5. **Request** — method, path, headers, optional body.
6. **Server work** — often through a load balancer or reverse proxy, then the application. The time until the first response byte arrives is **TTFB**.
7. **Response** — status line, headers, body. Large bodies take extra round trips while TCP's congestion window grows.
8. **Reuse or close** — the connection stays open for the next request.

### What goes over the wire (HTTP/1.1)

\`\`\`http
GET /v1/orders/42 HTTP/1.1
Host: api.example.com
Accept: application/json
Authorization: Bearer eyJhbGciOi...

\`\`\`

\`\`\`http
HTTP/1.1 200 OK
Content-Type: application/json
Content-Length: 62
Cache-Control: no-store

{"id":42,"status":"shipped","total":"129.00","currency":"EUR"}
\`\`\`

The \`Host\` header lets many sites share one IP. \`Content-Length\` (or \`Transfer-Encoding: chunked\`) tells the client where the body ends — which is what makes reusing the connection possible.

### Keep-alive

HTTP/1.1 connections are **persistent by default**; either side sends \`Connection: close\` to end one. Clients keep a pool of idle connections per host. Reuse skips DNS, TCP and TLS, and the connection's congestion window is already warmed up.

### HTTP/1.1 vs HTTP/2 vs HTTP/3

| | HTTP/1.1 | HTTP/2 | HTTP/3 |
| --- | --- | --- | --- |
| Transport | TCP | TCP | QUIC over UDP |
| Format | Text | Binary frames | Binary frames |
| Concurrency per connection | One request at a time | Many multiplexed streams | Many independent streams |
| Header compression | None | HPACK | QPACK |
| Setup before first request | TCP + TLS (2 RTT) | TCP + TLS (2 RTT) | Combined (1 RTT; 0-RTT on resumption) |
| Packet loss | Stalls that connection | Stalls **all** streams (TCP head-of-line) | Stalls only the affected stream |

With HTTP/1.1, browsers open around six connections per host to get parallelism. HTTP/2 multiplexes everything over one connection. HTTP/3 moves to QUIC, which builds reliability per stream on UDP, integrates TLS 1.3, and can survive a client's IP change (Wi-Fi to cellular). Clients usually discover HTTP/3 via an \`Alt-Svc\` header or an \`HTTPS\` DNS record, then switch on a later connection.

The semantics — methods, status codes, headers — are the same in all three.`,

  deepDives: [
    {
      title: "Why big responses take more than one round trip",
      body: `TCP doesn't send at full speed on a new connection. **Slow start** begins with an initial congestion window of 10 segments on modern Linux — roughly 14 KB — and roughly doubles it each round trip while no loss occurs.

So, on a fresh connection, a 14 KB response fits in the first flight, but a 200 KB response needs about four flights (14 + 28 + 56 + 112 KB) — roughly three extra round trips beyond the first, before even considering bandwidth. On a 100 ms mobile RTT that's about 300 ms of extra transfer time on top of setup.

This is why:

- reused connections are faster (their window is already large),
- compression (\`gzip\`, \`br\`) helps even on fast links,
- keeping critical HTML/CSS small enough for the first flight matters for page loads.`,
    },
  ],

  example: {
    title: "Attributing latency with curl",
    body: `\`curl -w\` reports when each phase finished, measured cumulatively from the start:

\`\`\`bash
$ curl -so /dev/null https://api.example.com/v1/orders/42 -w \\
  'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n'

dns=0.012 tcp=0.052 tls=0.093 ttfb=0.181 total=0.183
\`\`\`

Take the differences:

| Phase | Calculation | Time |
| --- | --- | --- |
| DNS | 0.012 | 12 ms |
| TCP handshake | 0.052 − 0.012 | 40 ms (≈ 1 RTT) |
| TLS 1.3 handshake | 0.093 − 0.052 | 41 ms (≈ 1 RTT) |
| Request → first byte | 0.181 − 0.093 | 88 ms = 1 RTT (40) + ~48 ms server time |
| Body transfer | 0.183 − 0.181 | 2 ms |

Of 183 ms, only ~48 ms was the server. On a reused connection the same call would take about 88 ms. Add \`-v\` to see the negotiated protocol (\`ALPN: server accepted h2\`) and the raw headers.`,
  },

  scenario: {
    title: "A fast API that was slow to call",
    body: `A Go service called a payment provider whose dashboards showed ~30 ms server time, yet the caller's p50 for the call was ~150 ms and p99 over 400 ms. The provider was in another region, about 35 ms RTT away.

**What happened:** a helper built a new \`http.Client\` with a new \`http.Transport\` for every call. Each \`Transport\` has its own connection pool, so every request paid DNS + TCP + TLS: three round trips (~105 ms) plus server time. Tail latency came from occasional SYN or handshake packet loss on top. A profile also showed significant CPU in TLS handshakes.

**The fix:** create one \`http.Client\` at startup and share it. Raise \`MaxIdleConnsPerHost\` (the default is 2) to match concurrency, and always read the response body to EOF and close it — otherwise the connection can't go back to the pool. p50 dropped to ~70 ms (one RTT + server time) and handshake CPU disappeared.`,
  },

  misconceptions: [
    {
      myth: "HTTP/2 always makes things faster than HTTP/1.1.",
      reality:
        "It removes per-connection request queuing, but on lossy networks a single TCP connection stalls every stream at once. HTTP/3 addresses that.",
    },
    {
      myth: "Request latency is mostly server processing time.",
      reality:
        "On cold connections across regions or mobile networks, DNS, TCP and TLS setup often dominate. Measure each phase.",
    },
    {
      myth: "Keep-alive must be enabled with a `Connection: keep-alive` header.",
      reality:
        "That was HTTP/1.0. HTTP/1.1 connections are persistent by default, and HTTP/2 forbids the `Connection` header entirely.",
    },
  ],

  questions: [
    {
      id: "http-request-lifecycle-q1",
      type: "mcq",
      conceptId: "http-lifecycle-phases",
      prompt: "With DNS cached and a 50 ms RTT, roughly how long until the first response byte of a cold HTTPS (TLS 1.3, HTTP/2) request, if the server takes 20 ms?",
      options: [
        {
          text: "About 70 ms",
          explanation: "That's the time on an already-open connection: one RTT plus server time.",
        },
        {
          text: "About 120 ms",
          explanation: "That counts two round trips; it misses either the TCP or the TLS handshake.",
        },
        {
          text: "About 270 ms",
          explanation: "That is five round trips, as if DNS were uncached and TLS needed two round trips (TLS 1.2). Here DNS is cached and TLS 1.3 needs one.",
        },
        {
          text: "About 170 ms",
          explanation: "Correct. TCP (1 RTT) + TLS 1.3 (1 RTT) + request/response (1 RTT) = 150 ms, plus 20 ms of server time.",
        },
      ],
      answer: 3,
    },
    {
      id: "http-request-lifecycle-q2",
      type: "truefalse",
      conceptId: "http-versions",
      prompt: "HTTP/2 eliminates head-of-line blocking because it multiplexes requests as independent streams.",
      answer: false,
      explanation:
        "False. It removes HTTP-level queuing, but all streams share one TCP connection, so a lost packet stalls every stream until it's retransmitted. HTTP/3 over QUIC fixes the transport-level blocking.",
    },
    {
      id: "http-request-lifecycle-q3",
      type: "scenario",
      conceptId: "http-keep-alive",
      prompt:
        "`curl -w` on a slow internal call shows `tcp` and `tls` together taking 60% of total time, on every call your service makes. What is the most likely fix?",
      options: [
        {
          text: "Reuse connections: share one HTTP client with a keep-alive pool instead of opening a connection per request.",
          explanation:
            "Correct. Repeated handshake time on every call means connections aren't being reused.",
        },
        {
          text: "Move to a faster DNS resolver.",
          explanation: "DNS time is reported separately in `time_namelookup`; the cost here is TCP and TLS.",
        },
        {
          text: "Scale the downstream service horizontally.",
          explanation: "Handshake time is network round trips and crypto, not downstream processing capacity.",
        },
        {
          text: "Increase the request timeout.",
          explanation: "That hides failures but doesn't remove any latency.",
        },
      ],
      answer: 0,
    },
    {
      id: "http-request-lifecycle-q4",
      type: "short",
      conceptId: "http-versions",
      prompt: "Name two concrete advantages HTTP/3 has over HTTP/2 for a mobile client.",
      reference:
        "HTTP/3 runs over QUIC, so a lost packet only stalls the stream it belongs to instead of every stream on the connection. Its transport and TLS 1.3 handshakes are combined, cutting connection setup to one round trip, or zero on resumption. QUIC connections are identified by connection IDs rather than IP and port, so they can survive the client switching networks.",
      keyPoints: [
        "No cross-stream head-of-line blocking on loss",
        "Faster setup: 1-RTT combined handshake, 0-RTT resumption",
        "Connection migration across network changes",
      ],
    },
  ],

  takeaways: [
    "A cold HTTPS request costs about three round trips before the first response byte: TCP, TLS 1.3, then request/response.",
    "Reusing connections skips DNS, TCP and TLS and keeps the congestion window warm — share HTTP clients.",
    "Measure phases with `curl -w` before guessing where latency comes from.",
    "HTTP/2 multiplexes streams over one TCP connection; HTTP/3 uses QUIC to avoid TCP head-of-line blocking.",
  ],
};
