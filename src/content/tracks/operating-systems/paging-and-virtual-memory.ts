import type { Lesson } from "../../types";

export const pagingAndVirtualMemory: Lesson = {
  id: "paging-and-virtual-memory",
  title: "Paging and virtual memory",
  summary:
    "How every process gets its own address space: pages, page tables, the TLB, and what really happens on a page fault.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "virtual memory",
    "paging",
    "page table",
    "tlb",
    "translation lookaside buffer",
    "page fault",
    "minor fault",
    "major fault",
    "mmu",
    "huge pages",
    "swap",
    "rss",
    "vsz",
    "overcommit",
    "oom killer",
    "mmap",
    "segmentation",
  ],
  concepts: [
    {
      id: "virtual-address-space",
      name: "Virtual address space",
      summary: "Each process sees its own private range of addresses, which the MMU maps to physical memory one page at a time.",
    },
    {
      id: "page-table-and-tlb",
      name: "Page tables and the TLB",
      summary: "Page tables hold virtual-to-physical mappings; the TLB caches recent translations so most accesses skip the table walk.",
    },
    {
      id: "page-fault-types",
      name: "Page faults",
      summary: "A trap to the kernel when a page is not mapped: minor faults are fixed in memory, major faults need disk I/O, invalid ones become segfaults.",
    },
  ],

  intro: `Programs never use physical RAM addresses. Each process gets its own **virtual address space**, and the CPU's memory management unit (**MMU**) translates every virtual address to a physical one using **page tables** maintained by the kernel. Memory is managed in fixed-size **pages** — 4 KiB by default on x86-64 Linux — so any virtual page can map to any physical frame, or to nothing at all yet.

This indirection gives you isolation (one process cannot even name another's memory), lazy allocation (pages get physical memory only when first touched), shared libraries and copy-on-write \`fork\`, memory-mapped files, and swap. When a translation is missing, the CPU raises a **page fault** and the kernel decides what to do.`,

  why: `Virtual memory explains numbers you see every day: why \`VSZ\` is huge while \`RSS\` is small, why a container is OOM-killed even though \`malloc\` never failed, why the first request after a deploy is slow, and why latency explodes when a host starts swapping. It also underpins performance features — huge pages for large heaps, \`mmap\` for databases and search engines — and the reason a context switch between processes costs more than between threads.`,

  explanation: `### Pages and frames

Virtual memory is divided into **pages**; physical memory into equal-size **frames**. A virtual address splits into a page number and an offset within the page. With 4 KiB pages, the low 12 bits are the offset and the rest identifies the page. The kernel only needs to track mappings per page, not per byte.

### Page tables

x86-64 Linux uses a **four-level** page table (five-level on CPUs and kernels that support 57-bit addresses). Each level indexes a table with 512 entries, and the final entry holds the physical frame number plus permission bits: present, writable, user-accessible, no-execute, accessed, dirty. A multi-level tree is used because most of a 256 TiB address space is empty, and empty subtrees need no tables.

Each process has its own page-table root; switching processes loads a new root into the \`CR3\` register. Threads of one process share it.

### The TLB

Walking four levels of tables for every memory access would be ruinous, so the CPU caches recent translations in the **TLB** (translation lookaside buffer). A TLB hit adds essentially no latency. A miss triggers a hardware page walk — several dependent memory reads, cheap if the table entries are in cache and expensive if not.

TLBs are small: on the order of tens of entries at L1 and one to a few thousand in the second level. With 4 KiB pages, ~1,500 entries cover only about 6 MB. **Huge pages** (2 MiB or 1 GiB on x86-64) let one entry cover far more memory, which is why databases and JVMs with large heaps often use them.

\`\`\`mermaid
graph TD
  V["CPU issues virtual address"] --> T{"TLB hit?"}
  T -->|"yes"| P["Physical address"]
  T -->|"no"| W["Hardware page-table walk"]
  W --> Q{"Entry present?"}
  Q -->|"yes"| U["Fill TLB"] --> P
  Q -->|"no"| F["Page fault: trap to kernel"]
  F --> K["Kernel maps page or sends SIGSEGV"]
  K --> V
\`\`\`

### Page faults

| Kind | Cause | Cost |
| --- | --- | --- |
| **Minor** (soft) | Page is in RAM or can be created without I/O: first touch of fresh memory (zero-fill), a shared library page already cached, a copy-on-write copy | Roughly a microsecond or less |
| **Major** (hard) | Data must be read from disk: swapped-out page, \`mmap\`ed file not in the page cache | Tens of µs on NVMe to milliseconds on spinning disk |
| **Invalid** | Address not mapped at all, or access violates permissions | Process receives \`SIGSEGV\` |

Linux allocates lazily: \`malloc\` of 1 GB reserves address space, but physical frames are assigned on first write, one minor fault at a time. By default Linux also **overcommits** — it allows more virtual memory than RAM plus swap can back — so running out of memory surfaces later, as the OOM killer or a container's cgroup limit killing the process, not as a \`malloc\` failure.

### VSZ vs RSS

- **VSZ** (virtual size): all mapped address space, including reserved-but-untouched heap, thread stacks and mapped files.
- **RSS** (resident set size): pages currently in physical RAM, including shared library pages counted in every process that maps them.

A Go or Java process with a VSZ of tens of GB and an RSS of 500 MB is normal.

### Segmentation

Older x86 designs also translated addresses through **segments** (base + limit per code/data/stack segment). In 64-bit mode segmentation is largely disabled — segment bases are zero except for \`FS\`/\`GS\`, which are used for thread-local storage — and paging does all the real work.`,

  deepDives: [
    {
      title: "Huge pages: explicit vs transparent",
      body: `Linux offers two mechanisms:

- **Explicit huge pages (hugetlbfs):** reserved up front via \`vm.nr_hugepages\`; applications opt in (e.g. PostgreSQL \`huge_pages = on\`, JVM \`-XX:+UseLargePages\`). Predictable, but the memory is set aside whether used or not.
- **Transparent Huge Pages (THP):** the kernel automatically backs suitable anonymous memory with 2 MiB pages and has a background thread (\`khugepaged\`) that merges small pages. Controlled by \`/sys/kernel/mm/transparent_hugepage/enabled\` (\`always\`, \`madvise\`, \`never\`).

THP can cut TLB misses substantially for large heaps, but in \`always\` mode compaction and defragmentation can cause latency stalls and memory bloat. Several databases — Redis and MongoDB historically, among others — have recommended \`never\` or \`madvise\`. Treat THP as a per-workload setting to benchmark, not a universal win.`,
    },
  ],

  example: {
    title: "Counting page faults",
    body: `GNU \`time\` (not the shell built-in) reports faults for a command:

\`\`\`bash
$ /usr/bin/time -v python3 -c "x = bytearray(500 * 1024 * 1024)"
  ...
  Maximum resident set size (kbytes): 521400
  Major (requiring I/O) page faults: 0
  Minor (reclaiming a frame) page faults: 128850
  ...
\`\`\`

Allocating and zeroing 500 MiB touched about 128,000 4 KiB pages; each first touch was a minor fault (500 MiB / 4 KiB = 128,000, plus the interpreter's own). No disk I/O was needed. Exact counts vary with the allocator, Python version and whether THP backs the region with 2 MiB pages.

For a running process:

\`\`\`bash
$ ps -o pid,min_flt,maj_flt,rss,vsz,cmd -p 4210
  PID  MINFL  MAJFL   RSS     VSZ CMD
 4210 912345     12 812340 24812004 java -Xmx2g ...
\`\`\`

A steadily rising \`MAJFL\` count on a service is a red flag: it is waiting on disk for memory it expected to be in RAM. System-wide, watch \`majflt/s\` in \`sar -B 1\` and \`si\`/\`so\` (swap in/out) in \`vmstat 1\`.`,
  },

  scenario: {
    title: "p99 latency spikes on a search node",
    body: `A search service memory-maps its index files (as Lucene-based systems such as Elasticsearch do). After the index grew from 40 GB to 70 GB on 64 GB hosts, p99 query latency jumped from 30 ms to over 400 ms during peak, with CPU mostly idle.

**Investigation:** \`sar -B\` showed thousands of major faults per second at peak. The JVM heap was set to 32 GB, leaving roughly 30 GB for the page cache to hold a 70 GB index. Queries touching cold parts of the index page-faulted and waited on SSD reads; reclaim then evicted other hot pages, causing more faults.

**What happened:** the working set no longer fit in RAM, so virtual memory silently turned memory reads into disk reads.

**The fix:** reduce the JVM heap to 16 GB (GC logs showed it never needed more), giving the page cache ~46 GB, and split the index across more nodes so each node's hot set fits in memory. Major faults dropped to near zero and p99 returned to ~35 ms. The team added an alert on major faults per second alongside heap usage.`,
  },

  misconceptions: [
    {
      myth: "A process with a large VSZ is using that much memory.",
      reality:
        "VSZ counts reserved address space, much of which has no physical pages. RSS (and better, PSS or cgroup memory usage) reflects actual RAM use.",
    },
    {
      myth: "If `malloc` succeeds, the memory is guaranteed to be available.",
      reality:
        "Linux overcommits by default and assigns frames on first touch. A process can later be OOM-killed when it actually uses memory it was promised.",
    },
    {
      myth: "Every page fault means the system is reading from disk.",
      reality:
        "Most page faults are minor: first-touch zero pages, copy-on-write copies or pages already in the page cache. Only major faults require I/O.",
    },
  ],

  questions: [
    {
      id: "paging-and-virtual-memory-q1",
      type: "mcq",
      conceptId: "page-table-and-tlb",
      prompt: "What does the TLB cache?",
      options: [
        {
          text: "Recently used data bytes from main memory",
          explanation: "That is the job of the L1/L2/L3 data caches. The TLB stores address translations, not data.",
        },
        {
          text: "Pages that have been swapped out to disk",
          explanation: "Swapped pages live on the swap device; the TLB only holds translations for resident pages.",
        },
        {
          text: "Recent virtual-to-physical page translations",
          explanation: "Correct. A TLB hit avoids walking the multi-level page table for that page.",
        },
        {
          text: "The kernel's list of free physical frames",
          explanation: "The kernel keeps free-frame lists in ordinary memory; the TLB is a CPU translation cache.",
        },
      ],
      answer: 2,
    },
    {
      id: "paging-and-virtual-memory-q2",
      type: "truefalse",
      conceptId: "page-fault-types",
      prompt: "Writing to a freshly `malloc`ed 1 GB buffer on Linux usually causes many minor page faults, but no major ones.",
      answer: true,
      explanation:
        "True. Physical frames are assigned on first touch, so each new page triggers a minor fault to map a zeroed frame. No disk I/O is needed unless the system is swapping.",
    },
    {
      id: "paging-and-virtual-memory-q3",
      type: "scenario",
      conceptId: "page-fault-types",
      prompt:
        "A database host shows low CPU, rising p99 latency, and `vmstat` reports steady non-zero `si`/`so` values. What is the most likely explanation?",
      options: [
        {
          text: "The CPU's TLB is too small for the workload.",
          explanation: "TLB misses cost CPU cycles, not swap traffic. `si`/`so` measure swap-in and swap-out.",
        },
        {
          text: "The working set exceeds RAM, so pages are swapped and major faults stall requests.",
          explanation: "Correct. Swap traffic means memory pressure; each access to a swapped-out page is a major fault waiting on disk.",
        },
        {
          text: "Too many minor page faults from new allocations.",
          explanation: "Minor faults are handled in memory and don't show up as swap traffic.",
        },
        {
          text: "The application has a segmentation fault loop.",
          explanation: "Invalid accesses kill the process with `SIGSEGV`; they do not produce swap activity.",
        },
      ],
      answer: 1,
    },
    {
      id: "paging-and-virtual-memory-q4",
      type: "short",
      conceptId: "virtual-address-space",
      prompt: "Name three things virtual memory makes possible beyond simply translating addresses.",
      reference:
        "Isolation: each process has its own page tables, so it cannot address another's memory. Lazy allocation and overcommit: pages get physical frames only when touched. Sharing and copy-on-write: shared libraries and forked processes map the same frames, copying only on write. Memory-mapped files and swap: pages can be backed by files or a swap device and loaded on demand.",
      keyPoints: [
        "Process isolation",
        "Lazy allocation / overcommit",
        "Shared pages and copy-on-write",
        "Memory-mapped files and swap",
      ],
    },
  ],

  takeaways: [
    "Each process has a private virtual address space that the MMU maps to physical frames page by page, using kernel-managed page tables.",
    "The TLB caches translations; huge pages extend its reach for large heaps.",
    "Minor faults are cheap in-memory fixes; major faults wait on disk and are a latency red flag.",
    "Linux allocates lazily and overcommits, so out-of-memory shows up as the OOM killer, not a failed `malloc`.",
    "Judge memory use by RSS or cgroup usage, not VSZ.",
  ],
};
