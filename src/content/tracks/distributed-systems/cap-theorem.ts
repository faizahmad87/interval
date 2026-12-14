import type { Lesson } from "../../types";

export const capTheorem: Lesson = {
  id: "cap-theorem",
  title: "The CAP theorem",
  summary:
    "What CAP actually says, why 'pick two of three' is misleading, and how CP and AP systems behave when the network splits.",
  minutes: 5,
  level: "intermediate",
  tags: [
    "cap",
    "brewer",
    "consistency",
    "availability",
    "partition tolerance",
    "network partition",
    "linearizability",
    "pacelc",
    "cp",
    "ap",
    "split brain",
  ],
  concepts: [
    {
      id: "cap-precise-statement",
      name: "CAP, stated precisely",
      summary:
        "During a network partition, a replicated system must either refuse some requests or risk returning stale or conflicting data.",
    },
    {
      id: "cap-cp-vs-ap",
      name: "CP vs AP behaviour",
      summary:
        "CP systems reject or block requests on the minority side of a partition; AP systems keep answering and reconcile later.",
    },
    {
      id: "pacelc",
      name: "PACELC",
      summary:
        "Extends CAP: if Partitioned, choose Availability or Consistency; Else, choose Latency or Consistency.",
    },
  ],

  intro: `The **CAP theorem** (Brewer's conjecture, proved by Gilbert and Lynch in 2002) says that a replicated data store cannot guarantee all three of these at once **when the network is partitioned**:

- **Consistency** — specifically *linearizability*: every read sees the most recent completed write, as if there were one copy of the data.
- **Availability** — every request to a non-failed node gets a non-error response.
- **Partition tolerance** — the system keeps operating when messages between nodes are lost.

Networks *do* partition, so partition tolerance isn't a choice. The real statement is: **when a partition happens, you must choose between consistency and availability.**`,

  why: `"Is it CP or AP?" comes up whenever you pick a database, design a multi-region system, or debug weird behaviour during a network incident. Misreading CAP leads to bad decisions — like assuming a "CA" database will keep working correctly through a network failure, or thinking an AP store is "inconsistent all the time". Understanding what CAP actually constrains tells you what your system will do in its worst moments.`,

  explanation: `### Why you can't "pick CA"

A partition is any situation where some nodes can't talk to others: a switch failure, a misconfigured firewall rule, a cloud AZ losing connectivity, or a node so slow (long GC pause) that others time it out. In a distributed system you cannot prevent these, only decide how to respond.

So the popular "pick two of three" framing is misleading. A single-node database is "CA" only because it isn't distributed. Once data lives on more than one machine connected by a network, the only real question is **what happens during a partition**.

### What a partition forces

Imagine two replicas, A and B, and the link between them breaks. A client writes \`x = 2\` to A. Another client reads \`x\` from B.

\`\`\`mermaid
graph LR
  C1["Client 1: write x=2"] --> A["Replica A (x=2)"]
  A -.-|"partition"| B["Replica B (x=1)"]
  C2["Client 2: read x"] --> B
\`\`\`

B has exactly two options:

1. **Refuse** (error or block until the partition heals) → consistent, not available. This is **CP**.
2. **Answer with \`x = 1\`** → available, but the read is stale. This is **AP**.

There is no third option: B cannot know about a write it never received.

### How CP and AP systems behave

| | CP behaviour during a partition | AP behaviour during a partition |
| --- | --- | --- |
| Majority side | Keeps serving reads and writes | Keeps serving |
| Minority side | Rejects writes (and linearizable reads) | Keeps serving, possibly stale |
| After healing | Nothing to reconcile | Divergent writes must be merged |
| Examples | etcd, ZooKeeper, Consul, Spanner | Cassandra/DynamoDB with low consistency levels, DNS, Riak |

CP systems typically use **consensus** (Raft, Paxos): a write commits only when a majority acknowledges it, so a minority side can never commit anything that conflicts.

AP systems accept writes on both sides and later reconcile with **last-write-wins**, version vectors, or CRDTs. That is **eventual consistency**: replicas converge once they can communicate again.

### Many systems are tunable

The label belongs to a *configuration*, not a product. Cassandra with \`QUORUM\` reads and writes behaves much more like CP for those operations; with \`ONE\` it is AP. MongoDB's behaviour depends on read and write concerns. Many systems are neither strictly CP nor AP — a PostgreSQL primary with async replicas and manual failover offers neither linearizability across replicas nor availability on the replica side for writes.

### PACELC: the trade-off when nothing is broken

CAP only talks about partitions, which are rare. **PACELC** (Daniel Abadi, 2010) adds the everyday trade-off:

> if **P**artition, choose **A** or **C**; **E**lse, choose **L**atency or **C**onsistency.

Even with a healthy network, strong consistency costs latency: a linearizable write must wait for a majority of replicas, possibly across regions. DynamoDB and Cassandra are typically described as **PA/EL** (favour availability and low latency); Spanner and etcd as **PC/EC**.`,

  deepDives: [
    {
      title: "What CAP's 'consistency' and 'availability' really mean",
      body: `Both terms are narrower in the proof than in everyday use.

**C is linearizability**, not the "C" in ACID. ACID consistency is about application invariants (foreign keys, constraints). A system can be ACID-consistent on each node and still not linearizable across replicas.

**A means every non-failed node responds**, with no time bound, and without error. By that definition a CP system that answers from the majority side but returns errors on the minority side is "not available" — even though from the user's perspective it might be 99.99% available, because partitions are rare and most clients can reach the majority.

This is why Brewer himself wrote in 2012 ("CAP Twelve Years Later") that "2 of 3" is misleading: the choice is only forced during partitions, it can be made per operation, and real systems sit on a spectrum. In practice it is more useful to ask "what consistency model does this operation give me, and what happens on the minority side of a partition?"`,
    },
  ],

  example: {
    title: "Watching a CP system refuse writes on the minority side",
    body: `A 3-node etcd cluster (Raft). Isolate node \`etcd-3\` from the other two with a firewall rule, then try to write through it:

\`\`\`bash
# On etcd-3, drop traffic to/from the other members
$ sudo iptables -A INPUT -s 10.0.0.11 -j DROP
$ sudo iptables -A INPUT -s 10.0.0.12 -j DROP

$ etcdctl --endpoints=http://10.0.0.13:2379 put feature_flag on
Error: context deadline exceeded

# Same write via the majority side succeeds
$ etcdctl --endpoints=http://10.0.0.11:2379 put feature_flag on
OK
\`\`\`

\`etcd-3\` can't reach a quorum (2 of 3), so it can't commit — it **chooses consistency over availability**. Reads are linearizable by default in etcd and also fail on the isolated node; \`etcdctl get --consistency=s\` (serializable) answers from local state and may be stale — an AP-style read the client opts into.`,
  },

  scenario: {
    title: "Choosing a store for a shopping cart vs inventory",
    body: `A retailer is building a multi-region checkout. Two pieces of state:

- **Shopping cart.** If a region is cut off, customers should still be able to add items. If two concurrent edits diverge, merging (union of items) is acceptable; a resurrected deleted item is a minor annoyance. → **AP** is the right choice: always accept writes, reconcile later. This is the original motivating example in Amazon's Dynamo paper.
- **Stock reservation for limited items.** Overselling 500 units of a 100-unit drop costs real money and customer trust. → **CP**: reservations go through a strongly consistent store (single-leader with quorum, or a consensus-backed store). If a region can't reach the majority, checkout for those items fails with "try again" rather than accepting a reservation that might conflict.

**The decision:** the team did not pick one database "because it's AP" or "because it's CP". They classified each operation by the cost of a stale read or conflicting write versus the cost of an error, and chose per data type.`,
  },

  misconceptions: [
    {
      myth: "You pick any two of consistency, availability and partition tolerance.",
      reality:
        "Partitions happen whether you like it or not in a distributed system. The only real choice is what to give up *during* a partition: consistency or availability.",
    },
    {
      myth: "An AP system is inconsistent all the time.",
      reality:
        "Without a partition, AP systems usually converge within milliseconds. CAP only forces the trade-off during partitions; PACELC describes the latency-vs-consistency trade-off the rest of the time.",
    },
    {
      myth: "The C in CAP is the same as the C in ACID.",
      reality:
        "CAP's C is linearizability across replicas. ACID's C is about transactions preserving application invariants. They are unrelated properties.",
    },
    {
      myth: "A CP system is unavailable during any partition.",
      reality:
        "Only the minority side refuses requests. Clients that can reach a majority of nodes keep working normally.",
    },
  ],

  questions: [
    {
      id: "cap-theorem-q1",
      type: "mcq",
      conceptId: "cap-precise-statement",
      prompt: "Which statement best captures the CAP theorem?",
      options: [
        {
          text: "A distributed system can guarantee at most two of consistency, availability and partition tolerance at all times.",
          explanation:
            "The common framing, but misleading. The trade-off is only forced while a partition is happening, and giving up partition tolerance isn't a real option.",
        },
        {
          text: "Strongly consistent systems are always slower than eventually consistent ones.",
          explanation:
            "That is closer to the 'Else' half of PACELC, and even then it's a tendency, not what CAP states.",
        },
        {
          text: "During a network partition, a replicated system must either reject some requests or risk returning stale data.",
          explanation:
            "Correct. A node that can't reach the others must either refuse (keep consistency) or answer from its own possibly stale state (keep availability).",
        },
        {
          text: "A system that uses consensus cannot tolerate any network partitions.",
          explanation:
            "Consensus systems tolerate partitions: the majority side keeps working. They sacrifice availability on the minority side.",
        },
      ],
      answer: 2,
    },
    {
      id: "cap-theorem-q2",
      type: "truefalse",
      conceptId: "cap-cp-vs-ap",
      prompt: "In a 5-node Raft cluster split into groups of 3 and 2, the group of 3 can continue to accept writes.",
      answer: true,
      explanation:
        "True. 3 of 5 is a majority, so that side can elect a leader and commit. The side with 2 nodes cannot reach quorum and will reject writes — CP behaviour.",
    },
    {
      id: "cap-theorem-q3",
      type: "scenario",
      conceptId: "cap-cp-vs-ap",
      prompt:
        "You're storing distributed locks that guarantee only one worker processes a given job at a time. A network partition is possible. What should the lock store do on the minority side?",
      options: [
        {
          text: "Grant the lock from local state so workers aren't blocked.",
          explanation:
            "That's AP behaviour. Both sides could grant the same lock, so two workers run the job at once — the exact thing the lock exists to prevent.",
        },
        {
          text: "Refuse to grant locks until it can reach a majority.",
          explanation:
            "Correct. Mutual exclusion requires a single agreed-upon answer, so a lock service must be CP (as etcd, ZooKeeper and Consul are). Jobs wait instead of running twice.",
        },
        {
          text: "Grant the lock and resolve the conflict with last-write-wins after the partition heals.",
          explanation:
            "By the time the partition heals, both workers have already done the work. Reconciliation can't undo side effects.",
        },
      ],
      answer: 1,
    },
    {
      id: "cap-theorem-q4",
      type: "short",
      conceptId: "pacelc",
      prompt: "What does PACELC add to CAP, and why does it matter for a system that rarely sees partitions?",
      reference:
        "PACELC says that even when there is no partition, a replicated system trades latency against consistency. Strong consistency requires coordinating with other replicas, often a majority, before responding, which adds round trips. Since partitions are rare, this latency-vs-consistency trade-off is the one you pay on every request.",
      keyPoints: [
        "Else branch: latency vs consistency without a partition",
        "Strong consistency needs coordination round trips",
        "This cost applies to every request, not just during failures",
      ],
    },
  ],

  takeaways: [
    "CAP: during a network partition, a replicated system must choose between consistency (linearizability) and availability.",
    "Partition tolerance isn't optional in a distributed system, so 'CA' is not a real option.",
    "CP systems refuse requests on the minority side; AP systems keep answering and reconcile later.",
    "CP vs AP is often a per-operation or per-configuration choice, not a property of a product.",
    "PACELC adds the everyday trade-off: without a partition, stronger consistency costs latency.",
  ],
};
