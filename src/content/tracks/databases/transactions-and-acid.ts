import type { Lesson } from "../../types";

export const transactionsAndAcid: Lesson = {
  id: "transactions-and-acid",
  title: "Transactions and ACID",
  summary:
    "What a transaction actually guarantees, how PostgreSQL delivers each letter of ACID, and where those guarantees stop.",
  minutes: 5,
  level: "foundation",
  tags: [
    "transaction",
    "acid",
    "atomicity",
    "consistency",
    "isolation",
    "durability",
    "commit",
    "rollback",
    "wal",
    "write-ahead log",
    "savepoint",
    "postgres",
  ],
  concepts: [
    {
      id: "db-transaction-unit",
      name: "Transaction as a unit of work",
      summary: "A group of statements that commits as a whole or has no effect at all.",
    },
    {
      id: "acid-properties",
      name: "ACID properties",
      summary: "Atomicity, consistency, isolation and durability: the four guarantees a transactional database makes.",
    },
    {
      id: "wal-durability",
      name: "Durability via the write-ahead log",
      summary: "A commit is durable once its WAL record is flushed to disk, before the data pages themselves are written.",
    },
    {
      id: "transaction-external-side-effects",
      name: "Side effects outside the transaction",
      summary: "A rollback undoes database changes only; emails, HTTP calls and queue messages are not rolled back.",
    },
  ],

  intro: `A **transaction** groups several reads and writes into one unit: either all of its changes become visible together at \`COMMIT\`, or none of them do. If anything fails midway — a constraint violation, a crash, a lost connection — the database discards the partial work.

**ACID** names the four guarantees: **Atomicity** (all or nothing), **Consistency** (constraints hold after every commit), **Isolation** (concurrent transactions don't see each other's half-finished work, to a degree you choose) and **Durability** (once committed, it survives a crash).`,

  why: `Almost every business operation touches more than one row: debit one account and credit another, create an order and decrement stock, insert a user and their default settings. Without a transaction, a crash or error between those statements leaves your data in a state no code path ever intended.

Knowing exactly what the guarantees cover — and what they don't, like the email you sent before the rollback — is the difference between correct code and a subtle data-corruption bug that shows up once a month.`,

  explanation: `### The basic shape

\`\`\`sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;   -- or ROLLBACK;
\`\`\`

In PostgreSQL, a statement sent outside \`BEGIN\` runs in its own implicit transaction (autocommit). Most drivers and ORMs expose \`BEGIN\`/\`COMMIT\` as a callback or context manager that rolls back if your code throws.

### What each letter means in practice

| Property | Guarantee | How PostgreSQL provides it |
| --- | --- | --- |
| Atomicity | All changes commit, or none do | New row versions are invisible until the transaction's commit is recorded; an abort just marks them dead |
| Consistency | Declared constraints hold after commit | \`NOT NULL\`, \`CHECK\`, \`UNIQUE\`, foreign keys, checked as each statement runs (or at commit if declared \`DEFERRABLE INITIALLY DEFERRED\`) |
| Isolation | Concurrent transactions are shielded from each other | MVCC snapshots plus row locks; strength depends on the isolation level |
| Durability | Committed data survives a crash | The commit's WAL record is flushed (\`fsync\`) before \`COMMIT\` returns |

Two of these deserve a closer look.

**Consistency is partly your job.** The database enforces only the rules you declare. "An account balance never goes negative" is guaranteed only if there is a \`CHECK (balance >= 0)\` constraint or your transactions are written correctly under the isolation level you use.

**Isolation is a dial, not a switch.** PostgreSQL defaults to *Read Committed*, which allows some anomalies (covered in the next lesson). "It's in a transaction" does not mean "nothing else can interfere".

### Durability: the write-ahead log

Writing every modified 8 KB data page to disk on every commit would be slow and random. Instead PostgreSQL appends a compact description of each change to the **write-ahead log (WAL)** — sequential writes — and flushes the WAL at commit. Data pages are written later by the checkpointer and background writer. After a crash, the server replays the WAL from the last checkpoint to rebuild any pages that hadn't reached disk.

Setting \`synchronous_commit = off\` lets \`COMMIT\` return before the flush. A crash can then lose the last fraction of a second of commits — but it cannot corrupt the database. That is a legitimate trade-off for, say, analytics events; it is not for payments.

### Errors abort the whole transaction

In PostgreSQL, once any statement in a transaction fails, the transaction is poisoned: every further statement returns \`current transaction is aborted, commands ignored until end of transaction block\` until you \`ROLLBACK\`. If you want to recover from an expected error mid-transaction, use a \`SAVEPOINT\` and \`ROLLBACK TO SAVEPOINT\`.

### Keep transactions short

A transaction holds row locks until it ends and, in PostgreSQL, keeps old row versions from being cleaned up. Do the slow work (HTTP calls, file uploads, heavy computation) *before* \`BEGIN\` or *after* \`COMMIT\`, never in between.`,

  deepDives: [
    {
      title: "Commit, crash recovery and checkpoints",
      body: `At \`COMMIT\`, PostgreSQL writes a commit record to the WAL and flushes the WAL up to that point. It also records the transaction's status (committed / aborted) in \`pg_xact\` (formerly \`pg_clog\`), which visibility checks consult.

A **checkpoint** periodically guarantees that all dirty pages up to a given WAL position are on disk, so recovery only needs to replay WAL from the last checkpoint. That is the trade-off behind \`checkpoint_timeout\` and \`max_wal_size\`: rarer checkpoints mean less write I/O in steady state but longer crash recovery.

The first time a page is modified after a checkpoint, PostgreSQL writes the **whole page** into the WAL (\`full_page_writes\`) to protect against torn pages — an 8 KB page half-written when power fails. This is why WAL volume spikes right after each checkpoint.

Durability also depends on the hardware honouring \`fsync\`. A disk or virtualised volume that acknowledges writes it has only cached in volatile memory can silently break the "D".`,
    },
  ],

  example: {
    title: "Atomicity and the aborted-transaction state",
    body: `\`\`\`sql
CREATE TABLE accounts (
  id      int PRIMARY KEY,
  balance numeric NOT NULL CHECK (balance >= 0)
);
INSERT INTO accounts VALUES (1, 50), (2, 0);

BEGIN;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;  -- succeeds
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
-- ERROR:  new row for relation "accounts" violates check constraint "accounts_balance_check"
SELECT * FROM accounts;
-- ERROR:  current transaction is aborted, commands ignored until end of transaction block
ROLLBACK;

SELECT * FROM accounts;
--  id | balance
-- ----+---------
--   1 |      50
--   2 |       0
\`\`\`

The credit to account 2 succeeded on its own, but because the debit failed, the whole transaction rolled back and account 2 is untouched. The \`CHECK\` constraint is what turned a business rule into a guarantee.

In application code, let the driver manage the boundaries:

\`\`\`python
with conn.transaction():          # psycopg 3: BEGIN ... COMMIT, or ROLLBACK on exception
    debit(conn, from_id, amount)
    credit(conn, to_id, amount)
\`\`\``,
  },

  scenario: {
    title: "Charged twice, recorded once",
    body: `A checkout handler opened a transaction, inserted the order, called the payment provider's API to charge the card, then inserted the payment record and committed.

During a deploy, some requests had the database connection killed *after* the charge succeeded but *before* \`COMMIT\`. The transaction rolled back — no order, no payment row — but the customer had been charged. The client retried and was charged again.

**What happened:** the database can only roll back its own changes. The HTTP call to the payment provider was a side effect outside the transaction, and it also held the transaction (and its row locks) open for the full duration of a remote call.

**The fix:** commit a \`pending\` order first, call the provider with an **idempotency key** derived from the order id (so retries can't double-charge), then record the result in a second short transaction. A reconciliation job resolves orders stuck in \`pending\`. For outgoing messages, the same idea is the *transactional outbox*: write the message to an \`outbox\` table in the same transaction, and publish it from there afterwards.`,
  },

  misconceptions: [
    {
      myth: "Wrapping code in a transaction means concurrent transactions can't interfere with it.",
      reality:
        "That depends on the isolation level. PostgreSQL's default, Read Committed, still allows lost updates and write skew in read-then-write code.",
    },
    {
      myth: "The C in ACID means the database keeps your data correct.",
      reality:
        "It only enforces declared constraints. Business invariants you haven't expressed as constraints are the application's responsibility.",
    },
    {
      myth: "Rolling back a transaction undoes everything the request did.",
      reality:
        "It undoes database writes in that transaction only. Emails, API calls, cache writes and queue messages already happened.",
    },
    {
      myth: "Durable means the data pages are written to disk at commit.",
      reality:
        "Only the WAL is flushed at commit. Data pages are written later; after a crash they are rebuilt by replaying the WAL.",
    },
  ],

  questions: [
    {
      id: "transactions-and-acid-q1",
      type: "mcq",
      conceptId: "wal-durability",
      prompt: "In PostgreSQL with default settings, what must be on stable storage before `COMMIT` returns successfully?",
      options: [
        {
          text: "Every data page the transaction modified",
          explanation:
            "No. Modified pages stay in shared buffers and are written later by the checkpointer or background writer.",
        },
        {
          text: "The transaction's WAL records, up to and including its commit record",
          explanation:
            "Correct. Flushing the sequential WAL is enough: after a crash, replaying it reconstructs any data pages that hadn't been written.",
        },
        {
          text: "A copy of the transaction on at least one replica",
          explanation:
            "Only with synchronous replication configured. By default replication is asynchronous and the commit waits only for the local WAL flush.",
        },
        {
          text: "A fresh checkpoint covering the transaction",
          explanation:
            "Checkpoints run periodically (by time or WAL volume), not per commit. Forcing one per commit would be extremely expensive.",
        },
      ],
      answer: 1,
    },
    {
      id: "transactions-and-acid-q2",
      type: "truefalse",
      conceptId: "db-transaction-unit",
      prompt:
        "In PostgreSQL, after one statement in a transaction fails, you can keep issuing statements in that same transaction and commit the ones that succeeded.",
      answer: false,
      explanation:
        "False. The transaction enters an aborted state and rejects further statements until `ROLLBACK`. To recover from an expected error inside a transaction, use a `SAVEPOINT`.",
    },
    {
      id: "transactions-and-acid-q3",
      type: "scenario",
      conceptId: "transaction-external-side-effects",
      prompt:
        "A signup handler does `BEGIN`, inserts the user, sends a welcome email via an HTTP API, inserts default settings, then commits. Occasionally users receive the email but have no account. What is the best fix?",
      options: [
        {
          text: "Raise the isolation level to Serializable.",
          explanation:
            "Isolation controls how concurrent transactions interact. It has no effect on side effects outside the database.",
        },
        {
          text: "Commit the user and settings, then send the email; or write an outbox row in the transaction and send from it.",
          explanation:
            "Correct. Side effects should happen only after the data they describe is committed, ideally via an outbox so a crash after commit doesn't lose the email.",
        },
        {
          text: "Send the email first, before `BEGIN`.",
          explanation:
            "That makes it worse: the email is sent even when the inserts then fail.",
        },
        {
          text: "Retry the transaction until it commits.",
          explanation:
            "Retries resend the email on every attempt and still can't undo it if the transaction ultimately fails.",
        },
      ],
      answer: 1,
    },
    {
      id: "transactions-and-acid-q4",
      type: "short",
      conceptId: "acid-properties",
      prompt: "Explain why \"consistency\" in ACID depends on the application as well as on the database.",
      reference:
        "The database guarantees only that declared constraints (types, `NOT NULL`, `CHECK`, unique and foreign keys) hold after each commit. Invariants that aren't declared, such as \"total stock equals the sum of warehouse stock\", hold only if every transaction is written correctly and runs at an isolation level that prevents the relevant anomalies.",
      keyPoints: [
        "Database enforces declared constraints only",
        "Undeclared business invariants rely on correct transaction logic",
        "Isolation level affects whether concurrent transactions can break invariants",
      ],
    },
  ],

  takeaways: [
    "A transaction is all-or-nothing: partial work is discarded on error, crash or `ROLLBACK`.",
    "Durability comes from flushing the WAL at commit; data pages are written later and rebuilt from WAL after a crash.",
    "Consistency covers declared constraints only — encode important invariants as `CHECK`, `UNIQUE` and foreign keys.",
    "Isolation is configurable, and PostgreSQL's default (Read Committed) still allows some anomalies.",
    "Never put network calls or other external side effects inside a transaction; commit first, or use an outbox.",
  ],
};
