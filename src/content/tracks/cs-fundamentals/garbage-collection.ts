import type { Lesson } from "../../types";

export const garbageCollection: Lesson = {
  id: "garbage-collection",
  title: "Garbage collection",
  summary:
    "How runtimes find and free unreachable memory — reference counting vs tracing, generational collection, and the pause and memory trade-offs in the JVM, Go, V8 and CPython.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "gc",
    "garbage collector",
    "reference counting",
    "tracing gc",
    "mark and sweep",
    "generational gc",
    "stop the world",
    "gc pause",
    "g1",
    "zgc",
    "gogc",
    "gomemlimit",
    "v8",
    "orinoco",
    "cpython",
    "memory leak",
  ],
  concepts: [
    {
      id: "gc-reference-counting",
      name: "Reference counting",
      summary: "Each object tracks how many references point to it and is freed the moment the count reaches zero; cycles need extra handling.",
    },
    {
      id: "gc-tracing-mark-sweep",
      name: "Tracing collection",
      summary: "Starting from roots, mark every reachable object; everything unmarked is garbage.",
    },
    {
      id: "gc-generational-hypothesis",
      name: "Generational collection",
      summary: "Most objects die young, so collecting a small young region often is cheaper than scanning the whole heap.",
    },
    {
      id: "gc-pause-throughput-tradeoff",
      name: "GC pauses and trade-offs",
      summary: "Collectors trade pause time, CPU throughput and memory overhead against each other.",
    },
  ],

  intro: `A **garbage collector** frees heap memory that the program can no longer reach, so you never call \`free\`. There are two basic strategies. **Reference counting** keeps a count on each object and frees it when the count hits zero — simple and immediate, but it cannot free cycles on its own. **Tracing** starts from *roots* (stack variables, globals, registers), follows every pointer, marks what it reaches, and reclaims everything else.

Most production runtimes trace, and most trace **generationally**: new objects go into a small young region that is collected often and cheaply, because most objects die young. The price of GC is paid in CPU time, extra memory headroom and sometimes **pauses** where application threads stop.`,

  why: `GC behaviour drives the tail latency and memory footprint of services written in Java, Go, JavaScript, Python and C#. Latency spikes that line up with GC, containers OOM-killed despite a "small" live heap, and memory that never drops after a traffic spike are all GC questions. Knowing what your runtime's collector does — and which one knob actually matters — turns these from mysteries into configuration changes.`,

  explanation: `### Reference counting

Every new reference increments a counter; every dropped reference decrements it. At zero, the object is freed immediately (and its children decremented in turn).

- **Pros:** memory is reclaimed promptly and deterministically; no global pause to find garbage.
- **Cons:** every pointer write touches a counter (costly, and must be atomic if shared between threads); a **cycle** (A → B → A) keeps both counts above zero forever.

**CPython** uses reference counting as its primary mechanism, plus a separate cycle collector that periodically traces container objects to find unreachable cycles. Swift and Objective-C (ARC) and Rust's \`Rc\`/\`Arc\` also use reference counting, but without a cycle collector — you break cycles with weak references.

### Tracing: mark and sweep (and friends)

1. **Mark:** from the roots, traverse the object graph and mark everything reachable.
2. **Sweep** (free unmarked objects in place) or **compact/copy** (move live objects together, so allocation becomes a pointer bump and fragmentation disappears).

Cycles are not a problem: an unreachable cycle is simply never marked. Modern collectors do most marking **concurrently** with the application, using write barriers to track pointer changes, and stop the world only briefly.

### Generational collection

\`\`\`mermaid
graph LR
  A["Allocation"] --> Y["Young gen (collected often)"]
  Y -->|"most objects die here"| F["Freed"]
  Y -->|"survives several GCs"| O["Old gen (collected rarely)"]
  O --> F
\`\`\`

The **generational hypothesis**: most objects die soon after allocation (request-scoped buffers, temporaries). Collecting only the young region touches mostly garbage, which is cheap with a copying collector — cost is proportional to *survivors*, not garbage. A write barrier remembers old-to-young pointers so the young collection need not scan the whole old generation.

### What the major runtimes do

| Runtime | Strategy | Notes |
| --- | --- | --- |
| **JVM (HotSpot)** | Generational tracing, several collectors | G1 is the default since JDK 9 (region-based, pause-time target, default 200 ms). ZGC and Shenandoah are concurrent and compacting with typically sub-millisecond to low-millisecond pauses; ZGC is generational since JDK 21. Parallel GC favours throughput. |
| **Go** | Concurrent tri-colour mark-sweep | **Not generational and not compacting.** Very short stop-the-world phases. Tuned with \`GOGC\` (default 100: next GC when heap grows 100% over live) and \`GOMEMLIMIT\` (Go 1.19+, a soft memory limit). |
| **V8 (Node.js, Chrome)** | Generational | Young generation uses a parallel copying *scavenger*; old generation uses mark-compact with concurrent and incremental marking. Old-space size limited by \`--max-old-space-size\`. |
| **CPython** | Reference counting + cycle collector | Most objects freed immediately; the cycle collector runs based on allocation thresholds and can be called with \`gc.collect()\`. |

### The trade-off

Every collector balances three things: **pause time** (latency), **throughput** (share of CPU spent on the application), and **memory overhead** (headroom beyond the live set). Low-pause concurrent collectors spend more CPU and usually need more headroom; throughput collectors allow longer pauses. Giving a tracing GC more memory almost always makes it run less often.`,

  deepDives: [
    {
      title: "Tri-colour marking and write barriers",
      body: `Concurrent collectors use the **tri-colour** abstraction: *white* objects are not yet seen, *grey* are reached but their children not yet scanned, *black* are fully scanned. Marking repeatedly takes a grey object, greys its white children, and blackens it. When no grey objects remain, white objects are garbage.

The danger with a concurrently running application (the *mutator*) is that it stores a pointer to a white object into a black one and removes the only other path to it — the collector would then free a live object. A **write barrier** is a small piece of code the compiler inserts on pointer writes during marking to prevent this, for example by greying the newly referenced object (Dijkstra-style) or the overwritten one (Yuasa-style). Go uses a hybrid of the two. This is why concurrent GC costs some application throughput even when it is not "running".`,
    },
  ],

  example: {
    title: "Reference counting vs a cycle in CPython",
    body: `\`\`\`python
import gc, weakref

class Node:
    pass

a, b = Node(), Node()
a.peer, b.peer = b, a        # a reference cycle
probe = weakref.ref(a)       # weak ref does not keep 'a' alive

del a, b
print(probe())               # <__main__.Node object at 0x...>
gc.collect()
print(probe())               # None
\`\`\`

After \`del\`, nothing outside the cycle references either node, but each still has a reference count of 1 (from the other), so refcounting alone cannot free them. They stay alive until the cycle collector runs — here forced with \`gc.collect()\`; in normal code it runs when allocation thresholds are crossed. A tracing collector would never mark them in the first place.

In Go, you can watch the tracing collector work:

\`\`\`bash
$ GODEBUG=gctrace=1 ./server
gc 14 @6.210s 3%: 0.042+4.1+0.031 ms clock, ... 412->418->205 MB, 420 MB goal, ... 8 P
\`\`\`

Here the two stop-the-world phases took ~0.04 and ~0.03 ms; concurrent marking took ~4 ms; the heap went from 412 MB at GC start to 205 MB live, and with \`GOGC=100\` the next goal is about twice the live heap.`,
  },

  scenario: {
    title: "Go service OOM-killed at half its memory limit",
    body: `A Go service ran in a container with a 1 GiB memory limit. Its live heap was about 550 MB, yet pods were OOM-killed several times a day under bursty load.

**What happened:** with the default \`GOGC=100\`, Go lets the heap grow to roughly twice the live set before the next collection — about 1.1 GB here, plus goroutine stacks and runtime overhead. Go had no idea about the container limit, so it planned to use more memory than the cgroup allowed.

**The fix:** set \`GOMEMLIMIT\` to around 85–90% of the container limit (e.g. \`GOMEMLIMIT=900MiB\`). The runtime now collects more aggressively as it approaches the limit while keeping \`GOGC\` behaviour when there is headroom. The team also cut a per-request 4 MB buffer allocation with a \`sync.Pool\`, which reduced the live heap and GC CPU. (A soft limit is not a cure for a genuine leak: if the live set itself approaches the limit, the GC will run constantly and the service will thrash.)`,
  },

  misconceptions: [
    {
      myth: "Garbage collection means you cannot have memory leaks.",
      reality:
        "A GC frees only unreachable objects. Unbounded caches, static collections and forgotten listeners keep objects reachable and leak just as in C.",
    },
    {
      myth: "Python is purely reference counted, so reference cycles leak.",
      reality:
        "CPython adds a cycle-detecting collector on top of reference counting. Cycles are freed, just not immediately.",
    },
    {
      myth: "Go's GC is generational like the JVM's.",
      reality:
        "Go uses a concurrent, non-generational, non-moving mark-sweep collector. It keeps pauses short by doing most work concurrently and leans on escape analysis to reduce heap allocation.",
    },
    {
      myth: "Calling `System.gc()` or `gc.collect()` regularly keeps memory healthy.",
      reality:
        "Forcing collections usually wastes CPU and can cause full pauses (on the JVM, typically a full GC). The runtime's heuristics are better unless you have measured a specific need.",
    },
  ],

  questions: [
    {
      id: "garbage-collection-q1",
      type: "mcq",
      conceptId: "gc-reference-counting",
      prompt: "What is the fundamental limitation of pure reference counting?",
      options: [
        {
          text: "It must stop all threads to find garbage.",
          explanation: "Reference counting frees objects incrementally as counts hit zero; it needs no global stop-the-world scan.",
        },
        {
          text: "It cannot reclaim objects that reference each other in a cycle.",
          explanation: "Correct. Each object in an unreachable cycle keeps the others' counts above zero, so none is ever freed without extra machinery.",
        },
        {
          text: "It cannot free objects until the program exits.",
          explanation: "The opposite: reference counting frees objects immediately when the last reference goes away.",
        },
        {
          text: "It only works for fixed-size objects.",
          explanation: "Reference counting is independent of object size; it only tracks how many references exist.",
        },
      ],
      answer: 1,
    },
    {
      id: "garbage-collection-q2",
      type: "truefalse",
      conceptId: "gc-generational-hypothesis",
      prompt: "In a copying young-generation collection, the cost is roughly proportional to the number of live objects, not the amount of garbage.",
      answer: true,
      explanation:
        "True. A copying collector only touches survivors; the rest of the region is reclaimed wholesale. Since most young objects are dead, this is cheap.",
    },
    {
      id: "garbage-collection-q3",
      type: "scenario",
      conceptId: "gc-pause-throughput-tradeoff",
      prompt:
        "A Java trading API on JDK 21 uses G1 with a 16 GB heap. p99 latency spikes to 150 ms during mixed collections. The team can afford extra CPU and memory. What is the most direct change?",
      options: [
        {
          text: "Switch to generational ZGC (`-XX:+UseZGC -XX:+ZGenerational`).",
          explanation:
            "Correct. ZGC does marking, relocation and compaction concurrently with typically sub-millisecond pauses, trading some throughput and headroom for latency. (On JDK 23+, generational mode is the default for ZGC.)",
        },
        {
          text: "Switch to Parallel GC to finish collections faster.",
          explanation: "Parallel GC optimises throughput with stop-the-world collections; pauses on a 16 GB heap would likely get longer.",
        },
        {
          text: "Call `System.gc()` every minute during quiet periods.",
          explanation: "That forces full collections, adding pauses rather than removing them, and traffic is not reliably quiet.",
        },
        {
          text: "Shrink the heap to 4 GB so there is less to collect.",
          explanation: "A smaller heap makes collections more frequent and raises the risk of full GCs or OOM; it does not address pause length.",
        },
      ],
      answer: 0,
    },
    {
      id: "garbage-collection-q4",
      type: "short",
      conceptId: "gc-tracing-mark-sweep",
      prompt: "Explain how a tracing collector decides which objects are garbage, and why cycles are not a problem for it.",
      reference:
        "It starts from roots such as stack slots, registers and globals and follows every reference, marking each reachable object. Anything not marked when traversal finishes is unreachable and can be freed. An unreachable cycle is never reached from a root, so it is never marked and gets collected like any other garbage.",
      keyPoints: [
        "Starts from roots",
        "Marks everything reachable",
        "Unmarked objects are garbage",
        "Reachability, not reference counts, decides liveness",
      ],
    },
  ],

  takeaways: [
    "Reference counting frees objects immediately but needs extra help for cycles; tracing collectors handle cycles naturally.",
    "Generational GC exploits the fact that most objects die young: collect the young region often and cheaply.",
    "The JVM and V8 collect generationally, CPython relies mainly on reference counting, and Go's collector is concurrent but non-generational.",
    "Every collector trades pause time, throughput and memory headroom; more headroom means fewer collections.",
    "GC prevents dangling pointers, not leaks: reachable-but-unused objects are never freed.",
  ],
};
