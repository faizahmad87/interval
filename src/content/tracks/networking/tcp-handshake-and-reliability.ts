import type { Lesson } from "../../types";

export const tcpHandshakeAndReliability: Lesson = {
  id: "tcp-handshake-and-reliability",
  title: "TCP: handshake and reliability",
  summary:
    "How TCP sets up a connection in one round trip, turns lossy packets into a reliable byte stream, and why closed connections linger in TIME_WAIT.",
  minutes: 6,
  level: "foundation",
  tags: [
    "tcp",
    "udp",
    "three-way handshake",
    "syn",
    "syn-ack",
    "ack",
    "sequence number",
    "retransmission",
    "rto",
    "congestion control",
    "flow control",
    "time_wait",
    "ephemeral ports",
    "head-of-line blocking",
    "tcpdump",
  ],
  concepts: [
    {
      id: "tcp-three-way-handshake",
      name: "TCP three-way handshake",
      summary: "SYN, SYN-ACK, ACK: both sides exchange initial sequence numbers before any data flows, costing one round trip.",
    },
    {
      id: "tcp-reliable-delivery",
      name: "Reliable, ordered delivery",
      summary: "Sequence numbers, cumulative acknowledgements and retransmission turn lost or reordered packets into an ordered byte stream.",
    },
    {
      id: "tcp-time-wait",
      name: "TIME_WAIT",
      summary: "The side that closes first keeps the connection's port pair reserved for a while to absorb delayed packets.",
    },
    {
      id: "tcp-vs-udp",
      name: "TCP vs UDP",
      summary: "TCP provides a reliable ordered stream with congestion control; UDP sends independent datagrams with none of that.",
    },
  ],

  intro: `**TCP** gives applications a reliable, ordered **byte stream** on top of IP, which only promises best-effort delivery of individual packets — they can be lost, duplicated or reordered.

A connection starts with the **three-way handshake** (SYN, SYN-ACK, ACK), which costs one round trip before any data flows. After that, every byte has a **sequence number**; the receiver acknowledges what it has received, and the sender **retransmits** anything that isn't acknowledged in time. When the connection closes, the side that closed first holds it in **TIME_WAIT** briefly to catch stray packets.`,

  why: `The handshake's round trip is why connection reuse (keep-alive, pooling) matters so much for latency. Retransmission timeouts explain those mysterious 200 ms or 1 s latency spikes on a lossy link. And TIME_WAIT is behind a classic production failure: running out of local ports when a service opens a new connection per request.

Knowing what TCP guarantees — and what it doesn't — also tells you when UDP (or QUIC on top of it) is the better fit.`,

  explanation: `### The three-way handshake

\`\`\`mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: SYN, seq=x
  S->>C: SYN-ACK, seq=y, ack=x+1
  C->>S: ACK, ack=y+1 (may carry data)
  Note over C,S: ESTABLISHED — 1 RTT before the client can send
\`\`\`

1. The client picks a random **initial sequence number** (ISN) *x* and sends SYN.
2. The server picks its own ISN *y*, acknowledges *x+1* and sends SYN-ACK. It also allocates state for the half-open connection.
3. The client acknowledges *y+1*. It can send its first data in the same packet.

ISNs are randomised so an off-path attacker can't guess them and inject packets. The SYN and SYN-ACK also negotiate options: maximum segment size (MSS), window scaling, selective ACKs (SACK) and timestamps.

### Turning packets into a reliable stream

- **Sequence numbers count bytes**, not packets. A segment with \`seq=1001\` and 500 bytes of data covers bytes 1001–1500.
- **Cumulative ACKs.** The receiver sends \`ack=1501\` meaning "I have everything before byte 1501". With SACK it can also report later blocks it has received out of order.
- **Retransmission.** The sender keeps unacknowledged data and a retransmission timer (RTO) derived from measured round-trip times. If the timer fires, it resends and doubles the timer. Linux uses a minimum RTO of 200 ms; a SYN that gets no answer is retried after 1 s, then 2 s, 4 s…
- **Fast retransmit.** Three duplicate ACKs for the same byte signal that one segment was lost but later ones arrived; the sender resends immediately instead of waiting for the timer.
- **Flow control.** The receiver advertises a window — how much buffer it has left — so a fast sender can't overwhelm a slow reader.
- **Congestion control.** The sender also limits itself with a congestion window that grows while ACKs arrive and shrinks on loss (CUBIC is the Linux default; BBR is common at large providers). A new connection starts small (*slow start*), which is another reason to reuse warm connections.

Because the stream is strictly ordered, one lost segment holds back all data behind it until it's retransmitted: **head-of-line blocking**.

### Closing and TIME_WAIT

Each direction is closed separately with FIN and ACK. The side that sends the first FIN (the *active closer*) ends in **TIME_WAIT** for 2 × MSL (maximum segment lifetime) — **60 seconds on Linux**. During that time the 4-tuple (source IP, source port, destination IP, destination port) can't be reused for a new connection, so that a delayed packet from the old connection can't be mistaken for part of a new one, and the final ACK can be resent if lost.

TIME_WAIT sockets are cheap, but on a client that opens many short connections to **one** destination they consume local ephemeral ports — on Linux, 32768–60999 by default, about 28,000.

### TCP vs UDP

| | TCP | UDP |
| --- | --- | --- |
| Connection setup | Handshake (1 RTT) | None |
| Delivery | Reliable, ordered byte stream | Independent datagrams; may be lost, duplicated, reordered |
| Congestion / flow control | Built in | None — the application's job |
| Message boundaries | No (a stream of bytes) | Yes (each datagram is a message) |
| Typical uses | HTTP/1.1, HTTP/2, databases, SSH | DNS, VoIP, games, video; QUIC (HTTP/3) builds reliability on top |

Choose UDP when late data is useless (live audio) or when you need control TCP doesn't give you — which is why QUIC reimplements reliability per-stream over UDP.`,

  deepDives: [
    {
      title: "SYN floods and SYN cookies",
      body: `After step 2 of the handshake, the server holds state for a half-open connection while it waits for the final ACK. A **SYN flood** sends huge numbers of SYNs from spoofed addresses that never complete the handshake, filling the SYN queue so legitimate clients can't connect.

Linux defends with **SYN cookies** (\`net.ipv4.tcp_syncookies = 1\`, on by default): when the queue is full, the server encodes the connection's essential parameters into its own ISN *y* and keeps no state. A legitimate client's ACK of *y+1* lets the server reconstruct and verify the connection. The trade-off is that some TCP options can't be fully preserved in the cookie.

Relatedly, the **accept queue** (\`listen()\` backlog, capped by \`net.core.somaxconn\`) holds fully established connections waiting for the application to \`accept()\` them. If your server is too slow to accept, the queue overflows and Linux starts dropping handshake packets, which are then retried on timeouts — typically visible as connection times of roughly 1 s, 3 s or 7 s on the client.`,
    },
  ],

  example: {
    title: "A handshake in tcpdump",
    body: `\`\`\`bash
$ sudo tcpdump -n -i eth0 'host 203.0.113.20 and port 443'
\`\`\`

\`\`\`text
10:15:01.000000 IP 10.0.0.5.51514 > 203.0.113.20.443: Flags [S], seq 1829364211, win 64240, options [mss 1460,sackOK,TS val 3165 ecr 0,nop,wscale 7], length 0
10:15:01.021300 IP 203.0.113.20.443 > 10.0.0.5.51514: Flags [S.], seq 401219832, ack 1829364212, win 65160, options [mss 1460,sackOK,TS val 9001 ecr 3165,nop,wscale 7], length 0
10:15:01.021350 IP 10.0.0.5.51514 > 203.0.113.20.443: Flags [.], ack 1, win 502, length 0
10:15:01.021600 IP 10.0.0.5.51514 > 203.0.113.20.443: Flags [P.], seq 1:518, ack 1, win 502, length 517
\`\`\`

- \`[S]\` is SYN, \`[S.]\` is SYN-ACK, \`[.]\` is a bare ACK, \`[P.]\` is data with PUSH.
- The server's \`ack 1829364212\` is the client's ISN + 1.
- After the handshake tcpdump switches to **relative** sequence numbers, so \`ack 1\` means "ISN + 1".
- The SYN-ACK arrived 21.3 ms after the SYN: that's one round-trip time, paid before the first byte of the TLS ClientHello (the 517-byte segment) could be sent.

Check connection states on a host:

\`\`\`bash
$ ss -tan state time-wait | wc -l
27841
\`\`\``,
  },

  scenario: {
    title: "Cannot assign requested address",
    body: `A worker service called an internal pricing API through a single load balancer address, about 600 requests per second at peak. After a refactor, it began failing at peak with \`connect: cannot assign requested address\` (\`EADDRNOTAVAIL\`), while the pricing API itself was healthy.

**What happened:** the refactor created a new HTTP client per request and closed its connections as soon as the response was read. Every request opened a fresh TCP connection, and because the worker was the side that closed first, each one sat in TIME_WAIT on the worker for 60 s. All connections had the same destination IP and port, so only the local port varied: 600/s × 60 s = 36,000 ports needed, against roughly 28,000 in the ephemeral range. \`ss\` showed ~28k sockets in TIME_WAIT.

**The fix:** reuse one HTTP client with a keep-alive connection pool, so a few dozen long-lived connections carry all requests. That removed both the port exhaustion and a handshake round trip (plus a TLS handshake) from every call. Widening \`net.ipv4.ip_local_port_range\` or enabling \`tcp_tw_reuse\` would only have postponed the problem.`,
  },

  misconceptions: [
    {
      myth: "TCP guarantees that data reaches the other application.",
      reality:
        "An ACK means the peer's kernel received the bytes, not that the application read or processed them. Application-level acknowledgements are still needed.",
    },
    {
      myth: "TIME_WAIT sockets indicate a bug and should be disabled.",
      reality:
        "TIME_WAIT is a correctness feature. Large numbers of them mean too many short-lived connections; the fix is connection reuse.",
    },
    {
      myth: "TCP preserves message boundaries, so one `send()` arrives as one `recv()`.",
      reality:
        "TCP is a byte stream. Writes can be split or merged; applications need their own framing (length prefixes, delimiters, HTTP).",
    },
    {
      myth: "UDP is always faster than TCP.",
      reality:
        "UDP skips the handshake and retransmission, but on a reliable network a warm TCP connection has similar latency. UDP's real benefit is control over loss and ordering.",
    },
  ],

  questions: [
    {
      id: "tcp-handshake-and-reliability-q1",
      type: "mcq",
      conceptId: "tcp-three-way-handshake",
      prompt: "In the SYN-ACK, the server sends `ack = x + 1` where `x` is the client's initial sequence number. What does that acknowledge?",
      options: [
        {
          text: "That the client's first data byte was received",
          explanation: "The SYN carries no data. The acknowledgement covers the SYN itself.",
        },
        {
          text: "The client's SYN, which consumes one sequence number",
          explanation:
            "Correct. SYN (and FIN) each occupy one sequence number, so the next expected byte is x + 1.",
        },
        {
          text: "That the server has accepted the connection in the application",
          explanation:
            "The kernel completes the handshake; the application calls `accept()` later and may never do so if its queue is full.",
        },
        {
          text: "The number of bytes the server is willing to buffer",
          explanation: "That's the advertised window, a separate field in the header.",
        },
      ],
      answer: 1,
    },
    {
      id: "tcp-handshake-and-reliability-q2",
      type: "truefalse",
      conceptId: "tcp-time-wait",
      prompt: "On Linux, the side that sends the first FIN — not necessarily the client — ends up in TIME_WAIT.",
      answer: true,
      explanation:
        "True. TIME_WAIT belongs to the active closer. If a server closes connections first (e.g. after each HTTP/1.0 response), the server accumulates TIME_WAIT sockets.",
    },
    {
      id: "tcp-handshake-and-reliability-q3",
      type: "scenario",
      conceptId: "tcp-vs-udp",
      prompt:
        "You're building real-time voice chat. Audio arrives in 20 ms frames, and a frame that arrives more than ~150 ms late is useless. Which transport choice fits best?",
      options: [
        {
          text: "TCP, because voice data must not be lost.",
          explanation:
            "TCP would retransmit lost frames and hold back every later frame until they arrive (head-of-line blocking), causing stalls worse than a dropped frame.",
        },
        {
          text: "UDP with application-level handling: sequence numbers, a jitter buffer and concealment of lost frames.",
          explanation:
            "Correct. Late audio is worthless, so it's better to skip a lost frame than wait for it. This is how RTP/WebRTC media works.",
        },
        {
          text: "TCP with a larger receive window.",
          explanation:
            "A bigger window improves throughput on high-latency links but does nothing about stalls from retransmitting lost frames.",
        },
        {
          text: "UDP with every frame retransmitted until acknowledged.",
          explanation:
            "That rebuilds TCP's behaviour — and its stalls — on top of UDP.",
        },
      ],
      answer: 1,
    },
    {
      id: "tcp-handshake-and-reliability-q4",
      type: "short",
      conceptId: "tcp-reliable-delivery",
      prompt: "A sender transmits segments 1–5 and segment 2 is lost. Describe what the receiver acknowledges and how the sender recovers without waiting for its timer.",
      reference:
        "The receiver keeps acknowledging the first missing byte (the start of segment 2) for each later segment it receives, producing duplicate ACKs; with SACK it also reports that 3–5 arrived. After three duplicate ACKs the sender fast-retransmits segment 2 without waiting for the RTO. When it arrives, the receiver's cumulative ACK jumps past segment 5.",
      keyPoints: [
        "Cumulative ACK stays at the missing byte",
        "Duplicate ACKs (and SACK blocks) for later segments",
        "Three duplicate ACKs trigger fast retransmit",
        "ACK then advances past all buffered data",
      ],
    },
  ],

  takeaways: [
    "The three-way handshake exchanges initial sequence numbers and costs one round trip before data flows.",
    "TCP numbers bytes, acknowledges cumulatively and retransmits on timeout or three duplicate ACKs.",
    "One lost segment stalls everything behind it on that connection: head-of-line blocking.",
    "The active closer holds TIME_WAIT for 60 s on Linux; many short connections to one destination can exhaust ephemeral ports.",
    "Reuse connections; reach for UDP (or QUIC) when late data is useless or you need control over ordering and loss.",
  ],
};
