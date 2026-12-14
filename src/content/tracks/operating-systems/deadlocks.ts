import type { Lesson } from "../../types";

export const deadlocks: Lesson = {
  id: "deadlocks",
  title: "Deadlocks",
  summary:
    "When threads or transactions wait on each other forever: the four Coffman conditions, lock ordering, and how deadlocks are detected and broken.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "deadlock",
    "coffman conditions",
    "circular wait",
    "hold and wait",
    "lock ordering",
    "wait-for graph",
    "livelock",
    "starvation",
    "tryLock",
    "lock timeout",
    "thread dump",
    "jstack",
    "postgres deadlock",
  ],
  concepts: [
    {
      id: "coffman-conditions",
      name: "Coffman conditions",
      summary: "Mutual exclusion, hold and wait, no preemption and circular wait must all hold for a deadlock to occur.",
    },
    {
      id: "deadlock-lock-ordering",
      name: "Lock ordering",
      summary: "Acquiring locks in one global order makes circular wait — and therefore deadlock — impossible.",
    },
    {
      id: "deadlock-detection",
      name: "Deadlock detection and recovery",
      summary: "Finding a cycle in the wait-for graph and breaking it by aborting or timing out one participant.",
    },
  ],

  intro: `A **deadlock** is a set of threads (or processes, or database transactions) each waiting for a resource held by another member of the set. Nobody can proceed, so they wait forever. The textbook case: thread 1 holds lock A and wants B; thread 2 holds B and wants A.

In 1971 Coffman et al. showed four conditions must **all** hold for deadlock: mutual exclusion, hold-and-wait, no preemption, and circular wait. Break any one and deadlock cannot happen. In practice the easiest to break is **circular wait** — by always acquiring locks in the same global order.`,

  why: `Deadlocks rarely show up in tests; they appear under production concurrency as hung requests, stuck workers or a sudden burst of \`deadlock detected\` errors from the database. A process deadlock gives no error at all — the service just stops making progress while health checks may still pass. Being able to recognise the pattern, read a thread dump, and fix the lock order is a core debugging skill.`,

  explanation: `### The four Coffman conditions

| Condition | Meaning | How to break it |
| --- | --- | --- |
| Mutual exclusion | A resource can be held by only one party | Use lock-free or immutable data, or shareable resources |
| Hold and wait | A party holds one resource while waiting for another | Acquire everything at once, or release before waiting |
| No preemption | Resources can't be forcibly taken away | Use timeouts / \`tryLock\` and back off; abort transactions |
| Circular wait | A cycle of parties each waits on the next | Impose a global lock order |

### The cycle

\`\`\`mermaid
graph LR
  T1["Thread 1"] -->|"holds"| A["Lock A"]
  T1 -->|"waits for"| B["Lock B"]
  T2["Thread 2"] -->|"holds"| B
  T2 -->|"waits for"| A
\`\`\`

Draw a **wait-for graph** — an edge from each waiter to the holder of what it wants. A deadlock is exactly a cycle in that graph.

### Prevention: lock ordering

The classic bank-transfer bug locks the source account, then the destination. Transfers A→B and B→A running at the same time each lock one account and wait for the other. Fix: always lock in a consistent order, for example by account ID:

\`\`\`go
func Transfer(from, to *Account, amt int64) {
    first, second := from, to
    if to.ID < from.ID {
        first, second = to, from
    }
    first.mu.Lock()
    defer first.mu.Unlock()
    second.mu.Lock()
    defer second.mu.Unlock()
    from.balance -= amt
    to.balance += amt
}
\`\`\`

With a total order, every thread climbs the same "ladder", so no cycle can form.

### Avoidance and recovery

- **Timeouts / tryLock:** \`ReentrantLock.tryLock(100, ms)\` fails instead of waiting forever; release what you hold and retry with jittered backoff. This breaks *no preemption* but can cause **livelock** (everyone retrying in lockstep) without randomisation.
- **Detection:** databases build the wait-for graph and abort one transaction to break a cycle. PostgreSQL runs the check after a lock wait exceeds \`deadlock_timeout\` (default 1 s) and cancels one transaction with \`ERROR: deadlock detected\`. MySQL InnoDB detects deadlocks immediately by default and rolls back the smaller transaction. The application must **retry** the victim.
- **Go runtime:** if *every* goroutine is blocked, the program crashes with \`fatal error: all goroutines are asleep - deadlock!\`. Partial deadlocks, with other goroutines still running, are not detected.

### Related failures

- **Livelock:** threads keep changing state in response to each other but make no progress (two people stepping aside in a corridor).
- **Starvation:** a thread waits indefinitely because others are always preferred, though the system as a whole makes progress.`,

  deepDives: [
    {
      title: "Deadlocks without explicit locks",
      body: `Deadlock needs only resources and waiting, not mutexes:

- **Bounded pools:** a task holds a DB connection and submits a subtask to the same pool that also needs a connection. With the pool exhausted by parent tasks, every parent waits for a child that can never get a connection. Same with thread pools: a task blocking on \`future.get()\` for work queued on its own saturated pool.
- **Channels:** two goroutines each sending on an unbuffered channel the other will only read after its own send completes.
- **Distributed:** service A holds a row lock while calling service B, which tries to update the same row. No single database or runtime sees the whole cycle, so nothing detects it; only timeouts save you.

The rules generalise: don't block on a resource while holding another from the same bounded pool, keep a consistent acquisition order across services, and put timeouts on every cross-process wait.`,
    },
  ],

  example: {
    title: "Spotting a deadlock in a Java thread dump",
    body: `When a JVM service hangs, \`jstack <pid>\` (or \`kill -3 <pid>\`) prints all threads. The JVM detects monitor and \`java.util.concurrent\` lock cycles and reports them at the end:

\`\`\`text
Found one Java-level deadlock:
=============================
"pool-1-thread-2":
  waiting to lock monitor 0x00007f3a1c004e00 (object 0x000000071a2b3c48, a com.acme.Account),
  which is held by "pool-1-thread-1"
"pool-1-thread-1":
  waiting to lock monitor 0x00007f3a1c007f80 (object 0x000000071a2b3d10, a com.acme.Account),
  which is held by "pool-1-thread-2"

Java stack information for the threads listed above:
"pool-1-thread-2":
    at com.acme.Bank.transfer(Bank.java:31)
    - waiting to lock <0x000000071a2b3c48> (a com.acme.Account)
    - locked <0x000000071a2b3d10> (a com.acme.Account)
...
Found 1 deadlock.
\`\`\`

Two threads, two \`Account\` monitors, each holding one and waiting for the other — the bank-transfer cycle. The fix is ordered locking, as above. In PostgreSQL, the equivalent evidence is in the server log: \`DETAIL: Process 1234 waits for ShareLock on transaction 5678; blocked by process 4321…\` for each member of the cycle.`,
  },

  scenario: {
    title: "Nightly batch vs live traffic in PostgreSQL",
    body: `After a new nightly job shipped, the API began logging dozens of \`ERROR: deadlock detected\` per night, and some customer updates failed with 500s.

**What happened:** the batch job updated rows in \`orders\` sorted by \`created_at\`, in a single large transaction per chunk. The API updated a customer's orders in whatever order the client sent them. Each statement locked rows one by one, so the job and an API request could each lock one order the other needed next. PostgreSQL detected the cycle after \`deadlock_timeout\` and aborted one transaction — usually the API's.

**The fix:**
1. Both code paths now lock rows in primary-key order (\`SELECT … ORDER BY id FOR UPDATE\` before updating), removing the circular wait.
2. The batch job uses smaller transactions (500 rows), so it holds fewer locks for less time.
3. The API retries transactions that fail with SQLSTATE \`40P01\` (deadlock) or \`40001\` (serialization failure) up to three times with jitter, since databases can always pick a victim.`,
  },

  misconceptions: [
    {
      myth: "Deadlocks only happen with explicit mutexes.",
      reality:
        "Any resource that is held while waiting for another can deadlock: database row locks, connection or thread pools, channels, file locks.",
    },
    {
      myth: "A deadlock will always crash the program or raise an error.",
      reality:
        "Databases detect and abort, and Go crashes only if every goroutine is blocked. Most in-process deadlocks just hang threads silently.",
    },
    {
      myth: "Using timeouts on every lock solves deadlocks.",
      reality:
        "Timeouts turn a permanent hang into failures and retries, which helps recovery, but can cause livelock and do not remove the cyclic dependency. Fix the lock order.",
    },
  ],

  questions: [
    {
      id: "deadlocks-q1",
      type: "mcq",
      conceptId: "coffman-conditions",
      prompt: "Acquiring all locks in a single global order prevents deadlock by eliminating which Coffman condition?",
      options: [
        {
          text: "Mutual exclusion",
          explanation: "Each lock is still held exclusively; ordering doesn't change that.",
        },
        {
          text: "Hold and wait",
          explanation: "Threads still hold one lock while waiting for the next. Ordering just guarantees they wait in a consistent direction.",
        },
        {
          text: "No preemption",
          explanation: "Locks still can't be taken away from their holders.",
        },
        {
          text: "Circular wait",
          explanation: "Correct. If every thread acquires locks in increasing order, no thread can wait for a lock lower than one it holds, so no cycle can form.",
        },
      ],
      answer: 3,
    },
    {
      id: "deadlocks-q2",
      type: "truefalse",
      conceptId: "deadlock-detection",
      prompt: "When PostgreSQL detects a deadlock, it aborts one of the transactions involved, and the application should retry it.",
      answer: true,
      explanation:
        "True. PostgreSQL raises `deadlock detected` (SQLSTATE `40P01`) in one transaction to break the cycle; the others proceed. The aborted work must be retried by the application.",
    },
    {
      id: "deadlocks-q3",
      type: "scenario",
      conceptId: "deadlock-detection",
      prompt:
        "A service uses a fixed pool of 10 threads. Each task submits a subtask to the same pool and blocks on its result. Under load, the service hangs with all threads waiting. What is going on?",
      options: [
        {
          text: "A pool-induced deadlock: all 10 threads wait on subtasks that are queued but can never get a thread.",
          explanation: "Correct. Each thread holds a pool slot while waiting for work that needs a slot — hold and wait plus a cycle through the pool. Use a separate pool or non-blocking composition.",
        },
        {
          text: "A livelock caused by threads retrying too quickly.",
          explanation: "In livelock, threads stay busy. Here they are all blocked waiting.",
        },
        {
          text: "Starvation caused by an unfair task queue.",
          explanation: "Starvation means some work makes progress while one task waits. Here nothing progresses.",
        },
      ],
      answer: 0,
    },
    {
      id: "deadlocks-q4",
      type: "short",
      conceptId: "deadlock-lock-ordering",
      prompt: "Two threads run `transfer(a, b)` and `transfer(b, a)` concurrently, each locking `from` then `to`. Explain the deadlock and a fix.",
      reference:
        "Thread 1 locks `a` and waits for `b`; thread 2 locks `b` and waits for `a`, forming a cycle. Fix it by acquiring both locks in a consistent global order, such as lowest account ID first, regardless of transfer direction. Then both threads try to lock the same account first, and one simply waits for the other to finish.",
      keyPoints: [
        "Each holds one lock and waits for the other",
        "Circular wait",
        "Lock in a global order (e.g. by ID)",
      ],
    },
  ],

  takeaways: [
    "Deadlock requires mutual exclusion, hold-and-wait, no preemption and circular wait; remove any one to prevent it.",
    "A consistent global lock order is the simplest and most reliable prevention.",
    "Databases detect deadlocks and abort a victim; applications must retry on deadlock errors.",
    "In-process deadlocks usually hang silently — use thread dumps (`jstack`) or goroutine dumps to find the cycle.",
    "Pools, channels and cross-service calls can deadlock too; put timeouts on every cross-process wait.",
  ],
};
