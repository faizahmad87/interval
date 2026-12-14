import type { Lesson } from "../../types";

export const isolationLevels: Lesson = {
  id: "isolation-levels",
  title: "Isolation levels and read phenomena",
  summary:
    "The anomalies concurrent transactions can cause, and what PostgreSQL's Read Committed, Repeatable Read and Serializable actually prevent.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "isolation",
    "read committed",
    "repeatable read",
    "serializable",
    "snapshot isolation",
    "ssi",
    "dirty read",
    "phantom read",
    "lost update",
    "write skew",
    "serialization failure",
    "40001",
    "select for update",
    "postgres",
  ],
  concepts: [
    {
      id: "read-phenomena",
      name: "Read phenomena",
      summary: "Dirty reads, non-repeatable reads and phantoms: ways a transaction can observe other transactions' work.",
    },
    {
      id: "lost-update-anomaly",
      name: "Lost update",
      summary: "Two transactions read the same value, both write a value computed from it, and one write silently overwrites the other.",
    },
    {
      id: "write-skew-anomaly",
      name: "Write skew",
      summary: "Two transactions read overlapping data, each writes a different row, and together they break an invariant neither broke alone.",
    },
    {
      id: "pg-isolation-levels",
      name: "PostgreSQL isolation levels",
      summary: "Read Committed (default, per-statement snapshot), Repeatable Read (snapshot isolation) and Serializable (SSI).",
    },
  ],

  intro: `When transactions run concurrently, the **isolation level** decides how much of each other's work they can see. Weaker levels allow **anomalies** — a transaction may see data change under it, or two transactions may each make a decision that is valid alone but wrong together.

PostgreSQL offers three effective levels: **Read Committed** (the default; each statement sees data committed before it started), **Repeatable Read** (the whole transaction sees one snapshot — this is *snapshot isolation*) and **Serializable** (the result is guaranteed to equal *some* serial order, at the cost of occasional aborts you must retry).`,

  why: `Isolation bugs don't show up in tests or code review — they appear under concurrency, in production, as double bookings, oversold stock or balances that don't add up. They're also easy to "fix" with the wrong tool.

If you know which anomaly your code is exposed to, you can choose the cheapest correct fix: an atomic \`UPDATE\`, a row lock, a constraint, or a stronger isolation level with a retry loop.`,

  explanation: `### The anomalies

- **Dirty read** — reading another transaction's *uncommitted* changes. PostgreSQL never allows this.
- **Non-repeatable read** — reading the same row twice in one transaction and getting different values because someone committed in between.
- **Phantom read** — re-running a query with a \`WHERE\` clause and getting a different *set* of rows because someone inserted or deleted matching rows.
- **Lost update** — two read-modify-write cycles interleave and one overwrites the other.
- **Write skew** — two transactions read the same data, each updates *different* rows based on what it read, and the combined result violates an invariant.

\`\`\`mermaid
sequenceDiagram
  participant A as Txn A
  participant DB as accounts.balance
  participant B as Txn B
  A->>DB: SELECT balance (100)
  B->>DB: SELECT balance (100)
  A->>DB: UPDATE balance = 110, COMMIT
  B->>DB: UPDATE balance = 120, COMMIT
  Note over DB: Final 120 — A's +10 is lost
\`\`\`

### What PostgreSQL's levels actually do

| Level | Dirty | Non-repeatable | Phantom | Lost update | Write skew |
| --- | --- | --- | --- | --- | --- |
| Read Uncommitted | — | possible | possible | possible | possible |
| Read Committed (default) | — | possible | possible | possible | possible |
| Repeatable Read | — | — | — | aborts one txn | **possible** |
| Serializable | — | — | — | aborts one txn | aborts one txn |

Notes that matter:

- **Read Uncommitted behaves exactly like Read Committed** in PostgreSQL. You can request it; you won't get dirty reads.
- **Read Committed** takes a new snapshot for *each statement*. An \`UPDATE\` that finds a row locked by another transaction waits, then re-checks its \`WHERE\` clause against the newly committed version and updates that. So \`UPDATE ... SET balance = balance + 10\` is safe here; *read in one statement, write the computed value in another* is not.
- **Repeatable Read** takes one snapshot at the transaction's **first query** (not at \`BEGIN\`). That also prevents phantoms — stricter than the SQL standard requires. If you try to update a row that a concurrent transaction changed and committed after your snapshot, you get \`ERROR: could not serialize access due to concurrent update\` (SQLSTATE \`40001\`).
- **Serializable** is Repeatable Read plus **Serializable Snapshot Isolation (SSI)**: it tracks read/write dependencies between transactions and aborts one when they form a pattern that could not occur serially. It doesn't take blocking read locks.

### Choosing a fix

| Problem | Typical fix |
| --- | --- |
| Counter / balance increment | Single atomic statement: \`SET x = x + 1\` |
| Read a row, decide, update it | \`SELECT ... FOR UPDATE\`, or a \`version\` column (optimistic locking) |
| Invariant across rows | A constraint (\`UNIQUE\`, \`EXCLUDE\`), or Serializable |
| Many complex invariants | Serializable everywhere, with a retry wrapper |

Any code running at Repeatable Read or Serializable **must retry on SQLSTATE \`40001\`** (and \`40P01\`, deadlock). Retry the *whole* transaction, including its reads.`,

  deepDives: [
    {
      title: "Same names, different behaviour: MySQL InnoDB",
      body: `Isolation level names come from the SQL standard, which defines them loosely in terms of three read phenomena. Engines implement them differently.

MySQL InnoDB defaults to **Repeatable Read**, but its semantics differ from PostgreSQL's:

- Plain \`SELECT\`s read from a snapshot taken at the first read.
- \`UPDATE\`, \`DELETE\` and locking reads (\`SELECT ... FOR UPDATE\`) operate on the **latest committed** rows, not the snapshot, and take next-key (gap) locks to block inserts into scanned ranges.
- It does **not** detect lost updates: a read-modify-write that writes back a computed value silently overwrites a concurrent change, where PostgreSQL's Repeatable Read would raise a serialization error.

So "we run at Repeatable Read" means meaningfully different things on the two databases. When porting code, check concurrency behaviour, not just the level name. Martin Kleppmann's *Designing Data-Intensive Applications* (chapter 7) and the Hermitage test suite compare engines in detail.`,
    },
  ],

  example: {
    title: "Lost update at Read Committed vs Repeatable Read",
    body: `Two \`psql\` sessions run a read-then-write against \`accounts(id=1, balance=100)\`.

**Read Committed (default):**

\`\`\`sql
-- Session A                                  -- Session B
BEGIN;                                        BEGIN;
SELECT balance FROM accounts WHERE id = 1;    SELECT balance FROM accounts WHERE id = 1;
-- 100                                        -- 100
UPDATE accounts SET balance = 110 WHERE id = 1;
                                              UPDATE accounts SET balance = 120 WHERE id = 1;
                                              -- blocks, waiting for A's row lock
COMMIT;
                                              -- UPDATE 1  (proceeds)
                                              COMMIT;
-- final balance: 120. A's deposit is lost.
\`\`\`

**Repeatable Read** — same steps, but B's \`UPDATE\` fails once A commits:

\`\`\`text
ERROR:  could not serialize access due to concurrent update
\`\`\`

B must roll back and retry, and on retry it reads 110. Either level is correct if you write \`SET balance = balance + 20\` or lock first:

\`\`\`sql
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;  -- B now waits here instead
\`\`\`

A minimal retry wrapper for Serializable / Repeatable Read:

\`\`\`python
for attempt in range(5):
    try:
        with conn.transaction():
            run_business_logic(conn)
        break
    except psycopg.errors.SerializationFailure:
        time.sleep(0.01 * 2 ** attempt)   # back off, then redo reads and writes
else:
    raise RuntimeError("gave up after 5 serialization failures")
\`\`\``,
  },

  scenario: {
    title: "Double-booked meeting rooms",
    body: `A booking service checked for overlaps and then inserted:

\`\`\`sql
SELECT count(*) FROM bookings
 WHERE room_id = 7 AND during && tstzrange('2026-03-02 10:00', '2026-03-02 11:00');
-- 0 → INSERT INTO bookings ...
\`\`\`

It ran at Read Committed, and a few times a week two people booked the same room for the same slot. The team switched to Repeatable Read; it still happened.

**What happened:** this is **write skew** via a phantom. Both transactions read "no overlapping rows" from their snapshots and each inserted a *new* row. There is no row both of them updated, so Repeatable Read (snapshot isolation) has nothing to detect. \`FOR UPDATE\` doesn't help either — there is no existing row to lock.

**The fix:** make the invariant a constraint, which the database enforces regardless of isolation level:

\`\`\`sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (room_id WITH =, during WITH &&);
\`\`\`

The second insert now fails with a constraint violation, which the API maps to "slot taken". Running the check-then-insert at **Serializable** with retries would also have been correct.`,
  },

  misconceptions: [
    {
      myth: "Repeatable Read in PostgreSQL makes concurrent transactions behave as if they ran one after another.",
      reality:
        "It is snapshot isolation. It prevents lost updates but still allows write skew; only Serializable guarantees a serial-equivalent result.",
    },
    {
      myth: "Setting Read Uncommitted in PostgreSQL lets you see other transactions' uncommitted rows.",
      reality: "PostgreSQL treats Read Uncommitted as Read Committed. Dirty reads never happen.",
    },
    {
      myth: "Serializable makes concurrency bugs go away with no code changes.",
      reality:
        "It converts anomalies into serialization failures (SQLSTATE `40001`). Without a retry loop, those become user-facing errors.",
    },
    {
      myth: "A Repeatable Read transaction's snapshot is taken at `BEGIN`.",
      reality:
        "In PostgreSQL it is taken at the first query in the transaction, so slow work between `BEGIN` and the first query shifts the snapshot.",
    },
  ],

  questions: [
    {
      id: "isolation-levels-q1",
      type: "mcq",
      conceptId: "pg-isolation-levels",
      prompt: "Which anomaly can still occur under PostgreSQL's Repeatable Read level?",
      options: [
        {
          text: "Phantom reads",
          explanation:
            "PostgreSQL's Repeatable Read uses one snapshot for the whole transaction, so re-running a query returns the same set of rows.",
        },
        {
          text: "Lost updates",
          explanation:
            "Repeatable Read detects that a row you're updating was changed after your snapshot and aborts with a serialization error.",
        },
        {
          text: "Write skew",
          explanation:
            "Correct. Two transactions can read overlapping data and write different rows; snapshot isolation has no conflict to detect.",
        },
        {
          text: "Dirty reads",
          explanation: "PostgreSQL never exposes uncommitted data at any isolation level.",
        },
      ],
      answer: 2,
    },
    {
      id: "isolation-levels-q2",
      type: "truefalse",
      conceptId: "lost-update-anomaly",
      prompt:
        "At Read Committed in PostgreSQL, two concurrent `UPDATE counters SET n = n + 1 WHERE id = 1` statements can lose an increment.",
      answer: false,
      explanation:
        "False. The second `UPDATE` waits for the first's row lock, then re-evaluates against the newly committed row, so both increments apply. Lost updates happen when the read and the write are separate statements.",
    },
    {
      id: "isolation-levels-q3",
      type: "scenario",
      conceptId: "write-skew-anomaly",
      prompt:
        "A rule says at least one doctor must stay on call. Each request runs `SELECT count(*) FROM doctors WHERE on_call` and, if the count is at least 2, sets its own doctor's `on_call = false`. Two doctors go off call at once and none are left. Which change fixes it?",
      options: [
        {
          text: "Run the transaction at Repeatable Read.",
          explanation:
            "Both transactions see two doctors on call in their snapshots and update different rows, so snapshot isolation sees no conflict. Write skew is still possible.",
        },
        {
          text: "Run it at Serializable and retry on serialization failure.",
          explanation:
            "Correct. SSI detects the read/write dependency cycle and aborts one transaction; on retry it sees only one doctor on call and refuses.",
        },
        {
          text: "Wrap both statements in an explicit `BEGIN`/`COMMIT` at the default level.",
          explanation:
            "Being in one transaction doesn't help at Read Committed: each transaction still reads a count of 2 and updates a different row.",
        },
        {
          text: "Lower it to Read Uncommitted so each sees the other's change.",
          explanation:
            "PostgreSQL treats Read Uncommitted as Read Committed; uncommitted changes are never visible.",
        },
      ],
      answer: 1,
    },
    {
      id: "isolation-levels-q4",
      type: "short",
      conceptId: "read-phenomena",
      prompt: "What is the difference between a non-repeatable read and a phantom read?",
      reference:
        "A non-repeatable read is when re-reading the same row returns different values because another transaction updated it and committed. A phantom is when re-running a query with a predicate returns a different set of rows because another transaction inserted or deleted rows that match it.",
      keyPoints: [
        "Non-repeatable read: same row, changed values",
        "Phantom: same predicate, different set of rows",
        "Both are caused by another transaction committing in between",
      ],
    },
  ],

  takeaways: [
    "PostgreSQL defaults to Read Committed: each statement sees a fresh snapshot, so read-then-write code can lose updates.",
    "Repeatable Read in PostgreSQL is snapshot isolation: no phantoms, lost updates abort, but write skew is still possible.",
    "Serializable (SSI) prevents all of these by aborting transactions — always pair it with a retry on SQLSTATE `40001`.",
    "Prefer atomic `UPDATE`s, `SELECT ... FOR UPDATE` and constraints over raising the isolation level when they fit.",
    "Isolation level names mean different things on different databases; check the engine's actual behaviour.",
  ],
};
