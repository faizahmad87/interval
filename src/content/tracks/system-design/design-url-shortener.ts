import type { Lesson } from "../../types";

export const designUrlShortener: Lesson = {
  id: "design-url-shortener",
  title: "Design a URL shortener",
  summary:
    "A compact end-to-end design: requirements, estimates, how to generate short codes, where to store them, caching the redirect path, and 301 vs 302.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "url shortener",
    "tinyurl",
    "bitly",
    "short link",
    "base62",
    "id generation",
    "snowflake",
    "hash collision",
    "redirect",
    "301",
    "302",
    "307",
    "system design interview",
  ],
  concepts: [
    {
      id: "sd-url-id-generation",
      name: "Short code generation",
      summary:
        "Producing short, unique codes via a counter encoded in base62, random codes with collision checks, or truncated hashes.",
    },
    {
      id: "sd-base62-keyspace",
      name: "Base62 key space",
      summary:
        "With 62 characters (a–z, A–Z, 0–9), n characters give 62^n codes: about 57 billion for 6 and 3.5 trillion for 7.",
    },
    {
      id: "sd-http-redirect-301-302",
      name: "301 vs 302 redirects",
      summary:
        "301 is permanent and cacheable by browsers, cutting load but hiding later clicks; 302 is temporary, so every click reaches the server.",
    },
  ],

  intro: `A URL shortener maps a long URL to a short code — \`sho.rt/aZ3k9Qx\` — and redirects anyone who visits the code to the original URL. It looks trivial, and the core *is* small: a key-value mapping from code to URL with a very hot read path.

The interesting decisions are how to **generate codes** that are short, unique and not guessable when they shouldn't be; how to make **redirects fast** when reads outnumber writes by 100:1 or more; and whether to answer with a **301 or 302**, which decides whether you see every click or the browser stops asking.`,

  why: `This is a compact exercise in nearly every system-design fundamental: estimation, ID generation, key-value storage, caching a read-heavy path, and HTTP semantics with real business consequences. The same "generate a short unique ID and look it up fast" problem appears in invite links, share links, order references and short-lived tokens.`,

  explanation: `### Requirements

**Functional:** create a short link for a URL (optionally with a custom alias and expiry); redirect a short code to its URL; basic click counts.

**Non-functional:** redirects are fast (p99 under ~50 ms server-side) and highly available — a broken short link in a printed ad can't be fixed; codes are unique forever; links are not easily enumerable.

### Estimates

\`\`\`text
New links:   100M/month ≈ 100M / 2.6M s ≈ 40 writes/s
Redirects:   100:1 read ratio ≈ 4,000/s average, ~10–20k/s peak
Storage:     100M × 12 × 5 years = 6B links × ~500 B ≈ 3 TB
\`\`\`

Writes are trivial, storage is modest, and the redirect path is what needs to be fast.

### Generating short codes

| Approach | How | Pros | Cons |
| --- | --- | --- | --- |
| Counter + base62 | Unique integer → base62 string | No collisions, shortest codes | Sequential codes are enumerable; needs coordinated counter |
| Random code | 7 random base62 chars, insert with unique constraint, retry on conflict | Not guessable, no coordination | Rare retries; check gets slower as space fills |
| Hash of URL | First 7 chars of base62(SHA-256(url)) | Same URL → same code (dedupe) | Collisions still must be handled; dedupe is often unwanted |
| Snowflake-style ID | 64-bit time + machine + sequence → base62 | No central coordination | ~11 characters; roughly time-ordered |

Key space: 62^6 ≈ 57 billion and 62^7 ≈ 3.5 trillion. For 6B links, 7 random characters leaves the space under 0.2% full, so conflicts on insert are rare and a retry loop handles them.

A counter avoids collisions but needs coordination. The usual trick is **range allocation**: each app server reserves a block of 10,000 IDs from a database sequence and hands them out locally, so the central counter is touched once per 10,000 links. If you use counters, shuffle or encrypt the integer before encoding so codes aren't sequential.

### Storage

The access pattern is a single-key lookup, so any store with a primary-key lookup works: PostgreSQL with \`code\` as the primary key is fine at 3 TB with replicas (partitioning helps maintenance at that size), or a key-value store such as DynamoDB or Cassandra if you want horizontal scaling built in.

\`\`\`sql
CREATE TABLE links (
  code        text PRIMARY KEY,
  long_url    text NOT NULL,
  owner_id    bigint,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz
);
\`\`\`

### The redirect path

\`\`\`mermaid
graph LR
  U["Browser"] --> CDN["CDN / edge"]
  CDN --> API["Redirect service"]
  API --> C["Redis cache"]
  API --> DB["Links DB (replicas)"]
  API --> Q["Click event queue"]
\`\`\`

Link popularity is heavily skewed, so a cache of code → URL with LRU eviction absorbs most reads. Click counting goes to a queue and is aggregated asynchronously — never a synchronous \`UPDATE ... SET clicks = clicks + 1\` on the hot path.

### 301 vs 302

| | 301 Moved Permanently | 302 Found / 307 Temporary Redirect |
| --- | --- | --- |
| Browser caching | Cached, potentially indefinitely, unless headers limit it | Not cached by default |
| Server load | Lower: repeat visits skip you | Every click hits you |
| Analytics | Repeat clicks invisible | Every click counted |
| Changing destination | Users with cached redirect keep the old one | Takes effect immediately |

Most commercial shorteners favour 302 (or 301 with short \`Cache-Control\`) because analytics and editable destinations are the product.`,

  deepDives: [
    {
      title: "Abuse, expiry and custom aliases",
      body: `Public shorteners are attractive to spammers and phishers because they hide the destination.

- **Abuse:** check new URLs against a malicious-URL list (e.g. Google Safe Browsing), rate-limit creation per account and IP, and support takedown: a disabled code returns 410 Gone or a warning page.
- **Expiry:** store \`expires_at\`, check it on redirect, and clean up lazily or with a periodic job. Decide whether expired codes may ever be reused — reusing them can send old links to new, unrelated destinations, so most services never reuse.
- **Custom aliases:** they share the same namespace as generated codes. Insert with the unique constraint and return a conflict if taken, and reserve words such as \`api\`, \`login\` and \`admin\`.`,
    },
  ],

  example: {
    title: "Base62 encoding and a random-code insert loop",
    body: `\`\`\`ts
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function toBase62(n: bigint): string {
  if (n === 0n) return "0";
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 62n)] + out;
    n /= 62n;
  }
  return out;
}

toBase62(125n);            // "21"  (2 × 62 + 1)
toBase62(3_521_614_606_207n); // "ZZZZZZZ" — the largest 7-char code (62^7 − 1)

// Random codes: rely on the primary key to detect collisions.
import { randomInt } from "node:crypto";

function randomCode(len = 7): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(62)];
  return s;
}

export async function createLink(longUrl: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const res = await db.query(
      "INSERT INTO links (code, long_url) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING",
      [code, longUrl],
    );
    if (res.rowCount === 1) return code;
  }
  throw new Error("could not allocate a unique code");
}
\`\`\`

Using \`ON CONFLICT DO NOTHING\` makes the database the arbiter of uniqueness — no "check then insert" race between two servers picking the same code.`,
  },

  scenario: {
    title: "The QR code that couldn't be changed",
    body: `A company printed 200,000 flyers with a QR code pointing at a short link. Their shortener served **301** responses with no \`Cache-Control\` header, chosen early on "to reduce load".

Two weeks later the landing page moved and marketing updated the link's destination. New visitors were fine, but many people who had scanned the code before kept landing on the old, now-404 page: their browsers had cached the permanent redirect and never asked the shortener again. Click analytics also showed far fewer visits than the campaign tracker on the landing page.

**Decision:** switch editable links to **302** responses with \`Cache-Control: private, max-age=0\`. Redirect traffic rose noticeably, which was absorbed by the Redis cache in front of the database and a CDN caching responses for a few seconds at most. Links explicitly marked immutable still use 301 with a bounded \`max-age\`.`,
  },

  misconceptions: [
    {
      myth: "Hashing the URL and taking the first 7 characters gives unique codes.",
      reality:
        "Truncated hashes collide, and by the birthday bound collisions appear long before the key space is full. You still need a uniqueness check and a fallback.",
    },
    {
      myth: "A 301 is always better for a shortener because it reduces server load.",
      reality:
        "Browsers may cache a 301 indefinitely, so you lose repeat-click analytics and the ability to change the destination for those users.",
    },
    {
      myth: "Sequential IDs encoded in base62 are fine because they look random.",
      reality:
        "Base62 of a counter is still sequential; anyone can enumerate neighbouring codes and discover private links. Use random codes or permute the integer first.",
    },
  ],

  questions: [
    {
      id: "design-url-shortener-q1",
      type: "mcq",
      conceptId: "sd-base62-keyspace",
      prompt:
        "You expect about 10 billion links over the service's lifetime and want collisions on random codes to stay rare. What is the shortest sensible base62 code length?",
      options: [
        {
          text: "6 characters",
          explanation:
            "62^6 ≈ 57 billion, so 10B links would fill about 18% of the space — retries become common and the space is uncomfortably tight.",
        },
        {
          text: "5 characters",
          explanation: "62^5 ≈ 916 million — fewer codes than links.",
        },
        {
          text: "10 characters",
          explanation: "This works, but it is longer than necessary; shortness is the product.",
        },
        {
          text: "7 characters",
          explanation:
            "Correct. 62^7 ≈ 3.5 trillion, so 10B links occupy under 0.3% of the space and insert conflicts are rare.",
        },
      ],
      answer: 3,
    },
    {
      id: "design-url-shortener-q2",
      type: "scenario",
      conceptId: "sd-url-id-generation",
      prompt:
        "Links are created by 20 app servers. You want guaranteed-unique codes without a database round trip per link, and codes must not be guessable. Which approach fits best?",
      options: [
        {
          text: "Each server reserves blocks of IDs from a central sequence, permutes each ID with a keyed bijection, then base62-encodes it.",
          explanation:
            "Correct. Range allocation removes per-link coordination, and the keyed permutation keeps codes unique while making them non-sequential.",
        },
        {
          text: "Use the first 7 characters of an MD5 hash of the long URL.",
          explanation:
            "Collisions are possible and must be checked against the database, and identical URLs map to the same code, which may leak information.",
        },
        {
          text: "Use a single database auto-increment column, base62-encoded.",
          explanation: "Unique, but needs a round trip per link and the codes are sequential and enumerable.",
        },
        {
          text: "Use the current Unix timestamp in milliseconds, base62-encoded.",
          explanation: "Two servers can create links in the same millisecond and collide; timestamps are also guessable.",
        },
      ],
      answer: 0,
    },
    {
      id: "design-url-shortener-q3",
      type: "truefalse",
      conceptId: "sd-http-redirect-301-302",
      prompt:
        "If a shortener returns 302 instead of 301, browsers will contact the shortener on every visit by default, so every click can be counted.",
      answer: true,
      explanation:
        "True. A 302 is temporary and not cached by default, so each visit reaches the server (unless explicit caching headers say otherwise).",
    },
    {
      id: "design-url-shortener-q4",
      type: "short",
      conceptId: "sd-url-id-generation",
      prompt:
        "Why should click counting not be done with a synchronous `UPDATE links SET clicks = clicks + 1` on each redirect?",
      reference:
        "It turns every read into a database write on the hottest path, adding latency and write load the cache can't absorb. Popular links also create a hot row with lock contention. Publishing click events to a queue and aggregating them asynchronously keeps redirects fast and lets analytics scale separately.",
      keyPoints: [
        "Adds a write to every redirect",
        "Hot rows cause lock contention",
        "Defeats the cache on the read path",
        "Use an async event queue and aggregate",
      ],
    },
  ],

  takeaways: [
    "A URL shortener is a key-value lookup with a very read-heavy, latency-sensitive redirect path.",
    "Seven base62 characters give about 3.5 trillion codes — plenty for billions of links.",
    "Generate codes with random values plus a unique constraint, or a range-allocated counter that is permuted so codes aren't sequential.",
    "Cache code-to-URL mappings and send click events to a queue instead of writing on every redirect.",
    "301 saves load but hides repeat clicks and freezes the destination in browsers; 302 keeps control and analytics.",
  ],
};
