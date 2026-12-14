import type { Lesson } from "../../types";

export const dnsResolution: Lesson = {
  id: "dns-resolution",
  title: "DNS resolution",
  summary:
    "How a hostname becomes an IP address: stub and recursive resolvers, root, TLD and authoritative servers, and the caches and TTLs in between.",
  minutes: 5,
  level: "foundation",
  tags: [
    "dns",
    "domain name system",
    "resolver",
    "recursive resolver",
    "authoritative",
    "root server",
    "tld",
    "ttl",
    "dig",
    "a record",
    "aaaa",
    "cname",
    "ns record",
    "nxdomain",
    "propagation",
  ],
  concepts: [
    {
      id: "dns-recursive-resolution",
      name: "Recursive resolution",
      summary: "A recursive resolver walks from the root to the TLD to the authoritative server on the client's behalf.",
    },
    {
      id: "dns-caching-ttl",
      name: "DNS caching and TTL",
      summary: "Every answer carries a TTL that tells resolvers and clients how long they may cache it.",
    },
    {
      id: "dns-record-types",
      name: "DNS record types",
      summary: "A, AAAA, CNAME, NS, MX and TXT records map names to addresses, aliases, delegations and metadata.",
    },
  ],

  intro: `**DNS** turns names like \`api.example.com\` into IP addresses. Your application asks a local *stub resolver* (part of the OS or runtime), which forwards the question to a **recursive resolver** — your ISP's, your cloud VPC's, or a public one like \`1.1.1.1\` or \`8.8.8.8\`.

If the recursive resolver hasn't cached the answer, it walks the hierarchy: a **root server** points it to the servers for \`.com\`, those point it to \`example.com\`'s **authoritative** name servers, and those return the actual record. Every answer has a **TTL**, and every layer caches it for that long.`,

  why: `DNS is the first step of almost every network request, and a surprising share of outages are DNS problems: a migration where traffic keeps going to the old IP for hours, an expired domain, a misconfigured record, or a resolver that is slow or overloaded.

Understanding TTLs and caching lets you plan cutovers safely and explain why "it works on my machine but not for half the users".`,

  explanation: `### The actors

- **Stub resolver** — the OS library (\`getaddrinfo\` on Linux/macOS) that your code calls. It doesn't recurse; it asks a configured resolver (on Linux, typically from \`/etc/resolv.conf\`).
- **Recursive resolver** — does the actual lookup work and caches heavily. Shared by many clients, so popular names are usually already cached.
- **Root servers** — 13 named server identities (\`a\` to \`m.root-servers.net\`), each served by many machines worldwide via anycast. They know only who serves each top-level domain.
- **TLD servers** — for \`.com\`, \`.org\`, \`.io\` etc. They know which name servers are authoritative for each domain registered under them.
- **Authoritative servers** — hold the zone's actual records (Route 53, Cloudflare DNS, your own BIND).

### A cold lookup

\`\`\`mermaid
sequenceDiagram
  participant App as App (stub resolver)
  participant R as Recursive resolver
  participant Root as Root server
  participant TLD as .com TLD server
  participant Auth as example.com authoritative
  App->>R: A api.example.com?
  R->>Root: A api.example.com?
  Root-->>R: Referral to .com NS servers
  R->>TLD: A api.example.com?
  TLD-->>R: Referral to example.com NS servers
  R->>Auth: A api.example.com?
  Auth-->>R: 203.0.113.10, TTL 300
  R-->>App: 203.0.113.10
\`\`\`

The root and TLD only return **referrals** (NS records, plus "glue" A records when the name servers live inside the zone they serve). In practice the resolver almost always has the root and \`.com\` referrals cached, so most lookups need just one round trip to the authoritative server — or none, if the answer itself is cached.

### Common record types

| Type | Maps | Example |
| --- | --- | --- |
| \`A\` / \`AAAA\` | Name → IPv4 / IPv6 address | \`api → 203.0.113.10\` |
| \`CNAME\` | Name → another name (alias) | \`www → shop.example-cdn.net\` |
| \`NS\` | Zone → its authoritative servers | \`example.com → ns1.dnshost.net\` |
| \`MX\` | Domain → mail servers | \`10 mx1.example.com\` |
| \`TXT\` | Name → arbitrary text | SPF, domain verification |

A \`CNAME\` can't coexist with other records at the same name, so it can't be used at the zone apex (\`example.com\` itself). Providers offer non-standard workarounds (ALIAS/ANAME, "CNAME flattening").

### Caching and TTL

Each record has a TTL in seconds. A resolver that fetched a record with TTL 300 serves it from cache for up to 300 s, counting down. Negative answers (\`NXDOMAIN\`, "no such name") are cached too, for a time set by the zone's \`SOA\` record.

Caching happens at several layers: the recursive resolver, often a local cache (\`systemd-resolved\`, the browser), and sometimes the language runtime. "DNS propagation" is not a push — it's those caches expiring at different times.

### Transport

DNS queries normally go over **UDP port 53**. If an answer is too large for the UDP response, the server sets the truncated flag and the client retries over **TCP**. Zone transfers always use TCP. DNS over HTTPS (DoH) and DNS over TLS (DoT) encrypt the client-to-resolver hop.`,

  deepDives: [
    {
      title: "Runtime caches that ignore your TTL",
      body: `The OS resolver respects TTLs, but layers above it may not:

- **The JVM** caches successful lookups in-process. The default is 30 seconds when no security manager is installed, but older configurations or \`networkaddress.cache.ttl=-1\` cache forever — a classic cause of services still hitting an old IP after a failover.
- **Connection pools** don't re-resolve at all while a connection is open. A long-lived pooled connection or HTTP/2 connection keeps talking to the old IP until it closes, regardless of TTL.
- **Node.js** \`dns.lookup\` (used by \`http\` by default) calls \`getaddrinfo\` on a small thread pool and has no cache of its own, so a slow resolver can stall unrelated file-system work sharing that pool.
- **Go** has a pure-Go resolver and a cgo resolver; neither caches, so a busy service relies on the system or a sidecar for caching.

When planning a failover that depends on DNS, account for connection lifetimes as well as TTLs.`,
    },
  ],

  example: {
    title: "Reading dig output",
    body: `\`\`\`bash
$ dig api.example.com A

;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 41872
;; flags: qr rd ra; QUERY: 1, ANSWER: 2, AUTHORITY: 0, ADDITIONAL: 1

;; ANSWER SECTION:
api.example.com.        287   IN  CNAME  api-lb.example.net.
api-lb.example.net.     47    IN  A      203.0.113.10

;; Query time: 2 msec
;; SERVER: 192.168.1.1#53(192.168.1.1) (UDP)
\`\`\`

- \`status: NOERROR\` — the name exists. \`NXDOMAIN\` would mean it doesn't.
- \`flags: ... ra\` — the server offered recursion; this came from a recursive resolver, not the authoritative server (which would set \`aa\`).
- \`287\` and \`47\` are the **remaining** TTLs in the resolver's cache — both were cached, hence the 2 ms query time.
- The name is a \`CNAME\` to a load balancer's name, which resolves to the address.

Useful variations:

\`\`\`bash
dig +short api.example.com           # just the answers
dig @1.1.1.1 api.example.com         # ask a specific resolver
dig +trace api.example.com           # walk root -> TLD -> authoritative yourself
dig example.com NS                   # which servers are authoritative
\`\`\``,
  },

  scenario: {
    title: "The load balancer cutover that took a day",
    body: `A team moved their API to a new load balancer. At 10:00 they changed \`api.example.com\`'s A record to the new IP and shut down the old balancer at 10:30. For the rest of the day, a share of users got connection errors.

**What happened:** the record's TTL was 86,400 seconds (24 hours). Resolvers that had cached it before 10:00 kept handing out the old IP until their copy expired — some up to a day later. The change hadn't "propagated" because nothing propagates; caches simply hadn't expired.

**The fix / the right procedure:**

1. At least one old-TTL period before the cutover (here, a day ahead), lower the TTL to 60 s.
2. Change the record. Most clients now move within about a minute.
3. Keep the old endpoint serving (or redirecting) for a while longer, because some clients and runtimes cache past the TTL and long-lived connections don't re-resolve.
4. Once traffic on the old endpoint drops to zero, raise the TTL back to reduce query load.`,
  },

  misconceptions: [
    {
      myth: "DNS changes propagate across the internet over a few hours.",
      reality:
        "Nothing is pushed. Resolvers keep cached answers until their TTL expires, so the delay is set by the old record's TTL.",
    },
    {
      myth: "Every DNS lookup goes to the root servers.",
      reality:
        "Recursive resolvers cache root and TLD referrals for a long time; most lookups are answered from cache or with one query to the authoritative server.",
    },
    {
      myth: "DNS only uses UDP.",
      reality:
        "It falls back to TCP for truncated responses and uses TCP for zone transfers; DoH and DoT run over HTTPS and TLS.",
    },
  ],

  questions: [
    {
      id: "dns-resolution-q1",
      type: "mcq",
      conceptId: "dns-recursive-resolution",
      prompt: "In a cold lookup for `api.example.com`, what does a `.com` TLD server return to the recursive resolver?",
      options: [
        {
          text: "The A record for `api.example.com`",
          explanation:
            "TLD servers don't hold records inside `example.com`; only its authoritative servers do.",
        },
        {
          text: "A list of root servers to try next",
          explanation: "The resolver already came from the root. Resolution moves down the hierarchy, not back up.",
        },
        {
          text: "A referral: the NS records (and glue addresses) for `example.com`",
          explanation:
            "Correct. The TLD delegates to the domain's authoritative servers, which the resolver queries next.",
        },
        {
          text: "The cached answer from another resolver",
          explanation: "TLD servers are authoritative for delegations; they don't share other resolvers' caches.",
        },
      ],
      answer: 2,
    },
    {
      id: "dns-resolution-q2",
      type: "truefalse",
      conceptId: "dns-caching-ttl",
      prompt:
        "Lowering a record's TTL from 86400 to 60 just before changing its IP makes all clients switch within about a minute.",
      answer: false,
      explanation:
        "False. Resolvers that cached the record under the old 86400 TTL keep it until that expires. Lower the TTL at least one old-TTL period before the change.",
    },
    {
      id: "dns-resolution-q3",
      type: "scenario",
      conceptId: "dns-record-types",
      prompt:
        "You want `example.com` (the bare apex domain) to point at a CDN that gives you a hostname, not a fixed IP. Your DNS provider rejects a `CNAME` at the apex. Why, and what do you do?",
      options: [
        {
          text: "The apex must hold `SOA` and `NS` records and a `CNAME` can't coexist with other records; use the provider's ALIAS/flattening feature or the CDN's static anycast IPs.",
          explanation:
            "Correct. The DNS spec forbids a CNAME alongside other data at the same name, and the apex always has SOA/NS.",
        },
        {
          text: "CNAMEs only work for IPv6; add an `AAAA` record instead.",
          explanation: "CNAMEs are type-independent aliases; this is unrelated to IPv4 vs IPv6.",
        },
        {
          text: "The provider is misconfigured; any compliant DNS server accepts a CNAME at the apex.",
          explanation: "Compliant servers should reject it, because the apex already has SOA and NS records.",
        },
      ],
      answer: 0,
    },
    {
      id: "dns-resolution-q4",
      type: "short",
      conceptId: "dns-caching-ttl",
      prompt: "After a DNS cutover with a 60 s TTL, one service still connects to the old IP an hour later. Give two likely reasons.",
      reference:
        "The service may be reusing long-lived pooled or HTTP/2 connections that were opened before the change; open connections never re-resolve. Or its runtime may cache DNS beyond the TTL, as some JVM configurations do. Restarting it or bounding connection lifetime would confirm and fix it.",
      keyPoints: [
        "Long-lived/pooled connections don't re-resolve",
        "Runtime or application-level DNS caching ignoring TTL",
        "Bound connection lifetime or restart",
      ],
    },
  ],

  takeaways: [
    "A recursive resolver walks root -> TLD -> authoritative on your behalf and caches every answer.",
    "Every record has a TTL; changes reach clients only as their cached copies expire.",
    "Lower the TTL at least one old-TTL period before a planned cutover, and keep the old endpoint alive afterwards.",
    "Open connections and some runtimes don't respect DNS changes — bound connection lifetimes for failover.",
    "Use `dig` (with `+trace` and `@resolver`) to see what a specific resolver actually returns.",
  ],
};
