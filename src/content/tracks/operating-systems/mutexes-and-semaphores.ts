import type { Lesson } from "../../types";

export const mutexesAndSemaphores: Lesson = {
  id: "mutexes-and-semaphores",
  title: "Mutexes and semaphores",
  summary:
    "The two basic synchronization primitives: a mutex lets one thread into a critical section, a semaphore lets up to N — and each has a typical misuse.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "mutex",
    "lock",
    "semaphore",
    "counting semaphore",
    "binary semaphore",
    "critical section",
    "spinlock",
    "futex",
    "rwlock",
    "read write lock",
    "condition variable",
    "lock contention",
    "synchronized",
    "sync.Mutex",
  ],
  concepts: [
    {
      id: "mutex-mutual-exclusion",
      name: "Mutex",
      summary: "A lock owned by one thread at a time that protects a critical section; only the owner should unlock it.",
    },
    {
      id: "counting-semaphore",
      name: "Counting semaphore",
      summary: "A counter of available permits: acquire decrements (blocking at zero), release increments; used to bound concurrency.",
    },
    {
      id: "mutex-lock-contention",
      name: "Lock contention",
      summary: "Threads waiting for the same lock serialize work; long critical sections turn a lock into a throughput bottleneck.",
    },
  ],

  intro: `A **mutex** (mutual exclusion lock) ensures that only one thread at a time executes a **critical section** — the code that touches shared state. A thread calls \`lock()\`; if another thread holds it, the caller waits. When the owner calls \`unlock()\`, one waiter proceeds. Mutexes have an *owner*: the thread that locked it is the one that should unlock it.

A **semaphore** is a counter of permits. \`acquire\` takes a permit, blocking if none are left; \`release\` returns one. A semaphore initialised to N lets up to N threads proceed at once, which makes it the natural tool for **bounding concurrency** — at most 10 parallel downloads, at most 20 in-flight database queries. Semaphores have no owner: any thread can release.`,

  why: `Nearly every concurrent program uses these primitives, directly or under the hood of thread-safe collections, connection pools and rate limiters. Getting them slightly wrong produces the worst kinds of bugs: data corruption if a lock is missing, deadlocks or latency collapse if a lock is held too long, and resource exhaustion if concurrency isn't bounded. Knowing which primitive fits which problem — and how they behave under contention — is everyday engineering.`,

  explanation: `### Mutex

\`\`\`go
type Account struct {
    mu      sync.Mutex
    balance int64
}

func (a *Account) Withdraw(amount int64) error {
    a.mu.Lock()
    defer a.mu.Unlock()
    if a.balance < amount {
        return ErrInsufficientFunds
    }
    a.balance -= amount
    return nil
}
\`\`\`

The check and the update happen inside one critical section, so no other thread can interleave. Rules of thumb:

- Protect **all** accesses to the shared data, reads included, with the same lock.
- Keep critical sections short. Never hold a lock across network calls, disk I/O or user callbacks.
- Always release on every path — \`defer\` (Go), \`try/finally\` or \`synchronized\` (Java), \`with lock:\` (Python), RAII guards (C++, Rust).

### Semaphore

\`\`\`python
import threading

db_slots = threading.BoundedSemaphore(20)   # at most 20 concurrent queries

def query(sql):
    with db_slots:          # acquire; blocks when 20 are in use
        return conn_pool.run(sql)
\`\`\`

A semaphore with one permit (a **binary semaphore**) can act like a mutex, but lacks ownership: nothing stops a different thread from releasing it, and features such as priority inheritance or recursive locking that some mutex implementations provide don't apply. Use a mutex for mutual exclusion, a semaphore for counting resources or signalling between threads.

### Comparison

| | Mutex | Counting semaphore |
| --- | --- | --- |
| Allows in | 1 thread | Up to N |
| Ownership | Yes — unlocker should be the locker | No — any thread may release |
| Typical use | Protect shared data | Bound concurrency, pool resources, signal events |
| Common bug | Forgotten unlock, lock held during I/O | Release without acquire, so the count grows past N |

### Variants you will meet

- **Read-write lock** (\`sync.RWMutex\`, \`ReentrantReadWriteLock\`): many readers or one writer. Helps when reads dominate and critical sections are non-trivial; under write-heavy load it can be slower than a plain mutex.
- **Spinlock:** waits by busy-looping instead of sleeping. Only sensible for very short sections, mostly inside kernels and runtimes.
- **Condition variable:** lets a thread sleep until some condition on shared state becomes true (\`cond.Wait()\` in a loop, always with its mutex held).

### How blocking works

On Linux, \`pthread_mutex\` and Go's \`sync.Mutex\` are built on atomics plus the **futex** system call. An uncontended lock/unlock is a couple of atomic instructions in user space — tens of nanoseconds at most. Only when a thread must actually wait does it enter the kernel to sleep, and the unlocking thread makes a system call to wake it. So locks are cheap; *contention* is expensive.`,

  deepDives: [
    {
      title: "Reentrancy, fairness and priority inversion",
      body: `**Reentrancy.** Java's \`synchronized\` and \`ReentrantLock\` let the owning thread lock again (a counter tracks depth). Go's \`sync.Mutex\` and default \`pthread\` mutexes are *not* reentrant: locking twice from the same goroutine deadlocks (Go) or is undefined/deadlocks depending on the mutex type (pthreads). Needing reentrancy is often a sign the locking boundaries are unclear.

**Fairness.** Most mutexes are not strictly FIFO, because handing the lock directly to the oldest waiter costs throughput. Go's \`sync.Mutex\` switches to a FIFO "starvation mode" if a waiter has waited over 1 ms. Java's \`ReentrantLock(true)\` is fair at a throughput cost.

**Priority inversion.** A low-priority thread holds a lock that a high-priority thread needs, while a medium-priority thread keeps the low one from running. The Mars Pathfinder lander hit this in 1997 and kept resetting; enabling **priority inheritance** on the mutex (temporarily boosting the holder) fixed it. Semaphores, lacking an owner, cannot do priority inheritance.`,
    },
  ],

  example: {
    title: "Bounding outbound concurrency in Go",
    body: `Fetching 10,000 URLs with one goroutine each would open 10,000 sockets at once. A buffered channel works as a counting semaphore:

\`\`\`go
sem := make(chan struct{}, 16) // 16 permits
var wg sync.WaitGroup

for _, u := range urls {
    wg.Add(1)
    sem <- struct{}{}           // acquire: blocks when 16 are in flight
    go func(u string) {
        defer wg.Done()
        defer func() { <-sem }() // release
        fetch(u)
    }(u)
}
wg.Wait()
\`\`\`

At most 16 fetches run at once; the loop itself blocks when the semaphore is full, providing natural backpressure. \`golang.org/x/sync/semaphore\` offers a weighted semaphore with context cancellation, and \`errgroup.Group.SetLimit\` packages this exact pattern. In Java the equivalent is \`java.util.concurrent.Semaphore\`.`,
  },

  scenario: {
    title: "The lock held across an HTTP call",
    body: `A service kept an in-memory token cache guarded by a single mutex. On a cache miss, the code refreshed the token while still holding the lock:

\`\`\`java
synchronized (cache) {
    Token t = cache.get(key);
    if (t == null || t.expired()) {
        t = authClient.fetchToken(key);   // ~150 ms network call
        cache.put(key, t);
    }
    return t;
}
\`\`\`

When the auth service slowed to 2 s responses, every request thread — even ones whose tokens were valid — queued on the lock. Throughput collapsed to one refresh at a time and the request thread pool was exhausted within seconds.

**What happened:** the critical section included slow I/O, so the lock serialized the whole service behind the slowest dependency.

**The fix:** hold the lock only for in-memory reads and writes. Perform the fetch outside it, using a per-key in-flight future (single-flight) so concurrent misses for the same key share one request, and add a timeout on the auth call. Lock hold times dropped to microseconds.`,
  },

  misconceptions: [
    {
      myth: "A binary semaphore and a mutex are interchangeable.",
      reality:
        "A mutex has an owner, which enables error checking, recursion and priority inheritance. A semaphore can be released by any thread, so it fits signalling and counting, not ownership.",
    },
    {
      myth: "Locks are slow, so avoid them on hot paths.",
      reality:
        "An uncontended lock is a few atomic instructions in user space. Contention and long critical sections are what make locking slow.",
    },
    {
      myth: "Only writes need to be inside the lock.",
      reality:
        "Unlocked reads can see torn or stale values and are a data race. Readers must synchronize too, for example with a read lock or atomics.",
    },
  ],

  questions: [
    {
      id: "mutexes-and-semaphores-q1",
      type: "mcq",
      conceptId: "counting-semaphore",
      prompt: "You must ensure no more than 8 concurrent calls are made to a rate-limited third-party API. Which primitive fits best?",
      options: [
        {
          text: "A mutex around each API call",
          explanation: "A mutex allows only one call at a time, wasting the other 7 allowed slots.",
        },
        {
          text: "A read-write lock, with calls taking the read lock",
          explanation: "A read lock allows unlimited concurrent readers, so it does not cap concurrency at 8.",
        },
        {
          text: "A counting semaphore with 8 permits",
          explanation: "Correct. Each call acquires a permit and releases it when done; the ninth caller blocks until one frees up.",
        },
        {
          text: "A condition variable signalled after each call",
          explanation: "A condition variable is a waiting mechanism; you would still need a counter and mutex — i.e. you would be rebuilding a semaphore.",
        },
      ],
      answer: 2,
    },
    {
      id: "mutexes-and-semaphores-q2",
      type: "truefalse",
      conceptId: "mutex-mutual-exclusion",
      prompt: "On Linux, every `lock()` of a pthread mutex requires a system call into the kernel.",
      answer: false,
      explanation:
        "False. Mutexes are futex-based: the uncontended path is an atomic compare-and-swap in user space. The kernel is entered only when a thread must sleep or be woken.",
    },
    {
      id: "mutexes-and-semaphores-q3",
      type: "scenario",
      conceptId: "mutex-lock-contention",
      prompt:
        "Profiling shows request threads spend 70% of their time waiting on one mutex that guards a `HashMap` used as a cache. Each critical section is a lookup plus, on a miss, a database query. What is the best first change?",
      options: [
        {
          text: "Move the database query outside the critical section, so the lock covers only map operations.",
          explanation: "Correct. Slow I/O inside the lock is what serializes the threads. Shrinking the critical section to in-memory work removes most contention.",
        },
        {
          text: "Replace the mutex with a spinlock to avoid sleeping.",
          explanation: "Spinning while another thread waits on a database query burns CPU and makes things worse.",
        },
        {
          text: "Add more request threads so more work is in progress.",
          explanation: "More threads just join the same queue on the lock.",
        },
        {
          text: "Use a fair (FIFO) mutex.",
          explanation: "Fairness changes who waits, not how long the lock is held; throughput usually drops further.",
        },
      ],
      answer: 0,
    },
    {
      id: "mutexes-and-semaphores-q4",
      type: "short",
      conceptId: "mutex-mutual-exclusion",
      prompt: "Why is it dangerous to call user-supplied callbacks or make network calls while holding a mutex?",
      reference:
        "The lock is held for as long as the external code runs, which can be arbitrarily slow, so every other thread needing the lock is blocked behind it. Callbacks may also try to acquire the same or another lock, risking deadlock. Keep critical sections to short, in-memory operations and do I/O outside them.",
      keyPoints: [
        "Unbounded hold time serializes other threads",
        "Callbacks can re-enter or take other locks, causing deadlock",
        "Do slow work outside the lock",
      ],
    },
  ],

  takeaways: [
    "A mutex admits one owner into a critical section; a counting semaphore admits up to N and has no owner.",
    "Use mutexes to protect shared data and semaphores to bound concurrency or signal events.",
    "Uncontended locks are cheap; contention and long critical sections are what cost throughput.",
    "Never hold a lock across I/O or callbacks, and release it on every code path.",
  ],
};
