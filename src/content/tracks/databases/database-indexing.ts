import type { Lesson } from "../../types";

export const databaseIndexing: Lesson = {
  id: "database-indexing",
  title: "Database indexing",
  summary:
    "How an index turns a full-table scan into a few page reads, and what it costs you on every write.",
  minutes: 5,
  level: "foundation",
  tags: ["index", "b-tree", "query performance", "sql", "postgres", "seq scan", "composite index"],
  concepts: [
    {
      id: "index-purpose",
      name: "What an index is",
      summary: "A separate, sorted data structure that maps column values to row locations.",
    },
    {
      id: "index-write-cost",
      name: "Index write cost",
      summary: "Every insert, update and delete must also maintain every index on the table.",
    },
    {
      id: "composite-index-order",
      name: "Composite index column order",
      summary: "A multi-column index is sorted by the first column, then the second, and so on.",
    },
  ],

  intro: `An **index** is a separate data structure the database keeps alongside a table so it can find rows without reading the whole table. Think of the index at the back of a book: instead of reading every page to find "TCP handshake", you look it up alphabetically and jump straight to page 214.

Most relational databases use a **B-tree** (strictly, a B+ tree) for their default index: a shallow, sorted tree whose leaves point at the rows.`,

  why: `Without an index, \`WHERE email = 'a@b.com'\` on a 50-million-row table means a **sequential scan**: read every page, check every row. With an index it's typically 3–4 page reads.

Most "the API got slow as we grew" incidents trace back to a missing index, an index the query can't use, or too many indexes slowing down writes. Knowing how indexes work lets you read a query plan and fix these in minutes.`,

  explanation: `### How a B-tree index finds a row

A B-tree keeps keys **sorted** and **balanced**. Each node is one disk page (8 KB in PostgreSQL) holding hundreds of keys, so the tree is very shallow — a few levels cover hundreds of millions of rows.

\`\`\`mermaid
graph TD
  R["Root: … | m | …"] --> A["Internal: a … l"]
  R --> B["Internal: m … z"]
  B --> L1["Leaf: mark@ → row 812"]
  B --> L2["Leaf: maya@ → row 77"]
\`\`\`

A lookup walks from the root to a leaf, comparing keys at each level. The leaf holds the key plus a pointer to the row (in PostgreSQL a *TID*: page number + slot). The database then fetches that row from the table.

Because leaves are sorted and linked, the same index also serves **range queries** (\`BETWEEN\`, \`<\`, \`>\`), \`ORDER BY\` and prefix matches like \`LIKE 'abc%'\` (in PostgreSQL, prefix \`LIKE\` needs the \`C\` collation or an index built with \`text_pattern_ops\`).

### What happens when a query uses an index

1. The planner estimates how many rows match, using table statistics.
2. If few rows match, it chooses an **Index Scan**: walk the tree, then fetch each matching row.
3. If many rows match (say 30% of the table), random row fetches cost more than reading the table sequentially, so it may choose a **Seq Scan** even though an index exists.

### Why indexes slow down writes

An index is a copy of some of your data in a different order. Every \`INSERT\` adds an entry to **every** index on the table; every \`DELETE\` and many \`UPDATE\`s must change them too. Five indexes can mean roughly six structures to modify per insert, plus more WAL (write-ahead log) and more memory pressure.

### When an index helps

| Good fit | Poor fit |
| --- | --- |
| Selective filters (\`user_id = ?\`) | Low-cardinality columns alone (\`is_active\`) |
| Join keys and foreign keys | Tiny tables (a seq scan is already cheap) |
| \`ORDER BY … LIMIT n\` | Columns wrapped in functions, unless you index the expression |
| Range queries on sorted data | Write-heavy tables with rarely-run queries |`,

  deepDives: [
    {
      title: "Composite indexes and the leftmost-prefix rule",
      body: `An index on \`(tenant_id, created_at)\` is sorted by \`tenant_id\`, and *within each tenant* by \`created_at\`. That makes it great for:

\`\`\`sql
WHERE tenant_id = 42 AND created_at > now() - interval '7 days'
WHERE tenant_id = 42 ORDER BY created_at DESC LIMIT 20
\`\`\`

It is much less useful for \`WHERE created_at > …\` alone, because the matching rows are scattered across every tenant's section of the index. Put **equality** columns first and the **range / sort** column last.`,
    },
    {
      title: "Covering indexes and index-only scans",
      body: `If every column a query needs is in the index, the database can answer from the index without visiting the table — an **Index Only Scan** in PostgreSQL. You can add non-key payload columns with \`INCLUDE\`:

\`\`\`sql
CREATE INDEX orders_user_idx ON orders (user_id) INCLUDE (status, total);
\`\`\`

In PostgreSQL this only pays off when the table's *visibility map* is up to date (i.e. the table is vacuumed regularly), because the engine must still confirm row visibility.`,
    },
  ],

  example: {
    title: "Reading a plan before and after adding an index",
    body: `\`\`\`sql
EXPLAIN ANALYZE
SELECT id, total FROM orders WHERE customer_id = 1234;

-- Seq Scan on orders  (cost=0.00..183456.00 rows=12 width=16)
--   Filter: (customer_id = 1234)
--   Rows Removed by Filter: 4999988
-- Execution Time: 812.4 ms
\`\`\`

Every row was read and almost all were thrown away. Add an index:

\`\`\`sql
CREATE INDEX CONCURRENTLY orders_customer_id_idx ON orders (customer_id);

-- Index Scan using orders_customer_id_idx on orders
--   (cost=0.43..52.10 rows=12 width=16)
--   Index Cond: (customer_id = 1234)
-- Execution Time: 0.09 ms
\`\`\`

\`CONCURRENTLY\` builds the index without blocking writes — use it on production tables.`,
  },

  scenario: {
    title: "The dashboard that got slower after an 'optimization'",
    body: `A teammate added indexes on eight columns of the \`events\` table "to make filters fast". The analytics dashboard improved slightly, but ingestion — 3,000 inserts per second — started lagging and replicas fell behind.

**What happened:** each insert now updated nine B-trees instead of one, multiplying random I/O and WAL volume. Most of the new indexes were never used by any query.

**The fix:** query \`pg_stat_user_indexes\` for indexes with \`idx_scan = 0\`, drop them, and replace the rest with one composite index matching the dashboard's real filter: \`(project_id, occurred_at)\`.`,
  },

  misconceptions: [
    {
      myth: "If a column is in a `WHERE` clause, it should have an index.",
      reality:
        "Only selective, frequently-run filters justify an index. Each index costs write throughput, storage and memory.",
    },
    {
      myth: "If an index exists, the database will always use it.",
      reality:
        "The planner picks a sequential scan when it estimates that many rows match, or when the query wraps the column in a function like `lower(email)`.",
    },
    {
      myth: "An index on `(a, b)` is as good as separate indexes on `a` and `b`.",
      reality:
        "It helps queries filtering on `a`, or `a` and `b`. Queries filtering only on `b` usually can't use it efficiently.",
    },
  ],

  questions: [
    {
      id: "database-indexing-q1",
      type: "mcq",
      conceptId: "index-purpose",
      prompt: "Why can a B-tree index find one row among 100 million in only a few page reads?",
      options: [
        {
          text: "Each node holds hundreds of sorted keys, so the tree is only 3–4 levels deep.",
          explanation:
            "Correct. High fan-out keeps the tree shallow; each level narrows the search by a factor of hundreds.",
        },
        {
          text: "The index stores a hash of each row, giving O(1) lookup.",
          explanation:
            "That describes a hash index. B-trees are sorted trees with O(log n) lookups — which is also why they support range queries.",
        },
        {
          text: "The index keeps the whole table in memory.",
          explanation:
            "Indexes live on disk like tables. Hot pages get cached, but the speed comes from the structure, not from holding everything in RAM.",
        },
        {
          text: "Rows in the table are physically sorted by the indexed column.",
          explanation:
            "In PostgreSQL, table rows are stored in a heap in no particular order. The index is a separate sorted structure that points into it.",
        },
      ],
      answer: 0,
    },
    {
      id: "database-indexing-q2",
      type: "truefalse",
      conceptId: "index-write-cost",
      prompt: "Adding an index to a table can make `INSERT` statements slower.",
      answer: true,
      explanation:
        "True. Every insert must also add an entry to every index on the table, which means more I/O, more WAL and more locking work.",
    },
    {
      id: "database-indexing-q3",
      type: "scenario",
      conceptId: "composite-index-order",
      prompt:
        "Your most frequent query is `SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`. Which index serves it best?",
      options: [
        {
          text: "`(tenant_id, created_at)`",
          explanation:
            "Correct. Equality column first, sort column second: the database jumps to the tenant's section and reads the 20 newest entries in order — no sort step.",
        },
        {
          text: "`(created_at, tenant_id)`",
          explanation:
            "This is sorted by time across all tenants, so the database must scan many entries from other tenants to find 20 for this one.",
        },
        {
          text: "Separate indexes on `tenant_id` and `created_at`",
          explanation:
            "The planner could use one of them, but it would still need to sort or filter many rows. One composite index matches the query exactly.",
        },
        {
          text: "A hash index on `tenant_id`",
          explanation:
            "A hash index can find the tenant's rows but provides no ordering, so the database must sort them all before taking 20.",
        },
      ],
      answer: 0,
    },
    {
      id: "database-indexing-q4",
      type: "short",
      conceptId: "index-purpose",
      prompt:
        "A query filters on `WHERE status = 'active'` and 95% of rows are active. Explain why the planner might ignore an index on `status`.",
      reference:
        "The filter isn't selective: nearly every row matches. Using the index would mean walking the index and then doing a random-access fetch for almost every row, which is slower than reading the table sequentially. The planner uses statistics to estimate this and chooses a sequential scan.",
      keyPoints: [
        "Low selectivity — most rows match",
        "Index scan = many random row fetches",
        "Sequential reads are cheaper at that ratio",
        "Planner decides using table statistics",
      ],
    },
  ],

  takeaways: [
    "An index is a separate sorted structure (usually a B+ tree) that maps values to row locations.",
    "Indexes make selective reads fast and every write slower — index for real queries, not for every column.",
    "The planner may skip an index when many rows match; check with `EXPLAIN ANALYZE`.",
    "For composite indexes, put equality columns first and the range or sort column last.",
    "Use `CREATE INDEX CONCURRENTLY` on production tables to avoid blocking writes.",
  ],
};
