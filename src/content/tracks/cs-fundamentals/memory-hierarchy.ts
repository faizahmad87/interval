import type { Lesson } from "../../types";

export const memoryHierarchy: Lesson = {
  id: "memory-hierarchy",
  title: "The memory hierarchy",
  summary:
    "Registers, caches, RAM and SSD differ in latency by factors of a hundred or more — and cache lines and locality decide which one your code actually pays for.",
  minutes: 5,
  level: "foundation",
  tags: [
    "cache",
    "cpu cache",
    "l1",
    "l2",
    "l3",
    "dram",
    "ram",
    "ssd",
    "latency numbers",
    "cache line",
    "locality",
    "cache miss",
    "false sharing",
    "prefetching",
  ],
  concepts: [
    {
      id: "memory-hierarchy-latencies",
      name: "Memory hierarchy latencies",
      summary: "Each level down the hierarchy is larger and slower, from about a nanosecond in L1 to tens of microseconds on an SSD.",
    },
    {
      id: "cpu-cache-line",
      name: "Cache line",
      summary: "The fixed-size block (64 bytes on x86-64) in which data moves between RAM and the CPU caches.",
    },
    {
      id: "locality-of-reference",
      name: "Locality of reference",
      summary: "Programs tend to reuse recent data (temporal) and touch nearby data (spatial), which is what makes caches effective.",
    },
  ],

  intro: `Fast memory is small and expensive; large memory is slow and cheap. So a computer stacks several layers: a few hundred bytes of **registers**, tens of KB of **L1 cache**, around a megabyte of **L2**, tens of MB of shared **L3**, gigabytes of **RAM**, and terabytes of **SSD**. Each step down is roughly 3–100× slower than the one above.

The CPU never fetches a single byte from RAM. It fetches a whole **cache line** — 64 bytes on x86-64 — and keeps recently used lines in cache. Code that touches memory sequentially and reuses what it just loaded (good **locality**) runs out of cache; code that jumps around randomly pays the RAM price on almost every access.`,

  why: `A main-memory access costs roughly 100 ns — around 300–400 instructions' worth of time on a modern core. For data-heavy code, cache misses, not arithmetic, usually determine speed. This explains why arrays beat linked lists in practice despite equal big-O, why columnar databases scan fast, why a "harmless" shared counter can kill multi-threaded throughput, and why an extra round trip to disk or network dwarfs any in-process optimization.`,

  explanation: `### The levels and their rough costs

Numbers vary by CPU generation and vendor; treat these as orders of magnitude for a modern server or laptop core.

| Level | Typical size | Rough latency |
| --- | --- | --- |
| Register | ~a few hundred bytes per core | ~0.3 ns (1 cycle) |
| L1 data cache | 32–64 KB per core | ~1 ns (4–5 cycles) |
| L2 cache | 256 KB – 2 MB per core | ~3–5 ns |
| L3 cache | 8 – 100+ MB, shared | ~10–20 ns |
| DRAM (main memory) | GBs | ~60–100 ns |
| NVMe SSD (random read) | TBs | ~10–100 µs |
| Spinning disk (seek) | TBs | ~5–10 ms |

A useful mental scale: if an L1 hit took 1 second, a RAM access would take one to two minutes and an SSD read would take somewhere between a few hours and a day.

### Cache lines

Memory moves between RAM and cache in **cache lines** — 64 bytes on x86-64 and most ARM server cores (Apple M-series uses 128-byte lines). Reading one \`int\` brings its 15 neighbours along for free. Consequences:

- Iterating an array of 4-byte ints costs about one miss per 16 elements.
- Following pointers through a linked list can cost one miss per node, because nodes are scattered across the heap.
- Two threads writing different variables that share one line force that line to bounce between cores (**false sharing**).

### Locality

Caches work because real programs exhibit:

- **Temporal locality** — data used recently will likely be used again soon (loop counters, hot objects).
- **Spatial locality** — data near recently used data will likely be used soon (array elements, struct fields).

Hardware **prefetchers** detect sequential and strided access patterns and load lines before you ask, which is why a linear scan over a large array can run close to memory bandwidth while random access cannot.

### Practical rules

1. Prefer contiguous data (arrays, slices, \`Vec\`, struct-of-arrays for hot loops) over pointer-chasing structures.
2. Iterate in memory order — row by row for row-major arrays in C, Go, Rust, NumPy defaults.
3. Keep hot data small: fewer bytes per item means more items per line and per cache.
4. Batch I/O. One SSD read is worth thousands of RAM accesses; one cross-region network round trip (tens of ms) is worth far more.`,

  deepDives: [
    {
      title: "False sharing",
      body: `Caches keep cores coherent per **line**, not per variable. If thread A writes \`counters[0]\` and thread B writes \`counters[1]\`, and both live in the same 64-byte line, each write invalidates the other core's copy. The line ping-pongs between cores and throughput can collapse, even though the threads never touch the same variable.

\`\`\`go
// Bad: per-worker counters packed together
type Stats struct{ hits [8]int64 }

// Better: pad each counter to its own cache line
type paddedCounter struct {
    n int64
    _ [56]byte // 8 + 56 = 64 bytes
}
type Stats struct{ hits [8]paddedCounter }
\`\`\`

Java offers \`@Contended\` (JDK-internal, needs a JVM flag for user code), and C++17 has \`std::hardware_destructive_interference_size\`. Only pad after a profiler shows contention — padding wastes cache.`,
    },
  ],

  example: {
    title: "Same work, different access order",
    body: `Summing a 4096 × 4096 matrix of \`int32\` (64 MB — larger than L3) in C or Go, stored row-major:

\`\`\`go
// Row-major: walks memory sequentially
for i := 0; i < n; i++ {
    for j := 0; j < n; j++ {
        sum += m[i][j]
    }
}

// Column-major: jumps 16 KB between consecutive accesses
for j := 0; j < n; j++ {
    for i := 0; i < n; i++ {
        sum += m[i][j]
    }
}
\`\`\`

Both loops do exactly 16.7 million additions. The row-major loop uses every byte of each 64-byte line and lets the prefetcher stream data. The column-major loop uses 4 bytes of each line it loads and evicts it long before returning for the neighbour. On typical hardware the column-major version is several times slower — commonly 3–10×, depending on the CPU and whether the compiler vectorizes the row loop. Measure on your machine; the gap is the cost of cache misses.`,
  },

  scenario: {
    title: "The cache that made the service slower",
    body: `A pricing service kept a \`HashMap<String, Price>\` of 20 million entries in a JVM heap to avoid database calls. Lookups were "O(1)", yet p99 latency was worse than expected and CPU profiles showed most time stalled in map lookups.

**What happened:** each lookup hashed the key, loaded the bucket array slot, followed a pointer to the entry, another to the key \`String\` (and its backing array) for the equality check, and another to the \`Price\` object. That is four or five dependent cache misses at ~100 ns each — roughly half a microsecond per lookup, before any business logic, and the GC had to trace all those objects too.

**The fix:** the team replaced the map with sorted primitive arrays (\`long[] skuIds\`, \`int[] cents\`) and binary search, keyed by a numeric SKU. Fewer objects, contiguous memory, far fewer misses per lookup, and a much smaller heap. The lesson: big-O hides the constant, and on modern hardware the constant is mostly memory access.`,
  },

  misconceptions: [
    {
      myth: "Two O(n) traversals take about the same time regardless of data structure.",
      reality:
        "An array scan and a linked-list walk are both O(n), but the list can be several times slower because each node is a likely cache miss.",
    },
    {
      myth: "RAM is fast, so in-memory means everything is effectively free.",
      reality:
        "A DRAM access is roughly 100 ns — around a hundred times slower than an L1 hit. Memory-bound code spends most of its time waiting.",
    },
    {
      myth: "Threads writing different variables cannot slow each other down.",
      reality:
        "If those variables share a cache line, coherence traffic forces the line between cores (false sharing), which can severely reduce throughput.",
    },
  ],

  questions: [
    {
      id: "memory-hierarchy-q1",
      type: "mcq",
      conceptId: "memory-hierarchy-latencies",
      prompt: "Roughly how much slower is a main-memory (DRAM) access than an L1 cache hit on a modern CPU?",
      options: [
        {
          text: "About 2×",
          explanation: "Far too small; that is closer to the gap between L1 and L2.",
        },
        {
          text: "About 1,000,000×",
          explanation: "That is closer to the gap between L1 and a spinning-disk seek (milliseconds).",
        },
        {
          text: "About 10,000×",
          explanation: "That is closer to the ratio between L1 and an SSD read (tens of microseconds).",
        },
        {
          text: "About 100×",
          explanation: "Correct. L1 is around 1 ns and DRAM around 60–100 ns.",
        },
      ],
      answer: 3,
    },
    {
      id: "memory-hierarchy-q2",
      type: "truefalse",
      conceptId: "cpu-cache-line",
      prompt: "When a program reads a single 4-byte integer that is not in cache, an x86-64 CPU loads just those 4 bytes from RAM.",
      answer: false,
      explanation:
        "False. Data moves in whole cache lines — 64 bytes on x86-64 — so the neighbouring bytes come along, which is what makes sequential access cheap.",
    },
    {
      id: "memory-hierarchy-q3",
      type: "scenario",
      conceptId: "locality-of-reference",
      prompt:
        "A hot loop iterates over 1 million `Order` objects but only reads each order's `total` field. Each object is about 200 bytes. What change most improves cache behaviour?",
      options: [
        {
          text: "Store the totals in their own contiguous array and loop over that.",
          explanation:
            "Correct. A struct-of-arrays layout puts 16 totals in each 64-byte line instead of one total per 200-byte object, cutting the memory traffic dramatically.",
        },
        {
          text: "Parallelize the loop across all cores.",
          explanation:
            "It may help some, but every core still pulls in mostly-useless bytes and you may become memory-bandwidth bound. It does not fix the layout.",
        },
        {
          text: "Replace the list with a hash map keyed by order ID.",
          explanation: "A hash map adds indirection and scatters entries; it makes a full scan worse, not better.",
        },
        {
          text: "Mark the field as `volatile` so it is always read fresh.",
          explanation: "`volatile` concerns visibility between threads and can prevent optimizations; it does nothing for locality.",
        },
      ],
      answer: 0,
    },
    {
      id: "memory-hierarchy-q4",
      type: "short",
      conceptId: "locality-of-reference",
      prompt: "Explain why iterating over an array is usually much faster than iterating over a linked list of the same length.",
      reference:
        "Array elements are contiguous, so each cache line holds several elements and the hardware prefetcher can load upcoming lines ahead of time. Linked-list nodes are scattered across the heap, and each next pointer must be loaded before the following address is known, so every node can be a dependent cache miss costing roughly 100 ns.",
      keyPoints: [
        "Contiguous memory: many elements per cache line",
        "Prefetcher handles sequential access",
        "Pointer chasing causes dependent misses",
      ],
    },
  ],

  takeaways: [
    "Each level of the hierarchy is larger and slower: roughly 1 ns for L1, 100 ns for RAM, tens of µs for SSD.",
    "Data moves in cache lines (64 bytes on x86-64), so neighbouring bytes are free once one is loaded.",
    "Sequential, contiguous access exploits spatial locality and prefetching; pointer chasing defeats both.",
    "For data-heavy code, count cache misses, not just operations — big-O hides the memory constant.",
  ],
};
