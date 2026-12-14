import type { Lesson } from "../../types";

export const systemCalls: Lesson = {
  id: "system-calls",
  title: "System calls",
  summary:
    "The controlled doorway from user code into the kernel: how user and kernel mode differ, what a syscall costs, and how to watch them with strace.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "syscall",
    "system call",
    "user mode",
    "kernel mode",
    "ring 0",
    "privilege level",
    "strace",
    "vdso",
    "libc",
    "read",
    "write",
    "open",
    "io_uring",
    "buffering",
    "perf trace",
  ],
  concepts: [
    {
      id: "user-kernel-mode",
      name: "User mode vs kernel mode",
      summary: "The CPU runs applications with restricted privileges and only the kernel with full access to hardware and memory.",
    },
    {
      id: "syscall-mechanism",
      name: "System call mechanism",
      summary: "A special instruction switches the CPU into kernel mode at a fixed entry point, where the kernel dispatches on a syscall number.",
    },
    {
      id: "syscall-cost",
      name: "System call cost",
      summary: "Each syscall costs on the order of a hundred nanoseconds to a microsecond of overhead, so batching and buffering matter.",
    },
  ],

  intro: `Applications run in **user mode**: the CPU will not let them touch hardware, other processes' memory or kernel data. Anything that needs those privileges — opening a file, sending a packet, allocating pages, creating a thread, reading the clock in some cases — must ask the kernel through a **system call**.

A system call is a deliberate, controlled switch into **kernel mode**. On Linux x86-64 the program puts a syscall number in \`rax\` and arguments in registers, then executes the \`syscall\` instruction; the CPU jumps to the kernel's entry point, the kernel does the work and returns a result (or a negative error code, which libc turns into \`-1\` and \`errno\`). You rarely invoke syscalls directly — \`fopen\`, \`os.ReadFile\` and \`fs.readFile\` all call them for you.`,

  why: `System calls are where your program meets the OS, so they are where many performance and debugging questions are answered. "Why is this slow?" is often "it makes a million tiny \`write\` calls". "Why does it hang?" is often "it is blocked in \`futex\` or \`connect\`". \`strace\` and its relatives let you watch every interaction a black-box process has with the kernel — files opened, sockets connected, errors returned — without source code or a debugger.`,

  explanation: `### Two privilege levels

x86-64 has four rings; mainstream OSes use two: **ring 3** (user) and **ring 0** (kernel). ARM has equivalent exception levels (EL0 for user, EL1 for kernel). In user mode, privileged instructions fault, and page-table permissions hide kernel memory. This boundary is what makes process isolation enforceable.

### What happens during a syscall

\`\`\`mermaid
sequenceDiagram
  participant App as Application
  participant Libc as libc wrapper
  participant K as Kernel
  App->>Libc: read(fd, buf, 4096)
  Libc->>K: syscall instruction (rax = 0)
  K->>K: validate args, copy data to buf
  K-->>Libc: return bytes read or -errno
  Libc-->>App: n, or -1 and set errno
\`\`\`

1. The wrapper loads the syscall number (e.g. \`read\` is 0, \`write\` is 1 on x86-64 Linux) and arguments into registers.
2. \`syscall\` switches to ring 0 and jumps to the kernel entry point; the kernel saves user registers and switches to a kernel stack.
3. The kernel validates arguments — it must never trust user pointers — and performs the operation, possibly **blocking** the thread (e.g. waiting for disk or network data).
4. It returns to user mode with the result.

A syscall is not a context switch: the same thread keeps running, just in kernel mode. It *becomes* one if the call blocks and the scheduler runs another thread.

### Common syscalls

| Area | Examples |
| --- | --- |
| Files | \`openat\`, \`read\`, \`write\`, \`close\`, \`fsync\`, \`stat\` |
| Memory | \`mmap\`, \`munmap\`, \`brk\`, \`mprotect\` |
| Processes and threads | \`clone\`, \`execve\`, \`wait4\`, \`exit_group\` |
| Networking | \`socket\`, \`connect\`, \`accept4\`, \`sendto\`, \`recvfrom\` |
| Waiting | \`epoll_wait\`, \`futex\`, \`nanosleep\` |

### What a syscall costs

The bare round trip on modern x86-64 Linux is roughly 100 ns to several hundred ns, depending on the CPU and on side-channel mitigations (KPTI and others added noticeable overhead after 2018). Real syscalls also do work — copying data, taking locks — and may pollute caches. That is small per call and large in aggregate:

- Writing 1 million 50-byte lines with one \`write\` each costs a million kernel transitions; buffering them into 64 KB chunks costs fewer than a thousand.
- Some frequent calls avoid the kernel entirely: \`clock_gettime\` and \`gettimeofday\` are usually served from the **vDSO**, a kernel-provided page mapped into every process.
- Batching interfaces reduce transitions further: \`readv\`/\`writev\`, \`sendmmsg\`, \`epoll\` and \`io_uring\`, which submits and completes I/O through shared ring buffers.`,

  deepDives: [
    {
      title: "Tracing syscalls safely in production",
      body: `\`strace\` uses \`ptrace\`, which stops the traced process on every syscall entry and exit to let strace inspect it. That can slow a syscall-heavy process dramatically — often by an order of magnitude or more — so attaching \`strace -p\` to a busy production process can cause an incident of its own.

Lower-overhead alternatives on Linux:

- \`perf trace\` — similar output, using kernel tracepoints instead of ptrace.
- **eBPF** tools: \`bpftrace -e 'tracepoint:raw_syscalls:sys_enter { @[comm] = count(); }'\` counts syscalls by process with low overhead; the bcc tools (\`opensnoop\`, \`execsnoop\`, \`syscount\`) answer common questions directly.

On macOS the rough equivalent is \`dtruss\` (DTrace-based, restricted by System Integrity Protection).`,
    },
  ],

  example: {
    title: "Watching a program with strace",
    body: `What does \`cat\` actually do? (Linux; output trimmed.)

\`\`\`bash
$ strace -e trace=openat,read,write,close cat hello.txt
openat(AT_FDCWD, "/etc/ld.so.cache", O_RDONLY|O_CLOEXEC) = 3
...
openat(AT_FDCWD, "hello.txt", O_RDONLY) = 3
read(3, "hello\\n", 131072)              = 6
write(1, "hello\\n", 6)                  = 6
read(3, "", 131072)                     = 0
close(3)                                = 0
\`\`\`

The dynamic loader opens shared libraries first; then \`cat\` opens the file (descriptor 3), reads up to 128 KB, writes to stdout (descriptor 1), and stops when \`read\` returns 0 (end of file).

For a summary of where time goes, use \`-c\`, and \`-f\` to follow threads and child processes:

\`\`\`bash
$ strace -c -f -p 4210        # attach, Ctrl-C after a few seconds
% time     seconds  usecs/call     calls    errors syscall
------ ----------- ----------- --------- --------- ----------------
 71.30    0.412000          41     10021           write
 18.02    0.104100          52      2003           epoll_wait
  6.11    0.035300          17      2050       512 futex
...
\`\`\`

Failed calls show the error too, which quickly answers "which config file is it actually reading?": \`openat(AT_FDCWD, "/etc/app/config.yaml", O_RDONLY) = -1 ENOENT (No such file or directory)\`.`,
  },

  scenario: {
    title: "An export job dominated by system time",
    body: `A nightly CSV export of 20 million rows took 40 minutes. \`top\` showed the process at 100% CPU, but mostly **system** time (\`sy\`), not user time.

**Investigation:** \`strace -c -p <pid>\` for ten seconds showed hundreds of thousands of \`write\` calls per second, each around 60 bytes — one per row. The code wrapped the file in a raw, unbuffered writer:

\`\`\`go
f, _ := os.Create("export.csv")
for rows.Next() {
    fmt.Fprintf(f, "%d,%s,%d\\n", id, name, cents) // one syscall per row
}
\`\`\`

**The fix:** wrap the file in a buffered writer so rows accumulate in user space and reach the kernel in large chunks:

\`\`\`go
w := bufio.NewWriterSize(f, 256*1024)
defer w.Flush()
\`\`\`

Syscalls dropped from 20 million to under 10,000 and the export finished in a few minutes, now limited by the database query. The same bug appears as unbuffered logging, \`print\` in tight loops writing to a pipe, and reading files one byte at a time. (Python's built-in \`open\` and Java's \`BufferedWriter\` buffer by default; raw \`os.write\`, \`FileOutputStream\` and Go's \`os.File\` do not.)`,
  },

  misconceptions: [
    {
      myth: "A system call is a context switch.",
      reality:
        "It is a mode switch: the same thread enters kernel mode and returns. It only leads to a context switch if the call blocks and the scheduler picks another thread.",
    },
    {
      myth: "Library functions like `printf` or `fwrite` make one system call each.",
      reality:
        "stdio and similar libraries buffer in user space and call `write` only when the buffer fills, on newline for terminals, or on flush.",
    },
    {
      myth: "`strace` is a harmless, low-overhead way to inspect production processes.",
      reality:
        "Its `ptrace` mechanism stops the process on every syscall and can slow it drastically. Prefer `perf trace` or eBPF tools on busy hosts.",
    },
  ],

  questions: [
    {
      id: "system-calls-q1",
      type: "mcq",
      conceptId: "user-kernel-mode",
      prompt: "Why can't a user-mode program simply read the disk controller's registers directly?",
      options: [
        {
          text: "The CPU blocks privileged operations in user mode and the kernel does not map device memory into the process.",
          explanation: "Correct. Privilege levels plus page-table permissions enforce that only the kernel touches hardware; user code must request it via syscalls.",
        },
        {
          text: "Disk controllers only respond to requests over the network stack.",
          explanation: "Local storage is attached via buses like PCIe; the restriction is about privilege, not protocol.",
        },
        {
          text: "The C standard library forbids hardware access.",
          explanation: "The restriction is enforced by the CPU and the kernel, not by a library a program could bypass.",
        },
        {
          text: "Hardware registers are only readable during boot.",
          explanation: "Device registers are used continuously by drivers in the kernel at runtime.",
        },
      ],
      answer: 0,
    },
    {
      id: "system-calls-q2",
      type: "truefalse",
      conceptId: "syscall-cost",
      prompt: "On Linux, calling `clock_gettime` usually does not enter the kernel at all.",
      answer: true,
      explanation:
        "True. It is normally served by the vDSO, a kernel-provided code and data page mapped into each process, so the clock can be read without a mode switch.",
    },
    {
      id: "system-calls-q3",
      type: "scenario",
      conceptId: "syscall-cost",
      prompt:
        "A log-shipping process shows 85% system CPU. `strace -c` reports millions of `write` calls averaging 120 bytes. What is the most effective fix?",
      options: [
        {
          text: "Move the log files to a faster SSD.",
          explanation: "These writes mostly land in the page cache; the cost is the per-call kernel transition, not the device.",
        },
        {
          text: "Buffer output in user space and write in large chunks.",
          explanation: "Correct. Fewer, larger writes amortise the fixed per-syscall overhead and cut system time dramatically.",
        },
        {
          text: "Call `fsync` after every write to keep the kernel's queue short.",
          explanation: "`fsync` forces data to the device and makes each write much more expensive.",
        },
        {
          text: "Run the process with a higher scheduling priority.",
          explanation: "Priority changes who gets the CPU, not how much work each write costs.",
        },
      ],
      answer: 1,
    },
    {
      id: "system-calls-q4",
      type: "short",
      conceptId: "syscall-mechanism",
      prompt: "Describe what happens, step by step, when a Linux x86-64 program calls `read(fd, buf, n)`.",
      reference:
        "The libc wrapper puts the syscall number for `read` in `rax` and the arguments in registers, then executes the `syscall` instruction, which switches the CPU to kernel mode at a fixed entry point. The kernel validates the file descriptor and buffer, copies available data into the user buffer (blocking the thread if none is ready), and returns the byte count or a negative error. The wrapper returns that count, or `-1` with `errno` set.",
      keyPoints: [
        "Syscall number and args in registers",
        "`syscall` instruction switches to kernel mode",
        "Kernel validates arguments and may block",
        "Result or errno returned to user mode",
      ],
    },
  ],

  takeaways: [
    "User code runs with restricted privileges; system calls are the controlled way to ask the kernel to act on its behalf.",
    "A syscall is a mode switch, not a context switch, but it costs roughly hundreds of nanoseconds plus the work done.",
    "Buffer and batch I/O: many tiny `read`/`write` calls show up as high system CPU.",
    "Use `strace -c` for a quick profile, `strace -e` to see specific calls and errors, and `perf trace` or eBPF on busy production hosts.",
  ],
};
