import type { Lesson } from "../../types";

export const cachingStrategies: Lesson = {
  id: "caching-strategies",
  title: "Caching strategies",
  summary:
    "Cache-aside, write-through and write-back, how TTLs and invalidation keep data fresh enough, and how to stop a cache miss from flattening your database.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "cache",
    "redis",
    "memcached",
    "cache-aside",
    "lazy loading",
    "write-through",
    "write-back",
    "write-behind",
    "TTL",
    "cache invalidation",
    "cache stampede",
    "thundering herd",
    "dogpile",
    "singleflight",
    "eviction",
    "LRU",
  ],
  concepts: [
    {
      id: "sd-cache-aside",
      name: "Cache-aside",
      summary:
        "The application reads the cache, falls back to the database on a miss, and populates the cache itself.",
    },
    {
      id: "sd-cache-write-policies",
      name: "Write-through and write-back",
      summary:
        "Write-through updates cache and store together on every write; write-back acknowledges after the cache write and persists later.",
    },
    {
      id: "sd-cache-invalidation",
      name: "Cache invalidation and TTLs",
      summary:
        "Keeping cached data acceptably fresh by expiring it after a time-to-live and deleting or updating entries when the source changes.",
    },
    {
      id: "sd-cache-stampede",
      name: "Cache stampede",
      summary:
        "Many concurrent requests miss the same key at once and all hit the backing store, often right after a hot key expires.",
    },
  ],

  intro: `A **cache** keeps a copy of data somewhere faster than its source — usually an in-memory store such as Redis or Memcached in front of a database. A hit is served in well under a millisecond; a miss falls through to the slower source.

The design questions are always the same: **who fills the cache** (the application or the cache layer), **what happens on writes** (update the cache, delete from it, or write only to the cache), and **how stale may data get** before it is wrong. Every cache trades some freshness for speed and load reduction; the job is to make that trade deliberately.`,

  why: `Caches are the cheapest way to absorb read load — often the difference between one database and a sharded fleet. They also cause some of the most confusing production bugs: users seeing old prices, data that "comes back" after deletion, and outages where a cache restart or one expired hot key sends the full read load to a database sized for 5% of it.`,

  explanation: `### Cache-aside (lazy loading)

The most common pattern. The cache knows nothing about the database; the application does the work.

\`\`\`mermaid
sequenceDiagram
  participant App
  participant Cache as Redis cache
  participant DB
  App->>Cache: GET user:42
  Cache-->>App: miss
  App->>DB: SELECT ... WHERE id = 42
  DB-->>App: row
  App->>Cache: SET user:42 (TTL 300s)
\`\`\`

On writes, the application updates the database and then **deletes** the cache key, so the next read repopulates it. Deleting is preferred over updating: two concurrent writers that each \`SET\` the cache can leave it holding the older value.

Only data that is actually read gets cached, and a cache outage degrades to "slow" rather than "down" — if the database can take the load.

### Read-through, write-through, write-back

| Pattern | Write path | Strength | Risk |
| --- | --- | --- | --- |
| Cache-aside | App writes DB, deletes key | Simple, resilient | First read after a write is a miss |
| Read-through | Cache library loads from DB on miss | Loading logic in one place | Same staleness issues as cache-aside |
| Write-through | Write cache and DB together, ack after both | Cache always warm and current | Higher write latency; caches data never read |
| Write-back (write-behind) | Write cache, ack, flush to DB later | Very fast writes, batching | Data loss if cache node dies before flush |
| Write-around | Write DB only; cache fills on read | Avoids caching write-once data | Recent writes always miss |

Write-back is common *inside* systems (CPU caches, OS page cache, database buffer pools) but risky as an application pattern unless the cache itself is durable.

### TTLs and invalidation

A **TTL** (time-to-live) bounds staleness: even if an invalidation is lost, the entry expires. Choose it from the business tolerance — a product description can be minutes stale; an account balance should not be cached this way at all.

Explicit invalidation (delete on write) gives freshness; TTL is the safety net. Use both. Add **jitter** (e.g. 300 s ± 10%) so keys written together don't expire together.

### Cache stampede (thundering herd)

When a hot key expires, every in-flight request misses at once and runs the same expensive query. Defences:

- **Request coalescing** — one request per key per process recomputes; others wait for its result (Go's \`singleflight\`).
- **Distributed lock** — \`SET lock:key 1 NX EX 10\`; the winner recomputes, losers briefly serve stale data or retry.
- **Stale-while-revalidate / early refresh** — serve the old value while one worker refreshes it shortly before expiry.

### What to cache

Good candidates are read often, expensive to compute, and tolerant of some staleness: rendered pages, session data, user profiles, configuration, aggregates. Poor candidates: data that must be exact at read time (balances, inventory at checkout), data read once, and data that changes on nearly every read.`,

  deepDives: [
    {
      title: "The cache-aside race that caches stale data",
      body: `Even "update DB, then delete key" has a window:

1. Reader misses on \`user:42\` and reads the **old** row from the database.
2. Writer updates the row and deletes \`user:42\`.
3. Reader, slightly delayed, \`SET\`s the old value it read in step 1.

The cache now holds stale data until the TTL expires. It is rare but real under load, and more likely when reads come from a lagging replica.

Mitigations, from simplest:

- **A modest TTL** caps how long the bug lasts.
- **Delayed double delete** — delete again a short time after the write. Cheap, not airtight.
- **Versioned values** — store a version or \`updated_at\` and refuse to overwrite a newer entry (needs an atomic compare, e.g. a Lua script).
- **Leases** — Facebook's memcache paper describes the cache handing out a lease token on a miss; a later delete invalidates the token, so the late \`SET\` is rejected.`,
    },
    {
      title: "Eviction policies",
      body: `When memory fills, the cache must evict something. Common policies:

- **LRU** (least recently used) — good default for recency-heavy access.
- **LFU** (least frequently used) — better when a stable set of keys is consistently popular.
- **TTL-only eviction** — evict only keys that have an expiry set.

In Redis this is \`maxmemory-policy\`. The default is \`noeviction\`, which makes writes **fail** once \`maxmemory\` is reached — usually wrong for a pure cache. \`allkeys-lru\` or \`allkeys-lfu\` is the typical choice. Monitor the hit ratio and eviction rate: a falling hit ratio with high evictions means the working set no longer fits.`,
    },
  ],

  example: {
    title: "Cache-aside with TTL jitter and request coalescing (Go)",
    body: `\`\`\`go
var group singleflight.Group // golang.org/x/sync/singleflight

func GetProduct(ctx context.Context, id string) (*Product, error) {
	key := "product:" + id

	if b, err := rdb.Get(ctx, key).Bytes(); err == nil {
		var p Product
		if json.Unmarshal(b, &p) == nil {
			return &p, nil // hit
		}
	}

	// Miss: only one goroutine per key in this process queries the DB.
	v, err, _ := group.Do(key, func() (any, error) {
		p, err := db.LoadProduct(ctx, id)
		if err != nil {
			return nil, err
		}
		b, _ := json.Marshal(p)
		ttl := 5*time.Minute + time.Duration(rand.Int63n(int64(30*time.Second)))
		rdb.Set(ctx, key, b, ttl) // best effort
		return p, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*Product), nil
}

func UpdateProduct(ctx context.Context, p *Product) error {
	if err := db.SaveProduct(ctx, p); err != nil {
		return err
	}
	return rdb.Del(ctx, "product:"+p.ID).Err() // invalidate after commit
}
\`\`\`

\`singleflight\` coalesces within one process. With 50 API servers you can still get up to 50 concurrent loads for a key — usually fine; add a distributed lock or early refresh if even that is too many.`,
  },

  scenario: {
    title: "The homepage that took down the database at midnight",
    body: `An e-commerce site cached its homepage product list — a query taking roughly 800 ms — with a fixed TTL of exactly 24 hours, populated by a nightly job at 00:00.

Every night at midnight the key expired. Around 2,000 requests/s missed at the same moment, each ran the 800 ms query, database connections were exhausted, and checkout (on the same database) failed for about a minute.

**Fix:**

1. A background job refreshes the key every 5 minutes, *before* it expires; the TTL (1 hour) is only a safety net.
2. Readers that miss take a short Redis lock (\`SET ... NX EX 10\`); losers serve the last good copy kept under a separate, longer-lived key.
3. The query was moved to a read replica so a cache failure can't starve checkout.`,
  },

  misconceptions: [
    {
      myth: "On a write, updating the cache is better than deleting the key.",
      reality:
        "Concurrent writers can apply cache updates in a different order than the database did, leaving stale data. Deleting and letting the next read repopulate is safer.",
    },
    {
      myth: "A cache is just a performance optimisation; if it fails, things get slower.",
      reality:
        "Once the database is sized for the post-cache load, losing the cache can overload it and cause an outage. Plan for cold starts and cache failures.",
    },
    {
      myth: "A short TTL alone solves invalidation.",
      reality:
        "A TTL bounds staleness but users still see old data until it expires, and very short TTLs erase most of the benefit. Combine explicit invalidation with a TTL as a safety net.",
    },
  ],

  questions: [
    {
      id: "caching-strategies-q1",
      type: "mcq",
      conceptId: "sd-cache-write-policies",
      prompt: "Which write policy risks losing acknowledged writes if a cache node crashes?",
      options: [
        {
          text: "Write-through",
          explanation:
            "Write-through acknowledges only after the backing store is written, so a cache crash loses no data.",
        },
        {
          text: "Cache-aside with delete-on-write",
          explanation: "The database is written first and is the source of truth; the cache only holds copies.",
        },
        {
          text: "Write-around",
          explanation: "Writes go straight to the database and bypass the cache entirely.",
        },
        {
          text: "Write-back",
          explanation:
            "Correct. The write is acknowledged once it is in the cache and flushed later, so unflushed data is lost if the node dies.",
        },
      ],
      answer: 3,
    },
    {
      id: "caching-strategies-q2",
      type: "scenario",
      conceptId: "sd-cache-stampede",
      prompt:
        "A key that serves 5,000 reads/s and takes 2 s to recompute expires, and database CPU spikes to 100%. What is the most effective fix?",
      options: [
        {
          text: "Increase the TTL from 10 minutes to 1 hour.",
          explanation:
            "The stampede just happens less often. Every expiry still sends a burst of concurrent misses to the database.",
        },
        {
          text: "Ensure only one caller recomputes (lock or coalescing) while others get the stale value, ideally refreshing before expiry.",
          explanation:
            "Correct. This removes the burst of duplicate expensive queries, which is the cause of the spike.",
        },
        {
          text: "Add more cache nodes.",
          explanation: "The cache isn't the bottleneck — the misses go to the database regardless of cache capacity.",
        },
        {
          text: "Switch the eviction policy from LRU to LFU.",
          explanation: "The key was removed by TTL expiry, not eviction, so the eviction policy doesn't matter here.",
        },
      ],
      answer: 1,
    },
    {
      id: "caching-strategies-q3",
      type: "truefalse",
      conceptId: "sd-cache-invalidation",
      prompt:
        "Adding random jitter to TTLs helps prevent many keys written at the same time from expiring at the same time.",
      answer: true,
      explanation:
        "True. Keys written together (after a deploy or a warm-up job) would otherwise all expire together and miss together.",
    },
    {
      id: "caching-strategies-q4",
      type: "short",
      conceptId: "sd-cache-aside",
      prompt:
        "In cache-aside, explain how a reader can put stale data into the cache even though the writer deletes the key after updating the database.",
      reference:
        "A reader misses and reads the old value from the database. Before it writes that value to the cache, a writer updates the database and deletes the key. The reader then sets the old value it read earlier, and it stays until the TTL expires or the next invalidation.",
      keyPoints: [
        "Reader reads old value before the write commits",
        "Writer's delete happens before the reader's SET",
        "Stale value persists until TTL or next delete",
        "Mitigations: TTL, versioning, leases",
      ],
    },
  ],

  takeaways: [
    "Cache-aside is the default: read cache, fall back to the database, populate on miss, delete on write.",
    "Write-through keeps the cache current at the cost of write latency; write-back is fast but can lose acknowledged writes.",
    "Use explicit invalidation for freshness and a jittered TTL as the safety net.",
    "Protect hot keys from stampedes with request coalescing, locks or refresh-before-expiry.",
    "Size the database for cache failure, or you have built a single point of failure.",
  ],
};
