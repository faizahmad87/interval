import type { Lesson } from "../../types";

export const mvcc: Lesson = {
  id: "mvcc",
  title: "MVCC in PostgreSQL",
  summary:
    "Why an UPDATE in PostgreSQL writes a new row, how snapshots decide which version you see, and why vacuum and long transactions decide your table's size.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "mvcc",
    "multi-version concurrency control",
    "xmin",
    "xmax",
    "ctid",
    "tuple",
    "snapshot",
    "vacuum",
    "autovacuum",
    "bloat",
    "dead tuples",
    "hot update",
    "idle in transaction",
    "wraparound",
    "postgres",
  ],
  concepts: [
    {
      id: "mvcc-tuple-versions",
      name: "Tuple versions",
      summary: "In PostgreSQL an UPDATE writes a new row version and marks the old one with the updating transaction's id.",
    },
    {
      id: "mvcc-snapshot-visibility",
      name: "Snapshot visibility",
      summary: "A snapshot decides which row versions a query sees by comparing each version's `xmin`/`xmax` with the transactions committed when it was taken.",
    },
    {
      id: "pg-vacuum",
      name: "Vacuum",
      summary: "The process that removes row versions no snapshot can see any more and makes their space reusable.",
    },
    {
      id: "pg-table-bloat",
      name: "Table bloat",
      summary: "Space occupied by dead or reusable row versions, which grows when vacuum can't keep up or is blocked.",
    },
  ],

  intro: `**MVCC (multi-version concurrency control)** lets readers and writers work at the same time without blocking each other. Instead of overwriting a row in place, PostgreSQL keeps **multiple versions** of it. Each query reads from a **snapshot** and sees exactly the versions that were committed when the snapshot was taken.

The price is garbage: every \`UPDATE\` and \`DELETE\` leaves an old version behind. A background process, **vacuum**, removes versions nobody can see any more. When vacuum falls behind — or something prevents it from cleaning up — tables and indexes **bloat**.`,

  why: `MVCC explains a lot of PostgreSQL behaviour that otherwise looks strange: why a table that only gets updates keeps growing, why one forgotten \`idle in transaction\` session can degrade a whole database, why \`count(*)\` has to visit rows, and why a frequently updated table can need vacuum tuning.

Bloat and vacuum problems are among the most common causes of slow, gradual PostgreSQL degradation in production.`,

  explanation: `### Every row version carries transaction ids

Each row version (a **tuple**) in the heap has hidden system columns:

- \`xmin\` — the id of the transaction that created this version.
- \`xmax\` — the id of the transaction that deleted or replaced it (0 if none). It's also used to record row locks, so a non-zero \`xmax\` doesn't always mean deleted.
- \`ctid\` — the version's physical location: (page, slot).

The three write operations become:

| Statement | What happens physically |
| --- | --- |
| \`INSERT\` | Write a new tuple with \`xmin\` = my xid |
| \`DELETE\` | Set \`xmax\` = my xid on the current tuple |
| \`UPDATE\` | Set \`xmax\` on the old tuple **and** insert a new tuple with \`xmin\` = my xid |

Nothing is removed at write time. If the transaction aborts, its new tuples are simply never visible, and the \`xmax\` it set is ignored.

### Snapshots decide visibility

A snapshot records, roughly, "which transactions had committed when I started". A tuple is visible to a snapshot if:

1. its \`xmin\` transaction committed and is in the snapshot's past, **and**
2. its \`xmax\` is empty, aborted, or belongs to a transaction the snapshot considers still in progress or in the future.

Commit status lives in \`pg_xact\`; PostgreSQL caches it on the tuple as *hint bits* the first time it checks, which is why a plain \`SELECT\` can cause page writes.

This is why **readers never block writers and writers never block readers**: a reader just ignores versions that aren't in its snapshot. Writers do still block writers on the *same row* — the second \`UPDATE\` waits for the first to commit or abort.

### Vacuum

A tuple is **dead** once its deleting transaction committed and no running snapshot could still need it. \`VACUUM\`:

- removes dead tuples and the index entries that point to them,
- records the freed space in the free space map so new rows can reuse it,
- updates the visibility map (which enables index-only scans) and freezes old tuples.

Plain \`VACUUM\` runs alongside normal traffic but usually **does not shrink the file**; it makes space reusable inside it. \`VACUUM FULL\` rewrites the table compactly but takes an \`ACCESS EXCLUSIVE\` lock for the duration — on a busy table that is an outage. Tools like \`pg_repack\` rebuild online instead.

**Autovacuum** runs vacuum automatically. By default it triggers when dead tuples exceed 50 + 20% of the table's rows — on a 200-million-row table that's about 40 million dead tuples before it starts, so large hot tables often get per-table settings.

### What blocks cleanup

Vacuum can only remove tuples older than the oldest snapshot still in use (the **xmin horizon**). Anything that holds that horizon back prevents cleanup **across the whole database**:

- long-running queries or transactions, including sessions left \`idle in transaction\`,
- replication slots whose consumer has gone away but which still hold an old xmin (and retain WAL),
- forgotten prepared transactions (\`PREPARE TRANSACTION\`),
- long queries on a replica with \`hot_standby_feedback = on\`.`,

  deepDives: [
    {
      title: "HOT updates and fillfactor",
      body: `Because an \`UPDATE\` creates a new tuple at a new \`ctid\`, every index would normally need a new entry pointing to it — even indexes on columns that didn't change.

A **HOT (heap-only tuple) update** avoids that when two conditions hold: no indexed column changed, and the new version fits **on the same page** as the old one. The old tuple then points to the new one within the page, the indexes are untouched, and the dead version can be pruned during normal page access without a full vacuum.

You can encourage HOT updates on update-heavy tables by leaving free space in each page:

\`\`\`sql
ALTER TABLE sessions SET (fillfactor = 80);   -- new pages filled to 80%
\`\`\`

Check how often it works with \`n_tup_hot_upd\` vs \`n_tup_upd\` in \`pg_stat_user_tables\`. Adding an index on a frequently updated column (e.g. \`last_seen_at\`) disables HOT for those updates — a hidden write cost.`,
    },
    {
      title: "Transaction ID wraparound",
      body: `Transaction ids are 32-bit and compared modulo 2^32, so any transaction can only see about 2 billion ids into its "past". A tuple whose \`xmin\` falls too far behind would suddenly look like it's from the future and vanish.

Vacuum prevents this by **freezing** old tuples — marking them as visible to everyone regardless of xid. Autovacuum launches an aggressive anti-wraparound vacuum on any table whose oldest unfrozen xid is older than \`autovacuum_freeze_max_age\` (200 million by default), even if autovacuum is otherwise disabled for that table.

If freezing can't keep up — usually because something is holding back the xmin horizon for a very long time — PostgreSQL warns increasingly loudly and, as a last resort, refuses to assign new transaction ids until the problem is fixed by vacuuming. Monitor \`age(datfrozenxid)\` in \`pg_database\`.`,
    },
  ],

  example: {
    title: "Watching versions appear",
    body: `\`\`\`sql
CREATE TABLE accounts (id int PRIMARY KEY, balance int);
INSERT INTO accounts VALUES (1, 100);

SELECT ctid, xmin, xmax, * FROM accounts;
--  ctid  | xmin | xmax | id | balance
-- -------+------+------+----+---------
--  (0,1) |  741 |    0 |  1 |     100

UPDATE accounts SET balance = 90 WHERE id = 1;

SELECT ctid, xmin, xmax, * FROM accounts;
--  ctid  | xmin | xmax | id | balance
-- -------+------+------+----+---------
--  (0,2) |  742 |    0 |  1 |      90
\`\`\`

The row moved from slot 1 to slot 2 and was created by transaction 742. The old version is still physically at \`(0,1)\` with \`xmax = 742\`; you just can't see it. (The exact xids will differ on your machine.)

Count dead tuples and see when vacuum last ran:

\`\`\`sql
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 5;
\`\`\`

Find what's holding back cleanup:

\`\`\`sql
SELECT pid, state, now() - xact_start AS xact_age, left(query, 60)
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
ORDER BY xact_start LIMIT 5;
\`\`\``,
  },

  scenario: {
    title: "The job queue that grew to 40 GB",
    body: `A \`jobs\` table holding a few thousand live rows was updated roughly 500 times per second as workers claimed and completed jobs. Over a week, its size went from 200 MB to 40 GB, and the "claim next job" query went from 1 ms to 300 ms.

**What happened:** \`pg_stat_activity\` showed a session from an analyst's SQL client in state \`idle in transaction\` for six days — someone ran \`BEGIN\` and a \`SELECT\`, then left. Its snapshot pinned the xmin horizon, so autovacuum ran but could remove nothing: every one of the hundreds of millions of dead job versions might still be visible to that session. Index scans waded through dead entries on every claim.

**The fix:**

1. Terminate the session: \`SELECT pg_terminate_backend(pid)\`.
2. Let vacuum catch up, then rebuild the bloated table and indexes online with \`pg_repack\` (plain vacuum would only make the space reusable, not return it).
3. Prevent recurrence with \`idle_in_transaction_session_timeout = '5min'\` for interactive roles, a \`statement_timeout\` for analysts, and an alert on the age of the oldest open transaction.`,
  },

  misconceptions: [
    {
      myth: "In PostgreSQL, an `UPDATE` modifies the row in place.",
      reality:
        "It writes a new row version and marks the old one with `xmax`. The old version stays until vacuum removes it.",
    },
    {
      myth: "Running `VACUUM` shrinks the table on disk.",
      reality:
        "Plain `VACUUM` makes dead space reusable but rarely returns it to the OS. Shrinking requires `VACUUM FULL` (exclusive lock) or a tool like `pg_repack`.",
    },
    {
      myth: "A long-running read-only query can't hurt write-heavy tables.",
      reality:
        "Its snapshot holds back the xmin horizon, so vacuum can't remove dead tuples anywhere in the database while it runs.",
    },
    {
      myth: "With MVCC, transactions never wait for each other.",
      reality:
        "Reads and writes don't block each other, but two transactions writing the same row still serialize on the row lock.",
    },
  ],

  questions: [
    {
      id: "mvcc-q1",
      type: "mcq",
      conceptId: "mvcc-tuple-versions",
      prompt: "What does PostgreSQL physically do when a transaction runs `UPDATE users SET name = 'x' WHERE id = 5`?",
      options: [
        {
          text: "Overwrites the row in place and writes the old value to an undo log.",
          explanation:
            "That's closer to how MySQL InnoDB and Oracle work. PostgreSQL has no undo log; old versions live in the table itself.",
        },
        {
          text: "Marks the old tuple deleted and immediately frees its space.",
          explanation:
            "Other snapshots may still need the old version, so its space can only be reclaimed later by vacuum.",
        },
        {
          text: "Writes a new tuple version and sets the old tuple's `xmax` to its transaction id.",
          explanation:
            "Correct. Both versions coexist; snapshots decide which one each query sees.",
        },
        {
          text: "Locks the table, rewrites the page, then releases the lock.",
          explanation:
            "Updates take a row-level lock, not a table rewrite, and concurrent readers aren't blocked.",
        },
      ],
      answer: 2,
    },
    {
      id: "mvcc-q2",
      type: "scenario",
      conceptId: "pg-table-bloat",
      prompt:
        "A frequently updated table keeps growing even though autovacuum runs regularly, and `n_dead_tup` stays high after each run. What do you check first?",
      options: [
        {
          text: "The oldest open transactions and replication slots holding back the xmin horizon.",
          explanation:
            "Correct. If vacuum runs but removes little, something is keeping old snapshots alive. Check `pg_stat_activity` and `pg_replication_slots`.",
        },
        {
          text: "Whether the table has a primary key.",
          explanation: "Primary keys don't affect whether vacuum can remove dead tuples.",
        },
        {
          text: "Whether `shared_buffers` is large enough to hold the table.",
          explanation:
            "Buffer size affects caching, not whether dead tuples are removable.",
        },
        {
          text: "Run `VACUUM FULL` nightly.",
          explanation:
            "That locks the table exclusively and is undone within hours if the root cause — a pinned horizon — remains.",
        },
      ],
      answer: 0,
    },
    {
      id: "mvcc-q3",
      type: "truefalse",
      conceptId: "mvcc-snapshot-visibility",
      prompt: "Under MVCC in PostgreSQL, a long-running `SELECT` blocks concurrent `UPDATE`s to the rows it is reading.",
      answer: false,
      explanation:
        "False. The reader uses its snapshot and ignores newer versions; the writer creates a new version without waiting. The cost appears later, as dead tuples vacuum can't remove.",
    },
    {
      id: "mvcc-q4",
      type: "short",
      conceptId: "pg-vacuum",
      prompt: "Explain why a session left `idle in transaction` for hours can cause bloat in tables it never touched.",
      reference:
        "The open transaction holds a snapshot, which pins the database-wide xmin horizon. Vacuum may only remove tuples that no running snapshot can see, so dead versions created after that point can't be removed in any table. On update-heavy tables those dead tuples accumulate as bloat until the session ends.",
      keyPoints: [
        "Open transaction keeps a snapshot alive",
        "Vacuum can't remove tuples newer than the oldest snapshot (xmin horizon)",
        "The horizon is shared across tables, not per table",
        "Fix with `idle_in_transaction_session_timeout` and monitoring",
      ],
    },
  ],

  takeaways: [
    "PostgreSQL MVCC stores multiple row versions in the table; `UPDATE` = new version + `xmax` on the old one.",
    "Each query reads from a snapshot, so readers and writers don't block each other — but writers on the same row still do.",
    "Vacuum removes dead versions once no snapshot needs them; plain `VACUUM` makes space reusable rather than shrinking files.",
    "Long transactions, `idle in transaction` sessions and stale replication slots stop cleanup database-wide and cause bloat.",
    "Monitor `n_dead_tup`, the oldest transaction age and `age(datfrozenxid)`; tune autovacuum per table for large, hot tables.",
  ],
};
