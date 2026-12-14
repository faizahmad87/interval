import type { Lesson } from "../../types";

export const raceConditions: Lesson = {
  id: "race-conditions",
  title: "Race conditions",
  summary:
    "When correctness depends on the timing of concurrent operations: lost updates, check-then-act bugs, and the tools that find and prevent them.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "race condition",
    "data race",
    "concurrency bug",
    "lost update",
    "check then act",
    "read modify write",
    "atomic",
    "critical section",
    "toctou",
    "race detector",
    "thread sanitizer",
    "tsan",
  ],
  concepts: [
    {
      id: "race-read-modify-write",
      name: "Read-modify-write race",
      summary: "Two threads read the same value, both modify it, and one write overwrites the other (a lost update).",
    },
    {
      id: "race-check-then-act",
      name: "Check-then-act race",
      summary: "A decision is made on a condition that another thread or process changes before the action happens (including TOCTOU).",
    },
    {
      id: "data-race-vs-race-condition",
      name: "Data race vs race condition",
      summary: "A data race is unsynchronized concurrent access with at least one write; a race condition is any timing-dependent bug, with or without a data race.",
    },
  ],

  intro: `A **race condition** is a bug where the result depends on the relative timing of concurrent operations. The classic example is \`count++\` from two threads: it is really *read, add, write*, and if both threads read 41 before either writes, both write 42 and one increment is lost.

Races are not limited to threads sharing memory. Two web requests updating the same database row, two processes creating the same file, or two services processing the same queue message can race in exactly the same way. The fix is always to make the critical sequence **atomic** — with a lock, an atomic instruction, a transaction, or a single conditional operation — or to stop sharing the state.`,

  why: `Race conditions are among the most expensive bugs to find: they pass tests, appear only under production load, and disappear when you add logging. They cause double charges, oversold inventory, duplicate emails, corrupted caches and security holes (time-of-check-to-time-of-use). Recognising the two core patterns — read-modify-write and check-then-act — lets you spot most of them in code review before they ever run.`,

  explanation: `### Pattern 1: read-modify-write

\`\`\`mermaid
sequenceDiagram
  participant A as Thread A
  participant M as count in memory
  participant B as Thread B
  A->>M: read 41
  B->>M: read 41
  A->>M: write 42
  B->>M: write 42
\`\`\`

Two increments, one effect. The same shape appears at every layer:

\`\`\`sql
-- Application reads balance = 100, subtracts 30 in code, writes 70.
-- A concurrent request does the same with 50 and writes 50.
UPDATE accounts SET balance = 70 WHERE id = 1;
\`\`\`

Fixes: atomic instructions (\`atomic.AddInt64\`, \`AtomicLong.incrementAndGet\`), a mutex around the sequence, or pushing the arithmetic into a single statement the database executes atomically: \`UPDATE accounts SET balance = balance - 30 WHERE id = 1\`.

### Pattern 2: check-then-act

\`\`\`python
if not os.path.exists(path):   # check
    create_file(path)          # act — someone may have created it in between
\`\`\`

\`\`\`ts
if (!(await cache.has(key))) {
  await cache.set(key, await computeExpensive(key));  // N concurrent misses = N computations
}
\`\`\`

The condition can change between the check and the action. Fixes make check and act one operation: \`open(path, O_CREAT | O_EXCL)\`, \`INSERT … ON CONFLICT DO NOTHING\` with a unique constraint, Redis \`SET key value NX\`, compare-and-swap, or a conditional update (\`UPDATE … WHERE stock >= 1\`) and checking the affected row count. When the check is a security check on a file path, this is **TOCTOU** (time of check to time of use).

### Data race vs race condition

| | Data race | Race condition |
| --- | --- | --- |
| Definition | Two threads access the same memory concurrently, at least one writes, with no synchronization | Correctness depends on timing/interleaving |
| Detectable by tools | Yes: Go \`-race\`, ThreadSanitizer (C/C++/Rust), Java's JCStress for testing | Only by reasoning or tests that exercise interleavings |
| Example without the other | — | Two DB transactions in separate processes (no shared memory) |

In C, C++ and Go, a data race is not just a logic bug: in C and C++ it is **undefined behaviour**, and Go's memory model gives racy programs very weak guarantees. The compiler and CPU may reorder or cache memory accesses, so one thread may never see another's write without synchronization.

### Making races less likely by design

- Don't share mutable state: confine data to one goroutine/thread/actor and communicate with messages.
- Make shared data immutable; replace it with a new version atomically.
- Push atomicity into the system that owns the data (database constraints, conditional writes, idempotency keys).`,

  deepDives: [
    {
      title: "Why a flag variable isn't enough: visibility and reordering",
      body: `This looks safe but is broken in Java without \`volatile\` (and in Go or C++ without atomics):

\`\`\`java
boolean ready = false;
int data;

// Thread A
data = 42;
ready = true;

// Thread B
while (!ready) {}       // may spin forever: the read can be hoisted out of the loop
System.out.println(data); // may print 0: writes can become visible out of order
\`\`\`

Compilers may hoist the read of \`ready\` out of the loop, and the hardware or compiler may make \`ready = true\` visible before \`data = 42\`. Each language's **memory model** defines *happens-before* edges that forbid this: releasing and acquiring the same lock, writing and reading a \`volatile\` (Java) or atomic, closing a channel and receiving from it (Go). Every correct handoff between threads goes through one of those edges.`,
    },
  ],

  example: {
    title: "Catching a data race with Go's race detector",
    body: `\`\`\`go
package main

import (
    "fmt"
    "sync"
)

func main() {
    var count int
    var wg sync.WaitGroup
    for i := 0; i < 1000; i++ {
        wg.Add(1)
        go func() {
            defer wg.Done()
            count++ // unsynchronized read-modify-write
        }()
    }
    wg.Wait()
    fmt.Println(count)
}
\`\`\`

Running it normally prints a number that is often less than 1000 and varies between runs. With the race detector:

\`\`\`bash
$ go run -race main.go
==================
WARNING: DATA RACE
Read at 0x00c000014108 by goroutine 8:
  main.main.func1()
      /tmp/main.go:15 +0x6e

Previous write at 0x00c000014108 by goroutine 7:
  main.main.func1()
      /tmp/main.go:15 +0x7e
...
Found 1 data race(s)
exit status 66
\`\`\`

Fix with \`sync/atomic\` (\`var count atomic.Int64; count.Add(1)\`) or a \`sync.Mutex\`. The race detector only reports races that actually occur during the run, so run tests with \`-race\` in CI on concurrent code paths.`,
  },

  scenario: {
    title: "Overselling the last concert tickets",
    body: `A ticketing service handled purchases like this:

\`\`\`sql
SELECT remaining FROM events WHERE id = 7;     -- returns 1
-- application checks remaining > 0, then:
UPDATE events SET remaining = 0 WHERE id = 7;
INSERT INTO tickets (event_id, user_id) VALUES (7, 123);
\`\`\`

At on-sale time, hundreds of requests arrived within milliseconds. Many read \`remaining = 1\` before any of them wrote, and the event sold roughly 40 tickets for one seat. Tests never caught it because they ran requests sequentially. Running in a transaction did not help either: at PostgreSQL's default \`READ COMMITTED\` isolation, plain \`SELECT\`s don't lock rows.

**The fix:** make the check and the decrement a single atomic statement and use its result:

\`\`\`sql
UPDATE events SET remaining = remaining - 1
WHERE id = 7 AND remaining > 0
RETURNING remaining;
\`\`\`

If no row is returned, the event is sold out. The row lock taken by \`UPDATE\` serializes concurrent buyers, and the \`WHERE\` re-check happens after the lock is acquired. A \`CHECK (remaining >= 0)\` constraint was added as a backstop.`,
  },

  misconceptions: [
    {
      myth: "`count++` is a single operation, so it is thread-safe.",
      reality:
        "It compiles to a load, an add and a store. Another thread can interleave between them and an update is lost.",
    },
    {
      myth: "Single-threaded runtimes like Node.js cannot have race conditions.",
      reality:
        "There are no data races on JS memory, but any `await` between a check and an action lets other requests run, and external state (databases, caches, files) can race across processes.",
    },
    {
      myth: "Wrapping the logic in a database transaction prevents races.",
      reality:
        "At default isolation levels (e.g. `READ COMMITTED` in PostgreSQL), a read-then-write in a transaction can still lose updates. You need row locks (`SELECT … FOR UPDATE`), atomic conditional updates, or stricter isolation with retries.",
    },
  ],

  questions: [
    {
      id: "race-conditions-q1",
      type: "mcq",
      conceptId: "race-check-then-act",
      prompt: "Which approach makes 'create the user only if the email is not taken' safe under concurrency?",
      options: [
        {
          text: "`SELECT` for the email, and `INSERT` only if no row is found.",
          explanation: "Classic check-then-act: two requests can both see no row and both insert.",
        },
        {
          text: "Do the `SELECT` and `INSERT` in a transaction at `READ COMMITTED`.",
          explanation: "Neither transaction sees the other's uncommitted insert, so both can still pass the check.",
        },
        {
          text: "Add a unique constraint on email and handle the conflict error on `INSERT`.",
          explanation: "Correct. The database enforces uniqueness atomically; the losing request gets a constraint violation (or use `ON CONFLICT`).",
        },
        {
          text: "Retry the `SELECT` twice before inserting to be sure.",
          explanation: "More checks narrow the window but never close it; the gap between the last check and the insert remains.",
        },
      ],
      answer: 2,
    },
    {
      id: "race-conditions-q2",
      type: "truefalse",
      conceptId: "data-race-vs-race-condition",
      prompt: "A program with no data races can still have race conditions.",
      answer: true,
      explanation:
        "True. Every individual access can be properly synchronized while a higher-level sequence (check, then act) still depends on timing — for example two processes racing through a database.",
    },
    {
      id: "race-conditions-q3",
      type: "scenario",
      conceptId: "race-read-modify-write",
      prompt:
        "A Node.js handler does `const user = await db.get(id); user.credits += 10; await db.put(user);`. Under load, some credit grants disappear. Why, and what fixes it?",
      options: [
        {
          text: "Node is single-threaded, so this must be a database bug; upgrade the driver.",
          explanation: "Two requests interleave at the `await`s. Both read the same credits, both write their own result — a lost update in application code.",
        },
        {
          text: "Lost update across the awaits; use an atomic increment in the database or a conditional (version-checked) write.",
          explanation: "Correct. Pushing the read-modify-write into one atomic operation, or using optimistic concurrency with a version column, prevents lost updates.",
        },
        {
          text: "The event loop drops promises under load; add more retries.",
          explanation: "Promises are not dropped. Retrying the same read-modify-write keeps the race.",
        },
      ],
      answer: 1,
    },
    {
      id: "race-conditions-q4",
      type: "short",
      conceptId: "race-check-then-act",
      prompt: "What is TOCTOU, and what is the general way to fix it?",
      reference:
        "Time-of-check to time-of-use: a program checks a condition (for example, that a file is safe to open) and then acts on it, but the condition changes in between. The fix is to make check and use a single atomic operation, such as opening with `O_CREAT | O_EXCL` or operating on an already-opened file descriptor rather than re-resolving the path.",
      keyPoints: [
        "Condition changes between check and use",
        "Often a security issue with file paths",
        "Combine check and action into one atomic operation",
      ],
    },
  ],

  takeaways: [
    "A race condition is any bug whose outcome depends on timing; look for read-modify-write and check-then-act sequences.",
    "Fix races by making the sequence atomic: locks, atomic instructions, conditional writes or unique constraints.",
    "Data races are a narrower, tool-detectable category; run Go `-race` or ThreadSanitizer in CI.",
    "Races cross process boundaries: two requests and one database row can race without any shared memory.",
  ],
};
