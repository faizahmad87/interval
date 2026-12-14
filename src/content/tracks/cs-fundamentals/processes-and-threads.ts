import type { Lesson } from "../../types";

export const processesAndThreads: Lesson = {
  id: "processes-and-threads",
  title: "Processes, threads and context switching",
  summary:
    "A process owns an address space and resources; threads are the schedulable units inside it — and switching between them has a real cost.",
  minutes: 6,
  level: "foundation",
  tags: [
    "process",
    "thread",
    "context switch",
    "pid",
    "tid",
    "fork",
    "pthread",
    "kernel thread",
    "green threads",
    "goroutine",
    "virtual threads",
    "isolation",
    "vmstat",
    "pidstat",
  ],
  concepts: [
    {
      id: "process-vs-thread",
      name: "Process vs thread",
      summary: "A process is an isolated address space plus resources; threads share that address space and each have their own stack and registers.",
    },
    {
      id: "context-switch-cost",
      name: "Context switch",
      summary: "The kernel saving one thread's CPU state and restoring another's, with direct costs in microseconds and indirect costs from cold caches.",
    },
    {
      id: "user-level-threads",
      name: "User-level threads",
      summary: "Runtime-scheduled lightweight threads (goroutines, Java virtual threads) multiplexed onto a small number of OS threads.",
    },
  ],

  intro: `A **process** is a running program with its own **virtual address space**, open file descriptors, environment and security identity. The OS isolates processes from each other: one process cannot read another's memory, and a crash in one does not take down the others.

A **thread** is a sequence of execution inside a process — its own registers, program counter and stack — that the OS schedules onto a CPU core. All threads in a process share the same heap, globals and file descriptors. That makes communication between threads cheap (just read shared memory) but also dangerous (data races). When a core moves from running one thread to another, the kernel performs a **context switch**.`,

  why: `Choosing between processes, threads and async/lightweight threads is a recurring design decision: worker models in web servers, Python's multiprocessing vs threading, how many threads a Java service should run, why Postgres uses a process per connection. Context switches are also a common hidden cost — a service with thousands of busy threads can spend a significant share of CPU switching rather than working, which shows up as high system CPU and poor tail latency.`,

  explanation: `### What each owns

\`\`\`mermaid
graph TD
  P["Process (PID 4210)"] --> AS["Virtual address space: code, heap, globals"]
  P --> FD["File descriptors, sockets"]
  P --> T1["Thread 1: registers + stack"]
  P --> T2["Thread 2: registers + stack"]
  P --> T3["Thread 3: registers + stack"]
\`\`\`

| | Process | Thread |
| --- | --- | --- |
| Memory | Own address space | Shares the process's |
| Creation cost | Higher (new page tables, copy-on-write \`fork\`) | Lower |
| Communication | IPC: pipes, sockets, shared memory | Shared variables (with locks) |
| Failure isolation | Strong — a crash stays contained | Weak — a segfault kills all threads |
| Switch cost | Includes address-space switch | Same address space, cheaper |

On Linux, the kernel schedules **tasks**; a thread is a task created with \`clone()\` that shares its parent's memory, and a process is a task that doesn't. That is why \`ps -eLf\` and \`top -H\` show each thread with its own ID.

### Context switching

A context switch happens when a thread blocks (on I/O, a lock, \`sleep\`), when its time slice expires and the scheduler preempts it, or when a higher-priority task becomes runnable. The kernel:

1. Saves the outgoing thread's registers, program counter and stack pointer.
2. Picks the next runnable thread.
3. If it belongs to a different process, switches the page tables (address space).
4. Restores the incoming thread's registers and jumps back into its code.

**Direct cost** on modern Linux is typically on the order of a microsecond to a few microseconds. The larger **indirect cost** is that the new thread finds the L1/L2 caches and TLB filled with someone else's data, so it runs slowly for a while. Switching between processes can also flush TLB entries, though PCID support on x86-64 reduces that.

Two kinds are worth distinguishing:

- **Voluntary** — the thread blocked (I/O, lock, sleep). High counts are normal for I/O-bound services.
- **Involuntary** — the thread was preempted while it still wanted CPU. High counts mean more runnable threads than cores.

### Lightweight threads

Runtimes can multiplex many **user-level threads** onto few OS threads: Go goroutines, Java 21 virtual threads, Erlang processes. Switching between them happens in user space, without a kernel transition, and their stacks start small. Async/await (Node.js, Python \`asyncio\`, Rust \`tokio\`) achieves a similar effect with explicit suspension points. These do not remove OS context switches — the runtime's OS threads are still scheduled by the kernel — but they avoid one kernel thread per concurrent task.`,

  deepDives: [
    {
      title: "fork, copy-on-write and why Postgres uses processes",
      body: `\`fork()\` creates a child process that initially shares all of the parent's physical pages, marked read-only. When either side writes to a page, the kernel copies just that page (**copy-on-write**). So \`fork\` is fast even for a large parent, but memory grows as the two diverge.

PostgreSQL uses one backend *process* per connection, forked from the postmaster. Isolation is excellent — a crashing backend cannot corrupt another's private memory (though the postmaster then resets all backends to protect shared memory) — but each connection costs several MB and a process, which is why connection poolers like PgBouncer are standard. MySQL, by contrast, uses a thread per connection inside one process.

Redis is a well-known user of \`fork\` for snapshots: the child writes the RDB file while the parent keeps serving, and copy-on-write means memory usage rises with the write rate during the snapshot.`,
    },
  ],

  example: {
    title: "Measuring context switches on Linux",
    body: `Per-process counters live in \`/proc\`:

\`\`\`bash
$ grep ctxt /proc/4210/status
voluntary_ctxt_switches:        182733
nonvoluntary_ctxt_switches:     9041
\`\`\`

Per-second rates per thread with \`pidstat\` (from the sysstat package):

\`\`\`bash
$ pidstat -wt -p 4210 1
  UID   TGID    TID   cswch/s nvcswch/s  Command
 1000   4210      -    850.00     12.00  java
 1000      -   4231    310.00      2.00  |__http-nio-1
 1000      -   4232    295.00      3.00  |__http-nio-2
\`\`\`

System-wide, the \`cs\` column of \`vmstat 1\` shows total switches per second, and \`r\` shows runnable tasks. Rule of thumb: if \`r\` stays well above the core count and **involuntary** switches climb, you have more CPU-hungry threads than cores; reduce the thread pool or the work, not the time slice.`,
  },

  scenario: {
    title: "The thread pool that was too big",
    body: `A Java service doing CPU-heavy image resizing ran a 400-thread pool on an 8-core host, on the theory that more threads mean more throughput. Under load, throughput was lower than at 50 threads, p99 latency tripled, and \`vmstat\` showed a run queue around 300 and tens of thousands of context switches per second, mostly involuntary.

**What happened:** with only 8 cores, at most 8 threads could run at once. The other ~390 sat in the run queue and were constantly preempted, each switch evicting cache contents the previous thread had warmed. Each image also spent longer in flight, so more heap was live at once and GC worked harder.

**The fix:** size CPU-bound pools near the core count (here 8–10 threads) and put a bounded queue in front of them, rejecting excess work with backpressure. I/O-bound work went to a separate pool (later, virtual threads), because blocked threads do not compete for CPU.`,
  },

  misconceptions: [
    {
      myth: "More threads always means more parallelism.",
      reality:
        "Only as many threads as there are cores can run simultaneously. Beyond that, CPU-bound threads just add context switches and cache pollution.",
    },
    {
      myth: "Threads in the same process each get their own copy of global variables.",
      reality:
        "Threads share the heap and globals. Only stacks, registers and explicitly thread-local storage are private.",
    },
    {
      myth: "Goroutines and virtual threads eliminate context switches.",
      reality:
        "They make switches between *tasks* cheap and user-space, but the runtime's OS threads are still scheduled and context-switched by the kernel.",
    },
  ],

  questions: [
    {
      id: "processes-and-threads-q1",
      type: "mcq",
      conceptId: "process-vs-thread",
      prompt: "Which of these do two threads in the same process NOT share?",
      options: [
        {
          text: "The heap",
          explanation: "Heap memory is shared; any thread with a pointer can read or write an object.",
        },
        {
          text: "Open file descriptors",
          explanation: "File descriptors belong to the process. One thread can write to a socket another thread opened.",
        },
        {
          text: "Global variables",
          explanation: "Globals live in the shared address space; that is exactly why they need synchronization.",
        },
        {
          text: "The call stack",
          explanation: "Correct. Each thread has its own stack and register set so it can be executing a different function.",
        },
      ],
      answer: 3,
    },
    {
      id: "processes-and-threads-q2",
      type: "truefalse",
      conceptId: "context-switch-cost",
      prompt: "The main cost of a context switch is the few microseconds the kernel spends saving and restoring registers.",
      answer: false,
      explanation:
        "False. The direct cost is small; the larger cost is usually indirect — the incoming thread starts with caches and TLB full of another thread's data.",
    },
    {
      id: "processes-and-threads-q3",
      type: "scenario",
      conceptId: "context-switch-cost",
      prompt:
        "A 16-core host shows a run queue (`r` in `vmstat`) of about 120 and rising involuntary context switches. Latency is poor. What is the most likely cause?",
      options: [
        {
          text: "Far more CPU-bound threads are runnable than there are cores.",
          explanation: "Correct. Involuntary switches mean threads are being preempted while they still want CPU; the run queue confirms oversubscription.",
        },
        {
          text: "The service is waiting on slow disk I/O.",
          explanation: "Threads blocked on I/O are not runnable and cause *voluntary* switches, not involuntary ones.",
        },
        {
          text: "The time slice is too long.",
          explanation: "A shorter time slice would cause even more switches. The problem is the number of runnable threads.",
        },
        {
          text: "Lock contention between a few threads.",
          explanation: "Threads waiting on a lock block voluntarily and leave the run queue, so this would not produce a large run queue.",
        },
      ],
      answer: 0,
    },
    {
      id: "processes-and-threads-q4",
      type: "short",
      conceptId: "user-level-threads",
      prompt: "Why can a Go program run 100,000 goroutines when 100,000 OS threads would be impractical?",
      reference:
        "Goroutines are scheduled by the Go runtime onto a small number of OS threads, so switching between them happens in user space without a kernel transition. Each starts with a tiny, growable stack of a few KB instead of a large fixed reservation. OS threads each need kernel scheduling state and a full stack reservation.",
      keyPoints: [
        "Multiplexed onto few OS threads (M:N scheduling)",
        "Small growable stacks",
        "Cheap user-space switches",
      ],
    },
  ],

  takeaways: [
    "A process is an isolated address space plus resources; threads are scheduled execution contexts that share it.",
    "Threads communicate cheaply through shared memory, which is also why they need synchronization and why one crash kills all of them.",
    "A context switch saves and restores CPU state; its hidden cost is cold caches and TLB.",
    "Size CPU-bound thread pools near the core count; high involuntary switches and a long run queue mean oversubscription.",
    "Goroutines, virtual threads and async runtimes multiplex many tasks onto few OS threads.",
  ],
};
