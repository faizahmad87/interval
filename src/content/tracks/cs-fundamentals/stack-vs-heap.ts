import type { Lesson } from "../../types";

export const stackVsHeap: Lesson = {
  id: "stack-vs-heap",
  title: "Stack vs heap",
  summary:
    "Two ways a program gets memory: cheap, automatic, per-thread stack frames, and flexible, longer-lived heap allocations that someone has to free.",
  minutes: 5,
  level: "foundation",
  tags: [
    "stack",
    "heap",
    "stack frame",
    "call stack",
    "stack overflow",
    "malloc",
    "free",
    "allocation",
    "escape analysis",
    "memory leak",
    "fragmentation",
    "Xss",
    "ulimit",
  ],
  concepts: [
    {
      id: "call-stack-frames",
      name: "Call stack and frames",
      summary: "Each function call pushes a frame holding its locals and return address; returning pops it.",
    },
    {
      id: "heap-allocation",
      name: "Heap allocation",
      summary: "Memory requested at runtime whose lifetime is not tied to a function call, freed manually or by a garbage collector.",
    },
    {
      id: "stack-escape-analysis",
      name: "Escape analysis",
      summary: "A compiler analysis that keeps values on the stack when it can prove they do not outlive their function.",
    },
  ],

  intro: `Every thread has a **stack**: a contiguous block of memory used for function calls. Calling a function pushes a **frame** with its arguments, local variables and return address; returning pops it. Allocation is just moving the stack pointer, so it is nearly free — but the memory disappears the moment the function returns, and the stack is small and fixed in size.

The **heap** is a large pool shared by all threads, used for data whose size or lifetime isn't known at compile time — objects returned from functions, growing collections, anything shared. Heap allocation is slower, and the memory lives until it is explicitly freed (C, C++, Rust's ownership) or a **garbage collector** reclaims it (Java, Go, JavaScript, Python, C#).`,

  why: `This split explains a surprising number of production issues: \`StackOverflowError\` from deep recursion on user-controlled input, memory growth from leaked heap objects, GC pressure from millions of short-lived allocations, and the memory footprint of thousands of threads. In Go, Java and C#, knowing whether a value escapes to the heap is often the difference between a hot path that allocates nothing and one that keeps the GC busy.`,

  explanation: `### The stack

\`\`\`text
high addresses
┌─────────────────────┐
│ main() frame        │
├─────────────────────┤
│ handle() frame      │  locals, saved registers, return address
├─────────────────────┤
│ parse() frame       │  ← stack pointer (grows downward on x86-64)
└─────────────────────┘
low addresses
\`\`\`

- **Allocation is a pointer bump.** Entering a function subtracts the frame size from the stack pointer; returning adds it back. No bookkeeping, no fragmentation.
- **Lifetime is strictly LIFO.** A local dies when its function returns. Returning a pointer to a stack local is a classic C bug (a dangling pointer).
- **Size is limited and per-thread.** On Linux the main thread's stack is typically 8 MB (\`ulimit -s\`); JVM threads default to about 1 MB on 64-bit Linux (\`-Xss\`); Go goroutines start at a few KB and grow dynamically. Exceeding the limit is a **stack overflow**, which crashes the thread or process.
- **Very cache-friendly.** The top of the stack is almost always hot in L1.

### The heap

- **Flexible lifetime and size.** Allocate a 2 GB buffer, return it, share it between threads.
- **Allocation costs more.** An allocator (glibc \`malloc\`, jemalloc, tcmalloc, or a GC runtime's allocator) must find a free block, often via per-thread caches and size classes. GC runtimes make allocation cheap (often a pointer bump in a thread-local buffer) but pay later in collection work.
- **Someone must free it.** Manual management risks leaks, double frees and use-after-free; GC removes those bugs but adds CPU overhead and pauses.
- **Fragmentation.** Long-running processes can end up with free memory in pieces too small to reuse, so resident memory stays high.

### What goes where

| | Stack | Heap |
| --- | --- | --- |
| Lifetime | Until function returns | Until freed / collected |
| Allocation cost | Pointer bump | Allocator search or GC bump + later collection |
| Size limit | Small (KBs–MBs per thread) | Bounded by RAM / address space |
| Shared between threads | No (each thread has its own) | Yes |
| Typical failure | Stack overflow | Leak, fragmentation, OOM, GC pauses |

Language rules differ. In Java, primitives and references live in frames, but objects created with \`new\` are on the heap (the JIT may eliminate some allocations via escape analysis). In C#, \`struct\` locals live on the stack while \`class\` instances are on the heap. In Go and Rust, the compiler decides: Go moves values to the heap if they **escape**; Rust puts values on the stack unless you use \`Box\`, \`Vec\` and similar types.`,

  deepDives: [
    {
      title: "Why thousands of threads cost memory — and goroutines don't",
      body: `A native thread reserves its whole stack size as *virtual* address space up front (e.g. 8 MB by default for glibc pthreads on Linux, ~1 MB for JVM threads). Physical memory is only committed for pages actually touched, so idle threads cost less RSS than the reservation suggests, but each still needs kernel structures, guard pages and at least a few touched pages.

Go goroutines instead start with a tiny stack (currently 2 KB minimum) and the runtime grows it by copying to a larger block when a function prologue detects it would overflow. That is why a Go server can run hundreds of thousands of goroutines. Java 21's **virtual threads** use a similar idea: their stacks are stored as heap objects and mounted onto a small pool of carrier OS threads.`,
    },
  ],

  example: {
    title: "Asking Go's compiler what escapes",
    body: `\`\`\`go
package main

type Point struct{ X, Y int }

func sum(p Point) int { return p.X + p.Y }

func newPoint() *Point {
    p := Point{1, 2}
    return &p // outlives the function
}

func main() {
    a := Point{3, 4}
    _ = sum(a)
    b := newPoint()
    _ = b
}
\`\`\`

\`\`\`bash
$ go build -gcflags=-m main.go
./main.go:5:6: can inline sum
./main.go:7:6: can inline newPoint
./main.go:8:2: moved to heap: p
...
\`\`\`

(Exact lines vary by Go version, and inlining can change the result.) \`a\` stays on the stack because nothing keeps a reference to it after \`main\` uses it. \`p\` in \`newPoint\` is **moved to heap** because a pointer to it is returned. In hot paths, \`-gcflags=-m\` plus the \`allocs/op\` column from \`go test -bench . -benchmem\` tell you whether a change removed an allocation.`,
  },

  scenario: {
    title: "A crash from one malicious request",
    body: `An internal API accepted JSON-like filter expressions and parsed them with a recursive-descent parser running on JVM request threads (default ~1 MB stacks). A client sent a payload with about 50,000 nested parentheses. The request thread threw \`StackOverflowError\`; worse, a retry loop resent the same payload and kept workers failing.

**What happened:** each nesting level added a parser frame of a few hundred bytes. Stack depth was controlled by the input, so an attacker or a buggy client could exhaust it.

**The fix:** enforce a maximum nesting depth (e.g. 64) and reject deeper input with a 400 error before recursion gets deep. Many JSON libraries have a configurable depth limit for exactly this reason — Jackson added a default nesting limit in 2.15. Raising \`-Xss\` would only have moved the threshold and multiplied memory reserved per thread.`,
  },

  misconceptions: [
    {
      myth: "The stack is faster because it lives in a faster kind of memory.",
      reality:
        "Stack and heap are both ordinary RAM. The stack is fast because allocation is a pointer bump and its top is almost always in cache.",
    },
    {
      myth: "In Go, `new` or `&T{}` always allocates on the heap.",
      reality:
        "The compiler decides by escape analysis. A pointer that never leaves the function can stay on the stack, and a plain local can move to the heap if it escapes.",
    },
    {
      myth: "Garbage-collected languages cannot leak memory.",
      reality:
        "A GC frees only unreachable objects. Anything still referenced — a growing cache, a forgotten listener, a static map — leaks just as surely.",
    },
  ],

  questions: [
    {
      id: "stack-vs-heap-q1",
      type: "mcq",
      conceptId: "call-stack-frames",
      prompt: "Why is allocating a local variable on the stack so cheap?",
      options: [
        {
          text: "The stack lives in the CPU's L1 cache rather than RAM.",
          explanation: "The stack is in normal RAM. Its top tends to be cached, but that is a consequence of use, not a separate memory type.",
        },
        {
          text: "Allocating a frame is just adjusting the stack pointer, with no search for free space.",
          explanation: "Correct. LIFO lifetime means the next free byte is always at the top, so allocation and release are arithmetic on one register.",
        },
        {
          text: "The operating system preallocates every variable at program start.",
          explanation: "The OS only reserves the stack region; frames are created and destroyed by the program as calls happen.",
        },
        {
          text: "Stack variables are never written back to memory.",
          explanation: "Some locals live only in registers, but most frames are real memory that is read and written normally.",
        },
      ],
      answer: 1,
    },
    {
      id: "stack-vs-heap-q2",
      type: "truefalse",
      conceptId: "heap-allocation",
      prompt: "Each thread has its own stack, but all threads in a process share one heap.",
      answer: true,
      explanation:
        "True. That is why stack data is thread-private by default and heap data needs synchronization when shared. (Allocators often keep per-thread caches, but the heap address space is shared.)",
    },
    {
      id: "stack-vs-heap-q3",
      type: "scenario",
      conceptId: "stack-escape-analysis",
      prompt:
        "A Go benchmark shows `3 allocs/op` in a hot function. `-gcflags=-m` reports `moved to heap: buf` for a local `buf [512]byte` that is passed as `buf[:]` to an `io.Writer`. Why does it escape?",
      options: [
        {
          text: "Arrays larger than 256 bytes always go on the heap.",
          explanation: "There is a size threshold for very large values, but 512 bytes is small. The cause here is the interface call.",
        },
        {
          text: "The slice is passed through an interface method, so the compiler cannot prove the callee doesn't retain it.",
          explanation:
            "Correct. Calls through an interface are dynamic; the compiler must assume the implementation might store the slice, so the backing array escapes.",
        },
        {
          text: "Slices are always heap-allocated in Go.",
          explanation: "Slice headers and backing arrays can live on the stack when they do not escape.",
        },
      ],
      answer: 1,
    },
    {
      id: "stack-vs-heap-q4",
      type: "short",
      conceptId: "call-stack-frames",
      prompt: "Why is raising the thread stack size (for example `-Xss`) a poor fix for stack overflows caused by deeply nested user input?",
      reference:
        "The input still controls recursion depth, so a deeper payload will overflow the larger stack too. A bigger stack also raises the memory reserved by every thread. The robust fix is to cap nesting depth or convert the recursion to an explicit heap-allocated stack.",
      keyPoints: [
        "Input-controlled depth is unbounded",
        "Larger stacks cost memory per thread",
        "Limit depth or use iteration with an explicit stack",
      ],
    },
  ],

  takeaways: [
    "The stack holds per-call frames: allocation is a pointer bump and lifetime ends when the function returns.",
    "The heap holds data with dynamic size or lifetime, shared across threads, and must be freed manually or by a GC.",
    "Stack space is small and per-thread; never let untrusted input control recursion depth.",
    "In Go, Java and C#, escape analysis can keep values off the heap — check with tools such as `go build -gcflags=-m`.",
  ],
};
