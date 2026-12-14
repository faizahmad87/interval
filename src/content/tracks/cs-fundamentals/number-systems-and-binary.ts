import type { Lesson } from "../../types";

export const numberSystemsAndBinary: Lesson = {
  id: "number-systems-and-binary",
  title: "Number systems and binary",
  summary:
    "Binary, hex and two's complement: how integers are really stored, and why that explains bit flags and overflow bugs.",
  minutes: 5,
  level: "foundation",
  tags: [
    "binary",
    "hexadecimal",
    "hex",
    "two's complement",
    "integer overflow",
    "bit flags",
    "bitmask",
    "bitwise",
    "signed",
    "unsigned",
    "int32",
    "endianness",
  ],
  concepts: [
    {
      id: "binary-hex-representation",
      name: "Binary and hexadecimal",
      summary: "Each hex digit encodes exactly four bits, which makes hex a compact way to read binary.",
    },
    {
      id: "twos-complement",
      name: "Two's complement",
      summary: "Signed integers are stored so that the top bit has negative weight, letting the same adder handle signed and unsigned values.",
    },
    {
      id: "fixed-width-integer-overflow",
      name: "Integer overflow",
      summary: "Fixed-width arithmetic wraps or traps when a result does not fit, depending on the language and type.",
    },
    {
      id: "bitmask-flags",
      name: "Bit flags and masks",
      summary: "Packing booleans into the bits of one integer and testing them with `&`, `|` and `^`.",
    },
  ],

  intro: `Computers store every integer as a fixed number of **bits** — 8, 16, 32 or 64. A bit pattern has no meaning by itself: \`11111111\` is 255 if you read it as an unsigned byte and −1 if you read it as a signed one. The type decides the interpretation.

**Hexadecimal** is just a shorthand for binary: one hex digit is exactly four bits, so \`0xFF\` is \`1111 1111\` and a 64-bit value fits in 16 hex digits. Signed integers use **two's complement**, which is why \`INT32_MAX + 1\` turns into a large negative number in many languages instead of a bigger positive one.`,

  why: `Bit-level reasoning shows up in ordinary work: permission masks (\`chmod 644\`), feature flags packed into an integer column, protocol headers, hashing, UUIDs and colour codes are all binary or hex. More importantly, **integer overflow** is a real class of production bug — counters that go negative, IDs that stop fitting in an \`INT\` column, length checks that wrap and become security holes. Knowing exactly how fixed-width integers behave lets you spot these before they ship.`,

  explanation: `### Positional notation

A number in base *b* is a sum of digits times powers of *b*. In binary each position is a power of two:

\`\`\`text
1011 0110 (binary)
= 128 + 32 + 16 + 4 + 2 = 182
= 0xB6   (1011 = B, 0110 = 6)
\`\`\`

Because 16 = 2⁴, each hex digit maps to one 4-bit group (a *nibble*). Converting between binary and hex is just regrouping; converting to decimal requires arithmetic. That is why memory addresses, hashes and byte dumps are shown in hex.

| Width | Unsigned range | Signed (two's complement) range |
| --- | --- | --- |
| 8-bit | 0 to 255 | −128 to 127 |
| 16-bit | 0 to 65,535 | −32,768 to 32,767 |
| 32-bit | 0 to ~4.29 billion | ~−2.15 billion to ~2.15 billion |
| 64-bit | 0 to ~1.8 × 10¹⁹ | ~±9.2 × 10¹⁸ |

### Two's complement

In an *n*-bit two's complement number, the top bit has weight **−2ⁿ⁻¹** instead of +2ⁿ⁻¹. For 8 bits: \`1000 0000\` is −128, and \`1111 1111\` is −128 + 127 = −1.

To negate a value: invert all bits and add 1.

\`\`\`text
 5 = 0000 0101
~5 = 1111 1010
+1 = 1111 1011  = -5
\`\`\`

The payoff is that addition and subtraction work identically for signed and unsigned values — the hardware uses one adder and the type only changes how you interpret the result and how comparisons and overflow are detected. A side effect: the range is asymmetric. There is one more negative value than positive, so \`-INT_MIN\` does not fit.

### Overflow

When a result does not fit in the width, the high bits are lost. What the *language* does about that varies:

| Language / type | On overflow |
| --- | --- |
| C/C++ \`unsigned\` | Wraps modulo 2ⁿ (defined behaviour) |
| C/C++ signed \`int\` | **Undefined behaviour** — the compiler may assume it never happens |
| Java / Go integers, C# (default, \`unchecked\`) | Wraps silently in two's complement |
| Rust | Panics in debug builds, wraps in release by default; \`checked_add\` etc. are explicit |
| Python \`int\` | Arbitrary precision — never overflows |
| JavaScript \`number\` | A 64-bit float: integers are exact only up to 2⁵³ − 1 (\`Number.MAX_SAFE_INTEGER\`); bitwise ops truncate to 32 bits |

### Bit flags

A single integer can hold many booleans, one per bit. Set with \`|\`, clear with \`& ~\`, test with \`&\`, toggle with \`^\`:

\`\`\`ts
const READ = 1 << 0;   // 0b001
const WRITE = 1 << 1;  // 0b010
const ADMIN = 1 << 2;  // 0b100

let perms = READ | WRITE;          // 0b011
const canWrite = (perms & WRITE) !== 0;
perms &= ~WRITE;                   // clear: 0b001
\`\`\`

Unix file modes are exactly this: \`644\` is octal for \`110 100 100\` — read/write for the owner, read for group and others.`,

  deepDives: [
    {
      title: "Why C signed overflow is undefined, and why it matters",
      body: `Because the C standard says signed overflow is undefined, an optimizing compiler may assume \`x + 1 > x\` is always true for a signed \`int\` and delete a check written as:

\`\`\`c
if (x + 1 < x) { /* overflow! */ }   // may be optimized away
\`\`\`

Correct approaches: check *before* the operation (\`if (x > INT_MAX - 1)\`), use compiler builtins such as \`__builtin_add_overflow\`, or compile with \`-fwrapv\` (which makes signed overflow wrap, as the Linux kernel does). Unsigned overflow is well-defined and wraps, which is why many size calculations use \`size_t\` — but wrapping is still a bug if you then allocate a buffer that is too small.`,
    },
    {
      title: "Endianness",
      body: `Multi-byte integers can be stored with the least significant byte first (**little-endian**: x86-64, and ARM as normally configured) or the most significant byte first (**big-endian**, also called *network byte order*, used in most internet protocol headers).

\`\`\`text
0x12345678 in memory
little-endian: 78 56 34 12
big-endian:    12 34 56 78
\`\`\`

You only notice endianness when you serialize raw bytes — writing binary file formats, parsing packets, or reading a hex dump. Use explicit conversions (\`htonl\`, \`DataView\` with an endianness flag, Go's \`binary.BigEndian\`) rather than casting memory.`,
    },
  ],

  example: {
    title: "Watching a 32-bit counter wrap",
    body: `\`\`\`java
int count = Integer.MAX_VALUE;   // 2147483647 = 0x7FFFFFFF
count++;
System.out.println(count);       // -2147483648 = 0x80000000
\`\`\`

Bitwise, \`0x7FFFFFFF + 1\` is \`0x80000000\`: only the top bit set. In two's complement that bit is worth −2³¹, so the value is −2,147,483,648.

The same trap in JavaScript, where numbers are doubles but bitwise operators convert to 32-bit signed integers:

\`\`\`ts
2 ** 31 | 0          // -2147483648
2 ** 53 + 1 === 2 ** 53   // true — precision lost above MAX_SAFE_INTEGER
\`\`\`

This is why APIs that return 64-bit IDs (Twitter/X snowflake IDs are a well-known example) also return them as strings: a JavaScript client parsing them as numbers would silently corrupt the low digits.`,
  },

  scenario: {
    title: "The primary key that ran out",
    body: `A service stored events in a MySQL table with \`id INT AUTO_INCREMENT\` (signed 32-bit, max 2,147,483,647). After a few years of growth — with peaks of a few thousand inserts per second — the sequence reached the limit. Inserts started failing with a duplicate-key error on the max value and the ingest pipeline stopped.

**What happened:** the column type, not the disk, was the capacity limit. Nobody had done the arithmetic: ~2.1 billion IDs at a sustained 2,000 rows/s is only about 12 days, and traffic growth had been steadily shrinking the remaining runway.

**The fix:** an online schema migration to \`BIGINT\` (using a tool such as gh-ost or pt-online-schema-change to avoid a long table lock), plus widening every foreign key and every application type that held the ID. New tables now default to 64-bit keys, and there is an alert when any sequence passes 70% of its type's maximum.`,
  },

  misconceptions: [
    {
      myth: "Integer overflow throws an error in most languages.",
      reality:
        "Java, Go and C# (by default) wrap silently, C signed overflow is undefined behaviour, and Rust only panics in debug builds. Python is the notable exception because its `int` is arbitrary precision.",
    },
    {
      myth: "Hexadecimal is a different kind of data from binary.",
      reality:
        "Hex is only a notation: each hex digit is exactly four bits. `0xFF` and `0b11111111` are the same byte.",
    },
    {
      myth: "JavaScript numbers can represent any 64-bit integer.",
      reality:
        "They are IEEE 754 doubles, exact only up to `2^53 - 1`. Use `BigInt` or strings for 64-bit IDs.",
    },
  ],

  questions: [
    {
      id: "number-systems-and-binary-q1",
      type: "mcq",
      conceptId: "twos-complement",
      prompt: "What does the 8-bit pattern `1111 1110` represent as a signed two's complement integer?",
      options: [
        {
          text: "254",
          explanation: "That is its value as an *unsigned* byte. As signed, the top bit has weight −128.",
        },
        {
          text: "−126",
          explanation: "This reads it as sign-and-magnitude (sign bit plus 126), which is not how two's complement works.",
        },
        {
          text: "−2",
          explanation: "Correct. −128 + 64 + 32 + 16 + 8 + 4 + 2 = −2. Equivalently, inverting gives `0000 0001`, plus 1 is 2.",
        },
        {
          text: "−1",
          explanation: "−1 is all ones: `1111 1111`. This pattern is one less than that.",
        },
      ],
      answer: 2,
    },
    {
      id: "number-systems-and-binary-q2",
      type: "truefalse",
      conceptId: "fixed-width-integer-overflow",
      prompt: "In Java, `Integer.MAX_VALUE + 1` throws an `ArithmeticException`.",
      answer: false,
      explanation:
        "False. Java `int` arithmetic wraps silently to `Integer.MIN_VALUE`. Use `Math.addExact` if you want an exception on overflow.",
    },
    {
      id: "number-systems-and-binary-q3",
      type: "scenario",
      conceptId: "bitmask-flags",
      prompt:
        "A `flags` column packs user settings into bits. Bit 3 means *email opt-in*. Which expression correctly turns opt-in off without touching other bits?",
      options: [
        {
          text: "`flags = flags ^ (1 << 3)`",
          explanation: "XOR *toggles* the bit, so it would turn opt-in back on for users who already had it off.",
        },
        {
          text: "`flags = flags & ~(1 << 3)`",
          explanation: "Correct. `~(1 << 3)` is all ones except bit 3; AND-ing clears that bit and leaves the rest unchanged.",
        },
        {
          text: "`flags = flags | ~(1 << 3)`",
          explanation: "OR with a mask that is almost all ones sets nearly every other bit, corrupting the other settings.",
        },
        {
          text: "`flags = flags - (1 << 3)`",
          explanation: "Subtraction only works if the bit is already set; otherwise it borrows from higher bits and corrupts them.",
        },
      ],
      answer: 1,
    },
    {
      id: "number-systems-and-binary-q4",
      type: "short",
      conceptId: "binary-hex-representation",
      prompt: "Why do debuggers, hash outputs and memory addresses use hexadecimal rather than decimal?",
      reference:
        "Each hex digit corresponds to exactly four bits, so a byte is always two hex digits and bit patterns can be read directly. Decimal has no such alignment, so you cannot see the underlying bits without arithmetic. Hex is also much shorter than raw binary.",
      keyPoints: [
        "One hex digit = 4 bits",
        "A byte is always two hex digits",
        "Bit patterns readable at a glance; decimal is not aligned to bits",
      ],
    },
  ],

  takeaways: [
    "A bit pattern has no meaning without a type: the same byte can be 255 or −1.",
    "Hex is shorthand for binary: one hex digit is exactly four bits.",
    "Two's complement gives the top bit negative weight, so signed ranges are asymmetric and `MAX + 1` becomes `MIN`.",
    "Overflow behaviour is language-specific: wrap, undefined behaviour, panic, or arbitrary precision — know which you have.",
    "Size integer columns and IDs for growth; 64-bit keys are cheap insurance.",
  ],
};
